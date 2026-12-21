// A file:// preview can share its browser origin with the installed HTML.
// Prefix all keys (including IndexedDB names) without touching the browser
// until the caller's own recovery/error handler is in place.
export const previewVersion: string = import.meta.env?.VITE_STUDIO_PREVIEW || "";

export function storageScope(version: string) {
  const prefix = version ? "otgs.preview." + version + ":" : "";
  const name = (key: string) => prefix + key;
  return {
    name,
    getItem: (key: string) => globalThis.localStorage.getItem(name(key)),
    setItem: (key: string, value: string) => globalThis.localStorage.setItem(name(key), value),
    removeItem: (key: string) => globalThis.localStorage.removeItem(name(key)),
    keys: () => Object.keys(globalThis.localStorage)
      .filter(key => key.startsWith(prefix))
      .map(key => key.slice(prefix.length)),
  };
}

export const localStorage = storageScope(previewVersion);
