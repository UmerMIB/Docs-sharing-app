import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import { Document, canAccess, canComment, canEdit, getRole, isOwner } from '../models/Document.js';
import { Comment } from '../models/Comment.js';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { sanitizeContent } from '../lib/sanitize.js';
import { importFile } from '../lib/importFile.js';

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

const createDocSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});

const updateDocSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().max(500_000).optional(),
  expectedUpdatedAt: z.string().min(1).optional(),
});

const VALID_SHARE_ROLES = new Set(['editor', 'commenter', 'viewer']);

const shareSchema = z.object({
  email: z.string().trim().email(),
  role: z.enum(['editor', 'commenter', 'viewer']).default('editor'),
});

function normalizeRole(role) {
  return VALID_SHARE_ROLES.has(role) ? role : 'editor';
}

export function serializeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
  };
}

function serializeCollaborator(entry) {
  const user = entry.user ?? entry;
  return {
    ...serializeUser(user),
    role: normalizeRole(entry.role),
  };
}

export function serializeFullDoc(doc, userId) {
  const role = getRole(doc, userId);
  return {
    id: String(doc._id),
    title: doc.title,
    content: doc.content,
    owner: serializeUser(doc.owner),
    sharedWith: (doc.sharedWith || []).map(serializeCollaborator),
    role,
    isOwner: role === 'owner',
    canEdit: role === 'owner' || role === 'editor',
    canComment: canComment(doc, userId),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeOwnedListItem(doc) {
  return {
    id: String(doc._id),
    title: doc.title,
    owner: serializeUser(doc.owner),
    sharedWithCount: (doc.sharedWith || []).length,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeSharedListItem(doc, userId) {
  return {
    id: String(doc._id),
    title: doc.title,
    owner: serializeUser(doc.owner),
    role: getRole(doc, userId),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function assertValidId(id, message = 'Document not found') {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(404, message);
  }
}

async function loadOwnedDoc(docId, userId, action) {
  assertValidId(docId);
  const doc = await Document.findById(docId).select('owner sharedWith').lean();
  if (!doc || !canAccess(doc, userId)) {
    throw new AppError(404, 'Document not found');
  }
  if (!isOwner(doc, userId)) {
    throw new AppError(403, `Only the owner can ${action} this document`);
  }
  return doc;
}

export function populateDoc(query) {
  return query
    .select('-versions')
    .populate('owner', 'name email')
    .populate('sharedWith.user', 'name email')
    .lean();
}

async function createAndSerializeDoc(fields, userId) {
  const doc = await Document.create({ ...fields, owner: userId });
  await doc.populate([
    { path: 'owner', select: 'name email' },
    { path: 'sharedWith.user', select: 'name email' },
  ]);
  return serializeFullDoc(doc, userId);
}

router.get('/', async (req, res) => {
  const userId = req.user.id;
  const [owned, shared] = await Promise.all([
    Document.find({ owner: userId })
      .select('-content -versions')
      .sort({ updatedAt: -1 })
      .populate('owner', 'name email')
      .lean(),
    Document.find({ 'sharedWith.user': userId })
      .select('-content -versions')
      .sort({ updatedAt: -1 })
      .populate('owner', 'name email')
      .lean(),
  ]);

  res.json({
    owned: owned.map(serializeOwnedListItem),
    shared: shared.map((doc) => serializeSharedListItem(doc, userId)),
  });
});

router.post('/', async (req, res) => {
  const { title } = createDocSchema.parse(req.body ?? {});
  const created = await createAndSerializeDoc(
    { title: title ?? 'Untitled document' },
    req.user.id
  );
  res.status(201).json(created);
});

router.post('/import', upload.single('file'), async (req, res) => {
  if (!req.file) {
    throw new AppError(400, 'File is required');
  }

  const { title, content } = await importFile(req.file);
  const created = await createAndSerializeDoc({ title, content }, req.user.id);
  res.status(201).json(created);
});

router.get('/:id', async (req, res) => {
  assertValidId(req.params.id);

  const doc = await populateDoc(Document.findById(req.params.id));
  if (!doc || !canAccess(doc, req.user.id)) {
    throw new AppError(404, 'Document not found');
  }

  res.json(serializeFullDoc(doc, req.user.id));
});

router.patch('/:id', async (req, res) => {
  assertValidId(req.params.id);
  const { title, content, expectedUpdatedAt } = updateDocSchema.parse(req.body ?? {});

  let expectedDate;
  if (expectedUpdatedAt !== undefined) {
    const ms = Date.parse(expectedUpdatedAt);
    if (Number.isNaN(ms)) {
      throw new AppError(400, 'Invalid expectedUpdatedAt timestamp');
    }
    expectedDate = new Date(ms);
  }

  const existing = await Document.findById(req.params.id)
    .select('owner sharedWith updatedAt title content versions')
    .lean();
  if (!existing || !canAccess(existing, req.user.id)) {
    throw new AppError(404, 'Document not found');
  }
  if (!canEdit(existing, req.user.id)) {
    throw new AppError(403, 'View-only access: cannot edit this document');
  }

  const updates = {};
  if (title !== undefined) updates.title = title;
  if (content !== undefined) updates.content = sanitizeContent(content);

  if (Object.keys(updates).length === 0) {
    const unchanged = await populateDoc(Document.findById(req.params.id));
    if (!unchanged) {
      throw new AppError(404, 'Document not found');
    }
    return res.json(serializeFullDoc(unchanged, req.user.id));
  }

  if (expectedDate && existing.updatedAt.getTime() !== expectedDate.getTime()) {
    throw new AppError(409, 'Document was updated by another collaborator', {
      latestUpdatedAt: existing.updatedAt,
    });
  }

  const changed =
    (updates.title !== undefined && updates.title !== existing.title) ||
    (updates.content !== undefined && updates.content !== (existing.content || ''));

  const lastVersionAt = existing.versions?.length
    ? new Date(existing.versions.at(-1).createdAt).getTime()
    : 0;
  const shouldSnapshot =
    changed && (existing.content || existing.versions?.length === 0) && Date.now() - lastVersionAt >= 30_000;

  updates.updatedAt = new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1));
  const filter = expectedDate
    ? { _id: req.params.id, updatedAt: expectedDate }
    : { _id: req.params.id };

  const updateOps = { $set: updates };
  if (shouldSnapshot) {
    updateOps.$push = {
      versions: {
        $each: [
          {
            title: existing.title,
            content: existing.content || '',
            savedBy: req.user.id,
            label: 'Auto-saved snapshot',
            createdAt: existing.updatedAt,
          },
        ],
        $slice: -15,
      },
    };
  }

  const updated = await populateDoc(
    Document.findOneAndUpdate(filter, updateOps, {
      returnDocument: 'after',
      runValidators: true,
      timestamps: false,
    })
  );

  if (!updated) {
    const stillExists = await Document.findById(req.params.id).select('updatedAt').lean();
    if (stillExists && expectedDate) {
      throw new AppError(409, 'Document was updated by another collaborator', {
        latestUpdatedAt: stillExists.updatedAt,
      });
    }
    throw new AppError(404, 'Document not found');
  }

  res.json(serializeFullDoc(updated, req.user.id));
});

router.delete('/:id', async (req, res) => {
  const doc = await loadOwnedDoc(req.params.id, req.user.id, 'delete');
  await Promise.all([
    Document.deleteOne({ _id: doc._id }),
    Comment.deleteMany({ document: doc._id }),
  ]);
  res.status(204).end();
});

router.post('/:id/share', async (req, res) => {
  assertValidId(req.params.id);
  const { email, role } = shareSchema.parse(req.body ?? {});

  const existing = await loadOwnedDoc(req.params.id, req.user.id, 'share');

  const target = await User.findOne({ email: email.toLowerCase() }).select('_id').lean();
  if (!target) {
    throw new AppError(404, 'User not found');
  }
  if (target._id.equals(req.user.id)) {
    throw new AppError(400, 'Cannot share a document with yourself');
  }

  const normalized = (existing.sharedWith || []).map((entry) => ({
    user: entry.user ?? entry,
    role: normalizeRole(entry.role),
  }));
  const idx = normalized.findIndex((entry) => String(entry.user) === String(target._id));
  if (idx >= 0) {
    normalized[idx].role = role;
  } else {
    normalized.push({ user: target._id, role });
  }

  const updated = await populateDoc(
    Document.findByIdAndUpdate(
      req.params.id,
      { $set: { sharedWith: normalized } },
      { returnDocument: 'after', runValidators: true }
    )
  );
  if (!updated) {
    throw new AppError(404, 'Document not found');
  }

  res.json(serializeFullDoc(updated, req.user.id));
});

router.delete('/:id/share/:userId', async (req, res) => {
  assertValidId(req.params.id);
  assertValidId(req.params.userId, 'User not found');

  const existing = await loadOwnedDoc(req.params.id, req.user.id, 'unshare');
  const filtered = (existing.sharedWith || [])
    .map((entry) => ({
      user: entry.user ?? entry,
      role: normalizeRole(entry.role),
    }))
    .filter((entry) => String(entry.user) !== String(req.params.userId));

  const updated = await populateDoc(
    Document.findByIdAndUpdate(
      req.params.id,
      { $set: { sharedWith: filtered } },
      { returnDocument: 'after', runValidators: true }
    )
  );
  if (!updated) {
    throw new AppError(404, 'Document not found');
  }

  res.json(serializeFullDoc(updated, req.user.id));
});

export default router;
