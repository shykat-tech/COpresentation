'use client';

import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { Placeholder } from '@tiptap/extensions';
import { Bold, Heading, Italic, List, ListOrdered, Quote, Strikethrough } from 'lucide-react';
import { useEffect } from 'react';

/**
 * Rich text box that reads and writes Markdown, so the value stays a plain string
 * (old plain-text values load as-is, and Claude reads it directly).
 * Pasting from an email or doc keeps headings, lists, bold and links.
 */
export function RichText({
  value,
  onChange,
  placeholder,
  minRows = 4,
  label,
}: {
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  minRows?: number;
  /** Accessible name for the editing area. */
  label: string;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        link: { openOnClick: false, autolink: true },
      }),
      Markdown,
      Placeholder.configure({ placeholder: placeholder ?? '' }),
    ],
    content: value,
    contentType: 'markdown',
    editorProps: {
      attributes: {
        class: 'rich-text-body',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        style: `--rt-rows: ${minRows}`,
      },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? '' : editor.getMarkdown().trim()),
  });

  // Outside changes (e.g. "Start over") replace the content.
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    const current = editor.isEmpty ? '' : editor.getMarkdown().trim();
    if (current !== value) editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false });
  }, [editor, value]);

  return (
    <div className="rich-text field">
      {editor && <Toolbar editor={editor} />}
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      strike: e.isActive('strike'),
      heading: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      quote: e.isActive('blockquote'),
    }),
  });
  const chain = () => editor.chain().focus();
  const btns = [
    { on: s.bold, label: 'Bold', icon: Bold, run: () => chain().toggleBold().run() },
    { on: s.italic, label: 'Italic', icon: Italic, run: () => chain().toggleItalic().run() },
    { on: s.strike, label: 'Strikethrough', icon: Strikethrough, run: () => chain().toggleStrike().run() },
    { on: s.heading, label: 'Heading', icon: Heading, run: () => chain().toggleHeading({ level: 3 }).run() },
    { on: s.bullet, label: 'Bulleted list', icon: List, run: () => chain().toggleBulletList().run() },
    { on: s.ordered, label: 'Numbered list', icon: ListOrdered, run: () => chain().toggleOrderedList().run() },
    { on: s.quote, label: 'Quote', icon: Quote, run: () => chain().toggleBlockquote().run() },
  ];
  return (
    <div className="rich-text-bar" role="toolbar" aria-label="Formatting">
      {btns.map(({ on, label, icon: Icon, run }) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={on}
          className={on ? 'is-on' : undefined}
          onMouseDown={(e) => e.preventDefault()}
          onClick={run}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  );
}
