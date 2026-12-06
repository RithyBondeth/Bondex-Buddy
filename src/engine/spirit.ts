import {
  DEFAULT_FOCUS_PRESET,
  type FocusPreset,
} from '../../website/shared/focus-presets';

export type Mood = 'Idle' | 'Working' | 'Sleeping' | 'TeaBreak' | 'Happy';
export type TimerPhase = 'Focus' | 'Break';

export const FOCUS_MS = DEFAULT_FOCUS_PRESET.focusMinutes * 60_000;
export const BREAK_MS = DEFAULT_FOCUS_PRESET.breakMinutes * 60_000;
const ACTIVE_SECONDS = 5;
const STALE_ACTIVITY_MS = 15_000;

export interface ActivityReading {
  idleSeconds: number | null;
  sampledAtMs: number;
}

export interface TimerCheckpoint {
  phase: TimerPhase;
  preset: FocusPreset;
  timing:
    | { status: 'running'; deadline: number }
    | { status: 'paused'; remainingMs: number };
}

export function timerDuration(phase: TimerPhase, preset: FocusPreset) {
  return (
    (phase === 'Focus' ? preset.focusMinutes : preset.breakMinutes) * 60_000
  );
}

export interface SpiritSnapshot {
  mood: Mood;
  timer: {
    phase: TimerPhase;
    status: 'running' | 'paused';
    remainingMs: number;
    durationMs: number;
  } | null;
  completedFocusSessions: number;
  lastFocusCompletedAt: number | null;
  activityAvailable: boolean;
}

/** Deterministic state machine. All clock and activity inputs are injected. */
export class SpiritEngine {
  private now: number;
  private session: TimerCheckpoint | null;
  private completed = 0;
  private lastFocusCompletedAt: number | null = null;
  private idleSeconds: number | null = null;
  private sampledAt = -Infinity;
  private activeSince: number | null = null;
  private wasAway = false;
  private returningUntil = 0;
  private happyUntil = 0;

  constructor(nowMs = 0, session: TimerCheckpoint | null = null) {
    this.now = nowMs;
    this.session = session;
    if (session?.timing.status === 'running') {
      const latestDeadline =
        nowMs + timerDuration(session.phase, session.preset);
      if (session.timing.deadline > latestDeadline)
        this.session = {
          ...session,
          timing: { status: 'running', deadline: latestDeadline },
        };
    }
  }

  checkpoint(): TimerCheckpoint | null {
    return this.session;
  }

  private advance(nowMs: number): void {
    // A backward wall-clock adjustment must not increase remaining time.
    if (Number.isFinite(nowMs)) this.now = Math.max(this.now, nowMs);
    if (this.now - this.sampledAt > STALE_ACTIVITY_MS) {
      this.idleSeconds = null;
      this.activeSince = null;
    }
    const session = this.session;
    if (
      session?.timing.status !== 'running' ||
      this.now < session.timing.deadline
    )
      return;
    if (session.phase === 'Focus') {
      this.completed++;
      this.lastFocusCompletedAt = session.timing.deadline;
      const deadline =
        session.timing.deadline + timerDuration('Break', session.preset);
      this.session =
        this.now < deadline
          ? {
              phase: 'Break',
              preset: session.preset,
              timing: { status: 'running', deadline },
            }
          : null;
    } else {
      this.session = null;
    }
    // Finishing a break returns to a calm idle state, not an endless auto-cycle.
    if (!this.session) this.activeSince = null;
  }

  observeActivity(reading: ActivityReading, nowMs: number): void {
    this.advance(nowMs);
    if (
      !Number.isFinite(reading.sampledAtMs) ||
      reading.sampledAtMs < this.sampledAt ||
      this.now - reading.sampledAtMs > STALE_ACTIVITY_MS ||
      reading.sampledAtMs > this.now + 1000
    )
      return;
    this.sampledAt = reading.sampledAtMs;
    const idle = reading.idleSeconds;
    if (idle === null || !Number.isFinite(idle) || idle < 0) {
      this.idleSeconds = null;
      this.activeSince = null;
      return;
    }
    this.idleSeconds = idle;
    if (idle > 600) this.wasAway = true;
    if (idle < ACTIVE_SECONDS) {
      if (this.wasAway) {
        this.returningUntil = this.now + 30_000;
        this.wasAway = false;
      }
      this.activeSince ??= this.now;
    } else {
      this.activeSince = null;
    }
  }

  toggleTimer(nowMs: number, preset = DEFAULT_FOCUS_PRESET): void {
    this.advance(nowMs);
    if (!this.session) {
      this.session = {
        phase: 'Focus',
        preset,
        timing: {
          status: 'running',
          deadline: this.now + timerDuration('Focus', preset),
        },
      };
    } else if (this.session.timing.status === 'running') {
      this.session = {
        ...this.session,
        timing: {
          status: 'paused',
          remainingMs: this.session.timing.deadline - this.now,
        },
      };
    } else {
      this.session = {
        ...this.session,
        timing: {
          status: 'running',
          deadline: this.now + this.session.timing.remainingMs,
        },
      };
    }
  }

  resetTimer(nowMs: number): void {
    this.advance(nowMs);
    this.session = null;
    this.activeSince = null;
    this.returningUntil = 0;
    this.happyUntil = 0;
  }

  interact(nowMs: number): boolean {
    this.advance(nowMs);
    // Interaction cannot displace Working during a running focus session.
    if (
      this.session?.phase === 'Focus' &&
      this.session.timing.status === 'running'
    )
      return false;
    this.happyUntil = this.now + 2000;
    return true;
  }

  read(nowMs: number, localMinutes = 12 * 60): SpiritSnapshot {
    this.advance(nowMs);
    const night = localMinutes >= 23 * 60 + 30 || localMinutes < 6 * 60;
    let mood: Mood = 'Idle';
    if (
      this.session?.timing.status === 'running' &&
      this.session.phase === 'Focus'
    )
      mood = 'Working';
    else if (this.happyUntil > this.now) mood = 'Happy';
    else if (this.session?.phase === 'Break') mood = 'TeaBreak';
    else if (night || (this.idleSeconds !== null && this.idleSeconds >= 300))
      mood = 'Sleeping';
    else if (this.returningUntil > this.now) mood = 'TeaBreak';
    else if (this.activeSince !== null && this.now - this.activeSince > 15_000)
      mood = 'Working';

    return {
      mood,
      timer: this.session
        ? {
            phase: this.session.phase,
            status: this.session.timing.status,
            remainingMs:
              this.session.timing.status === 'running'
                ? this.session.timing.deadline - this.now
                : this.session.timing.remainingMs,
            durationMs: timerDuration(this.session.phase, this.session.preset),
          }
        : null,
      completedFocusSessions: this.completed,
      lastFocusCompletedAt: this.lastFocusCompletedAt,
      activityAvailable: this.idleSeconds !== null,
    };
  }
}

export function formatCountdown(remainingMs: number): string {
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}
