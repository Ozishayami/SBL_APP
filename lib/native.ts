/**
 * The Android app is a native shell around this site (see capacitor.config.ts), which injects
 * window.Capacitor. These helpers use it when it is there and fall back to the browser otherwise.
 */
type Bridge = { isNativePlatform?: () => boolean; nativePromise?: <T>(plugin: string, method: string, options?: object) => Promise<T> };

function native(): Bridge["nativePromise"] | null {
  const c = typeof window === "undefined" ? undefined : (window as { Capacitor?: Bridge }).Capacitor;
  return c?.isNativePlatform?.() && c.nativePromise ? c.nativePromise : null;
}
export const isNativeApp = () => native() !== null;

/** Give the member a text file: a download in the browser, the share sheet in the app (web views can't download). */
export async function saveFile(name: string, text: string, mime: string): Promise<void> {
  const call = native();
  if (call) {
    const { uri } = await call<{ uri: string }>("Filesystem", "writeFile", { path: name, data: text, directory: "CACHE", encoding: "utf8" });
    await call("Share", "share", { title: name, files: [uri] }).catch(() => null); // closed without choosing
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Share a link; copies it where sharing isn't available. */
export async function shareLink(title: string, url: string): Promise<void> {
  const call = native();
  if (call) await call("Share", "share", { title, url }).catch(() => null);
  else if (navigator.share) await navigator.share({ title, url }).catch(() => null);
  else await navigator.clipboard?.writeText(url).catch(() => null);
}

/** Open the phone's calendar with an all-day entry filled in. False when not in the app (offer the .ics file instead). */
export async function addToPhoneCalendar(e: { title: string; location: string; description: string; beginMs: number; endMs: number }): Promise<boolean> {
  const call = native();
  if (!call) return false;
  return call("SblApp", "addToCalendar", e).then(() => true, () => false);
}

/** Tell the app what is playing, so Android keeps it running with the phone locked. */
export function reportPlayback(title: string | null): void {
  const call = native();
  if (!call) return;
  (title === null ? call("SblApp", "playbackStopped", {}) : call("SblApp", "playbackStarted", { title })).catch(() => null);
}

/** Sent to the page when Pause is tapped in the app's notification. */
export const NATIVE_PAUSE = "sbl:native-pause";
