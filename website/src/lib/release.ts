export const SITE_URL = 'https://bondex-buddy.vercel.app';
export const REPOSITORY_URL = 'https://github.com/RithyBondeth/Bondex-Buddy';
export const RELEASE_VERSION = '0.2.1';
export const RELEASE_TAG = `v${RELEASE_VERSION}`;
export const MACOS_DMG_FILENAME = 'Bondex.Buddy.dmg';

export const DEFAULT_MACOS_ARM64_URL = `${REPOSITORY_URL}/releases/latest/download/${MACOS_DMG_FILENAME}`;
export const RELEASES_PAGE_URL = `${REPOSITORY_URL}/releases/latest`;
export const SOURCE_BUILD_URL = `${REPOSITORY_URL}/tree/main#start-developing`;

export const BREW_TAP_NAME = 'rithybondeth/bondex-buddy';
export const BREW_CASK_NAME = 'bondex-buddy';
export const BREW_DISPLAY_COMMAND = `brew install --cask ${BREW_TAP_NAME}/${BREW_CASK_NAME}`;
export const BREW_COPY_COMMAND = `brew tap ${BREW_TAP_NAME} ${REPOSITORY_URL} && (brew trust ${BREW_TAP_NAME} 2>/dev/null || true) && ${BREW_DISPLAY_COMMAND}`;
export const BREW_UPGRADE_COMMAND = `brew upgrade --cask ${BREW_CASK_NAME}`;
export const QUARANTINE_COMMAND =
  'xattr -dr com.apple.quarantine "/Applications/Bondex Buddy.app"';

export interface ReleaseDownload {
  id: 'macos-arm64' | 'macos-intel' | 'windows';
  label: string;
  detail: string;
  href: string;
  filename?: string;
}

function safeHttpsUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function getReleaseDownloads(): {
  primary: ReleaseDownload;
  extras: ReleaseDownload[];
} {
  const arm64Href =
    safeHttpsUrl(process.env.BONDEX_MACOS_ARM64_DOWNLOAD_URL) ??
    DEFAULT_MACOS_ARM64_URL;

  const primary: ReleaseDownload = {
    id: 'macos-arm64',
    label: `Download ${RELEASE_TAG} (.dmg)`,
    detail: 'macOS Apple Silicon',
    href: arm64Href,
    filename: MACOS_DMG_FILENAME,
  };

  const extras: ReleaseDownload[] = [];
  const intelHref = safeHttpsUrl(process.env.BONDEX_MACOS_INTEL_DOWNLOAD_URL);
  if (intelHref) {
    extras.push({
      id: 'macos-intel',
      label: 'macOS (Intel)',
      detail: 'x86_64 .dmg',
      href: intelHref,
    });
  }
  const windowsHref = safeHttpsUrl(process.env.BONDEX_WINDOWS_DOWNLOAD_URL);
  if (windowsHref) {
    extras.push({
      id: 'windows',
      label: 'Windows',
      detail: 'NSIS .exe',
      href: windowsHref,
    });
  }

  return { primary, extras };
}
