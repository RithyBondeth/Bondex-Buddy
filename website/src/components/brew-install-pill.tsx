'use client';

import { useEffect, useRef, useState } from 'react';
import { BREW_COPY_COMMAND, BREW_DISPLAY_COMMAND } from '@/lib/release';

function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  fallbackCopy(text);
  return Promise.resolve();
}

function fallbackCopy(text: string) {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  } catch {
    // Ignore clipboard fallback failures in restricted contexts.
  }
}

export function BrewInstallPill({
  compact = false,
  displayCommand = BREW_DISPLAY_COMMAND,
  copyCommand = BREW_COPY_COMMAND,
  ariaLabel = 'Copy full Homebrew tap and cask install command',
}: {
  compact?: boolean;
  displayCommand?: string;
  copyCommand?: string;
  ariaLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const handleCopy = () => {
    void copyText(copyCommand);
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1800);
  };

  return (
    <button
      type="button"
      className={`brew-pill${compact ? ' is-compact' : ''}${copied ? ' is-copied' : ''}`}
      onClick={handleCopy}
      title={ariaLabel}
      aria-label={copied ? 'Copied command to clipboard' : ariaLabel}
    >
      <span className="brew-pill-prompt" aria-hidden="true">
        $
      </span>
      <code>{displayCommand}</code>
      <span className="brew-pill-action">{copied ? 'Copied ✓' : 'Copy'}</span>
    </button>
  );
}
