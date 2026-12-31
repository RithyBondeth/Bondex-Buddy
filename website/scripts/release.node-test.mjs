import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  BREW_CASK_NAME,
  BREW_COPY_COMMAND,
  BREW_DISPLAY_COMMAND,
  BREW_TAP_NAME,
  DEFAULT_MACOS_ARM64_URL,
  MACOS_DMG_FILENAME,
  RELEASE_TAG,
  RELEASE_VERSION,
  getReleaseDownloads,
} from '../src/lib/release.ts';

const dir = path.dirname(fileURLToPath(import.meta.url));
const caskPath = path.resolve(dir, '../../Casks/bondex-buddy.rb');

function withEnv(overrides, fn) {
  const keys = [
    'BONDEX_MACOS_ARM64_DOWNLOAD_URL',
    'BONDEX_MACOS_INTEL_DOWNLOAD_URL',
    'BONDEX_WINDOWS_DOWNLOAD_URL',
  ];
  const prev = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const key of keys) {
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  try {
    return fn();
  } finally {
    for (const key of keys) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  }
}

test('zero-configuration release download works without any env vars', () => {
  const { primary, extras } = withEnv({}, () => getReleaseDownloads());
  assert.equal(primary.id, 'macos-arm64');
  assert.equal(primary.href, DEFAULT_MACOS_ARM64_URL);
  assert.equal(primary.filename, MACOS_DMG_FILENAME);
  assert.ok(primary.label.includes(RELEASE_TAG));
  assert.equal(extras.length, 0);
});

test('optional HTTPS download overrides apply while unsafe URLs are rejected', () => {
  const valid = withEnv(
    {
      BONDEX_MACOS_ARM64_DOWNLOAD_URL: 'https://example.com/arm64.dmg',
      BONDEX_MACOS_INTEL_DOWNLOAD_URL: 'https://example.com/intel.dmg',
      BONDEX_WINDOWS_DOWNLOAD_URL: 'https://example.com/setup.exe',
    },
    () => getReleaseDownloads(),
  );
  assert.equal(valid.primary.href, 'https://example.com/arm64.dmg');
  assert.deepEqual(
    valid.extras.map((e) => e.id),
    ['macos-intel', 'windows'],
  );

  const unsafe = withEnv(
    {
      BONDEX_MACOS_ARM64_DOWNLOAD_URL: 'http://insecure.example.com/arm64.dmg',
      BONDEX_MACOS_INTEL_DOWNLOAD_URL: 'https://user:pass@example.com/a.dmg',
      BONDEX_WINDOWS_DOWNLOAD_URL: 'javascript:alert(1)',
    },
    () => getReleaseDownloads(),
  );
  assert.equal(unsafe.primary.href, DEFAULT_MACOS_ARM64_URL);
  assert.equal(unsafe.extras.length, 0);
});

test('Homebrew Cask metadata and Casks/bondex-buddy.rb stay in sync', () => {
  const cask = fs.readFileSync(caskPath, 'utf8');
  assert.match(cask, new RegExp(`cask "${BREW_CASK_NAME}"`));
  assert.match(cask, new RegExp(`version "${RELEASE_VERSION}"`));
  assert.match(cask, /sha256 "[a-f0-9]{64}"/);
  assert.ok(
    cask.includes(`/releases/download/v#{version}/${MACOS_DMG_FILENAME}`),
  );
  assert.ok(BREW_COPY_COMMAND.includes(`brew tap ${BREW_TAP_NAME} https://`));
  assert.ok(BREW_COPY_COMMAND.includes(`brew trust ${BREW_TAP_NAME}`));
  assert.ok(BREW_COPY_COMMAND.includes(BREW_DISPLAY_COMMAND));
});
