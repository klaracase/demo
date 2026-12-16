import type { ReactNode } from 'react';

const TOKEN_RE =
  /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

export function JsonHighlighter({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  TOKEN_RE.lastIndex = 0;
  while ((match = TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const tok = match[0];
    let cls = 'tok-num';
    if (tok.startsWith('"')) {
      cls = tok.endsWith(':') ? 'tok-key' : 'tok-str';
    } else if (tok === 'true' || tok === 'false') {
      cls = 'tok-bool';
    } else if (tok === 'null') {
      cls = 'tok-null';
    }
    nodes.push(
      <span key={key++} className={cls}>
        {tok}
      </span>,
    );
    lastIdx = TOKEN_RE.lastIndex;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }

  return <pre className="code-block">{nodes}</pre>;
}
