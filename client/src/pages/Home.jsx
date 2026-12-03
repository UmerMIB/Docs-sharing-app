import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { createDoc, deleteDoc, listDocs } from '../api.js';
import { useAuth } from '../auth.jsx';
import ImportButton from '../components/ImportButton.jsx';

function formatDate(iso) {
  if (!iso) return '';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function DocSection({ title, emptyText, docs, renderMeta, renderExtraActions }) {
  return (
    <section className="doc-section">
      <h2>{title}</h2>
      {docs.length === 0 ? (
        <p className="empty-state">{emptyText}</p>
      ) : (
        <ul className="doc-list">
          {docs.map((doc) => (
            <li key={doc.id} className="doc-card">
              <Link to={`/docs/${doc.id}`} className="doc-card-link">
                <span className="doc-title">{doc.title}</span>
                <span className="doc-meta">{renderMeta(doc)}</span>
              </Link>
              <div className="doc-card-actions">
                <Link to={`/docs/${doc.id}`} className="btn btn-secondary btn-sm">
                  Open
                </Link>
                {renderExtraActions?.(doc)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [owned, setOwned] = useState([]);
  const [shared, setShared] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    listDocs()
      .then((data) => {
        if (!active) return;
        setOwned(data.owned || []);
        setShared(data.shared || []);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load documents');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate() {
    setError('');
    setCreating(true);
    try {
      const doc = await createDoc();
      navigate(`/docs/${doc.id}`);
    } catch (err) {
      setError(err.message || 'Failed to create document');
      setCreating(false);
    }
  }

  async function handleDelete(id) {
    setError('');
    setDeletingId(id);
    try {
      await deleteDoc(id);
      setOwned((prev) => prev.filter((doc) => doc.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err.message || 'Failed to delete document');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="page-shell">
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand-mark" aria-hidden="true">A</span>
          <span className="brand-title">Ajaia Docs</span>
        </div>
        <div className="topbar-right">
          <span className="user-pill">
            {user?.name} <span className="user-email">({user?.email})</span>
          </span>
          <button type="button" className="btn btn-ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <main className="home-main">
        <div className="home-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCreate}
            disabled={creating}
          >
            {creating ? 'Creating…' : '+ New document'}
          </button>
          <div className="home-actions-slot">
            <ImportButton onError={setError} disabled={creating} />
          </div>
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

        {loading ? (
          <div className="loading-state">Loading documents…</div>
        ) : (
          <>
            <DocSection
              title="My documents"
              emptyText="You don’t have any documents yet. Create a new document to get started."
              docs={owned}
              renderMeta={(doc) => (
                <>
                  Updated {formatDate(doc.updatedAt)}
                  {doc.sharedWithCount > 0 && (
                    <span className="badge badge-shared">Shared ({doc.sharedWithCount})</span>
                  )}
                </>
              )}
              renderExtraActions={(doc) =>
                confirmDeleteId === doc.id ? (
                  <div className="inline-confirm">
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDelete(doc.id)}
                      disabled={deletingId === doc.id}
                    >
                      {deletingId === doc.id ? 'Deleting…' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmDeleteId(null)}
                      disabled={deletingId === doc.id}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost-danger btn-sm"
                    onClick={() => setConfirmDeleteId(doc.id)}
                  >
                    Delete
                  </button>
                )
              }
            />

            <DocSection
              title="Shared with me"
              emptyText="No documents have been shared with you yet."
              docs={shared}
              renderMeta={(doc) => (
                <>
                  Owner: {doc.owner?.name || doc.owner?.email}
                  {doc.owner?.name && doc.owner?.email ? ` (${doc.owner.email})` : ''} · Updated{' '}
                  {formatDate(doc.updatedAt)}
                  <span
                    className={`badge ${
                      doc.role === 'viewer'
                        ? 'badge-viewer'
                        : doc.role === 'commenter'
                        ? 'badge-commenter'
                        : 'badge-shared'
                    }`}
                  >
                    {doc.role === 'viewer'
                      ? 'View only'
                      : doc.role === 'commenter'
                      ? 'Can comment'
                      : 'Can edit'}
                  </span>
                </>
              )}
            />
          </>
        )}
      </main>
    </div>
  );
}
