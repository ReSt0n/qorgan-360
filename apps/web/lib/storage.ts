import { initialState, normalizeState, State } from "./demo";
export const STORAGE_KEY = "qorgan-demo-v1";
export function readDemo(
  storage: Pick<Storage, "getItem"> = localStorage,
): State {
  const saved = storage.getItem(STORAGE_KEY);
  return saved ? normalizeState(JSON.parse(saved)) : initialState();
}
// Read and write under the same cross-tab lock. No state is persisted by render effects.
export async function updateDemo(
  change: (state: State) => State,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
): Promise<State> {
  const update = () => {
    const result = change(readDemo(storage));
    storage.setItem(STORAGE_KEY, JSON.stringify(result));
    return result;
  };
  if (typeof navigator !== "undefined" && navigator.locks)
    return navigator.locks.request("qorgan-demo-write", update);
  return update();
}
export async function resetDemo(): Promise<State> {
  const reset = () => {
    const s = initialState();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    return s;
  };
  if (navigator.locks)
    return navigator.locks.request("qorgan-demo-write", reset);
  return reset();
}
export async function requestFingerprint(value: unknown) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
