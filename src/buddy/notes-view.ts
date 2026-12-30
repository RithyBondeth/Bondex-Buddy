import { copyPlainText, loadScratchpad, saveScratchpad } from './api';
import { button, element, errorMessage, type Announce } from './dom';
import { icon } from './icons';
import { renderMarkdown } from './markdown';
import type { NoteTab, ScratchpadData } from './model';
import { cleanTrackingUrl } from '../engine/tools';

const MAX_NOTES = 8;

function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function notesView(
  announce: Announce,
  addTask?: (text: string) => Promise<boolean>,
) {
  const section = element('section', 'notes-view');
  section.id = 'notes-panel';
  section.setAttribute('role', 'tabpanel');
  section.setAttribute('aria-labelledby', 'notes-tab');

  const heading = element('div', 'notes-heading');
  const titleGroup = element('div', 'notes-title-group');
  const saveState = element('span', 'notes-save-state', 'Saved');
  titleGroup.append(element('h2', '', 'Scratchpad'), saveState);

  const modeToggle = element('div', 'segmented-mini');
  modeToggle.setAttribute('role', 'group');
  modeToggle.setAttribute('aria-label', 'Scratchpad view mode');
  const editMode = button('Write', 'seg-btn');
  const previewMode = button('Preview', 'seg-btn');
  editMode.setAttribute('aria-pressed', 'true');
  previewMode.setAttribute('aria-pressed', 'false');
  modeToggle.append(editMode, previewMode);
  heading.append(titleGroup, modeToggle);

  const tabsRow = element('div', 'notes-tabs');
  tabsRow.setAttribute('role', 'tablist');
  tabsRow.setAttribute('aria-label', 'Scratchpad tabs');

  const editor = element('textarea', 'notes-editor');
  editor.placeholder =
    'Jot a thought, checklist (`- [ ]`), or code snippet… autosaved locally.';
  editor.setAttribute('aria-label', 'Scratchpad note');
  editor.spellcheck = true;

  const preview = element('div', 'notes-preview');
  preview.hidden = true;

  const footer = element('div', 'notes-footer');
  const stats = element('span', 'notes-stats', '0 words');
  const actions = element('div', 'notes-actions');
  const copyBtn = button('Copy', 'task-button');
  const cleanBtn = button('Clean URL', 'task-button');
  cleanBtn.hidden = true;
  const toTaskBtn = button('+ Task', 'task-button task-focus-button');
  actions.append(cleanBtn, toTaskBtn, copyBtn);
  footer.append(stats, actions);

  section.append(heading, tabsRow, editor, preview, footer);

  let data: ScratchpadData | null = null;
  let loaded = false;
  let previewing = false;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;

  function activeNote(): NoteTab | undefined {
    if (!data) return undefined;
    return data.notes.find((n) => n.id === data!.activeId) ?? data.notes[0];
  }

  function updateStats(body: string) {
    const words = wordCount(body);
    stats.textContent = `${words} ${words === 1 ? 'word' : 'words'} · ${body.length} ch`;
    const firstUrl = body
      .split(/\s+/)
      .find((part) => cleanTrackingUrl(part) !== null);
    cleanBtn.hidden = !firstUrl;
    toTaskBtn.disabled = !body.trim();
    copyBtn.disabled = !body.trim();
  }

  function renderPreview() {
    const note = activeNote();
    if (!note) return;
    if (!note.body.trim()) {
      preview.replaceChildren(
        element(
          'p',
          'notes-preview-empty',
          'Nothing to preview yet. Switch to Write to jot Markdown notes or `- [ ]` checklists.',
        ),
      );
      return;
    }
    preview.replaceChildren(
      renderMarkdown(note.body, (lineIndex, checked) => {
        const lines = note.body.replaceAll('\r\n', '\n').split('\n');
        if (lines[lineIndex] === undefined) return;
        lines[lineIndex] = lines[lineIndex].replace(
          /^(\s*[-*]\s+)\[[ xX]\]/,
          `$1[${checked ? 'x' : ' '}]`,
        );
        note.body = lines.join('\n');
        note.updatedAt = Date.now();
        editor.value = note.body;
        updateStats(note.body);
        renderPreview();
        scheduleSave();
      }),
    );
  }

  function renderTabs() {
    if (!data) return;
    const pills: HTMLElement[] = data.notes.map((note) => {
      const wrap = element('div', 'note-tab-pill');
      const isSelected = note.id === data!.activeId;
      wrap.classList.toggle('is-active', isSelected);
      const tab = button(note.title, 'note-tab-btn');
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(isSelected));
      tab.title = `${note.title} (double-click to rename)`;
      tab.addEventListener('click', () => {
        if (!data || data.activeId === note.id) return;
        data.activeId = note.id;
        syncActive();
        scheduleSave();
      });
      tab.addEventListener('dblclick', () => {
        const next = prompt('Rename note tab (1–40 chars):', note.title);
        const trimmed = next?.trim().slice(0, 40);
        if (!trimmed || trimmed === note.title) return;
        note.title = trimmed;
        note.updatedAt = Date.now();
        renderTabs();
        scheduleSave();
      });
      wrap.append(tab);
      if (data!.notes.length > 1) {
        const del = button('', 'note-tab-close');
        del.setAttribute('aria-label', `Close ${note.title} tab`);
        del.append(icon('close'));
        del.addEventListener('click', (event) => {
          event.stopPropagation();
          if (!data || data.notes.length <= 1) return;
          data.notes = data.notes.filter((n) => n.id !== note.id);
          if (data.activeId === note.id) data.activeId = data.notes[0].id;
          syncActive();
          scheduleSave();
        });
        wrap.append(del);
      }
      return wrap;
    });
    if (data.notes.length < MAX_NOTES) {
      const add = button('+', 'note-tab-add');
      add.setAttribute('aria-label', 'New scratchpad tab');
      add.title = 'New note tab';
      add.addEventListener('click', () => {
        if (!data || data.notes.length >= MAX_NOTES) return;
        const id = `note-${Date.now().toString(36)}`;
        const count = data.notes.length + 1;
        data.notes.push({
          id,
          title: `Note ${count}`,
          body: '',
          updatedAt: Date.now(),
        });
        data.activeId = id;
        setPreview(false);
        syncActive();
        editor.focus();
        scheduleSave();
      });
      pills.push(add);
    }
    tabsRow.replaceChildren(...pills);
  }

  function syncActive() {
    const note = activeNote();
    if (!note) return;
    renderTabs();
    editor.value = note.body;
    updateStats(note.body);
    if (previewing) renderPreview();
  }

  function setPreview(next: boolean) {
    previewing = next;
    editMode.setAttribute('aria-pressed', String(!next));
    previewMode.setAttribute('aria-pressed', String(next));
    editor.hidden = next;
    preview.hidden = !next;
    if (next) renderPreview();
    else editor.focus({ preventScroll: true });
  }

  async function flushSave() {
    if (!data || !dirty) return;
    dirty = false;
    saveState.textContent = 'Saving…';
    try {
      await saveScratchpad(data);
      saveState.textContent = 'Saved';
    } catch (error) {
      dirty = true;
      saveState.textContent = 'Retry';
      announce(errorMessage(error), true);
    }
  }

  function scheduleSave() {
    dirty = true;
    saveState.textContent = 'Editing…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void flushSave(), 420);
  }

  editMode.addEventListener('click', () => setPreview(false));
  previewMode.addEventListener('click', () => setPreview(true));

  editor.addEventListener('input', () => {
    const note = activeNote();
    if (!note) return;
    note.body = editor.value;
    note.updatedAt = Date.now();
    updateStats(note.body);
    scheduleSave();
  });

  copyBtn.addEventListener('click', () => {
    const note = activeNote();
    if (!note?.body.trim()) return;
    void copyPlainText(note.body)
      .then(() => {
        clearTimeout(copyTimer);
        copyBtn.textContent = 'Copied ✓';
        copyBtn.classList.add('is-copied');
        copyTimer = setTimeout(() => {
          copyBtn.textContent = 'Copy';
          copyBtn.classList.remove('is-copied');
        }, 1200);
        announce('Note copied.');
      })
      .catch((error: unknown) => announce(errorMessage(error), true));
  });

  cleanBtn.addEventListener('click', () => {
    const note = activeNote();
    if (!note) return;
    let cleanedCount = 0;
    note.body = note.body.replace(/https?:\/\/\S+/g, (match) => {
      const cleaned = cleanTrackingUrl(match);
      if (cleaned) {
        cleanedCount++;
        return cleaned;
      }
      return match;
    });
    if (cleanedCount) {
      note.updatedAt = Date.now();
      editor.value = note.body;
      updateStats(note.body);
      if (previewing) renderPreview();
      scheduleSave();
      announce(
        `Cleaned ${cleanedCount} tracking ${cleanedCount === 1 ? 'link' : 'links'}.`,
      );
    }
  });

  toTaskBtn.addEventListener('click', () => {
    if (!addTask) return;
    const note = activeNote();
    if (!note) return;
    const selected = editor.value
      .slice(editor.selectionStart, editor.selectionEnd)
      .trim();
    const candidate =
      selected ||
      note.body
        .split('\n')
        .map((line) =>
          line.replace(/^(\s*[-*]\s+(\[[ xX]\]\s+)?|#+\s+)/, '').trim(),
        )
        .find(Boolean) ||
      '';
    if (!candidate) return;
    void addTask(candidate)
      .then((saved) =>
        announce(
          saved
            ? 'Added to Tasks.'
            : 'Added to Tasks. Open Tasks to retry saving.',
          !saved,
        ),
      )
      .catch((error: unknown) => announce(errorMessage(error), true));
  });

  async function refresh() {
    if (loaded) return;
    data = await loadScratchpad();
    loaded = true;
    syncActive();
  }

  return {
    section,
    refresh,
    focus: () => {
      if (!previewing) editor.focus({ preventScroll: true });
    },
    dispose: () => {
      clearTimeout(saveTimer);
      clearTimeout(copyTimer);
      if (dirty) void flushSave();
    },
  };
}
