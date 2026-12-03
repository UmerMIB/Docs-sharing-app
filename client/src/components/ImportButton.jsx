import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { importDoc } from '../api.js';

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_EXT_RE = /\.(txt|md|docx)$/i;

export default function ImportButton({ onError, disabled = false }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      onError?.('');

      if (!ALLOWED_EXT_RE.test(file.name)) {
        onError?.('Unsupported file type. Supported: .txt, .md, .docx, max 2 MB.');
        return;
      }

      if (file.size > MAX_BYTES) {
        onError?.('File exceeds the 2 MB size limit.');
        return;
      }

      setUploading(true);
      const doc = await importDoc(file);
      navigate(`/docs/${doc.id}`);
    } catch (err) {
      onError?.(err.message || 'Failed to import document');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  return (
    <div className="import-control">
      <input
        ref={inputRef}
        type="file"
        accept=".txt,.md,.docx"
        onChange={handleFileChange}
        hidden
      />
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || uploading}
      >
        {uploading ? 'Importing…' : 'Import file'}
      </button>
      <span className="import-hint">Supported: .txt, .md, .docx, max 2 MB</span>
    </div>
  );
}
