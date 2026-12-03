import mongoose from 'mongoose';

const shareEntrySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['editor', 'commenter', 'viewer'],
      default: 'editor',
      required: true,
    },
  },
  { _id: false }
);

const versionEntrySchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200,
  },
  content: {
    type: String,
    default: '',
  },
  savedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  label: {
    type: String,
    default: '',
    trim: true,
    maxlength: 100,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

const documentSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      default: 'Untitled document',
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    content: {
      type: String,
      default: '',
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sharedWith: {
      type: [shareEntrySchema],
      default: [],
    },
    versions: {
      type: [versionEntrySchema],
      default: [],
    },
  },
  { timestamps: true }
);

documentSchema.index({ 'sharedWith.user': 1 });

function toIdString(value) {
  if (!value) return '';
  return String(value._id ?? value);
}

const SHARE_ROLES = new Set(['editor', 'commenter', 'viewer']);

/**
 * Resolves the user's effective role on a document: 'owner' | 'editor' | 'commenter' | 'viewer' | null.
 */
export function getRole(doc, userId) {
  if (!doc || !userId) return null;
  const targetId = String(userId);
  if (toIdString(doc.owner) === targetId) return 'owner';
  if (!Array.isArray(doc.sharedWith)) return null;
  const match = doc.sharedWith.find((entry) => toIdString(entry?.user ?? entry) === targetId);
  if (!match) return null;
  return SHARE_ROLES.has(match.role) ? match.role : 'editor';
}

export function isOwner(doc, userId) {
  return getRole(doc, userId) === 'owner';
}

export function canAccess(doc, userId) {
  return getRole(doc, userId) !== null;
}

export function canEdit(doc, userId) {
  const role = getRole(doc, userId);
  return role === 'owner' || role === 'editor';
}

export function canComment(doc, userId) {
  const role = getRole(doc, userId);
  return role === 'owner' || role === 'editor' || role === 'commenter';
}

export const Document = mongoose.model('Document', documentSchema);
export default Document;
