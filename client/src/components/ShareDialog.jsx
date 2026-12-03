import { useEffect, useState } from 'react';
import { shareDoc, unshareDoc } from '../api.js';

const ROLE_LABELS = {
  editor: 'can edit',
  commenter: 'can comment',
  viewer: 'view only',
};

const ROLE_TITLES = {
  editor: 'Editor',
  commenter: 'Commenter',
  viewer: 'Viewer',
};

export default function ShareDialog({ doc, onUpdated, onClose }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [sharing, setSharing] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [removingId, setRemovingId] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handleShare(e) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setError('Please enter an email address.');
      return;
    }

    setError('');
    setSuccess('');
    setSharing(true);
    try {
      const updated = await shareDoc(doc.id, trimmed, role);
      onUpdated(updated);
      setEmail('');
      setSuccess(`Shared with ${trimmed} (${ROLE_LABELS[role] || 'can edit'}).`);
    } catch (err) {
      setError(err.message || 'Failed to share document');
    } finally {
      setSharing(false);
    }
  }

  async function handleRoleChange(user, nextRole) {
    setError('');
    setSuccess('');
    setUpdatingId(user.id);
    try {
      const updated = await shareDoc(doc.id, user.email, nextRole);
      onUpdated(updated);
      setSuccess(`Updated ${user.name || user.email} to ${ROLE_TITLES[nextRole] || 'Editor'}.`);
    } catch (err) {
      setError(err.message || 'Failed to update role');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleRemove(user) {
    setError('');
    setSuccess('');
    setRemovingId(user.id);
    try {
      const updated = await unshareDoc(doc.id, user.id);
      onUpdated(updated);
      setSuccess(`Removed ${user.name || user.email}.`);
    } catch (err) {
      setError(err.message || 'Failed to remove collaborator');
    } finally {
      setRemovingId(null);
    }
  }

  const sharedWith = doc?.sharedWith || [];

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
      >
        <div className="modal-header">
          <h2 id="share-dialog-title">Share &ldquo;{doc.title}&rdquo;</h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close dialog"
          >
            Close
          </button>
        </div>

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="banner-dismiss"
              onClick={() => setError('')}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {success && (
          <div className="success-banner" role="status">
            <span>{success}</span>
          </div>
        )}

        <form className="share-form" onSubmit={handleShare}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Colleague email (e.g. carol@ajaia.test)"
            aria-label="Email address"
            autoFocus
            disabled={sharing}
            required
          />
          <select
            className="share-role-select"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            aria-label="Permission level"
            disabled={sharing}
          >
            <option value="editor">Can edit</option>
            <option value="commenter">Can comment</option>
            <option value="viewer">Can view</option>
          </select>
          <button type="submit" className="btn btn-primary" disabled={sharing}>
            {sharing ? 'Sharing…' : 'Share'}
          </button>
        </form>

        <div className="share-section">
          <h3>People with access</h3>
          {sharedWith.length === 0 ? (
            <p className="share-empty">Not shared with anyone yet.</p>
          ) : (
            <ul className="share-list">
              {sharedWith.map((user) => (
                <li key={user.id} className="share-item">
                  <div className="share-user">
                    <span className="share-user-name">{user.name}</span>
                    <span className="share-user-email">{user.email}</span>
                  </div>
                  <div className="share-item-actions">
                    <select
                      className="share-role-select share-role-select-sm"
                      value={['editor', 'commenter', 'viewer'].includes(user.role) ? user.role : 'editor'}
                      onChange={(e) => handleRoleChange(user, e.target.value)}
                      aria-label={`Role for ${user.name || user.email}`}
                      disabled={updatingId === user.id || removingId === user.id}
                    >
                      <option value="editor">Editor</option>
                      <option value="commenter">Commenter</option>
                      <option value="viewer">Viewer</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-ghost-danger btn-sm"
                      onClick={() => handleRemove(user)}
                      disabled={removingId === user.id || updatingId === user.id}
                    >
                      {removingId === user.id ? 'Removing…' : 'Remove'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
