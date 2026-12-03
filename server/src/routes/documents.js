import { Router } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import { Document, canAccess, isOwner } from '../models/Document.js';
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
});

const shareSchema = z.object({
  email: z.string().trim().email(),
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

function assertValidId(id, message = 'Document not found') {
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

function populateDoc(query) {
  return query.populate('owner', 'name email').populate('sharedWith', 'name email').lean();
}

async function createAndSerializeDoc(fields, userId) {
  const doc = await Document.create({ ...fields, owner: userId });
  await doc.populate([
    { path: 'owner', select: 'name email' },
    { path: 'sharedWith', select: 'name email' },
  ]);
  return serializeFullDoc(doc, userId);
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
  const { title, content } = updateDocSchema.parse(req.body ?? {});

  const existing = await Document.findById(req.params.id).select('owner sharedWith').lean();
  if (!existing || !canAccess(existing, req.user.id)) {
    throw new AppError(404, 'Document not found');
  }

  const updates = {};
  if (title !== undefined) updates.title = title;
  if (content !== undefined) updates.content = sanitizeContent(content);

  const updated = await populateDoc(
    Object.keys(updates).length > 0
      ? Document.findByIdAndUpdate(
          req.params.id,
          { $set: updates },
          { returnDocument: 'after', runValidators: true }
        )
      : Document.findById(req.params.id)
  );

  if (!updated) {
    throw new AppError(404, 'Document not found');
  }

  res.json(serializeFullDoc(updated, req.user.id));
});

router.delete('/:id', async (req, res) => {
  const doc = await loadOwnedDoc(req.params.id, req.user.id, 'delete');
  await Document.deleteOne({ _id: doc._id });
  res.status(204).end();
});

router.post('/:id/share', async (req, res) => {
  assertValidId(req.params.id);
  const { email } = shareSchema.parse(req.body ?? {});

  await loadOwnedDoc(req.params.id, req.user.id, 'share');

  const target = await User.findOne({ email: email.toLowerCase() }).select('_id').lean();
  if (!target) {
    throw new AppError(404, 'User not found');
  }
  if (target._id.equals(req.user.id)) {
    throw new AppError(400, 'Cannot share a document with yourself');
  }

  const updated = await populateDoc(
    Document.findByIdAndUpdate(
      req.params.id,
      { $addToSet: { sharedWith: target._id } },
      { returnDocument: 'after' }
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

  await loadOwnedDoc(req.params.id, req.user.id, 'unshare');

  const updated = await populateDoc(
    Document.findByIdAndUpdate(
      req.params.id,
      { $pull: { sharedWith: req.params.userId } },
      { returnDocument: 'after' }
    )
  );
  if (!updated) {
    throw new AppError(404, 'Document not found');
  }

  res.json(serializeFullDoc(updated, req.user.id));
});

export default router;
