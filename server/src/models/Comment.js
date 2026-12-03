import mongoose from 'mongoose';

const commentSchema = new mongoose.Schema(
  {
    document: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      enum: ['comment', 'suggestion'],
      default: 'comment',
      required: true,
    },
    quotedText: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    suggestedText: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    body: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ['open', 'resolved', 'accepted'],
      default: 'open',
      required: true,
    },
  },
  { timestamps: true }
);

commentSchema.index({ document: 1, createdAt: 1 });

export const Comment = mongoose.model('Comment', commentSchema);
export default Comment;
