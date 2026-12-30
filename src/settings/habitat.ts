import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { button, element, errorMessage, type Announce } from '../buddy/dom';
import {
  canEquip,
  canWear,
  freshProgress,
  type PocketSizeMode,
  type ToolVisibility,
} from '../engine/progress';
import {
  companionNames,
  isCompanion,
  type CompanionId,
} from '../engine/companions';
import { companionArt } from '../rendering/companion-art';
import { WATER_INTERVALS, isWaterInterval } from '../engine/water';
import type { HabitatChange, HabitatSettings } from '../platform/settings';
import {
  BREAK_MINUTES_MAX,
  FOCUS_MINUTES_MAX,
  FOCUS_PRESETS,
  isFocusPreset,
} from '../../website/shared/focus-presets';

export function settingRow(
  label: string,
  control: HTMLInputElement | HTMLSelectElement,
  help?: string,
) {
  const row = element('label', 'setting-row');
  const description = element('span', 'setting-description');
  description.append(element('span', '', label));
  if (help) description.append(element('small', '', help));
  row.append(description, control);
  return row;
}

export function settingSwitch() {
  const input = element('input', 'setting-switch');
  input.type = 'checkbox';
  input.disabled = true;
  return input;
}

export function settingSelect(options: [string, string][]) {
  const select = element('select', 'setting-select');
  select.disabled = true;
  for (const [value, text] of options) select.add(new Option(text, value));
  return select;
}

export function settingsGroup(title: string) {
  const group = element('section', 'settings-group');
  group.append(element('h2', '', title));
  return group;
}

