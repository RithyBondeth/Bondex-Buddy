import { copyPlainText } from './api';
import { button, element, errorMessage, type Announce } from './dom';
import { icon } from './icons';
import { evaluateQuickQuery } from '../engine/tools';

export interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  iconName: string;
  keywords?: string;
  swatch?: string;
  run: () => void | Promise<void>;
}

export function createCommandPalette(
  announce: Announce,
  getItems: () => CommandItem[],
) {
  const backdrop = element('div', 'cmd-backdrop');
  backdrop.hidden = true;
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Quick command bar');

  const panel = element('div', 'cmd-panel');
  const inputWrap = element('div', 'cmd-input-row');
  inputWrap.append(icon('command'));
  const input = element('input', 'cmd-input');
  input.type = 'search';
  input.placeholder = 'Calculate, convert, #hex, or run a command…';
  input.setAttribute('aria-label', 'Command bar query');
  const escHint = element('kbd', 'cmd-kbd', 'ESC');
  inputWrap.append(input, escHint);

  const list = element('div', 'cmd-list');
  list.setAttribute('role', 'listbox');
  const footer = element(
    'p',
    'cmd-hint',
    'Try 24*60 · 72f to c · #69def5 · uuid · or jump to any tool',
  );
  panel.append(inputWrap, list, footer);
  backdrop.append(panel);

  let open = false;
  let visibleItems: CommandItem[] = [];
  let selected = 0;

  function render() {
    const query = input.value.trim();
    const lower = query.toLowerCase();
    const items: CommandItem[] = [];

    const evaluation = evaluateQuickQuery(query);
    if (evaluation) {
      items.push({
        id: 'quick-eval',
        title: evaluation.title,
        subtitle: evaluation.subtitle,
        iconName: evaluation.kind === 'url' ? 'spark' : 'command',
        swatch: evaluation.swatch,
        run: async () => {
          await copyPlainText(evaluation.copyValue);
          announce(`Copied ${evaluation.copyValue}`);
        },
      });
    }

    const commands = getItems().filter((item) => {
      if (!lower) return true;
      const haystack =
        `${item.title} ${item.subtitle} ${item.keywords ?? ''}`.toLowerCase();
      return lower.split(/\s+/).every((part) => haystack.includes(part));
    });
    items.push(...commands.slice(0, 12));

    visibleItems = items;
    selected = Math.min(selected, Math.max(0, items.length - 1));

    if (!items.length) {
      list.replaceChildren(
        element('p', 'cmd-empty', 'No matching commands or calculations.'),
      );
      return;
    }

    list.replaceChildren(
      ...items.map((item, index) => {
        const row = button('', 'cmd-row');
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(index === selected));
        if (item.swatch) {
          const swatch = element('span', 'cmd-swatch');
          swatch.style.background = item.swatch;
          row.append(swatch);
        } else {
          const lead = element('span', 'cmd-icon');
          lead.append(icon(item.iconName));
          row.append(lead);
        }
        const copy = element('span', 'cmd-copy');
        copy.append(
          element('strong', '', item.title),
          element('small', '', item.subtitle),
        );
        row.append(copy);
        row.addEventListener('pointerenter', () => {
          if (selected === index) return;
          selected = index;
          updateSelection();
        });
        row.addEventListener('click', () => void execute(item));
        return row;
      }),
    );
  }

  function updateSelection() {
    const rows = list.querySelectorAll<HTMLButtonElement>('.cmd-row');
    rows.forEach((row, index) => {
      row.setAttribute('aria-selected', String(index === selected));
      if (index === selected) row.scrollIntoView({ block: 'nearest' });
    });
  }

  async function execute(item: CommandItem) {
    setOpen(false);
    try {
      await item.run();
    } catch (error) {
      announce(errorMessage(error), true);
    }
  }

  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    backdrop.hidden = !next;
    backdrop.classList.toggle('is-open', next);
    if (next) {
      input.value = '';
      selected = 0;
      render();
      requestAnimationFrame(() => input.focus({ preventScroll: true }));
    }
  }

  input.addEventListener('input', () => {
    selected = 0;
    render();
  });

  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (visibleItems.length) {
        selected = (selected + 1) % visibleItems.length;
        updateSelection();
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (visibleItems.length) {
        selected = (selected - 1 + visibleItems.length) % visibleItems.length;
        updateSelection();
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const item = visibleItems[selected];
      if (item) void execute(item);
    }
  });

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) setOpen(false);
  });

  return {
    element: backdrop,
    isOpen: () => open,
    setOpen,
    toggle: () => setOpen(!open),
  };
}
