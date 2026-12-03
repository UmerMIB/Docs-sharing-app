import { useEditorState } from '@tiptap/react';

export default function Toolbar({ editor }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      if (!ed) return {};
      return {
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        underline: ed.isActive('underline'),
        h1: ed.isActive('heading', { level: 1 }),
        h2: ed.isActive('heading', { level: 2 }),
        h3: ed.isActive('heading', { level: 3 }),
        bulletList: ed.isActive('bulletList'),
        orderedList: ed.isActive('orderedList'),
      };
    },
  });

  if (!editor) return null;

  const items = [
    { key: 'bold', label: 'B', title: 'Bold', action: () => editor.chain().focus().toggleBold().run() },
    { key: 'italic', label: 'I', title: 'Italic', action: () => editor.chain().focus().toggleItalic().run() },
    { key: 'underline', label: 'U', title: 'Underline', action: () => editor.chain().focus().toggleUnderline().run() },
    { type: 'divider', key: 'd1' },
    { key: 'h1', label: 'H1', title: 'Heading 1', action: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
    { key: 'h2', label: 'H2', title: 'Heading 2', action: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { key: 'h3', label: 'H3', title: 'Heading 3', action: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { type: 'divider', key: 'd2' },
    { key: 'bulletList', label: '• List', title: 'Bullet list', action: () => editor.chain().focus().toggleBulletList().run() },
    { key: 'orderedList', label: '1. List', title: 'Ordered list', action: () => editor.chain().focus().toggleOrderedList().run() },
  ];

  return (
    <div className="editor-toolbar" role="toolbar" aria-label="Text formatting">
      {items.map((item) =>
        item.type === 'divider' ? (
          <span key={item.key} className="toolbar-divider" aria-hidden="true" />
        ) : (
          <button
            key={item.key}
            type="button"
            title={item.title}
            aria-label={item.title}
            aria-pressed={Boolean(active?.[item.key])}
            className={`toolbar-btn toolbar-btn-${item.key}${active?.[item.key] ? ' is-active' : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={item.action}
          >
            {item.label}
          </button>
        )
      )}
    </div>
  );
}
