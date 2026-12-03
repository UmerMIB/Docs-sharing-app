import { Router } from 'express';
import { z } from 'zod';
import { Document, canAccess, canComment, canEdit, isOwner } from '../models/Document.js';
import { Comment } from '../models/Comment.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { sanitizeContent } from '../lib/sanitize.js';
import { htmlToMarkdown, slugifyFilename } from '../lib/exportMarkdown.js';
import { assertValidId, populateDoc, serializeFullDoc, serializeUser } from './documents.js';

const router = Router();
router.use(requireAuth);

const createVersionSchema = z.object({
  label: z.string().trim().max(100).optional(),
});

const createCommentSchema = z
  .object({
    type: z.enum(['comment', 'suggestion']).default('comment'),
    quotedText: z.string().trim().max(500).optional().default(''),
    suggestedText: z.string().max(1000).optional().default(''),
    body: z.string().trim().max(1000).optional().default(''),
  })
  .refine(
    (data) =>
      data.type === 'suggestion'
        ? data.suggestedText.trim().length >= 1
        : data.body.trim().length >= 1,
    { message: 'Comment text or suggested replacement text is required' }
  );

const updateCommentSchema = z.object({
  status: z.enum(['open', 'resolved', 'accepted']),
});

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function serializeVersion(entry) {
  return {
    id: String(entry._id),
    title: entry.title,
    content: entry.content,
    label: entry.label || '',
    savedBy: entry.savedBy ? serializeUser(entry.savedBy) : null,
    createdAt: entry.createdAt,
  };
}

function serializeComment(entry) {
  return {
    id: String(entry._id),
    type: entry.type,
    quotedText: entry.quotedText || '',
    suggestedText: entry.suggestedText || '',
    body: entry.body || '',
    status: entry.status,
    author: entry.author ? serializeUser(entry.author) : null,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

async function loadAccessibleDoc(docId, userId, selectFields = 'owner sharedWith title content updatedAt') {
  assertValidId(docId);
  const doc = await Document.findById(docId).select(selectFields).lean();
  if (!doc || !canAccess(doc, userId)) {
    throw new AppError(404, 'Document not found');
  }
  return doc;
}

router.get('/:id/export', async (req, res) => {
  const format = String(req.query.format || 'md').toLowerCase();
  if (format !== 'md') {
    throw new AppError(400, 'Unsupported export format. Supported: md');
  }

  const doc = await loadAccessibleDoc(req.params.id, req.user.id, 'owner sharedWith title content');
  const markdown = htmlToMarkdown(doc.title, doc.content);
  const filename = `${slugifyFilename(doc.title)}.md`;

  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(markdown);
});

router.get('/:id/versions', async (req, res) => {
  assertValidId(req.params.id);
  const doc = await Document.findById(req.params.id)
    .select('owner sharedWith versions')
    .populate('versions.savedBy', 'name email')
    .lean();

  if (!doc || !canAccess(doc, req.user.id)) {
    throw new AppError(404, 'Document not found');
  }

  const versions = [...(doc.versions || [])].reverse().map(serializeVersion);
  res.json({ versions });
});

router.post('/:id/versions', async (req, res) => {
  const { label } = createVersionSchema.parse(req.body ?? {});
  const existing = await loadAccessibleDoc(req.params.id, req.user.id);
  if (!canEdit(existing, req.user.id)) {
    throw new AppError(403, 'View-only access: cannot create version snapshots');
  }

  const updated = await Document.findByIdAndUpdate(
    req.params.id,
    {
      $push: {
        versions: {
          $each: [
            {
              title: existing.title,
              content: existing.content || '',
              savedBy: req.user.id,
              label: label || 'Saved checkpoint',
              createdAt: new Date(),
            },
          ],
          $slice: -15,
        },
      },
    },
    { returnDocument: 'after', runValidators: true, timestamps: false }
  )
    .select('versions')
    .populate('versions.savedBy', 'name email')
    .lean();

  const versions = [...(updated?.versions || [])].reverse().map(serializeVersion);
  res.status(201).json({ versions });
});

router.post('/:id/versions/:versionId/restore', async (req, res) => {
  assertValidId(req.params.id);
  assertValidId(req.params.versionId, 'Version not found');

  const existing = await Document.findById(req.params.id)
    .select('owner sharedWith title content versions updatedAt')
    .lean();
  if (!existing || !canAccess(existing, req.user.id)) {
    throw new AppError(404, 'Document not found');
  }
  if (!canEdit(existing, req.user.id)) {
    throw new AppError(403, 'View-only access: cannot restore versions');
  }

  const target = (existing.versions || []).find((v) => String(v._id) === req.params.versionId);
  if (!target) {
    throw new AppError(404, 'Version not found');
  }

  const nextUpdatedAt = new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1));
  const updated = await populateDoc(
    Document.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          title: target.title,
          content: sanitizeContent(target.content || ''),
          updatedAt: nextUpdatedAt,
        },
        $push: {
          versions: {
            $each: [
              {
                title: existing.title,
                content: existing.content || '',
                savedBy: req.user.id,
                label: 'Before restore',
                createdAt: existing.updatedAt,
              },
            ],
            $slice: -15,
          },
        },
      },
      { returnDocument: 'after', runValidators: true, timestamps: false }
    )
  );

  res.json(serializeFullDoc(updated, req.user.id));
});

