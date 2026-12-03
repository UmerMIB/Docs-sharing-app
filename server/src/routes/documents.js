import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Document, canAccess, isOwner } from '../models/Document.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { sanitizeContent } from '../lib/sanitize.js';

const router = Router();
router.use(requireAuth);

const createDocSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
});

const updateDocSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content: z.string().max(500_000).optional(),
});

function serializeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
  };
}

function serializeFullDoc(doc, userId) {
  return {
    id: String(doc._id),
    title: doc.title,
    content: doc.content,
    owner: serializeUser(doc.owner),
    sharedWith: (doc.sharedWith || []).map(serializeUser),
    isOwner: isOwner(doc, userId),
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

function serializeSharedListItem(doc) {
  return {
    id: String(doc._id),
    title: doc.title,
    owner: serializeUser(doc.owner),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function assertValidId(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(404, 'Document not found');
  }
}

router.get('/', async (req, res) => {
  const userId = req.user.id;
  const [owned, shared] = await Promise.all([
    Document.find({ owner: userId })
      .select('-content')
      .sort({ updatedAt: -1 })
      .populate('owner', 'name email')
      .lean(),
    Document.find({ sharedWith: userId })
      .select('-content')
      .sort({ updatedAt: -1 })
      .populate('owner', 'name email')
      .lean(),
  ]);

  res.json({
    owned: owned.map(serializeOwnedListItem),
    shared: shared.map(serializeSharedListItem),
  });
});

router.post('/', async (req, res) => {
  const { title } = createDocSchema.parse(req.body ?? {});
  const doc = await Document.create({
    title: title ?? 'Untitled document',
    owner: req.user.id,
  });

  await doc.populate([
    { path: 'owner', select: 'name email' },
    { path: 'sharedWith', select: 'name email' },
  ]);

  res.status(201).json(serializeFullDoc(doc, req.user.id));
});

router.get('/:id', async (req, res) => {
  assertValidId(req.params.id);

  const doc = await Document.findById(req.params.id)
    .populate('owner', 'name email')
    .populate('sharedWith', 'name email')
    .lean();

  if (!doc || !canAccess(doc, req.user.id)) {
    throw new AppError(404, 'Document not found');
  }

  res.json(serializeFullDoc(doc, req.user.id));
});

router.patch('/:id', async (req, res) => {
  assertValidId(req.params.id);
  const { title, content } = updateDocSchema.parse(req.body ?? {});

  const existing = await Document.findById(req.params.id).select('owner sharedWith').lean();
  if (!existing || !canAccess(existing, req.user.id)) {
    throw new AppError(404, 'Document not found');
  }

  const updates = {};
  if (title !== undefined) {
    updates.title = title;
  }
  if (content !== undefined) {
    updates.content = sanitizeContent(content);
  }

  const updated =
    Object.keys(updates).length > 0
      ? await Document.findByIdAndUpdate(
          req.params.id,
          { $set: updates },
          { returnDocument: 'after', runValidators: true }
        )
          .populate('owner', 'name email')
          .populate('sharedWith', 'name email')
          .lean()
      : await Document.findById(req.params.id)
          .populate('owner', 'name email')
          .populate('sharedWith', 'name email')
          .lean();

  if (!updated) {
    throw new AppError(404, 'Document not found');
  }

  res.json(serializeFullDoc(updated, req.user.id));
});

router.delete('/:id', async (req, res) => {
  assertValidId(req.params.id);

  const doc = await Document.findById(req.params.id).select('owner sharedWith').lean();
  if (!doc || !canAccess(doc, req.user.id)) {
    throw new AppError(404, 'Document not found');
  }
  if (!isOwner(doc, req.user.id)) {
    throw new AppError(403, 'Only the owner can delete this document');
  }

  await Document.deleteOne({ _id: doc._id });
  res.status(204).end();
});

export default router;
