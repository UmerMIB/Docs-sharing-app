import sanitizeHtml from 'sanitize-html';

const ALLOWED_TAGS = [
  'p',
  'h1',
  'h2',
  'h3',
  'strong',
  'em',
  'u',
  's',
  'ul',
  'ol',
  'li',
  'br',
  'blockquote',
  'code',
  'pre',
];

/**
 * Strips disallowed HTML tags and all attributes from editor/imported content.
 */
export function sanitizeContent(html) {
  return sanitizeHtml(html ?? '', {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {},
  });
}
