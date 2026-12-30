import {
  addPreviewClips,
  allowClipboard,
  copyClip,
  copyPlainText,
  editClipboard,
  native,
  readClipboard,
} from './api';
import {
  button,
  element,
  emptyState,
  errorMessage,
  type Announce,
} from './dom';
import { icon } from './icons';
import { relativeTime, selectClips, type ClipboardSnapshot } from './model';
import { cleanTrackingUrl } from '../engine/tools';

export function clipboardView(
  announce: Announce,
  addTask?: (text: string) => Promise<boolean>,
) {
  const section = element('section', 'clipboard-view');
  section.id = 'clipboard-panel';
  section.setAttribute('role', 'tabpanel');
  section.setAttribute('aria-labelledby', 'clipboard-tab');
  const heading = element('div', 'section-heading');
  const title = element('div', 'clipboard-title');
  const count = element('span', 'clipboard-count', 'Loading…');
  title.append(element('h2', '', 'Clipboard'), count);
  const headingActions = element('div', 'clipboard-heading-actions');
  const captureToggle = button('Allow', 'task-button task-focus-button');
  captureToggle.hidden = true;
  const clear = button('Clear all', 'text-button');
  headingActions.append(captureToggle, clear);
  heading.append(title, headingActions);
  const tools = element('div', 'clipboard-tools');
  const searchLabel = element('label', 'search-box');
  const search = element('input');
  search.type = 'search';
  search.placeholder = 'Find a clip…';
  search.setAttribute('aria-label', 'Search clipboard history');
  const searchMark = element('span', 'search-mark', '⌕');
  searchMark.setAttribute('aria-hidden', 'true');
  searchLabel.append(searchMark, search);
  const pinned = button('Pinned', 'filter-button');
  pinned.setAttribute('aria-pressed', 'false');
  tools.append(searchLabel, pinned);
  const problem = element('p', 'inline-error');
  problem.hidden = true;
  const list = element('div', 'clip-list');
  const footer = element(
    'p',
    'privacy-note',
    '50 recent clips · 20 pins · text up to 16 KB',
  );
  section.append(heading, tools, problem, list, footer);
  if (!native) {
    const samples = button('Load sample clips', 'preview-samples');
    samples.addEventListener('click', () => {
      addPreviewClips();
      void refresh();
    });
    section.append(samples);
  }
  let snapshot: ClipboardSnapshot | undefined;
  let onlyPinned = false;
  let busy = false;
  let operationVersion = 0;
  let renderKey = '';
  let clearTimer: ReturnType<typeof setTimeout> | undefined;

  function allowCard() {
    const card = element('div', 'allow-card');
    const mark = element('span', 'allow-card-icon');
    mark.append(icon('clipboard'));
    const headingText = element('h3', '', 'Allow Clipboard');
    const copy = element(
      'p',
      '',
      'Keep recent text clips, pin keepers, and strip tracking links automatically. Local only.',
    );
    const allowBtn = button(
      'Allow Clipboard & Clean URLs',
      'allow-card-button',
    );
    allowBtn.disabled = busy;
    allowBtn.addEventListener(
      'click',
      () =>
        void run(async () => {
          snapshot = await allowClipboard(true);
          announce('Clipboard & Clean URLs allowed.');
        }),
    );
    card.append(mark, headingText, copy, allowBtn);
    return card;
  }

  captureToggle.addEventListener('click', () => {
    if (!snapshot) return;
    const enabling = !snapshot.enabled;
    void run(async () => {
      snapshot = enabling
        ? await allowClipboard(true)
        : await editClipboard('pause');
      announce(
        enabling ? 'Clipboard capture allowed.' : 'Clipboard capture paused.',
      );
    });
  });

  function render(force = false) {
    if (!snapshot) return;
    problem.textContent = snapshot.error;
    problem.hidden = !snapshot.error;
    const entries = selectClips(snapshot.entries, search.value, onlyPinned);
    const extras = [
      snapshot.enabled ? 'Capturing' : 'Paused',
      snapshot.autoCleanUrls ? 'Clean URLs' : '',
      snapshot.autoClearMinutes
        ? `Auto-clear ${snapshot.autoClearMinutes}m`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
    count.textContent = `${entries.length} ${onlyPinned ? 'pinned ' : ''}clip${entries.length === 1 ? '' : 's'} · ${extras}`;
    count.classList.toggle('is-capturing', snapshot.enabled);
    captureToggle.hidden = !snapshot.enabled && snapshot.entries.length === 0;
    captureToggle.textContent = snapshot.enabled ? 'Pause' : 'Allow';
    captureToggle.classList.toggle('task-focus-button', !snapshot.enabled);
    captureToggle.disabled = busy;
    clear.disabled = !snapshot.entries.length || busy;
    clear.hidden = !snapshot.entries.length;
    tools.hidden = !snapshot.enabled && snapshot.entries.length === 0;
    const key = JSON.stringify([
      snapshot.revision,
      snapshot.enabled,
      search.value,
      onlyPinned,
    ]);
    if (!force && renderKey === key) return;
    renderKey = key;
    // Keep keyboard focus on the same action when a refresh changes the list.
    const focused = list.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.action
      : undefined;
    const nodes = entries.map((entry) => {
      const cleanedUrl = cleanTrackingUrl(entry.text);
      const isUrl = /^https?:\/\/\S+$/.test(entry.text.trim());
      const item = element('article', 'clip-item');
      const top = element('div', 'clip-top');
      top.append(
        element(
          'span',
          'clip-kind',
          entry.pinned
            ? '◆ PINNED'
            : cleanedUrl
              ? 'TRACKED URL'
              : isUrl
                ? 'URL'
                : entry.text.includes('\n')
                  ? 'TEXT NOTE'
                  : 'TEXT',
        ),
      );
      const time = element('time', '', relativeTime(entry.copiedAt));
      time.dateTime = new Date(entry.copiedAt).toISOString();
      top.append(time);
      const text = element('p', 'clip-text', entry.text);
      const actions = element('div', 'clip-actions');
      const copy = button('Copy', 'copy-button');
      copy.dataset.action = `copy-${entry.id}`;
      copy.setAttribute('aria-label', `Copy clip: ${entry.text.slice(0, 50)}`);
      copy.addEventListener(
        'click',
        () =>
          void run(async () => {
            await copyClip(entry.id);
            copy.textContent = 'Copied ✓';
            copy.classList.add('is-copied');
            setTimeout(() => {
              copy.textContent = 'Copy';
              copy.classList.remove('is-copied');
            }, 1100);
            announce('Copied. Ready to paste.');
          }),
      );
      actions.append(copy);
      if (cleanedUrl) {
        const clean = button('Clean URL', 'text-button clip-clean-button');
        clean.dataset.action = `clean-${entry.id}`;
        clean.title = `Copy without tracking params: ${cleanedUrl}`;
        clean.addEventListener(
          'click',
          () =>
            void run(async () => {
              await copyPlainText(cleanedUrl);
              announce('Copied clean URL without tracking params.');
            }),
        );
        actions.append(clean);
      }
      const pin = button(entry.pinned ? 'Unpin' : 'Pin', 'text-button');
      pin.dataset.action = `pin-${entry.id}`;
      pin.setAttribute('aria-pressed', String(entry.pinned));
      pin.setAttribute(
        'aria-label',
        `${entry.pinned ? 'Unpin' : 'Pin'} clip: ${entry.text.slice(0, 50)}`,
      );
      pin.addEventListener(
        'click',
        () =>
          void run(async () => {
            snapshot = await editClipboard('pin', entry.id);
            announce(
              entry.pinned
                ? 'Snippet unpinned.'
                : 'Pinned. This snippet will stay after you quit.',
            );
          }),
      );
      const remove = button('Remove', 'text-button remove-button');
      remove.dataset.action = `remove-${entry.id}`;
      remove.setAttribute(
        'aria-label',
        `Remove clip: ${entry.text.slice(0, 50)}`,
      );
      remove.addEventListener(
        'click',
        () =>
          void run(async () => {
            snapshot = await editClipboard('remove', entry.id);
            announce('Clip removed.');
          }),
      );
      actions.append(pin);
      if (addTask) {
        const task = button('Task', 'text-button clip-task-button');
        task.dataset.action = `task-${entry.id}`;
        task.setAttribute(
          'aria-label',
          `Add clip to Tasks: ${entry.text.slice(0, 50)}`,
        );
        task.addEventListener(
          'click',
          () =>
            void run(async () => {
              if (!(await addTask(entry.text)))
                throw new Error(
                  'Task is in your list. Open Tasks to retry saving.',
                );
              announce('Added to Tasks.');
            }),
        );
        actions.append(task);
      }
      actions.append(remove);
      item.append(top, text, actions);
      return item;
    });
    list.replaceChildren(
      ...(nodes.length
        ? nodes
        : !snapshot.enabled && !search.value && !onlyPinned
          ? [allowCard()]
          : [
              emptyState(
                search.value
                  ? 'No matching clips.'
                  : onlyPinned
                    ? 'A home for your keepers.'
                    : 'Ready to catch your next copy.',
                search.value
                  ? 'Try another word or clear your search.'
                  : onlyPinned
                    ? 'Pin a clip to keep it here after you quit.'
                    : 'Copy text in any app and it will appear right here.',
              ),
            ]),
    );
    if (focused) {
      const target = Array.from(
        list.querySelectorAll<HTMLButtonElement>('button'),
      ).find((node) => node.dataset.action === focused);
      (target ?? search).focus();
    }
  }

  async function run(operation: () => Promise<void>) {
    if (busy) return;
    busy = true;
    operationVersion++;
    section.setAttribute('aria-busy', 'true');
    try {
      await operation();
    } catch (error) {
      announce(errorMessage(error), true);
    } finally {
      busy = false;
      section.removeAttribute('aria-busy');
      render(true);
    }
  }

  async function refresh() {
    if (busy) return;
    const version = operationVersion;
    const next = await readClipboard();
    if (busy || version !== operationVersion) return;
    snapshot = next;
    render();
  }

  search.addEventListener('input', () => render());
  pinned.addEventListener('click', () => {
    onlyPinned = !onlyPinned;
    pinned.setAttribute('aria-pressed', String(onlyPinned));
    render();
  });
  clear.addEventListener('click', () => {
    if (clear.textContent !== 'Clear everything?') {
      clear.textContent = 'Clear everything?';
      clearTimer = setTimeout(() => {
        clear.textContent = 'Clear all';
      }, 4000);
      return;
    }
    clearTimeout(clearTimer);
    clear.textContent = 'Clear all';
    void run(async () => {
      snapshot = await editClipboard('clear');
      announce('All clips and pinned snippets cleared.');
    });
  });

  return {
    section,
    refresh,
    focus: () => {
      if (!tools.hidden) search.focus();
    },
    dispose: () => clearTimeout(clearTimer),
  };
}