export function habitatSettings(
  announce: Announce,
  onCompanion: (id: CompanionId) => void,
) {
  const section = element('div', 'settings-pane');
  const appearance = settingsGroup('Companion & Appearance');

  // Visual companion picker grid
  const companionGrid = element('div', 'companion-picker');
  companionGrid.setAttribute('role', 'radiogroup');
  companionGrid.setAttribute('aria-label', 'Desktop companion');
  const companionCards = new Map<CompanionId, HTMLButtonElement>();
  for (const [id, name] of Object.entries(companionNames) as [
    CompanionId,
    string,
  ][]) {
    const card = button('', 'companion-card');
    card.dataset.pocketTheme = id;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', 'false');
    card.disabled = true;
    const img = element('img');
    img.src = companionArt[id];
    img.alt = '';
    img.width = img.height = 28;
    card.append(img, element('span', '', name));
    card.addEventListener('click', () => {
      if (isCompanion(id)) void change({ setting: 'companion', value: id });
    });
    companionGrid.append(card);
    companionCards.set(id, card);
  }

  const decor = settingSelect([
    ['none', 'Bare desk'],
    ['plant', 'Plant · 1 focus'],
    ['lantern', 'Lantern · 3 focus'],
  ]);
  const outfit = settingSelect([
    ['none', 'No outfit'],
    ['beanie', 'Beanie · 2 focus'],
    ['scarf', 'Scarf · 5 focus'],
  ]);
  const lighting = settingSelect([
    ['auto', 'Time of day'],
    ['day', 'Daylight'],
  ]);
  const progressNote = element('p', 'settings-note');
  appearance.append(
    companionGrid,
    settingRow('Desk decor', decor),
    settingRow('Outfit', outfit),
    settingRow('Lighting', lighting),
    progressNote,
  );

  // Modular Toolkit & Pocket Layout (inspired by Vorssaint's "use only what you want")
  const toolkit = settingsGroup('Pocket & Modular Tools');
  const pocketSize = settingSelect([
    ['compact', 'Compact'],
    ['spacious', 'Spacious'],
  ]);
  const keepAwakeFocus = settingSwitch();
  const toolClipboard = settingSwitch();
  const toolFiles = settingSwitch();
  const toolNotes = settingSwitch();
  const toolAgents = settingSwitch();
  const toolSystem = settingSwitch();
  toolkit.append(
    settingRow(
      'Pocket size',
      pocketSize,
      'Choose a compact bubble or a wider workspace.',
    ),
    settingRow(
      'Keep Awake during Focus',
      keepAwakeFocus,
      'Prevent display sleep automatically while a focus session runs.',
    ),
    settingRow(
      'Clipboard tab',
      toolClipboard,
      'Search, pin, and clean copied links.',
    ),
    settingRow(
      'Files tab',
      toolFiles,
      'Drop temporary files and drag copies back out.',
    ),
    settingRow(
      'Scratchpad tab',
      toolNotes,
      'Multi-tab autosaved Markdown notes.',
    ),
    settingRow(
      'Agents tab',
      toolAgents,
      'Live status, tokens, and handoffs for coding agents.',
    ),
    settingRow(
      'System & tools tab',
      toolSystem,
      'CPU/RAM/Disk vitals, Keep Awake, Ports, and Snippets.',
    ),
  );

  const behavior = settingsGroup('Behavior');
  const roam = settingSwitch();
  const ghost = settingSwitch();
  const sound = settingSwitch();
  behavior.append(
    settingRow(
      'Playful roaming',
      roam,
      'Let your companion explore the desktop.',
    ),
    settingRow(
      'Ghost Mode',
      ghost,
      'During work, clicks pass through your companion.',
    ),
    settingRow('Sound', sound, 'Quiet rain ambience and gentle chimes.'),
  );
  const water = settingsGroup('Water breaks');
  const waterMinutes = settingSelect(
    WATER_INTERVALS.map((minutes) => [
      String(minutes),
      minutes ? `Every ${minutes} min` : 'Off',
    ]),
  );
  const previewWater = button(
    'Preview water walk',
    'connect-button water-preview-button',
  );
  previewWater.disabled = true;
  water.append(
    settingRow(
      'Reminder',
      waterMinutes,
      'Your companion takes a short walk to remind you.',
    ),
    previewWater,
  );
  const focus = settingsGroup('Focus timer');
  const presets = settingSelect([
    ...FOCUS_PRESETS.map(
      ({ label, focusMinutes, breakMinutes }): [string, string] => [
        label,
        `${label} · ${focusMinutes}/${breakMinutes}`,
      ],
    ),
    ['custom', 'Custom'],
  ]);
  presets.options[presets.options.length - 1].disabled = true;
  const focusMinutes = element('input', 'setting-select setting-minutes');
  const breakMinutes = element('input', 'setting-select setting-minutes');
  for (const [input, max] of [
    [focusMinutes, FOCUS_MINUTES_MAX],
    [breakMinutes, BREAK_MINUTES_MAX],
  ] as const) {
    input.disabled = true;
    input.type = 'number';
    input.required = true;
    input.min = '1';
    input.max = String(max);
  }
  focus.append(
    settingRow('Preset', presets, 'Changes apply to the next session.'),
    settingRow('Focus minutes', focusMinutes),
    settingRow('Break minutes', breakMinutes),
  );
  const startup = settingsGroup('Startup');
  const login = settingSwitch();
  const loginRow = settingRow(
    'Launch at login',
    login,
    'Start Bondex Buddy when you sign in.',
  );
  const loginHint = loginRow.querySelector('small')!;
  if (!isTauri()) loginHint.textContent = 'Desktop app only.';
  startup.append(loginRow);
  section.append(appearance, toolkit, behavior, focus, water, startup);

  const controls: (HTMLInputElement | HTMLSelectElement | HTMLButtonElement)[] =
    [
      ...companionCards.values(),
      decor,
      outfit,
      lighting,
      pocketSize,
      keepAwakeFocus,
      toolClipboard,
      toolFiles,
      toolNotes,
      toolAgents,
      toolSystem,
      roam,
      ghost,
      sound,
      presets,
      focusMinutes,
      breakMinutes,
      waterMinutes,
      previewWater,
    ];
  let latest: HabitatSettings | null = null;
  let revision = 0;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  function render(snapshot: HabitatSettings) {
    revision++;
    latest = snapshot;
    clearTimeout(pending);
    for (const control of controls) control.disabled = false;
    for (const [id, card] of companionCards) {
      const selected = id === snapshot.progress.companion;
      card.setAttribute('aria-checked', String(selected));
      card.classList.toggle('is-selected', selected);
    }
    for (const option of decor.options)
      option.disabled = !canEquip(
        snapshot.progress,
        option.value as HabitatSettings['progress']['decor'],
      );
    for (const option of outfit.options)
      option.disabled = !canWear(
        snapshot.progress,
        option.value as HabitatSettings['progress']['outfit'],
      );
    decor.value = snapshot.progress.decor;
    onCompanion(snapshot.progress.companion);
    outfit.value = snapshot.progress.outfit;
    lighting.value = snapshot.progress.lighting;
    pocketSize.value = snapshot.progress.pocketSize ?? 'compact';
    keepAwakeFocus.checked = Boolean(snapshot.progress.keepAwakeFocus);
    const tools = snapshot.progress.tools ?? freshProgress().tools;
    toolClipboard.checked = tools.clipboard;
    toolFiles.checked = tools.files;
    toolNotes.checked = tools.notes;
    toolAgents.checked = tools.agents;
    toolSystem.checked = tools.system;
    ghost.checked = snapshot.progress.ghost;
    roam.checked = snapshot.progress.roaming;
    sound.checked = snapshot.sound;
    waterMinutes.value = String(snapshot.progress.waterMinutes);
    const preset = snapshot.progress.focusPreset;
    focusMinutes.value = String(preset.focusMinutes);
    breakMinutes.value = String(preset.breakMinutes);
    presets.value =
      FOCUS_PRESETS.find(
        (option) =>
          option.focusMinutes === preset.focusMinutes &&
          option.breakMinutes === preset.breakMinutes,
      )?.label ?? 'custom';
    previewWater.disabled = !isTauri();
    const count = snapshot.progress.completedFocusSessions;
    progressNote.textContent = snapshot.saveProblem
      ? 'Changes are available for this session. Your saved progress file was preserved.'
      : `${count} completed focus ${count === 1 ? 'session' : 'sessions'}`;
    if (snapshot.error) announce(snapshot.error, true);
  }

  async function change(change: HabitatChange) {
    if (!latest) return;
    announce('');
    if (!isTauri()) {
      const next = { ...latest, progress: { ...latest.progress } };
      if (change.setting === 'sound') next.sound = change.value;
      else Object.assign(next.progress, { [change.setting]: change.value });
      render(next);
      return;
    }
    for (const control of controls) control.disabled = true;
    pending = setTimeout(() => {
      if (latest) render(latest);
      announce('Your companion did not respond. Try the setting again.', true);
      void refreshHabitat().catch((error: unknown) =>
        announce(errorMessage(error), true),
      );
    }, 4000);
    try {
      await invoke('change_habitat_setting', { change });
    } catch (error) {
      render(latest);
      announce(errorMessage(error), true);
    }
  }

  async function refreshHabitat() {
    const started = revision;
    const snapshot = await invoke<HabitatSettings | null>(
      'read_habitat_settings',
    );
    if (snapshot && started === revision) render(snapshot);
  }

  type Login = { enabled: boolean; editable: boolean };
  function renderLogin(state: Login) {
    login.checked = state.enabled;
    login.disabled = !state.editable;
    if (!state.editable)
      loginHint.textContent = 'Available in the installed app.';
  }

  decor.addEventListener(
    'change',
    () =>
      void change({
        setting: 'decor',
        value: decor.value as 'none' | 'plant' | 'lantern',
      }),
  );
  outfit.addEventListener(
    'change',
    () =>
      void change({
        setting: 'outfit',
        value: outfit.value as 'none' | 'beanie' | 'scarf',
      }),
  );
  lighting.addEventListener(
    'change',
    () =>
      void change({
        setting: 'lighting',
        value: lighting.value === 'day' ? 'day' : 'auto',
      }),
  );
  pocketSize.addEventListener(
    'change',
    () =>
      void change({
        setting: 'pocketSize',
        value: (pocketSize.value === 'spacious'
          ? 'spacious'
          : 'compact') as PocketSizeMode,
      }),
  );
  keepAwakeFocus.addEventListener(
    'change',
    () =>
      void change({ setting: 'keepAwakeFocus', value: keepAwakeFocus.checked }),
  );
  const emitTools = () => {
    const value: ToolVisibility = {
      clipboard: toolClipboard.checked,
      files: toolFiles.checked,
      notes: toolNotes.checked,
      agents: toolAgents.checked,
      system: toolSystem.checked,
    };
    void change({ setting: 'tools', value });
  };
  for (const toggle of [
    toolClipboard,
    toolFiles,
    toolNotes,
    toolAgents,
    toolSystem,
  ]) {
    toggle.addEventListener('change', emitTools);
  }
  waterMinutes.addEventListener('change', () => {
    const value = Number(waterMinutes.value);
    if (isWaterInterval(value)) void change({ setting: 'waterMinutes', value });
  });
  presets.addEventListener('change', () => {
    const preset = FOCUS_PRESETS.find(({ label }) => label === presets.value);
    if (preset)
      void change({
        setting: 'focusPreset',
        value: {
          focusMinutes: preset.focusMinutes,
          breakMinutes: preset.breakMinutes,
        },
      });
  });
  for (const input of [focusMinutes, breakMinutes]) {
    input.addEventListener('change', () => {
      const value = {
        focusMinutes: focusMinutes.valueAsNumber,
        breakMinutes: breakMinutes.valueAsNumber,
      };
      if (isFocusPreset(value)) void change({ setting: 'focusPreset', value });
      else if (latest) {
        input.value = String(
          input === focusMinutes
            ? latest.progress.focusPreset.focusMinutes
            : latest.progress.focusPreset.breakMinutes,
        );
        announce(
          `Enter a whole number from ${input.min} to ${input.max}.`,
          true,
        );
      }
    });
  }
  previewWater.addEventListener('click', () => {
    void change({ setting: 'waterPreview', value: true });
  });
  for (const [setting, control] of [
    ['roaming', roam],
    ['ghost', ghost],
    ['sound', sound],
  ] as const) {
    control.addEventListener(
      'change',
      () => void change({ setting, value: control.checked }),
    );
  }
  login.addEventListener('change', () => {
    const enabled = login.checked;
    login.disabled = true;
    void invoke<Login>('set_launch_at_login', { enabled })
      .then(renderLogin)
      .catch((error: unknown) => {
        login.checked = !enabled;
        login.disabled = false;
        announce(errorMessage(error), true);
      });
  });

  let unlisten: (() => void) | undefined;
  if (isTauri()) {
    void listen<HabitatSettings>('habitat-settings', ({ payload }) =>
      render(payload),
    )
      .then((stop) => {
        if (stopped) stop();
        else unlisten = stop;
        return refreshHabitat();
      })
      .catch((error: unknown) => announce(errorMessage(error), true));
  } else {
    render({
      progress: freshProgress(),
      saveProblem: false,
      sound: false,
      error: null,
    });
  }

  return {
    section,
    async refresh() {
      if (isTauri())
        await Promise.all([
          refreshHabitat(),
          invoke<Login>('launch_at_login').then(renderLogin),
        ]);
    },
    dispose() {
      stopped = true;
      clearTimeout(pending);
      unlisten?.();
    },
  };
}
