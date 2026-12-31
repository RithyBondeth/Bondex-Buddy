'use client';

import Image from 'next/image';
import { LivingPet } from '@/components/ui/living-pet';
import { startTransition, useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useCalmMotion } from '@/components/motion-preferences';
import { easeOut } from '@/lib/motion';
import { readPreference, writePreference } from '@/lib/local-preferences';
import { preloadPetImage } from '@/lib/pet-assets';
import {
  BREAK_MINUTES_MAX,
  DEFAULT_FOCUS_PRESET,
  FOCUS_MINUTES_MAX,
  FOCUS_PRESETS,
  isFocusPreset,
  type FocusPreset,
} from '../../shared/focus-presets';

const modes = [
  {
    id: 'focus',
    title: 'Shall we focus?',
    label: 'Focus',
    image: '/pets/working.png',
  },
  {
    id: 'break',
    title: 'Time for a break?',
    label: 'Break',
    image: '/pets/tea-break.png',
  },
  {
    id: 'rest',
    title: 'A little quiet time.',
    label: 'Rest',
    image: '/pets/sleeping.png',
  },
] as const;

const focusPreference = 'bondex-buddy.preview.focus-preset.v1';
type Timer =
  | { status: 'ready' | 'complete' }
  | { status: 'running'; deadline: number }
  | { status: 'paused'; remainingMs: number };

