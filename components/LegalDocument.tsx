import type { ReactNode } from 'react';

// Legal pages are written as plain text. This renders their structure without changing a word:
// "4. Title" lines become section headings, "4.1 Title" lines subheadings, "- " lines bullet
// lists, a leading "4.1 Label:" or "Email:" is bolded, and emails and https links are clickable.
const SECTION = /^\d+\. \S.*$/;
const SUBSECTION = /^\d+\.\d+ [^:\n]+$/;
const NUMBERED_LABEL = /^\d+\.\d+ [^:\n]{1,80}:(?=\s|$)/;
const LABEL = /^[A-Z][\w ()/'-]{0,40}:(?=\s)/;
const LINK = /(https:\/\/[^\s)]*[^\s).,]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/;

function linkify(text: string): ReactNode[] {
  return text.split(LINK).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <a
        key={i}
        href={part.includes('@') ? `mailto:${part}` : part}
        className="text-blue-700 dark:text-blue-400 underline underline-offset-2 break-words"
      >
        {part}
      </a>
    )
  );
}

function line(text: string): ReactNode {
  const label = NUMBERED_LABEL.exec(text) ?? LABEL.exec(text);
  if (!label) return linkify(text);
  return (
    <>
      <strong className="font-semibold text-slate-900 dark:text-slate-100">{label[0]}</strong>
      {linkify(text.slice(label[0].length))}
    </>
  );
}

function block(text: string, key: number): ReactNode {
  if (SECTION.test(text)) {
    return (
      <h2 key={key} className="mt-10 mb-3 text-lg font-bold text-slate-900 dark:text-slate-100">
        {text}
      </h2>
    );
  }
  if (SUBSECTION.test(text)) {
    return (
      <h3 key={key} className="mt-6 mb-2 font-semibold text-slate-900 dark:text-slate-100">
        {text}
      </h3>
    );
  }
  // A block mixes plain lines (one paragraph, line breaks kept) and runs of "- " list items.
  const parts: ReactNode[] = [];
  let paragraph: string[] = [];
  let items: string[] = [];
  const flush = () => {
    if (paragraph.length) {
      parts.push(
        <p key={parts.length} className="mb-3">
          {paragraph.map((l, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {line(l)}
            </span>
          ))}
        </p>
      );
      paragraph = [];
    }
    if (items.length) {
      parts.push(
        <ul key={parts.length} className="mb-3 list-disc space-y-1 pl-5">
          {items.map((item, i) => (
            <li key={i}>{linkify(item)}</li>
          ))}
        </ul>
      );
      items = [];
    }
  };
  for (const l of text.split('\n')) {
    if (l.startsWith('- ')) {
      if (paragraph.length) flush();
      items.push(l.slice(2));
    } else {
      if (items.length) flush();
      paragraph.push(l);
    }
  }
  flush();
  return <div key={key}>{parts}</div>;
}

export default function LegalDocument({ children }: { children: string }) {
  return (
    <div className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      {children
        .split(/\n\s*\n/)
        .map((b) => b.trim())
        .filter(Boolean)
        .map(block)}
    </div>
  );
}
