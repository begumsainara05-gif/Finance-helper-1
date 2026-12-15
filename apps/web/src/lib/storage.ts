export function readStore<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem("fh:" + key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
}
export function writeStore<T>(key: string, value: T): void {
  try { localStorage.setItem("fh:" + key, JSON.stringify(value)); } catch { /* Storage may be unavailable; app remains usable for this session. */ }
}