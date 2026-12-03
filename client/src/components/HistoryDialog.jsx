import { useEffect, useState } from 'react';
import { createVersion, listVersions, restoreVersion } from '../api.js';

function formatTimestamp(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function stripHtml(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export default function HistoryDialog({ docId, canEdit, onBeforeAction, onRestored, onClose }) {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    listVersions(docId)
      .then((data) => {
        if (active) setVersions(data.versions || []);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load version history');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [docId]);

  async function handleSaveCheckpoint(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onBeforeAction?.();
      const data = await createVersion(docId, label.trim());
      setVersions(data.versions || []);
      setLabel('');
    } catch (err) {
      setError(err.message || 'Failed to save checkpoint');
    } finally {
      setSaving(false);
    }
  }

  async function handleRestore(versionId) {
    setError('');
    setRestoringId(versionId);
    try {
      const updatedDoc = await restoreVersion(docId, versionId);
      onRestored(updatedDoc);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to restore version');
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card modal-card-wide" role="dialog" aria-modal="true" aria-labelledby="history-title">
        <div className="modal-header">
          <h2 id="history-title">Version history</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
          </div>
        )}

        {canEdit && (
          <form className="share-form" onSubmit={handleSaveCheckpoint}>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Checkpoint label (optional, e.g. Draft v1)"
              maxLength={100}
              disabled={saving}
            />
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save checkpoint'}
            </button>
          </form>
        )}

        {loading ? (
          <p className="share-empty">Loading versions…</p>
        ) : versions.length === 0 ? (
          <p className="share-empty">
            No version snapshots yet. Edits capture periodic snapshots automatically, or save a checkpoint above.
          </p>
        ) : (
          <ul className="version-list">
            {versions.map((v) => {
              const snippet = stripHtml(v.content);
              return (
                <li key={v.id} className="version-item">
                  <div className="version-info">
                    <div className="version-top">
                      <span className="version-title">{v.title}</span>
                      {v.label && <span className="badge badge-shared">{v.label}</span>}
                    </div>
                    <div className="version-meta">
                      {formatTimestamp(v.createdAt)}
                      {v.savedBy?.name ? ` · ${v.savedBy.name}` : ''}
                    </div>
                    <p className="version-preview">{snippet ? snippet.slice(0, 140) : '(Empty document)'}</p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleRestore(v.id)}
                      disabled={restoringId === v.id}
                    >
                      {restoringId === v.id ? 'Restoring…' : 'Restore'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