router.get('/:id/comments', async (req, res) => {
  await loadAccessibleDoc(req.params.id, req.user.id, 'owner sharedWith');
  const comments = await Comment.find({ document: req.params.id })
    .sort({ createdAt: 1 })
    .populate('author', 'name email')
    .lean();

  res.json({ comments: comments.map(serializeComment) });
});

router.post('/:id/comments', async (req, res) => {
  const doc = await loadAccessibleDoc(req.params.id, req.user.id, 'owner sharedWith');
  if (!canComment(doc, req.user.id)) {
    throw new AppError(403, 'View-only access: commenting requires Comment or Edit permission');
  }
  const payload = createCommentSchema.parse(req.body ?? {});

  const created = await Comment.create({
    document: req.params.id,
    author: req.user.id,
    type: payload.type,
    quotedText: payload.quotedText,
    suggestedText: payload.type === 'suggestion' ? payload.suggestedText : '',
    body: payload.body,
  });
  await created.populate('author', 'name email');

  res.status(201).json(serializeComment(created));
});

router.patch('/:id/comments/:commentId', async (req, res) => {
  assertValidId(req.params.commentId, 'Comment not found');
  const { status } = updateCommentSchema.parse(req.body ?? {});
  const doc = await loadAccessibleDoc(req.params.id, req.user.id);

  const comment = await Comment.findOne({ _id: req.params.commentId, document: req.params.id });
  if (!comment) {
    throw new AppError(404, 'Comment not found');
  }

  if (status === 'accepted') {
    if (!canEdit(doc, req.user.id)) {
      throw new AppError(403, 'Only owners or editors can accept suggestions');
    }
    if (comment.type !== 'suggestion') {
      throw new AppError(400, 'Only suggestions can be accepted');
    }
    if (comment.status === 'accepted') {
      throw new AppError(400, 'Suggestion has already been accepted');
    }

    const replacementHtml = escapeHtml(comment.suggestedText).replace(/\r?\n/g, '<br />');
    let nextContent = doc.content || '';
    const escapedQuote = escapeHtml(comment.quotedText);

    if (escapedQuote && nextContent.includes(escapedQuote)) {
      nextContent = nextContent.replace(escapedQuote, replacementHtml);
    } else {
      nextContent = `${nextContent}<p>${replacementHtml}</p>`;
    }
    nextContent = sanitizeContent(nextContent);

    const nextUpdatedAt = new Date(Math.max(Date.now(), doc.updatedAt.getTime() + 1));
    const updatedDoc = await populateDoc(
      Document.findByIdAndUpdate(
        req.params.id,
        {
          $set: { content: nextContent, updatedAt: nextUpdatedAt },
          $push: {
            versions: {
              $each: [
                {
                  title: doc.title,
                  content: doc.content || '',
                  savedBy: req.user.id,
                  label: 'Before accepted suggestion',
                  createdAt: doc.updatedAt,
                },
              ],
              $slice: -15,
            },
          },
        },
        { returnDocument: 'after', runValidators: true, timestamps: false }
      )
    );

    comment.status = 'accepted';
    await comment.save();
    await comment.populate('author', 'name email');

    return res.json({
      comment: serializeComment(comment),
      doc: serializeFullDoc(updatedDoc, req.user.id),
    });
  }

  if (!canEdit(doc, req.user.id) && !(canComment(doc, req.user.id) && String(comment.author) === req.user.id)) {
    throw new AppError(403, 'Not authorized to update this comment');
  }

  comment.status = status;
  await comment.save();
  await comment.populate('author', 'name email');

  res.json({ comment: serializeComment(comment) });
});

router.delete('/:id/comments/:commentId', async (req, res) => {
  assertValidId(req.params.commentId, 'Comment not found');
  const doc = await loadAccessibleDoc(req.params.id, req.user.id, 'owner sharedWith');

  const comment = await Comment.findOne({ _id: req.params.commentId, document: req.params.id }).lean();
  if (!comment) {
    throw new AppError(404, 'Comment not found');
  }
  if (!isOwner(doc, req.user.id) && !(canComment(doc, req.user.id) && String(comment.author) === req.user.id)) {
    throw new AppError(403, 'Only the comment author or document owner can delete this comment');
  }

  await Comment.deleteOne({ _id: comment._id });
  res.status(204).end();
});

export default router;
