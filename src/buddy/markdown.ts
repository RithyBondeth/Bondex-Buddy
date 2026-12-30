import { element } from './dom';

function appendInline(target: HTMLElement, text: string): void {
  const token = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|~~[^~\n]+~~)/g;
  let last = 0;
  for (const match of text.matchAll(token)) {
    const index = match.index ?? 0;
    if (index > last)
      target.append(document.createTextNode(text.slice(last, index)));
    const raw = match[0];
    if (raw.startsWith('`')) {
      target.append(element('code', 'md-inline-code', raw.slice(1, -1)));
    } else if (raw.startsWith('**')) {
      target.append(element('strong', '', raw.slice(2, -2)));
    } else if (raw.startsWith('~~')) {
      target.append(element('del', '', raw.slice(2, -2)));
    } else {
      target.append(element('em', '', raw.slice(1, -1)));
    }
    last = index + raw.length;
  }
  if (last < text.length)
    target.append(document.createTextNode(text.slice(last)));
}

function isBlockStart(line: string): boolean {
  return (
    /^(#{1,3}\s|```|\s*[-*]\s+|\s*>\s?)/.test(line) ||
    /^\s*([-*_])\1{2,}\s*$/.test(line)
  );
}

/** Safe DOM-only Markdown renderer (no innerHTML). Supports interactive checklist toggling. */
export function renderMarkdown(
  source: string,
  onToggleCheckbox?: (lineIndex: number, checked: boolean) => void,
): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }

    if (line.trimStart().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const pre = element('pre', 'md-code-block');
      pre.append(element('code', '', codeLines.join('\n')));
      fragment.append(pre);
      continue;
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      fragment.append(element('hr', 'md-rule'));
      i++;
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const tag = level === 1 ? 'h3' : level === 2 ? 'h4' : 'h5';
      const node = element(tag, `md-h${level}`);
      appendInline(node, heading[2]);
      fragment.append(node);
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote = element('blockquote', 'md-quote');
      const parts: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        parts.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      appendInline(quote, parts.join(' '));
      fragment.append(quote);
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const list = element('ul', 'md-list');
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const lineIndex = i;
        const body = lines[i].replace(/^\s*[-*]\s+/, '');
        const check = body.match(/^\[([ xX])\]\s+(.*)$/);
        const li = element('li');
        if (check) {
          li.className = 'md-check-item';
          const label = element('label', 'md-check-label');
          const box = element('input');
          box.type = 'checkbox';
          box.checked = check[1].toLowerCase() === 'x';
          if (onToggleCheckbox) {
            box.addEventListener('change', () =>
              onToggleCheckbox(lineIndex, box.checked),
            );
          } else {
            box.disabled = true;
          }
          const copy = element('span', box.checked ? 'is-checked' : '');
          appendInline(copy, check[2]);
          label.append(box, copy);
          li.append(label);
        } else {
          appendInline(li, body);
        }
        list.append(li);
        i++;
      }
      fragment.append(list);
      continue;
    }

    const paragraph = element('p', 'md-paragraph');
    const paraLines: string[] = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) {
      paraLines.push(lines[i]);
      i++;
    }
    appendInline(paragraph, paraLines.join(' '));
    fragment.append(paragraph);
  }

  return fragment;
}
