import { SpiritEngine, formatCountdown, timerDuration } from '../engine/spirit';
import type { Mood } from '../engine/spirit';
import {
  awardCompletions,
  canEquip,
  canWear,
  decodeTools,
} from '../engine/progress';
import { localDay, recordFocusDay } from '../engine/focus-day';
import { isFocusPreset } from '../../website/shared/focus-presets';
import { companionNames, isCompanion } from '../engine/companions';
import { creditTask, dueReminders, type FocusTask } from '../engine/tasks';
import { WaterSchedule, isWaterInterval } from '../engine/water';
import { openProgressStore } from '../platform/progress-store';
import { Ambience } from '../audio/ambience';
import { AnimationClock } from '../rendering/animation-clock';
import {
  observeActivity,
  observePlay,
  observePouch,
  setPlayContext,
  setPlayCompanion,
  setPlayfulRoaming,
  startWaterWalk,
  returnWaterWalk,
  observeHover,
  observeCursor,
  observeDragging,
  observeAgentHover,
  observeFocus,
  observeVisibility,
  isDesktop,
  revealHabitat,
  setHabitatFocused,
  beginDrag,
  holdPetPointer,
  nudgeHabitat,
  setGhostMode,
  setWorking,
  observeGhost,
  updateHitMask,
  openBuddyPanel,
  openSettingsWindow,
  setCompanionOpen,
  setPetAlertInteractive,
  observeBuddyOpen,
  observeAgentBridge,
  observeIntegrationsChanged,
} from '../platform/desktop';
import {
  createCompanionPocket,
  type PocketTab,
  type PocketView,
} from '../buddy/companion';
import {
  dismissAgentAlert,
  readAgentBridge,
  readAgents,
  respondApproval,
  setKeepAwake,
} from '../buddy/api';
import { icon } from '../buddy/icons';
import type {
  AgentSession,
  AgentSnapshot,
  AskTarget,
  BridgeSnapshot,
} from '../buddy/model';
import { createPetAgentThought } from '../buddy/pet-agent';
import {
  observeHabitatSettings,
  publishHabitatSettings,
} from '../platform/settings';
import { createHabitatRenderer } from '../rendering/habitat';
import { restingPlay } from '../rendering/playful';

