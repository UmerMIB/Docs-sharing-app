import { useEffect, useState } from 'react';
import { createComment, deleteComment, listComments, updateCommentStatus } from '../api.js';
import { useAuth } from '../auth.jsx';

function formatTime(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(iso)
  );
}

export default function CommentsSidebar({
  docId,
  isOwner,
  canEdit,
  canComment,
  getSelectionText,
  onDocApplied,
  onCountChange,
  onClose,
}) {
  const { user } = useAuth();
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('open');
  const [mode, setMode] = useState('comment');
  const [quotedText, setQuotedText] = useState('');
  const [suggestedText, setSuggestedText] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    listComments(docId)
      .then((data) => {
        if (!active) return;
        const list = data.comments || [];
        setComments(list);
        onCountChange?.(list.filter((c) => c.status === 'open').length);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load comments');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [docId]);

  function syncComments(next) {
    setComments(next);
    onCountChange?.(next.filter((c) => c.status === 'open').length);
  }

  function handleUseSelection() {
    const selected = getSelectionText?.() || '';
    if (!selected) {
      setError('Select text inside the document first, then click Use selection.');
      return;
    }
    setError('');
    setQuotedText(selected.slice(0, 500));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const created = await createComment(docId, {
        type: mode,
        quotedText: quotedText.trim(),
        suggestedText: mode === 'suggestion' ? suggestedText : '',
        body: body.trim(),
      });
      syncComments([...comments, created]);
      setQuotedText('');
      setSuggestedText('');
      setBody('');
    } catch (err) {
      setError(err.message || 'Failed to post');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatus(commentId, status) {
    setError('');
    setBusyId(commentId);
    try {
      const res = await updateCommentStatus(docId, commentId, status);
      syncComments(comments.map((c) => (c.id === commentId ? res.comment : c)));
      if (res.doc) {
        onDocApplied?.(res.doc);
      }
    } catch (err) {
      setError(err.message || 'Failed to update status');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(commentId) {
    setError('');
    setBusyId(commentId);
    try {
      await deleteComment(docId, commentId);
      syncComments(comments.filter((c) => c.id !== commentId));
    } catch (err) {
      setError(err.message || 'Failed to delete');
    } finally {
      setBusyId(null);
    }
  }

  const visible = comments.filter((c) => (filter === 'open' ? c.status === 'open' : c.status !== 'open'));

  return (
    <aside className="comments-sidebar" aria-label="Comments and suggestions">
      <div className="sidebar-header">
        <h2>Comments &amp; Suggestions</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          Close
        </button>
      </div>

      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="banner-dismiss" onClick={() => setError('')}>
            ×
          </button>
        </div>
      )}

      {canComment ? (
        <form className="comment-form" onSubmit={handleSubmit}>
          <div className="mode-tabs">
            <button
              type="button"
              className={`mode-tab ${mode === 'comment' ? 'is-active' : ''}`}
              onClick={() => setMode('comment')}
            >
              Comment
            </button>
            <button
              type="button"
              className={`mode-tab ${mode === 'suggestion' ? 'is-active' : ''}`}
              onClick={() => setMode('suggestion')}
            >
              Suggest edit
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleUseSelection}>
              Use selection
            </button>
          </div>

          {(mode === 'suggestion' || quotedText) && (
            <input
              type="text"
              value={quotedText}
              onChange={(e) => setQuotedText(e.target.value)}
              placeholder="Target text in doc (optional)"
              maxLength={500}
              aria-label="Quoted text"
            />
          )}

          {mode === 'suggestion' && (
            <textarea
              rows={2}
              value={suggestedText}
              onChange={(e) => setSuggestedText(e.target.value)}
              placeholder="Suggested replacement or addition…"
              maxLength={1000}
              required
            />
          )}

          <textarea
            rows={2}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={mode === 'suggestion' ? 'Reason for suggestion (optional)…' : 'Add a comment…'}
            maxLength={1000}
            required={mode === 'comment'}
          />

          <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
            {submitting ? 'Posting…' : mode === 'suggestion' ? 'Post suggestion' : 'Post comment'}
          </button>
        </form>
      ) : (
        <p className="share-empty">
          View-only access. Ask the owner for Comment or Edit access to post comments or suggestions.
        </p>
      )}

      <div className="filter-tabs">
        <button
          type="button"
          className={`mode-tab ${filter === 'open' ? 'is-active' : ''}`}
          onClick={() => setFilter('open')}
        >
          Open ({comments.filter((c) => c.status === 'open').length})
        </button>
        <button
          type="button"
          className={`mode-tab ${filter === 'closed' ? 'is-active' : ''}`}
          onClick={() => setFilter('closed')}
        >
          Resolved ({comments.filter((c) => c.status !== 'open').length})
        </button>
      </div>

      {loading ? (
        <p className="share-empty">Loading…</p>
      ) : visible.length === 0 ? (
        <p className="share-empty">
          {filter === 'open' ? 'No open comments or suggestions.' : 'No resolved items yet.'}
        </p>
      ) : (
        <ul className="comment-list">
          {visible.map((c) => {
            const canDelete = isOwner || (canComment && c.author?.id === user?.id);
            const canResolve = canEdit || (canComment && c.author?.id === user?.id);
            return (
              <li key={c.id} className={`comment-card comment-${c.type}`}>
                <div className="comment-meta">
                  <strong>{c.author?.name || c.author?.email}</strong>
                  <span>{formatTime(c.createdAt)}</span>
                </div>
                <div className="comment-badges">
                  <span className={`badge ${c.type === 'suggestion' ? 'badge-viewer' : 'badge-shared'}`}>
                    {c.type === 'suggestion' ? 'Suggestion' : 'Comment'}
                  </span>
                  {c.status !== 'open' && (
                    <span className="badge badge-owner">{c.status}</span>
                  )}
                </div>
                {c.quotedText && <blockquote className="comment-quote">“{c.quotedText}”</blockquote>}
                {c.type === 'suggestion' && (
                  <p className="comment-suggestion-text">→ {c.suggestedText}</p>
                )}
                {c.body && <p className="comment-body">{c.body}</p>}
                <div className="comment-actions">
                  {c.status === 'open' && c.type === 'suggestion' && canEdit && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyId === c.id}
                      onClick={() => handleStatus(c.id, 'accepted')}
                    >
                      Accept
                    </button>
                  )}
                  {c.status === 'open' && canResolve && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busyId === c.id}
                      onClick={() => handleStatus(c.id, 'resolved')}
                    >
                      Resolve
                    </button>
                  )}
                  {c.status === 'resolved' && canResolve && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busyId === c.id}
                      onClick={() => handleStatus(c.id, 'open')}
                    >
                      Reopen
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      disabled={busyId === c.id}
                      onClick={() => handleDelete(c.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
