import {
  actionTransfer,
  createTransfer,
  initialState,
  normalizeState,
  parseAmount,
  reassessTransfer,
} from "../apps/web/lib/demo";
import { readDemo, STORAGE_KEY, updateDemo } from "../apps/web/lib/storage";
const input = {
  recipientId: "acc-risk",
  amount: 48000000,
  message: "",
  recentDevice: false,
};
test("held reassessment preserves funds and invalidates older decisions", () => {
  const state = createTransfer(initialState(), input, "hold");
  const t = state.transfers[0];
  const next = reassessTransfer(state, t.id);
  expect(next.balance).toBe(state.balance);
  expect(next.transfers[0].status).toBe("HELD");
  expect(next.transfers[0].assessments).toHaveLength(2);
  expect(() =>
    actionTransfer(next, t.id, "approve", "Reviewed synthetic evidence", 1),
  ).toThrow("Оценка изменилась");
  const executed = actionTransfer(
    next,
    t.id,
    "approve",
    "Reviewed synthetic evidence",
    2,
  );
  expect(executed.balance).toBe(state.balance - t.amount);
  expect(() => reassessTransfer(executed, t.id)).toThrow();
});
test("stale approval requires reassessment while rejection remains available", () => {
  const state = createTransfer(initialState(), input, "stale");
  state.transfers[0].assessedAt = new Date(Date.now() - 3600000).toISOString();
  expect(() =>
    actionTransfer(
      state,
      state.transfers[0].id,
      "approve",
      "Reviewed synthetic evidence",
      1,
    ),
  ).toThrow("Оценка устарела");
  expect(
    actionTransfer(
      state,
      state.transfers[0].id,
      "reject",
      "Confirmed synthetic risk",
      1,
    ).balance,
  ).toBe(state.balance);
});
test("confirm rescoring that drops below challenge still executes once", () => {
  const state = initialState();
  const t = state.transfers.find((t) => t.status === "CHALLENGE")!;
  expect(t.features.newRecipient).toBe(true);
  const next = actionTransfer(state, t.id, "confirm");
  expect(next.transfers.find((x) => x.id === t.id)!.score).toBe(25);
  expect(next.transfers.find((x) => x.id === t.id)!.status).toBe("EXECUTED");
  expect(next.balance).toBe(state.balance - t.amount);
  expect(() => actionTransfer(next, t.id, "confirm")).toThrow();
});
test("confirmation that escalates creates an incident without debit", () => {
  const state = initialState();
  const t = state.transfers.find((t) => t.status === "CHALLENGE")!;
  t.features.riskyRecipient = true;
  const next = actionTransfer(state, t.id, "confirm");
  expect(next.transfers.find((x) => x.id === t.id)!.status).toBe("HELD");
  expect(next.transfers.find((x) => x.id === t.id)!.caseId).toBeDefined();
  expect(next.balance).toBe(state.balance);
});
test("idempotency mismatches cannot be silently accepted", () => {
  const state = createTransfer(initialState(), input, "same", "body-hash");
  expect(createTransfer(state, input, "same", "body-hash")).toBe(state);
  expect(() =>
    createTransfer(state, { ...input, amount: 100 }, "same", "changed-hash"),
  ).toThrow("Ключ уже использован");
});
test("money accepts local spacing and decimal comma without fractional minor units", () => {
  expect(parseAmount("25 000,50")).toBe(2500050);
  expect(parseAmount("1\u202f000.01")).toBe(100001);
  expect(parseAmount("0,01")).toBe(1);
  for (const value of ["0", "-1", "2,005", "1e3", "Infinity", "1.2.3"])
    expect(() => parseAmount(value)).toThrow();
});
test("migration preserves old balances and audit, initializing assessment history", () => {
  const old: any = initialState();
  for (const t of old.transfers) {
    delete t.assessedAt;
    delete t.assessmentRevision;
    delete t.assessments;
  }
  const migrated = normalizeState(old);
  expect(migrated.balance).toBe(245000000);
  expect(migrated.transfers[0].assessmentRevision).toBe(1);
  expect(migrated.transfers[0].assessments).toHaveLength(1);
  expect(() => normalizeState({ balance: -1 })).toThrow();
});
test("each storage mutation reads latest state instead of stale render state", async () => {
  let saved = JSON.stringify(initialState());
  const storage = {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value;
    },
  };
  const before = readDemo(storage).balance;
  await updateDemo(
    (s) =>
      createTransfer(
        s,
        { ...input, recipientId: "acc-known", amount: 10000 },
        "a",
      ),
    storage,
  );
  await updateDemo(
    (s) =>
      createTransfer(
        s,
        { ...input, recipientId: "acc-known", amount: 20000 },
        "b",
      ),
    storage,
  );
  expect(readDemo(storage).balance).toBe(before - 30000);
});
test("storage write failure rejects operation without claiming persistence", async () => {
  const saved = JSON.stringify(initialState());
  const storage = {
    getItem: () => saved,
    setItem: () => {
      throw Error("QuotaExceededError");
    },
  };
  await expect(
    updateDemo((s) => createTransfer(s, input, "quota"), storage),
  ).rejects.toThrow("QuotaExceededError");
  expect(readDemo(storage).transfers).toHaveLength(8);
});