export async function mountApp(root: HTMLElement): Promise<() => void> {
  document.documentElement.classList.toggle('browser-preview', !isDesktop());
  document.documentElement.classList.remove('pocket-expanded');
  await setCompanionOpen(false);
  const store = await openProgressStore();
  let progress = store.data;
  let saveProblem = store.readOnly;
  const engine = new SpiritEngine(Date.now(), progress.activeFocus?.timer);
  const waterSchedule = new WaterSchedule();
  waterSchedule.configure(progress.waterMinutes, Date.now());
  const audio = new Ambience();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const habitat = document.createElement('div');
  habitat.className = 'habitat';
  const pet = document.createElement('button');
  pet.className = 'pet';
  pet.type = 'button';
  pet.disabled = true;
  pet.setAttribute('aria-expanded', 'false');
  pet.setAttribute('aria-controls', 'ember-pocket');
  pet.setAttribute('aria-haspopup', 'dialog');
  pet.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    void openBuddyPanel().catch(console.error);
  });
  pet.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      void changePocket(true, 'focus', 'command');
      return;
    }
    if (
      event.key.toLowerCase() === 'u' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      event.preventDefault();
      void openBuddyPanel().catch(console.error);
    }
  });
  const canvas = document.createElement('canvas');
  canvas.width = 110;
  canvas.height = 100;
  canvas.setAttribute('aria-hidden', 'true');
  pet.append(canvas);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'session-toggle';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Reset';
  reset.setAttribute('aria-label', 'Reset session without completion');
  let retrySave: ReturnType<typeof setTimeout> | undefined;
  const persist = async () => {
    clearTimeout(retrySave);
    reportSettings();
    let saved = true;
    try {
      await store.save(progress);
    } catch {
      saved = false;
    }
    if (!disposed) {
      saveProblem = !saved;
      pocket.setSaveProblem(saveProblem, store.readOnly);
      reportSettings();
      clearTimeout(retrySave);
      if (!saved && !store.readOnly)
        retrySave = setTimeout(() => void persist(), 5000);
    }
    return saved;
  };
  const moodLabel = document.createElement('p');
  moodLabel.className = 'mood-label';
  const moodDot = document.createElement('span');
  moodDot.className = 'mood-dot';
  moodDot.setAttribute('aria-hidden', 'true');
  const moodText = document.createElement('span');
  moodLabel.append(moodDot, moodText);
  const waterCue = document.createElement('div');
  waterCue.className = 'water-break-cue';
  waterCue.setAttribute('aria-hidden', 'true');
  const waterText = document.createElement('span');
  waterText.textContent = 'Time for a water break';
  waterCue.append(icon('water'), waterText);
  const pouchCue = document.createElement('div');
  pouchCue.className = 'pouch-cue';
  pouchCue.setAttribute('aria-hidden', 'true');
  const pouchText = document.createElement('span');
  pouchCue.append(icon('files'), pouchText);
  const agentThought = createPetAgentThought({
    async onApprove(id, decision) {
      await respondApproval(id, decision);
      if (decision === 'allow' && engine.interact(Date.now())) {
        moodStartedAt = performance.now();
        clearTimeout(greetingEnd);
        greetingEnd = setTimeout(render, 1800);
        audio.chime();
      }
      void updateBridge();
    },
    async onDismissAlert(id) {
      await dismissAgentAlert(id);
      void updateBridge();
    },
    onReply(target: AskTarget) {
      pocket.setAskTarget(target);
      void changePocket(true, 'agents', 'ask');
    },
  });
  const announcement = document.createElement('span');
  announcement.className = 'sr-only';
  announcement.setAttribute('role', 'status');
  habitat.append(
    pet,
    moodLabel,
    waterCue,
    pouchCue,
    agentThought.label,
    agentThought.pair,
    agentThought.bubble,
    announcement,
  );
  root.replaceChildren(habitat);

  let companionOpen = false;
  let pocketBusy = false;
  let focusTask = progress.activeFocus?.taskId ?? null;
  let nextReminder: FocusTask | undefined;
  let soundedReminder = '';
  let showWater = false;
  let previewingWater = false;
  let pouchHovered = false;
  let recentFiles = 0;
  let pouchStatus = '';
  let pouchCueTimer: ReturnType<typeof setTimeout> | undefined;
  let waterLaunchPending = false;
  let browserWaterUntil = 0;
  let latestSnapshot: AgentSnapshot | null = null;
  let latestBridge: BridgeSnapshot | null = null;
  let bridgeReadPending = false;
  let lastAlertInteractive: boolean | undefined;
  let bridgeSeeded = false;
  const seenBridgeIds = new Set<string>();
  let handoff: AgentSession | undefined;
  let keepAwakeActive = false;
  let focusHeldAwake = false;
  const dismissedHandoffs = new Set<string>();
  const handoffKey = (item: AgentSession) =>
    `${item.agent}:${item.session}:${item.updatedAt}`;
  async function syncPocketSize() {
    const spacious = progress.pocketSize === 'spacious';
    pocket.setPocketSize(progress.pocketSize);
    document.documentElement.classList.toggle('pocket-spacious', spacious);
    if (companionOpen && !pocketBusy) {
      pocketBusy = true;
      try {
        await setCompanionOpen(true, spacious);
      } catch (error) {
        console.error('Pocket resize failed:', error);
      } finally {
        pocketBusy = false;
      }
    }
  }
  const pocket = createCompanionPocket(() => void changePocket(false), {
    toggle,
    reset,
    tasks: {
      save(items: FocusTask[]) {
        progress = { ...progress, tasks: items };
        render();
        return persist();
      },
      start(id: string) {
        const now = Date.now();
        render();
        if (
          engine.read(now).timer ||
          !progress.tasks.some((task) => task.id === id && !task.done)
        )
          return false;
        focusTask = id;
        engine.toggleTimer(now, progress.focusPreset);
        render();
        return true;
      },
    },
    dismissHandoff(item) {
      dismissedHandoffs.add(handoffKey(item));
      showAgentSignals(latestSnapshot);
      render();
    },
    async replayAbility() {
      if (pocketBusy) return;
      await changePocket(false);
      if (!companionOpen) replayAbility();
    },
    async replayTrick() {
      if (pocketBusy) return;
      await changePocket(false);
      if (!companionOpen) replayTrick();
    },
    async headPat() {
      if (pocketBusy) return;
      await changePocket(false);
      if (!companionOpen) triggerHeadPat();
    },
    water(action) {
      if (pocketBusy) return;
      if (!previewingWater) waterSchedule.respond(action, Date.now());
      browserWaterUntil = 0;
      if (isDesktop()) void returnWaterWalk().catch(console.error);
      void changePocket(false);
    },
    togglePocketSize() {
      progress = {
        ...progress,
        pocketSize: progress.pocketSize === 'spacious' ? 'compact' : 'spacious',
      };
      void syncPocketSize();
      void persist();
    },
    selectPreset(preset) {
      if (!isFocusPreset(preset)) return;
      progress = { ...progress, focusPreset: preset };
      pocket.setFocusPreset(preset);
      render();
      void persist();
    },
    selectCompanion(id) {
      if (!isCompanion(id)) return;
      progress = { ...progress, companion: id };
      updateCompanion();
      enqueue(() => setPlayCompanion(id));
      renderer.replayAbility();
      render();
      void persist();
    },
    openSettings() {
      void openSettingsWindow().catch(console.error);
    },
    refreshAgents() {
      void updateAgentCue();
      void updateBridge();
    },
    getWellness() {
      return {
        waterEnabled: progress.waterMinutes !== 0,
        keepAwakeFocus: progress.keepAwakeFocus,
      };
    },
    async allowWellness(enabled: boolean) {
      progress = {
        ...progress,
        waterMinutes: enabled ? progress.waterMinutes || 60 : 0,
        keepAwakeFocus: enabled,
      };
      waterSchedule.configure(progress.waterMinutes, Date.now());
      if (!enabled && focusHeldAwake) {
        focusHeldAwake = false;
        keepAwakeActive = false;
        habitat.classList.remove('is-awake');
        await setKeepAwake(false).catch(() => {});
      }
      render();
      await persist();
    },
    isSetupDone() {
      return progress.setupDone;
    },
    markSetupDone() {
      if (progress.setupDone) return;
      progress = { ...progress, setupDone: true };
      void persist();
    },
    onAwakeChange(status) {
      keepAwakeActive = status.active;
      if (!status.active) focusHeldAwake = false;
      habitat.classList.toggle('is-awake', status.active);
    },
  });
  habitat.append(pocket.sheet);
  function updateCompanion() {
    const id = progress.companion;
    const name = companionNames[id];
    pet.setAttribute(
      'aria-label',
      `${id === 'ember' ? 'Ember fox' : name} · pocket`,
    );
    pet.title = `Click ${name} to open the pocket. Hover and stroke to pet, Shift+Click for signature action, or right-click for clipboard.`;
    pet.setAttribute(
      'aria-description',
      `Drag ${name} or use the arrow keys to move. Stroke to pet, Shift+Click or press P for signature ability, T for trick, H for head-pat, or right-click / U for clipboard.`,
    );
    habitat.dataset.companion = id;
    habitat.dataset.pocketTheme = id;
    pocket.setCompanion(id);
  }
  updateCompanion();
  pocket.setPocketSize(progress.pocketSize);
  pocket.setTools(progress.tools);
  pocket.setFocusPreset(progress.focusPreset);
  document.documentElement.classList.toggle(
    'pocket-spacious',
    progress.pocketSize === 'spacious',
  );
  async function changePocket(
    open: boolean,
    tab: PocketTab = 'focus',
    view?: PocketView,
  ) {
    if (pocketBusy) return;
    if (open && companionOpen) {
      pocket.setOpen(true, tab, view);
      return;
    }
    if (!open && !companionOpen) return;
    pocketBusy = true;
    try {
      if (!open) {
        habitat.classList.remove('companion-open');
        pocket.sheet.inert = true;
        if (!motion.matches) {
          // Keep the native window expanded until the thought has faded out.
          const effects = pocket.sheet.getAnimations();
          await Promise.allSettled(effects.map((effect) => effect.finished));
        }
      }
      await setCompanionOpen(open, progress.pocketSize === 'spacious');
      document.documentElement.classList.toggle('pocket-expanded', open);
      companionOpen = open;
      habitat.classList.toggle('companion-open', open);
      pocket.setOpen(open, tab, view);
      pet.setAttribute('aria-expanded', String(open));
      render();
    } catch (error) {
      habitat.classList.toggle('companion-open', companionOpen);
      pocket.sheet.inert = !companionOpen;
      moodText.textContent = 'The pocket could not open. Try again.';
      console.error('Pocket update failed:', error);
    } finally {
      pocketBusy = false;
      if (!companionOpen) pet.focus({ preventScroll: true });
    }
  }
  const unsubscribePocket = await observeBuddyOpen((tab) => {
    if (tab === 'close') {
      void changePocket(false);
      return;
    }
    if (tab === 'setup') {
      void changePocket(true, 'focus', 'setup');
      return;
    }
    if (
      ['focus', 'clipboard', 'files', 'notes', 'agents', 'system'].includes(tab)
    )
      void changePocket(
        true,
        tab as PocketTab,
        tab === 'focus' && nextReminder ? 'reminder' : undefined,
      );
  });

  const renderer = await createHabitatRenderer(canvas, {
    onBliss() {
      audio.chime();
    },
  });
  function replayAbility() {
    renderer.replayAbility();
    redrawAppearance();
  }
  function replayTrick() {
    renderer.replayTrick();
    redrawAppearance();
  }
  function triggerHeadPat() {
    renderer.triggerHeadPat();
    redrawAppearance();
  }
  let press: { x: number; y: number } | undefined;
  let dragged = false;
  pet.addEventListener('pointerdown', (event) => {
    dragged = false;
    if (!isDesktop() || event.button !== 0) return;
    press = { x: event.screenX, y: event.screenY };
    pet.setPointerCapture(event.pointerId);
    void holdPetPointer().catch(console.error);
  });
  const endPress = () => {
    press = undefined;
  };
  pet.addEventListener('pointerup', endPress);
  pet.addEventListener('pointercancel', endPress);
  pet.addEventListener('lostpointercapture', endPress);
  pet.addEventListener('pointermove', (event) => {
    if (
      press &&
      Math.hypot(event.screenX - press.x, event.screenY - press.y) >= 4
    ) {
      endPress();
      dragged = true;
      void beginDrag().catch(console.error);
      return;
    }
    if (!isDesktop()) {
      const bounds = pet.getBoundingClientRect();
      const nx = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
      const ny = ((event.clientY - bounds.top) / bounds.height - 0.72) * 2;
      renderer.setPointer({ x: nx, y: ny, inside: true, near: true });
    }
  });
  pet.addEventListener('pointerleave', () => {
    if (!isDesktop()) renderer.setPointer(null);
  });
  pet.addEventListener('auxclick', (event) => {
    if (event.button !== 1) return;
    event.preventDefault();
    replayTrick();
  });
  let play = restingPlay();
  let playStartedAt = performance.now();
  let playReceivedAt = performance.now();
  let quietPlay = true;
  let lastPlayContext = '';
  let disposed = false;
  let hovering = false;
  let windowFocused = false;
  let habitatFocused = false;
  let lastMood: Mood | undefined;
  let lastAppearance = '';
  let wasWorking: boolean | undefined;
  let moodStartedAt = performance.now();
  let lastMask: number[] | undefined;
  let completed = 0;
  let habitatVisible = false;
  let idleSeconds: number | null = null;
  let lastAnnouncement = '';
  let greetingEnd: ReturnType<typeof setTimeout> | undefined;
  let agent: AgentSession | null = null;
  let agentCue: AgentSession['status'] = 'idle';
  let agentAnnouncement = '';
  let cueReadPending = false;
  // Serialize native updates so older masks or hover commands cannot overtake new ones.
  let updates = Promise.resolve();
  const enqueue = (operation: () => Promise<void>) => {
    updates = updates
      .then(() => {
        if (!disposed) return operation();
      })
      .catch((error: unknown) => {
        console.error('Desktop update failed:', error);
        moodLabel.title =
          'A desktop update failed. Quit from the tray and reopen.';
      });
  };
  const updateAttention = () => {
    const focused =
      (isDesktop() ? windowFocused : document.hasFocus()) &&
      habitat.matches(':focus-within');
    habitat.classList.toggle('show-thought', hovering || focused);
    if (focused !== habitatFocused) {
      habitatFocused = focused;
      enqueue(() => setHabitatFocused(focused));
    }
  };
  habitat.addEventListener('pointerenter', () => {
    if (isDesktop()) return;
    hovering = true;
    updateAttention();
  });
  habitat.addEventListener('pointerleave', () => {
    if (isDesktop()) return;
    hovering = false;
    updateAttention();
  });
  habitat.addEventListener('focusin', updateAttention);
  habitat.addEventListener('focusout', () => queueMicrotask(updateAttention));
  window.addEventListener('focus', updateAttention);
  window.addEventListener('blur', updateAttention);

  const render = (initial = false): number[] | undefined => {
    const now = Date.now();
    const date = new Date(now);
    const snapshot = engine.read(now, date.getHours() * 60 + date.getMinutes());
    const due = dueReminders(progress.tasks, now);
    const waterBeat = play.water ?? (now < browserWaterUntil ? 'offer' : null);
    showWater =
      due.length === 0 && (waterBeat === 'walk' || waterBeat === 'offer');
    waterCue.dataset.beat = showWater ? waterBeat! : '';
    habitat.classList.toggle('has-water-visit', showWater);
    habitat.classList.toggle('has-pouch-cue', pouchHovered || !!pouchStatus);
    habitat.classList.toggle('pouch-catching', pouchHovered);
    pouchText.textContent = pouchHovered ? 'Drop to tuck away' : pouchStatus;
    const working = snapshot.mood === 'Working' && !showWater;
    quietPlay =
      companionOpen ||
      pouchHovered ||
      due.length > 0 ||
      agentThought.isInteractive() ||
      agentCue === 'needsInput' ||
      agentCue === 'working' ||
      snapshot.mood === 'Happy' ||
      (snapshot.timer?.phase === 'Focus' &&
        snapshot.timer.status === 'running');
    const alertInteractive =
      agentThought.isInteractive() &&
      !companionOpen &&
      !showWater &&
      !pouchHovered &&
      !pouchStatus &&
      due.length === 0;
    habitat.classList.toggle('has-pet-alert', alertInteractive);
    if (lastAlertInteractive !== alertInteractive) {
      lastAlertInteractive = alertInteractive;
      enqueue(() => setPetAlertInteractive(alertInteractive));
    }
    if (
      habitatVisible &&
      !companionOpen &&
      !pouchHovered &&
      due.length === 0 &&
      !waterBeat &&
      (idleSeconds === null || idleSeconds < 300) &&
      !(
        snapshot.timer?.phase === 'Focus' && snapshot.timer.status === 'running'
      ) &&
      waterSchedule.due(now)
    ) {
      void beginWater(false).catch((error: unknown) => {
        waterSchedule.respond('skip', now);
        console.error('Water walk could not start:', error);
      });
    }
    const playContext = `${quietPlay}:${motion.matches}`;
    if (lastPlayContext !== playContext) {
      lastPlayContext = playContext;
      enqueue(() => setPlayContext(quietPlay, motion.matches));
    }
    if (wasWorking !== working) {
      wasWorking = working;
      enqueue(() => setWorking(working));
    }
    const displayMood: Mood =
      snapshot.timer?.status === 'running'
        ? snapshot.mood
        : agentCue === 'working'
          ? 'Working'
          : agentCue === 'needsInput'
            ? 'Idle'
            : snapshot.mood;
    let mask: number[] | undefined;
    const appearanceKey = JSON.stringify({
      ...appearance(),
      play: { ...play, elapsedMs: 0 },
    });
    if (lastMood !== displayMood || lastAppearance !== appearanceKey) {
      if (lastMood !== displayMood) moodStartedAt = performance.now();
      lastAppearance = appearanceKey;
      mask = renderer.draw(
        displayMood,
        performance.now() - moodStartedAt,
        motion.matches,
        appearance(),
      );
      lastMask = mask;
      if (!initial) enqueue(() => updateHitMask(mask!));
      lastMood = displayMood;
    }
    const earned = snapshot.completedFocusSessions - completed;
    if (earned && snapshot.lastFocusCompletedAt !== null) {
      if (!initial) {
        audio.chime(true);
        renderer.replayAbility();
      }
      progress = {
        ...awardCompletions(progress, earned),
        tasks: creditTask(progress.tasks, focusTask, earned),
        focusDay: recordFocusDay(
          progress.focusDay,
          snapshot.lastFocusCompletedAt,
          progress.tasks,
          focusTask,
        ),
      };
    }
    completed = snapshot.completedFocusSessions;
    const timer = snapshot.timer;
    const focusingNow = timer?.phase === 'Focus' && timer.status === 'running';
    if (progress.keepAwakeFocus && focusingNow && !keepAwakeActive) {
      focusHeldAwake = true;
      keepAwakeActive = true;
      habitat.classList.add('is-awake');
      void setKeepAwake(true).catch(() => {
        focusHeldAwake = false;
        keepAwakeActive = false;
        habitat.classList.remove('is-awake');
      });
    } else if (focusHeldAwake && !focusingNow) {
      focusHeldAwake = false;
      keepAwakeActive = false;
      habitat.classList.remove('is-awake');
      void setKeepAwake(false).catch(() => {});
    }
    if (timer?.phase !== 'Focus') focusTask = null;
    const checkpoint = engine.checkpoint();
    const previousFocus = progress.activeFocus;
    if (
      earned ||
      checkpoint !== (previousFocus?.timer ?? null) ||
      focusTask !== (previousFocus?.taskId ?? null)
    ) {
      progress = {
        ...progress,
        activeFocus: checkpoint
          ? { timer: checkpoint, taskId: focusTask }
          : null,
      };
      // Save the timer transition and its completion credit together.
      void persist();
    }
    const task = progress.tasks.find((item) => item.id === focusTask);
    const label = timer
      ? timer.status === 'paused'
        ? 'Resume'
        : 'Pause'
      : 'Start';
    toggle.textContent = label;
    toggle.setAttribute(
      'aria-label',
      `${label} ${timer?.phase.toLowerCase() ?? 'focus'} session`,
    );
    toggle.title = timer
      ? `${timer.phase} ${timer.status}`
      : `Start a ${progress.focusPreset.focusMinutes}-minute focus session`;
    reset.disabled = !timer;
    habitat.dataset.mood = snapshot.mood;
    const duration =
      timer?.durationMs ?? timerDuration('Focus', progress.focusPreset);
    pocket.update(
      formatCountdown(timer?.remainingMs ?? duration),
      timer?.phase ?? 'Focus',
      Math.max(0, Math.min(1, 1 - (timer?.remainingMs ?? duration) / duration)),
      timer?.status ?? 'ready',
      task,
    );
    nextReminder = due[0];
    const reminderSignal = nextReminder
      ? `${nextReminder.id}:${nextReminder.remindAt}`
      : '';
    if (
      habitatVisible &&
      reminderSignal &&
      reminderSignal !== soundedReminder
    ) {
      audio.chime();
      soundedReminder = reminderSignal;
    }
    habitat.classList.toggle('has-task-reminder', !!nextReminder);
    pocket.setTasks(
      progress.tasks,
      focusTask,
      timer === null,
      store.readOnly,
      due,
      progress.focusPreset.focusMinutes,
    );
    pocket.setToday(progress.focusDay, progress.tasks, localDay(now));
    pocket.setWaterSnooze(!previewingWater && progress.waterMinutes !== 0);
    toggle.setAttribute('aria-pressed', String(timer?.status === 'running'));
    const playLabels = {
      rest: 'Taking a breather',
      walk: 'Out for a stroll',
      climbUp: 'Climbing up',
      climbDown: 'Climbing down',
      cling: 'Holding on',
      run: 'Feeling speedy',
      pounce: 'Feeling playful',
      hide: 'Hide and seek',
      peek: 'Peekaboo',
    };
    const liveStatus = renderer.getStatusLabel();
    moodText.textContent = nextReminder
      ? `Reminder · ${nextReminder.title}`
      : liveStatus
        ? liveStatus
        : play.roaming
          ? playLabels[play.action]
          : `${snapshot.mood === 'TeaBreak' ? 'Tea break' : snapshot.mood}${timer?.status === 'paused' ? ' · paused' : ''}${keepAwakeActive ? ' · Awake' : ''}`;
    moodLabel.title = snapshot.activityAvailable
      ? 'System idle time is available; no input content is collected.'
      : 'System activity unavailable. Manual focus sessions still work.';
    const thought = pouchHovered
      ? 'Drop to tuck away'
      : pouchStatus ||
        (nextReminder
          ? `Reminder for ${nextReminder.title}`
          : waterBeat === 'offer'
            ? 'Time for a water break'
            : agentAnnouncement ||
              (play.roaming
                ? `${companionNames[progress.companion]} is playing`
                : snapshot.mood));
    const message = `${thought}. ${timer ? `${timer.phase} ${timer.status}.` : 'No focus session running.'}`;
    if (message !== lastAnnouncement) {
      announcement.textContent = message;
      lastAnnouncement = message;
    }
    return mask;
  };
  async function beginWater(preview: boolean): Promise<boolean> {
    const now = Date.now();
    if (
      waterLaunchPending ||
      companionOpen ||
      play.water ||
      now < browserWaterUntil
    )
      return false;
    waterLaunchPending = true;
    const previousPreview = previewingWater;
    previewingWater = preview;
    try {
      if (isDesktop()) {
        if (!(await startWaterWalk(preview))) {
          previewingWater = previousPreview;
          return false;
        }
      } else {
        browserWaterUntil = now + 12_000;
      }
      if (!preview) waterSchedule.respond('skip', now);
      return true;
    } catch (error) {
      previewingWater = previousPreview;
      throw error;
    } finally {
      waterLaunchPending = false;
    }
  }
  const appearance = () => {
    const hour = new Date().getHours();
    const now = performance.now();
    const maxDuration =
      play.durationMs && Number.isFinite(play.durationMs)
        ? play.durationMs + 200
        : 12_000;
    const rawElapsed = Math.max(0, now - playStartedAt);
    const clampedElapsed = play.roaming
      ? Math.min(rawElapsed, maxDuration)
      : rawElapsed;
    const extrapolationMs = Math.max(0, Math.min(180, now - playReceivedAt));
    return {
      play: {
        ...play,
        elapsedMs: clampedElapsed,
        gaitMs:
          play.gaitMs === undefined
            ? undefined
            : play.gaitMs + extrapolationMs * (play.gaitRate ?? 0),
      },
      outfit: progress.outfit,
      decor: progress.decor,
      companion: progress.companion,
      night: progress.lighting === 'auto' && (hour >= 18 || hour < 6),
    };
  };
  const reportSettings = (error: string | null = null) => {
    const {
      version,
      companion,
      outfit,
      ghost,
      completedFocusSessions,
      decor,
      lighting,
      waterMinutes,
      focusPreset,
      roaming,
      pocketSize,
      keepAwakeFocus,
      tools,
    } = progress;
    const snapshot = {
      progress: {
        version,
        companion,
        outfit,
        ghost,
        completedFocusSessions,
        decor,
        lighting,
        waterMinutes,
        focusPreset,
        roaming,
        pocketSize,
        keepAwakeFocus,
        tools,
      },
      saveProblem,
      sound: audio.enabled,
      error,
    };
    enqueue(() => publishHabitatSettings(snapshot));
  };
  const unsubscribePlay = await observePlay((snapshot) => {
    const waterChanged = play.water !== snapshot.water;
    play = snapshot;
    playReceivedAt = performance.now();
    playStartedAt = playReceivedAt - snapshot.elapsedMs;
    if (waterChanged && habitatVisible) render();
  });
  const unsubscribeFocus = await observeFocus((focused) => {
    windowFocused = focused;
    updateAttention();
  });
  const unsubscribeHover = await observeHover((inside) => {
    hovering = inside;
    updateAttention();
  });
  const unsubscribeCursor = await observeCursor((cursor) => {
    renderer.setPointer(cursor);
  });
  const unsubscribeDragging = await observeDragging((activeDrag) => {
    renderer.setDragging(activeDrag);
  });
  const unsubscribeAgentHover = await observeAgentHover((inside) =>
    agentThought.pair.classList.toggle('is-hovered', inside),
  );
  const unsubscribeGhost = await observeGhost((ghost) =>
    habitat.classList.toggle('ghosted', ghost),
  );
  const unsubscribePouch = await observePouch(
    (hovered) => {
      pouchHovered = hovered;
      renderer.setCatchReady(hovered);
      render();
    },
    ({ added, error }) => {
      clearTimeout(pouchCueTimer);
      recentFiles = added;
      pouchStatus = added
        ? `${added} ${added === 1 ? 'file' : 'files'} tucked away`
        : (error ?? '');
      if (added) {
        renderer.setCatchReady(false);
        renderer.triggerHeadPat();
      }
      if (added && engine.interact(Date.now())) {
        moodStartedAt = performance.now();
        clearTimeout(greetingEnd);
        greetingEnd = setTimeout(render, 2000);
      }
      if (added) {
        pouchCue.classList.remove('pouch-caught');
        requestAnimationFrame(() => pouchCue.classList.add('pouch-caught'));
      }
      pocket.pouchChanged(added, error);
      render();
      pouchCueTimer = setTimeout(() => {
        recentFiles = 0;
        pouchStatus = '';
        render();
      }, 5000);
    },
  );
  try {
    await setGhostMode(progress.ghost);
    await setPlayCompanion(progress.companion);
    await setPlayfulRoaming(progress.roaming);
    pocket.setSaveProblem(saveProblem, store.readOnly);
    await revealHabitat(render(true)!);
  } catch (error) {
    unsubscribePlay();
    unsubscribeFocus();
    unsubscribeHover();
    unsubscribeCursor();
    unsubscribeDragging();
    unsubscribeAgentHover();
    unsubscribeGhost();
    unsubscribePouch();
    throw error;
  }
  const unsubscribeActivity = await observeActivity((reading) => {
    idleSeconds = reading.idleSeconds;
    engine.observeActivity(reading, Date.now());
    render();
  });
  let lastLabelShown: string | null = null;
  const animation = new AnimationClock((time, reduced) => {
    const mask = renderer.draw(
      lastMood ?? 'Idle',
      time - moodStartedAt,
      reduced,
      appearance(),
    );
    const liveLabel = renderer.getStatusLabel();
    if (liveLabel !== lastLabelShown) {
      lastLabelShown = liveLabel;
      if (liveLabel && !nextReminder) moodText.textContent = liveLabel;
      else render();
    }
    if (mask !== lastMask) {
      lastMask = mask;
      enqueue(() => updateHitMask(mask));
    }
  });
  const syncMotion = () => {
    animation.setState(habitatVisible, motion.matches);
    enqueue(() => setPlayContext(quietPlay, motion.matches));
  };
  motion.addEventListener('change', syncMotion);
  const unsubscribeVisibility = await observeVisibility((visible) => {
    habitatVisible = visible;
    audio.setVisible(visible);
    syncMotion();
  });
  pet.addEventListener('click', (event) => {
    if (dragged && event.detail > 0) return;
    // Direct stationary interactions without opening the pocket!
    if (event.shiftKey) {
      replayAbility();
      audio.chime();
      return;
    }
    if (event.altKey) {
      replayTrick();
      return;
    }
    if (engine.interact(Date.now())) {
      moodStartedAt = performance.now();
      clearTimeout(greetingEnd);
      greetingEnd = setTimeout(render, 2000);
      audio.chime();
    }
    render();
    const liveAgent =
      agentCue === 'working' ||
      agentCue === 'needsInput' ||
      agentCue === 'error';
    const hasBridgeAlert = Boolean(
      latestBridge?.approvals.length || latestBridge?.alerts.length,
    );
    const view = nextReminder
      ? 'reminder'
      : showWater
        ? 'water'
        : hasBridgeAlert
          ? 'ask'
          : handoff
            ? 'handoffs'
            : undefined;
    const tab =
      nextReminder || showWater
        ? 'focus'
        : recentFiles
          ? 'files'
          : hasBridgeAlert || handoff || liveAgent
            ? 'agents'
            : 'focus';
    void changePocket(!companionOpen, tab, view);
  });
  pet.disabled = false;
  toggle.addEventListener('click', () => {
    engine.toggleTimer(Date.now(), progress.focusPreset);
    render();
  });
  reset.addEventListener('click', () => {
    engine.resetTimer(Date.now());
    render();
  });
  const redrawAppearance = () => {
    const mask = renderer.draw(
      lastMood ?? 'Idle',
      performance.now() - moodStartedAt,
      motion.matches,
      appearance(),
    );
    lastMask = mask;
    enqueue(() => updateHitMask(mask));
  };
  pet.addEventListener('keydown', (event) => {
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-24, 0],
      ArrowRight: [24, 0],
      ArrowUp: [0, -24],
      ArrowDown: [0, 24],
    };
    if (
      event.key.toLowerCase() === 'p' &&
      !event.repeat &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      replayAbility();
    } else if (
      event.key.toLowerCase() === 't' &&
      !event.repeat &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      replayTrick();
    } else if (
      event.key.toLowerCase() === 'h' &&
      !event.repeat &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      triggerHeadPat();
    }
    if (delta[event.key]) {
      event.preventDefault();
      void nudgeHabitat(...delta[event.key]).catch(console.error);
    }
  });
  let settingsUpdates = Promise.resolve();
  const unsubscribeSettings = await observeHabitatSettings((change) => {
    settingsUpdates = settingsUpdates
      .then(async () => {
        if (disposed) return;
        switch (change.setting) {
          case 'companion':
            if (!isCompanion(change.value))
              throw new Error('That companion is unavailable.');
            progress = { ...progress, companion: change.value };
            updateCompanion();
            enqueue(() => setPlayCompanion(change.value));
            renderer.replayAbility();
            render();
            void persist();
            return;
          case 'waterMinutes':
            if (!isWaterInterval(change.value)) return;
            progress = { ...progress, waterMinutes: change.value };
            waterSchedule.configure(change.value, Date.now());
            void persist();
            return;
          case 'waterPreview':
            if (!(await beginWater(true)))
              throw new Error(
                'Close the companion pocket and try the water preview again.',
              );
            break;
          case 'sound':
            await audio.setEnabled(change.value);
            break;
          case 'roaming':
            await setPlayfulRoaming(change.value);
            progress = { ...progress, roaming: change.value };
            void persist();
            return;
          case 'focusPreset':
            if (!isFocusPreset(change.value))
              throw new Error('Choose valid focus and break durations.');
            progress = { ...progress, focusPreset: change.value };
            pocket.setFocusPreset(change.value);
            render();
            void persist();
            return;
          case 'pocketSize':
            progress = {
              ...progress,
              pocketSize: change.value === 'spacious' ? 'spacious' : 'compact',
            };
            await syncPocketSize();
            void persist();
            return;
          case 'keepAwakeFocus':
            progress = { ...progress, keepAwakeFocus: Boolean(change.value) };
            if (!progress.keepAwakeFocus && focusHeldAwake) {
              focusHeldAwake = false;
              keepAwakeActive = false;
              habitat.classList.remove('is-awake');
              void setKeepAwake(false).catch(() => {});
            }
            render();
            void persist();
            return;
          case 'tools': {
            const nextTools = decodeTools(change.value);
            progress = { ...progress, tools: nextTools };
            pocket.setTools(nextTools);
            void persist();
            return;
          }
          case 'ghost':
            await setGhostMode(change.value);
            progress = { ...progress, ghost: change.value };
            persist();
            return;
          case 'decor':
            if (!canEquip(progress, change.value))
              throw new Error(
                'Complete more focus sessions to unlock this decor.',
              );
            progress = { ...progress, decor: change.value };
            persist();
            redrawAppearance();
            return;
          case 'outfit':
            if (!canWear(progress, change.value))
              throw new Error(
                'Complete more focus sessions to unlock this outfit.',
              );
            progress = { ...progress, outfit: change.value };
            persist();
            redrawAppearance();
            return;
          case 'lighting':
            progress = { ...progress, lighting: change.value };
            persist();
            redrawAppearance();
            return;
        }
        reportSettings();
      })
      .catch((error: unknown) =>
        reportSettings(error instanceof Error ? error.message : String(error)),
      );
  });
  reportSettings();
  const interval = setInterval(render, 1000);
  function showAgentSignals(snapshot: AgentSnapshot | null) {
    latestSnapshot = snapshot;
    const signals = snapshot?.handoffs ?? [];
    const currentKeys = new Set(signals.map(handoffKey));
    for (const key of dismissedHandoffs)
      if (!currentKeys.has(key)) dismissedHandoffs.delete(key);
    const handoffs = signals.filter(
      (item) => !dismissedHandoffs.has(handoffKey(item)),
    );
    handoff = handoffs[0];
    const visible = snapshot ? { ...snapshot, handoffs } : null;
    habitat.classList.toggle('has-agent-handoff', !!handoff);
    agentAnnouncement = agentThought.update(visible);
    pocket.setAgents(visible);
  }
  const updateAgentCue = async () => {
    if (disposed || cueReadPending) return;
    cueReadPending = true;
    try {
      const snapshot = await readAgents();
      if (disposed) return;
      const next = snapshot.cue?.status ?? 'idle';
      if (
        next === 'done' &&
        (agentCue !== 'done' || snapshot.cue?.session !== agent?.session) &&
        engine.interact(Date.now())
      ) {
        moodStartedAt = performance.now();
        clearTimeout(greetingEnd);
        greetingEnd = setTimeout(render, 2000);
      }
      agent = snapshot.cue;
      agentCue = next;
      habitat.dataset.agent = next;
      showAgentSignals(snapshot);
      render();
    } catch {
      if (disposed) return;
      agent = null;
      agentCue = 'idle';
      habitat.dataset.agent = 'idle';
      showAgentSignals(null);
      render();
    } finally {
      cueReadPending = false;
    }
  };
  const updateBridge = async () => {
    if (disposed || bridgeReadPending) return;
    bridgeReadPending = true;
    try {
      const bridge = await readAgentBridge();
      if (disposed) return;
      const incoming = [
        ...bridge.approvals.map((a) => `apr:${a.id}`),
        ...bridge.alerts.map((a) => `alt:${a.id}`),
      ];
      let hasNew = false;
      for (const id of incoming) {
        if (!seenBridgeIds.has(id)) {
          seenBridgeIds.add(id);
          if (bridgeSeeded) hasNew = true;
        }
      }
      bridgeSeeded = true;
      if (seenBridgeIds.size > 128) {
        seenBridgeIds.clear();
        for (const id of incoming) seenBridgeIds.add(id);
      }
      if (hasNew) {
        audio.chime(bridge.alerts[0]?.level === 'success');
        renderer.triggerAlert();
        if (engine.interact(Date.now())) {
          moodStartedAt = performance.now();
          clearTimeout(greetingEnd);
          greetingEnd = setTimeout(render, 2000);
        }
      }
      latestBridge = bridge;
      agentAnnouncement = agentThought.updateBridge(bridge);
      pocket.setBridge(bridge);
      render();
    } catch {
      if (disposed) return;
      latestBridge = null;
      agentThought.updateBridge(null);
      pocket.setBridge(null);
    } finally {
      bridgeReadPending = false;
    }
  };
  void updateAgentCue();
  void updateBridge();
  const agentInterval = setInterval(() => {
    void updateAgentCue();
    void updateBridge();
  }, 2500);
  const unsubscribeBridge = await observeAgentBridge(() => {
    void updateBridge();
    void updateAgentCue();
  });
  const unsubscribeIntegrations = await observeIntegrationsChanged(() => {
    void updateAgentCue();
    void updateBridge();
  });
  const dispose = () => {
    disposed = true;
    clearInterval(interval);
    clearInterval(agentInterval);
    unsubscribeBridge();
    unsubscribeIntegrations();
    clearTimeout(greetingEnd);
    clearTimeout(pouchCueTimer);
    clearTimeout(retrySave);
    unsubscribePlay();
    unsubscribePocket();
    unsubscribeSettings();
    pocket.dispose();
    unsubscribeFocus();
    unsubscribeHover();
    unsubscribeCursor();
    unsubscribeDragging();
    unsubscribeAgentHover();
    unsubscribeGhost();
    unsubscribePouch();
    unsubscribeActivity();
    unsubscribeVisibility();
    motion.removeEventListener('change', syncMotion);
    animation.dispose();
    audio.dispose();
    window.removeEventListener('focus', updateAttention);
    window.removeEventListener('blur', updateAttention);
    window.removeEventListener('beforeunload', dispose);
  };
  window.addEventListener('beforeunload', dispose);
  return dispose;
}
