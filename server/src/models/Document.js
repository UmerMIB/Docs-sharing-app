import mongoose from 'mongoose';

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
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
      index: true,
    },
  },
  { timestamps: true }
);

function toIdString(value) {
  if (!value) return '';
  return String(value._id ?? value);
}

/**
 * Checks whether userId is the document owner (handles populated or raw ObjectIds).
 */
export function isOwner(doc, userId) {
  if (!doc || !userId) return false;
  return toIdString(doc.owner) === String(userId);
}

/**
 * Checks whether userId is the owner or listed in sharedWith.
 */
export function canAccess(doc, userId) {
  if (!doc || !userId) return false;
  if (isOwner(doc, userId)) return true;
  if (!Array.isArray(doc.sharedWith)) return false;
  const targetId = String(userId);
  return doc.sharedWith.some((entry) => toIdString(entry) === targetId);
}

export const Document = mongoose.model('Document', documentSchema);
export default Document;
