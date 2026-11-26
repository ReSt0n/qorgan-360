import type { Assessment } from "../apps/web/lib/demo";
import { compareLatestAssessments } from "../apps/web/lib/review";

const signal = (key: string, weight: number) => ({ key, weight, label: key, kz: key });
const entry = (revision: number, score: number, signals: Assessment["signals"]): Assessment => ({
  revision, score, signals, id: String(revision), ruleVersion: "v1",
  createdAt: "2026-11-26T00:00:00Z",
});

test("compares latest revisions without mutating order, separating signal changes", () => {
  const before = entry(2, 80, [signal("removed", 20), signal("changed", 10), signal("same", 20)]);
  const after = entry(3, 75, [signal("added", 30), signal("changed", 15), signal("same", 20)]);
  const list = [before, entry(1, 20, []), after];
  expect(compareLatestAssessments(list)).toEqual({
    previous: before, current: after, delta: -5,
    added: [signal("added", 30)], removed: [signal("removed", 20)],
    changed: [{old: signal("changed", 10), next: signal("changed", 15)}],
  });
  expect(list.map((x) => x.revision)).toEqual([2, 1, 3]);
});

test("does not manufacture a comparison with only one assessment", () => {
  expect(compareLatestAssessments([])).toBeNull();
  expect(compareLatestAssessments([entry(1, 65, [])])).toBeNull();
});

test("score saturation does not hide changed signals", () => {
  const result = compareLatestAssessments([entry(1, 100, [signal("one", 30)]), entry(2, 100, [signal("one", 40)])]);
  expect(result?.delta).toBe(0);
  expect(result?.changed).toHaveLength(1);
});
