import {
  assess,
  assertTransition,
  replay,
  scenarios,
  textRisk,
  validAmount,
} from "../packages/contracts/risk";
import {
  actionTransfer,
  createTransfer,
  initialState,
} from "../apps/web/lib/demo";
test("caps combined risk at 100 and escalates priority", () => {
  const result = assess({
    newRecipient: true,
    unusualAmount: true,
    recentDevice: true,
    suspiciousChain: true,
    riskyRecipient: true,
    socialEngineering: true,
  });
  expect(result.score).toBe(100);
  expect(result.status).toBe("HELD");
  expect(result.priority).toBe("HIGH");
});
test("normal, challenge and hold branches", () => {
  expect(assess(scenarios[0].features).status).toBe("APPROVED");
  expect(assess(scenarios[2].features).status).toBe("CHALLENGE");
  expect(assess(scenarios[3].features).status).toBe("HELD");
});
test("forbids hold execution and terminal replay", () => {
  expect(() => assertTransition("HELD", "EXECUTED")).toThrow();
  expect(() => assertTransition("EXECUTED", "APPROVED")).toThrow();
  expect(() => assertTransition("CANCELLED", "APPROVED")).toThrow();
});
test("replay is deterministic and states sample limitations", () => {
  expect(replay("v1.0")).toEqual(replay("v1.0"));
  expect(replay("v1.0").recall).toBe(0.75);
  expect(replay("v1.1").recall).toBe(0.75);
  expect(replay("v1.1").rows[4].score).toBe(55);
});
test("amount validation and RU/KZ text rules", () => {
  for (const n of [0, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER])
    expect(validAmount(n)).toBe(false);
  expect(validAmount(1)).toBe(true);
  expect(textRisk("Переведите на безопасный счёт")).toBe(true);
  expect(textRisk("Қауіпсіз шотқа аударыңыз")).toBe(true);
});
test("browser demo debits once and supports analyst rejection without debit", () => {
  const initial = initialState();
  const first = createTransfer(
    initial,
    {
      recipientId: "acc-known",
      amount: 10000,
      message: "",
      recentDevice: false,
    },
    "once",
  );
  expect(first.balance).toBe(initial.balance - 10000);
  expect(
    createTransfer(
      first,
      {
        recipientId: "acc-known",
        amount: 10000,
        message: "",
        recentDevice: false,
      },
      "once",
    ).balance,
  ).toBe(first.balance);
  const risky = createTransfer(
    first,
    {
      recipientId: "acc-risk",
      amount: 48000000,
      message: "",
      recentDevice: false,
    },
    "risky",
  );
  expect(risky.transfers[0].status).toBe("HELD");
  expect(risky.balance).toBe(first.balance);
  const rejected = actionTransfer(
    risky,
    risky.transfers[0].id,
    "reject",
    "Синтетический риск подтверждён",
  );
  expect(rejected.balance).toBe(first.balance);
  expect(rejected.audit[0].action).toBe("ANALYST_REJECTED");
});
