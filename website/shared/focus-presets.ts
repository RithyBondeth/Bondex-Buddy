export interface FocusPreset {
  focusMinutes: number;
  breakMinutes: number;
}

export const FOCUS_PRESETS = [
  { label: 'Classic', focusMinutes: 25, breakMinutes: 5 },
  { label: 'Quick', focusMinutes: 15, breakMinutes: 3 },
  { label: 'Deep focus', focusMinutes: 50, breakMinutes: 10 },
] as const;

export const DEFAULT_FOCUS_PRESET: FocusPreset = {
  focusMinutes: FOCUS_PRESETS[0].focusMinutes,
  breakMinutes: FOCUS_PRESETS[0].breakMinutes,
};

export const FOCUS_MINUTES_MAX = 120;
export const BREAK_MINUTES_MAX = 60;

export function isFocusPreset(value: unknown): value is FocusPreset {
  if (!value || typeof value !== 'object') return false;
  const { focusMinutes, breakMinutes } = value as Partial<FocusPreset>;
  return (
    typeof focusMinutes === 'number' &&
    Number.isInteger(focusMinutes) &&
    focusMinutes >= 1 &&
    focusMinutes <= FOCUS_MINUTES_MAX &&
    typeof breakMinutes === 'number' &&
    Number.isInteger(breakMinutes) &&
    breakMinutes >= 1 &&
    breakMinutes <= BREAK_MINUTES_MAX
  );
}
