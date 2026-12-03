import path from 'node:path';
import mammoth from 'mammoth';
import { marked } from 'marked';
import { AppError } from '../middleware/error.js';
import { sanitizeContent } from './sanitize.js';

const SUPPORTED_EXTENSIONS = new Set(['.txt', '.md', '.docx']);

function txtToHtml(buffer) {
  const escaped = buffer
    .toString('utf8')
    .replace(/\r\n/g, '\n')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return escaped
    .split(/\n{2,}/)
    .filter((para) => para.trim().length > 0)
    .map((para) => `<p>${para.split('\n').join('<br>')}</p>`)
    .join('');
}

async function docxToHtml(buffer) {
  try {
    const { value } = await mammoth.convertToHtml({ buffer });
    return value ?? '';
  } catch {
    throw new AppError(400, 'Failed to parse .docx file');
  }
}

function deriveTitle(originalname, rawExt) {
  const base = path.basename(originalname || '', rawExt).trim().slice(0, 200);
  return base || 'Untitled document';
}

/**
 * Validates, converts, and sanitizes an uploaded .txt, .md, or .docx file.
 */
export async function importFile({ originalname, buffer }) {
  const rawExt = path.extname(originalname || '');
  const ext = rawExt.toLowerCase();

  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new AppError(400, 'Unsupported file type. Supported: .txt, .md, .docx');
  }

  let rawHtml = '';
  if (ext === '.txt') {
    rawHtml = txtToHtml(buffer);
  } else if (ext === '.md') {
    rawHtml = await marked.parse(buffer.toString('utf8'));
  } else if (ext === '.docx') {
    rawHtml = await docxToHtml(buffer);
  }

  return {
    title: deriveTitle(originalname, rawExt),
    content: sanitizeContent(rawHtml),
  };
}
