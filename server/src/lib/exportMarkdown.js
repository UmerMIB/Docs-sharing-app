function decodeEntities(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function convertInline(html) {
  const codeBlocks = [];
  let out = html.replace(/<code>([\s\S]*?)<\/code>/gi, (_, inner) => {
    const idx = codeBlocks.push(`\`${decodeEntities(inner.replace(/<\/?[^>]+>/g, ''))}\``) - 1;
    return `\u0000CODE_${idx}\u0000`;
  });
  out = out.replace(/<br\s*\/?>/gi, '  \n');
  out = out.replace(/<strong>([\s\S]*?)<\/strong>/gi, (_, inner) => `**${convertInline(inner)}**`);
  out = out.replace(/<em>([\s\S]*?)<\/em>/gi, (_, inner) => `*${convertInline(inner)}*`);
  out = out.replace(/<s>([\s\S]*?)<\/s>/gi, (_, inner) => `~~${convertInline(inner)}~~`);
  out = out.replace(/<u>([\s\S]*?)<\/u>/gi, (_, inner) => `\u0000U_OPEN\u0000${convertInline(inner)}\u0000U_CLOSE\u0000`);
  out = out.replace(/<\/?[^>]+>/g, '');
  out = decodeEntities(out);
  out = out.replace(/\u0000U_OPEN\u0000/g, '<u>').replace(/\u0000U_CLOSE\u0000/g, '</u>');
  return out.replace(/\u0000CODE_(\d+)\u0000/g, (_, idx) => codeBlocks[Number(idx)]);
}

function convertListItems(listHtml, ordered) {
  const items = [];
  const liRegex = /<li>([\s\S]*?)<\/li>/gi;
  let match;
  let idx = 1;
  while ((match = liRegex.exec(listHtml)) !== null) {
    // Tiptap wraps list item text inside <p>...</p>; unwrap paragraphs cleanly
    const rawItem = match[1]
      .trim()
      .replace(/^<p>([\s\S]*?)<\/p>$/i, '$1')
      .replace(/<\/p>\s*<p>/gi, '  \n');
    const prefix = ordered ? `${idx++}. ` : '- ';
    items.push(`${prefix}${convertInline(rawItem).trim()}`);
  }
  return items.join('\n');
}

/**
 * Converts sanitized Ajaia Docs HTML into clean Markdown.
 */
export function htmlToMarkdown(title, html = '') {
  let md = html || '';

  md = md.replace(/<pre>(?:\s*<code>)?([\s\S]*?)(?:<\/code>\s*)?<\/pre>/gi, (_, code) => {
    return `\n\n\`\`\`\n${decodeEntities(code.replace(/<\/?[^>]+>/g, '')).replace(/\n$/, '')}\n\`\`\`\n\n`;
  });

  md = md.replace(/<blockquote>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const innerMd = htmlToMarkdown('', inner).trim();
    const quoted = innerMd
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n');
    return `\n\n${quoted}\n\n`;
  });

  md = md.replace(/<ul>([\s\S]*?)<\/ul>/gi, (_, inner) => `\n\n${convertListItems(inner, false)}\n\n`);
  md = md.replace(/<ol>([\s\S]*?)<\/ol>/gi, (_, inner) => `\n\n${convertListItems(inner, true)}\n\n`);

  md = md.replace(/<h1>([\s\S]*?)<\/h1>/gi, (_, inner) => `\n\n# ${convertInline(inner).trim()}\n\n`);
  md = md.replace(/<h2>([\s\S]*?)<\/h2>/gi, (_, inner) => `\n\n## ${convertInline(inner).trim()}\n\n`);
  md = md.replace(/<h3>([\s\S]*?)<\/h3>/gi, (_, inner) => `\n\n### ${convertInline(inner).trim()}\n\n`);
  md = md.replace(/<p>([\s\S]*?)<\/p>/gi, (_, inner) => `\n\n${convertInline(inner).trim()}\n\n`);

  md = md
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const cleanTitle = (title || '').trim();
  if (cleanTitle) {
    const expectedHeading = `# ${cleanTitle}`;
    if (!md.startsWith(expectedHeading)) {
      md = md ? `${expectedHeading}\n\n${md}` : `${expectedHeading}\n`;
    } else {
      md = `${md}\n`;
    }
  }
  return md;
}

export function slugifyFilename(title) {
  const slug = String(title || 'document')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug || 'document';
}