export function FocusPlayground() {
  const [mode, setMode] = useState(0);
  const [petMessage, setPetMessage] = useState<{
    mode: string;
    text: string;
  } | null>(null);
  const [preset, setPreset] = useState(DEFAULT_FOCUS_PRESET);
  const [timer, setTimer] = useState<Timer>({ status: 'ready' });
  const [now, setNow] = useState(0);
  const reduce = useCalmMotion();
  const current = modes[mode];
  const durationMs =
    (current.id === 'focus' ? preset.focusMinutes : preset.breakMinutes) *
    60_000;
  const running = timer.status === 'running';
  const paused = timer.status === 'paused';
  const remaining = Math.ceil(
    (timer.status === 'running'
      ? Math.max(0, timer.deadline - now)
      : timer.status === 'paused'
        ? timer.remainingMs
        : timer.status === 'complete'
          ? 0
          : durationMs) / 1000,
  );
  const presetName =
    FOCUS_PRESETS.find(
      ({ focusMinutes, breakMinutes }) =>
        focusMinutes === preset.focusMinutes &&
        breakMinutes === preset.breakMinutes,
    )?.label ?? 'custom';

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(
        readPreference(focusPreference) ?? 'null',
      );
      if (isFocusPreset(saved)) startTransition(() => setPreset(saved));
    } catch {
      // Use the default when an older preference is unreadable.
    }
  }, []);

  useEffect(() => {
    if (timer.status !== 'running') return;
    const deadline = timer.deadline;
    const tick = () => {
      const time = Date.now();
      if (time >= deadline) {
        setTimer((latest) =>
          latest === timer ? { status: 'complete' } : latest,
        );
      } else {
        // Only trigger a React re-render when the displayed whole second changes.
        setNow((prev) =>
          Math.ceil(Math.max(0, deadline - prev) / 1000) ===
          Math.ceil(Math.max(0, deadline - time) / 1000)
            ? prev
            : time,
        );
      }
    };
    const interval = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [timer]);

  const handlePetMessage = useCallback(
    (text: string) =>
      setPetMessage((prev) =>
        prev?.mode === current.id && prev.text === text
          ? prev
          : { mode: current.id, text },
      ),
    [current.id],
  );

  const updatePreset = ({ focusMinutes, breakMinutes }: FocusPreset) => {
    const next = { focusMinutes, breakMinutes };
    setPreset(next);
    writePreference(focusPreference, JSON.stringify(next));
  };
  const toggleTimer = () => {
    const time = Date.now();
    if (timer.status === 'running') {
      const remainingMs = timer.deadline - time;
      setTimer(
        remainingMs > 0
          ? { status: 'paused', remainingMs }
          : { status: 'complete' },
      );
    } else {
      setNow(time);
      setTimer({
        status: 'running',
        deadline:
          time + (timer.status === 'paused' ? timer.remainingMs : durationMs),
      });
    }
  };
  return (
    <div className="ritual-playground">
      <Image
        className="ritual-bg"
        src="/habitat/scenes/garden.webp"
        alt=""
        fill
        sizes="(max-width: 860px) 92vw, 680px"
        aria-hidden="true"
      />
      <div className="ritual-thought">
        <div
          className="ritual-tabs"
          role="group"
          aria-label="Explore a daily ritual"
        >
          {modes.map((item, i) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={mode === i}
              disabled={mode !== i && (running || paused)}
              onPointerEnter={() => preloadPetImage(item.image)}
              onFocus={() => preloadPetImage(item.image)}
              onClick={() => {
                if (mode === i) return;
                setMode(i);
                setPetMessage(null);
                setTimer({ status: 'ready' });
              }}
            >
              {mode === i && (
                <motion.span
                  className="ritual-indicator"
                  layoutId="ritual-indicator"
                  transition={
                    reduce
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 420, damping: 32 }
                  }
                />
              )}
              {item.label}
            </button>
          ))}
        </div>
        <div className="ritual-thought-body">
          <p className="ritual-prompt" role="status">
            {timer.status === 'complete'
              ? `${current.label} complete.`
              : running
                ? `${current.label} in progress.`
                : paused
                  ? `${current.label} paused.`
                  : (petMessage?.mode === current.id && petMessage.text) ||
                    current.title}
          </p>
          {current.id !== 'rest' ? (
            <>
              <div
                className="demo-clock"
                role="timer"
                aria-live="off"
                aria-label="Time remaining"
              >
                {Math.floor(remaining / 60)
                  .toString()
                  .padStart(2, '0')}
                <span>:</span>
                {(remaining % 60).toString().padStart(2, '0')}
              </div>
              <div className="demo-controls">
                <button
                  className="button button-primary"
                  type="button"
                  onClick={toggleTimer}
                >
                  {running
                    ? 'Pause'
                    : paused
                      ? 'Resume'
                      : mode === 0
                        ? 'Start focus'
                        : 'Start break'}
                </button>
                <button
                  className="reset-timer"
                  type="button"
                  onClick={() => setTimer({ status: 'ready' })}
                >
                  Reset
                </button>
              </div>
              <details className="demo-presets">
                <summary>Timer settings</summary>
                <label>
                  Preset
                  <select
                    value={presetName}
                    onChange={(event) => {
                      const option = FOCUS_PRESETS.find(
                        ({ label }) => label === event.target.value,
                      );
                      if (option) updatePreset(option);
                    }}
                  >
                    {FOCUS_PRESETS.map(
                      ({ label, focusMinutes, breakMinutes }) => (
                        <option key={label} value={label}>
                          {label} · {focusMinutes}/{breakMinutes}
                        </option>
                      ),
                    )}
                    <option value="custom" disabled>
                      Custom
                    </option>
                  </select>
                </label>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const fields = new FormData(event.currentTarget);
                    const next = {
                      focusMinutes: Number(fields.get('focus')),
                      breakMinutes: Number(fields.get('break')),
                    };
                    if (isFocusPreset(next)) updatePreset(next);
                  }}
                >
                  <label>
                    Focus minutes
                    <input
                      key={preset.focusMinutes}
                      name="focus"
                      type="number"
                      required
                      min={1}
                      max={FOCUS_MINUTES_MAX}
                      defaultValue={preset.focusMinutes}
                    />
                  </label>
                  <label>
                    Break minutes
                    <input
                      key={preset.breakMinutes}
                      name="break"
                      type="number"
                      required
                      min={1}
                      max={BREAK_MINUTES_MAX}
                      defaultValue={preset.breakMinutes}
                    />
                  </label>
                  <button type="submit" className="reset-timer">
                    Save durations
                  </button>
                </form>
                {(running || paused) && <p>Changes apply to the next timer.</p>}
              </details>
            </>
          ) : null}
        </div>
      </div>
      <div className="ritual-art">
        <motion.div
          key={current.id}
          className="ritual-sprite"
          initial={reduce ? false : { opacity: 0, y: 4, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: reduce ? 0 : 0.34, ease: easeOut }}
        >
          <LivingPet
            kind="ember"
            name="Ember"
            onMessage={handlePetMessage}
            image={current.image}
            mood={
              current.id === 'focus'
                ? 'working'
                : current.id === 'break'
                  ? 'break'
                  : 'sleeping'
            }
          />
        </motion.div>
      </div>
      <p className="browser-demo">
        Timer preferences are saved in this browser.
      </p>
    </div>
  );
}
