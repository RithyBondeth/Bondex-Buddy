/**
 * Shared client-side image loader & sprite helpers.
 * Decodes images off the main thread (`img.decode()`) and deduplicates concurrent loads
 * so switching companions or hovering cards never stalls the UI thread.
 */

const SMALL_PIXEL_SPRITE_RE =
  /^\/(?:pets\/blue-jelly\.png|pets\/avengers\/[^/]+\.png|mascots\/)/;

/**
 * Tiny (<1 KB) pixel sprites and SVGs are already optimal and should skip
 * Next.js image re-encoding; large (500–750 KB) PNG artwork benefits massively
 * from responsive AVIF/WebP optimization when displayed in the DOM.
 */
export function isTinyPixelSprite(src: string): boolean {
  return SMALL_PIXEL_SPRITE_RE.test(src);
}

const imagePromises = new Map<string, Promise<HTMLImageElement>>();
const loadedImages = new Map<string, HTMLImageElement>();

/** Synchronously return an already-decoded image if cached. */
export function getCachedPetImage(src: string): HTMLImageElement | undefined {
  return loadedImages.get(src);
}

/** Load and off-thread decode a pet sprite once, caching the result across mounts. */
export function loadPetImage(src: string): Promise<HTMLImageElement> {
  const ready = loadedImages.get(src);
  if (ready) return Promise.resolve(ready);

  const pending = imagePromises.get(src);
  if (pending) return pending;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image();
    img.decoding = 'async';
    img.onload = () => {
      const finish = () => {
        loadedImages.set(src, img);
        imagePromises.delete(src);
        resolve(img);
      };
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    img.onerror = () => {
      imagePromises.delete(src);
      reject(new Error(`Failed to load pet image: ${src}`));
    };
    img.src = src;
  });

  imagePromises.set(src, promise);
  return promise;
}

/** Fire-and-forget prewarm of a pet sprite into the decode cache. */
export function preloadPetImage(src: string): void {
  if (typeof window === 'undefined' || loadedImages.has(src)) return;
  void loadPetImage(src).catch(() => {});
}
