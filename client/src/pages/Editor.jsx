import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { exportDocMarkdown, getDoc, listComments, updateDoc } from '../api.js';
import CommentsSidebar from '../components/CommentsSidebar.jsx';
import HistoryDialog from '../components/HistoryDialog.jsx';
import ShareDialog from '../components/ShareDialog.jsx';
import Toolbar from '../components/Toolbar.jsx';

export default function Editor() {
  const { id } = useParams();
  const [doc, setDoc] = useState(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveStatus, setSaveStatus] = useState('idle');
  const [saveError, setSaveError] = useState('');
  const [hasConflict, setHasConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [openCommentsCount, setOpenCommentsCount] = useState(0);

  const canEdit = doc ? doc.canEdit !== false : false;
  const canComment = doc ? doc.canComment !== false : false;

  const mountedRef = useRef(true);
  const docIdRef = useRef(id);
  const loadedRef = useRef(false);
  const canEditRef = useRef(false);
  const syncedDocIdRef = useRef(null);
  const updatedAtRef = useRef(null);
  const savingRef = useRef(false);
  const queuedSaveRef = useRef(false);
  const conflictRef = useRef(false);
  const timerRef = useRef(null);
  const draftRef = useRef({ title: '', content: '' });
  const savedRef = useRef({ title: '', content: '' });

  canEditRef.current = canEdit;

  async function performSave(targetId = docIdRef.current, { force = false } = {}) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    if (!loadedRef.current || !canEditRef.current) return;
    if (conflictRef.current && !force) return;
    if (savingRef.current) {
      queuedSaveRef.current = true;
      return;
    }

    const nextTitle = draftRef.current.title.trim() || 'Untitled document';
    const nextContent = draftRef.current.content;
    if (!force && nextTitle === savedRef.current.title && nextContent === savedRef.current.content) {
      return;
    }

    savingRef.current = true;
    setSaveStatus('saving');
    setSaveError('');
    try {
      const payload = { title: nextTitle, content: nextContent };
      if (!force && updatedAtRef.current) {
        payload.expectedUpdatedAt = updatedAtRef.current;
      }
      const updated = await updateDoc(targetId, payload);
      if (!mountedRef.current || docIdRef.current !== targetId) return;
      updatedAtRef.current = updated.updatedAt;
      savedRef.current = { title: nextTitle, content: nextContent };
      conflictRef.current = false;
      setHasConflict(false);
      setDoc(updated);
      const currentTitle = draftRef.current.title.trim() || 'Untitled document';
      if (currentTitle === nextTitle && draftRef.current.content === nextContent) {
        setSaveStatus('saved');
      }
    } catch (err) {
      if (!mountedRef.current || docIdRef.current !== targetId) return;
      if (err.status === 409) {
        conflictRef.current = true;
        queuedSaveRef.current = false;
        setHasConflict(true);
        setSaveStatus('conflict');
      } else {
        setSaveStatus('error');
        setSaveError(err.message || 'Save failed');
      }
    } finally {
      savingRef.current = false;
      if (
        queuedSaveRef.current &&
        mountedRef.current &&
        docIdRef.current === targetId &&
        !conflictRef.current
      ) {
        queuedSaveRef.current = false;
        performSave(targetId);
      }
    }
  }

  function scheduleSave() {
    if (!canEditRef.current || conflictRef.current) return;
    clearTimeout(timerRef.current);
    const targetId = docIdRef.current;
    timerRef.current = setTimeout(() => performSave(targetId), 800);
  }

  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } })],
    content: '',
    onUpdate: ({ editor: ed }) => {
      if (!loadedRef.current || !canEditRef.current) return;
      draftRef.current.content = ed.getHTML();
      scheduleSave();
    },
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    docIdRef.current = id;
    loadedRef.current = false;
    syncedDocIdRef.current = null;
    updatedAtRef.current = null;
    savingRef.current = false;
    queuedSaveRef.current = false;
    conflictRef.current = false;
    clearTimeout(timerRef.current);
    setLoading(true);
    setLoadError('');
    setDoc(null);
    setHasConflict(false);
    setShareOpen(false);
    setHistoryOpen(false);
    setCommentsOpen(false);
    setOpenCommentsCount(0);
    setSaveStatus('idle');
    setSaveError('');

    Promise.all([getDoc(id), listComments(id).catch(() => ({ comments: [] }))])
      .then(([data, commentsData]) => {
        if (!active) return;
        const initialTitle = data.title || 'Untitled document';
        updatedAtRef.current = data.updatedAt;
        draftRef.current = { title: initialTitle, content: data.content || '' };
        savedRef.current = { title: initialTitle, content: data.content || '' };
        setTitle(initialTitle);
        setDoc(data);
        setOpenCommentsCount((commentsData.comments || []).filter((c) => c.status === 'open').length);
        setSaveStatus('saved');
      })
      .catch((err) => {
        if (active) setLoadError(err.message || 'Document not found');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      clearTimeout(timerRef.current);
    };
  }, [id]);

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(canEdit);
  }, [editor, canEdit]);

  useEffect(() => {
    if (!editor || !doc || syncedDocIdRef.current === doc.id) return;
    syncedDocIdRef.current = doc.id;
    loadedRef.current = false;
    editor.setEditable(doc.canEdit !== false);
    editor.commands.setContent(doc.content || '', { emitUpdate: false });
    const html = editor.getHTML();
    draftRef.current.content = html;
    savedRef.current.content = html;
    loadedRef.current = true;
  }, [editor, doc]);

  function applyExternalDoc(fresh) {
    const nextTitle = fresh.title || 'Untitled document';
    updatedAtRef.current = fresh.updatedAt;
    conflictRef.current = false;
    setHasConflict(false);
    setTitle(nextTitle);
    setDoc(fresh);
    if (editor) {
      loadedRef.current = false;
      editor.commands.setContent(fresh.content || '', { emitUpdate: false });
      const html = editor.getHTML();
      draftRef.current = { title: nextTitle, content: html };
      savedRef.current = { title: nextTitle, content: html };
      loadedRef.current = true;
    }
    setSaveStatus('saved');
  }

  async function handleReloadLatest() {
    setReloading(true);
    setSaveError('');
    try {
      const fresh = await getDoc(id);
      if (mountedRef.current) applyExternalDoc(fresh);
    } catch (err) {
      if (mountedRef.current) setSaveError(err.message || 'Failed to reload');
    } finally {
      if (mountedRef.current) setReloading(false);
    }
  }

  async function handleExportMarkdown() {
    setExporting(true);
    setSaveError('');
    try {
      if (canEdit) await performSave();
      await exportDocMarkdown(id, title);
    } catch (err) {
      if (mountedRef.current) {
        setSaveStatus('error');
        setSaveError(err.message || 'Export failed');
      }
    } finally {
      if (mountedRef.current) setExporting(false);
    }
  }

  function getSelectionText() {
    if (!editor) return '';
    const { from, to } = editor.state.selection;
    return from === to ? '' : editor.state.doc.textBetween(from, to, ' ').trim();
  }

  function handleDocUpdated(updated) {
    updatedAtRef.current = updated.updatedAt;
    setDoc(updated);
  }

  function handleTitleChange(e) {
    if (!canEdit) return;
    const val = e.target.value;
    setTitle(val);
    draftRef.current.title = val;
    if (loadedRef.current) scheduleSave();
  }

  function handleTitleBlur() {
    if (!canEdit) return;
    const normalized = draftRef.current.title.trim() || 'Untitled document';
    if (normalized !== draftRef.current.title) {
      setTitle(normalized);
      draftRef.current.title = normalized;
    }
    if (loadedRef.current) performSave();
  }

  function handleTitleKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.blur();
      editor?.commands.focus();
    }
  }

  if (loading) {
    return (
      <div className="editor-shell">
        <div className="loading-state">Loading document…</div>
      </div>
    );
  }

  if (loadError || !doc) {
    return (
      <div className="editor-shell">
        <div className="editor-error-card">
          <h1>Unable to open document</h1>
          <p>{loadError || 'Document not found.'}</p>
          <Link to="/" className="btn btn-primary">Back to Home</Link>
        </div>
      </div>
    );
  }

  const badgeClass = doc.isOwner
    ? 'badge-owner'
    : canEdit
    ? 'badge-shared'
    : canComment
    ? 'badge-commenter'
    : 'badge-viewer';
  const badgeLabel = doc.isOwner
    ? 'Owner'
    : canEdit
    ? 'Editor'
    : canComment
    ? 'Commenter'
    : 'View only';

  return (
    <div className="editor-shell">
      <header className="editor-header">
        <div className="editor-header-left">
          <Link to="/" className="btn btn-ghost btn-sm">← Home</Link>
          <input
            type="text"
            className="doc-title-input"
            value={title}
            readOnly={!canEdit}
            onChange={handleTitleChange}
            onBlur={handleTitleBlur}
            onKeyDown={canEdit ? handleTitleKeyDown : undefined}
            maxLength={200}
            aria-label="Document title"
          />
          <span className={`badge ${badgeClass}`}>{badgeLabel}</span>
          {canEdit ? (
            <span className={`save-status save-status-${saveStatus}`} role="status">
              {saveStatus === 'saving' && 'Saving…'}
              {saveStatus === 'saved' && 'Saved'}
              {saveStatus === 'conflict' && 'Conflict detected'}
              {saveStatus === 'error' && (
                <>
                  <span title={saveError}>Save failed</span>
                  <button type="button" className="retry-btn" onClick={() => performSave()}>
                    Retry
                  </button>
                </>
              )}
            </span>
          ) : (
            <span className="save-status">Read-only</span>
          )}
        </div>
        <div className="editor-header-right">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleExportMarkdown}
            disabled={exporting}
          >
            {exporting ? 'Exporting…' : 'Export .md'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>
            Print / PDF
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHistoryOpen(true)}>
            History
          </button>
          <button
            type="button"
            className={`btn btn-sm ${commentsOpen ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setCommentsOpen((v) => !v)}
          >
            Comments{openCommentsCount > 0 ? ` (${openCommentsCount})` : ''}
          </button>
          {doc.isOwner && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShareOpen(true)}>
              Share
            </button>
          )}
        </div>
      </header>

      {hasConflict && canEdit && (
        <div className="conflict-banner" role="alert">
          <span>
            <strong>Save conflict:</strong> Another collaborator saved newer changes to this document.
          </span>
          <div className="conflict-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleReloadLatest}
              disabled={reloading}
            >
              {reloading ? 'Reloading…' : 'Reload latest'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => performSave(id, { force: true })}
            >
              Overwrite with mine
            </button>
          </div>
        </div>
      )}

      {canEdit && <Toolbar editor={editor} />}

      <div className="editor-workspace">
        <main className="editor-canvas">
          <div className="editor-page">
            <h1 className="print-doc-title">{title}</h1>
            <EditorContent editor={editor} />
          </div>
        </main>

        {commentsOpen && (
          <CommentsSidebar
            docId={doc.id}
            isOwner={doc.isOwner}
            canEdit={canEdit}
            canComment={canComment}
            getSelectionText={getSelectionText}
            onDocApplied={applyExternalDoc}
            onCountChange={setOpenCommentsCount}
            onClose={() => setCommentsOpen(false)}
          />
        )}
      </div>

      {shareOpen && doc.isOwner && (
        <ShareDialog doc={doc} onUpdated={handleDocUpdated} onClose={() => setShareOpen(false)} />
      )}

      {historyOpen && (
        <HistoryDialog
          docId={doc.id}
          canEdit={canEdit}
          onBeforeAction={performSave}
          onRestored={applyExternalDoc}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </div>
  );
}
