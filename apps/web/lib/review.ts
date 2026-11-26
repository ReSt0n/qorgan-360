import type { Assessment } from "./demo";

export function compareLatestAssessments(assessments: readonly Assessment[]) {
  const [current, previous] = [...assessments].sort((a, b) => b.revision - a.revision);
  if (!previous) return null;
  const before = new Map(previous.signals.map((s) => [s.key, s]));
  const after = new Map(current.signals.map((s) => [s.key, s]));
  return {
    previous, current, delta: current.score - previous.score,
    added: current.signals.filter((s) => !before.has(s.key)),
    removed: previous.signals.filter((s) => !after.has(s.key)),
    changed: current.signals.flatMap((s) => {
      const old = before.get(s.key);
      return old && old.weight !== s.weight ? [{ old, next: s }] : [];
    }),
  };
}
