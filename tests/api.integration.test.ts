import { hash } from "bcryptjs";
import { randomUUID } from "node:crypto";
const enabled = !!process.env.QORGAN_TEST_DATABASE_URL;
if (enabled) {
  if (!process.env.QORGAN_TEST_DATABASE_URL!.endsWith("/qorgan_test"))
    throw Error("Tests require isolated qorgan_test database");
  process.env.DATABASE_URL = process.env.QORGAN_TEST_DATABASE_URL;
}
process.env.JWT_SECRET = "test-only-secret-with-more-than-32-characters";
const suite = enabled ? describe : describe.skip;
suite("NestJS + PostgreSQL vertical slice", () => {
  let app: any,
    db: any,
    base: string,
    clientToken: string,
    analystToken: string,
    otherToken: string;
  const password = "test-only-password-123";
  async function request(
    path: string,
    token?: string,
    body?: any,
    key?: string,
  ) {
    const r = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: r.status, body: await r.json() };
  }
  const create = (
    recipientId = "acc-known",
    amount = 10000,
    key = randomUUID(),
  ) =>
    request(
      "/transfers",
      clientToken,
      { senderId: "acc-main", recipientId, amount },
      key,
    );
  beforeAll(async () => {
    const api = require("../apps/api/src/main");
    db = api.db;
    await db.$executeRawUnsafe(
      'TRUNCATE "RiskAssessment", "RequestDedup", "Notification", "OutboxEvent", "AuditEvent", "CaseDecision", "FraudCase", "LedgerEntry", "Transfer", "Account", "User", "SimulationRun" CASCADE',
    );
    const passwordHash = await hash(password, 4);
    await db.user.createMany({
      data: [
        {
          id: "client",
          email: "client@qorgan.demo",
          name: "Client",
          role: "CLIENT",
          passwordHash,
        },
        {
          id: "analyst",
          email: "analyst@qorgan.demo",
          name: "Analyst",
          role: "ANALYST",
          passwordHash,
        },
        {
          id: "other",
          email: "other@qorgan.demo",
          name: "Other",
          role: "CLIENT",
          passwordHash,
        },
      ],
    });
    await db.account.createMany({
      data: [
        {
          id: "acc-main",
          ownerId: "client",
          name: "Main",
          balance: 10000000000n,
        },
        { id: "acc-known", ownerId: "other", name: "Known", balance: 0n },
        { id: "acc-new", ownerId: "other", name: "New", balance: 0n },
        {
          id: "acc-risk",
          ownerId: "other",
          name: "Risk",
          balance: 0n,
          risky: true,
          chain: true,
        },
      ],
    });
    app = await api.createApp();
    await app.listen(0, "127.0.0.1");
    base = (await app.getUrl()) + "/api/v1";
    clientToken = (
      await request("/auth/login", undefined, {
        email: "client@qorgan.demo",
        password,
      })
    ).body.token;
    analystToken = (
      await request("/auth/login", undefined, {
        email: "analyst@qorgan.demo",
        password,
      })
    ).body.token;
    otherToken = (
      await request("/auth/login", undefined, {
        email: "other@qorgan.demo",
        password,
      })
    ).body.token;
  });
  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
  });
  test("liveness and database readiness work without authentication", async () => {
    expect(await request("/health")).toEqual({ status: 200, body: { status: "ok" } });
    expect(await request("/health/ready")).toEqual({ status: 200, body: { status: "ready" } });
  });
  test("requires auth and enforces account and role isolation", async () => {
    expect((await request("/accounts")).status).toBe(401);
    expect((await request("/analyst/cases", clientToken)).status).toBe(403);
    const foreign = await request(
      "/transfers",
      otherToken,
      { senderId: "acc-main", recipientId: "acc-known", amount: 1000 },
      randomUUID(),
    );
    expect(foreign.status).toBe(404);
    const own = await request("/accounts", otherToken);
    expect(own.body.every((x: any) => x.id !== "acc-main")).toBe(true);
  });
  test("20 concurrent same-key requests debit and post ledger exactly once", async () => {
    const key = randomUUID();
    const before = await db.account.findUnique({ where: { id: "acc-main" } });
    const rows = await Promise.all(
      Array.from({ length: 20 }, () => create("acc-known", 10000, key)),
    );
    expect(rows.every((x) => x.status === 201)).toBe(true);
    expect(new Set(rows.map((x) => x.body.id)).size).toBe(1);
    expect(rows[0].body.status).toBe("EXECUTED");
    expect(
      (await db.account.findUnique({ where: { id: "acc-main" } })).balance,
    ).toBe(before.balance - 10000n);
    const ledger = await db.ledgerEntry.findMany({
      where: { transferId: rows[0].body.id },
    });
    expect(ledger.length).toBe(2);
    expect(ledger.reduce((n: bigint, x: any) => n + x.amount, 0n)).toBe(0n);
    expect((await create("acc-known", 10001, key)).status).toBe(409);
    expect(
      (await request("/transfers/" + rows[0].body.id, otherToken)).status,
    ).toBe(404);
  });
  test("risky transfer is held, cannot be confirmed, needs analyst reason", async () => {
    const before = await db.account.findUnique({ where: { id: "acc-main" } });
    const r = await create("acc-risk", 48000000);
    expect(r.body.status).toBe("HELD");
    expect(
      (await db.account.findUnique({ where: { id: "acc-main" } })).balance,
    ).toBe(before.balance);
    expect(
      (
        await request(
          `/transfers/${r.body.id}/confirm`,
          clientToken,
          {},
          randomUUID(),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await request(
          `/analyst/cases/${r.body.case.id}/decision`,
          analystToken,
          { decision: "REJECTED", expectedRevision: 1, reason: " " },
          randomUUID(),
        )
      ).status,
    ).toBe(400);
    const decision = await request(
      `/analyst/cases/${r.body.case.id}/decision`,
      analystToken,
      {
        decision: "REJECTED",
        expectedRevision: 1,
        reason: "Synthetic risk evidence confirmed",
      },
      randomUUID(),
    );
    expect(decision.body.status).toBe("REJECTED");
    expect(
      (await db.account.findUnique({ where: { id: "acc-main" } })).balance,
    ).toBe(before.balance);
    expect(
      await db.caseDecision.count({ where: { caseId: r.body.case.id } }),
    ).toBe(1);
    expect(
      await db.auditEvent.count({
        where: { entityId: r.body.id, action: "REJECTED" },
      }),
    ).toBe(1);
  });
  test("challenge is rescored and double confirmation cannot double debit", async () => {
    const r = await create("acc-new", 35000000);
    expect(r.body.status).toBe("CHALLENGE");
    const before = await db.account.findUnique({ where: { id: "acc-main" } });
    const results = await Promise.all([
      request(`/transfers/${r.body.id}/confirm`, clientToken, {}, randomUUID()),
      request(`/transfers/${r.body.id}/confirm`, clientToken, {}, randomUUID()),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(
      await db.riskAssessment.count({ where: { transferId: r.body.id } }),
    ).toBe(2);
    expect(
      (await db.account.findUnique({ where: { id: "acc-main" } })).balance,
    ).toBe(before.balance - 35000000n);
  });
  test("risk engine failure rolls back without debit or dedup result", async () => {
    const before = await db.account.findUnique({ where: { id: "acc-main" } });
    const count = await db.transfer.count();
    process.env.RISK_ENGINE_UNAVAILABLE = "1";
    try {
      expect((await create()).status).toBe(503);
    } finally {
      delete process.env.RISK_ENGINE_UNAVAILABLE;
    }
    expect(await db.transfer.count()).toBe(count);
    expect(
      (await db.account.findUnique({ where: { id: "acc-main" } })).balance,
    ).toBe(before.balance);
  });
  test("cancel/approve race produces exactly one terminal outcome", async () => {
    const r = await create("acc-risk", 10000000);
    expect(r.body.status).toBe("HELD");
    const result = await Promise.all([
      request(`/transfers/${r.body.id}/cancel`, clientToken, {}, randomUUID()),
      request(
        `/analyst/cases/${r.body.case.id}/decision`,
        analystToken,
        {
          decision: "APPROVED",
          expectedRevision: 1,
          reason: "Verified synthetic legitimate transaction",
        },
        randomUUID(),
      ),
    ]);
    expect(result.map((r) => r.status).sort()).toEqual([201, 409]);
    const t = await db.transfer.findUnique({ where: { id: r.body.id } });
    expect(["CANCELLED", "EXECUTED"]).toContain(t.status);
    expect(await db.ledgerEntry.count({ where: { transferId: t.id } })).toBe(
      t.status === "EXECUTED" ? 2 : 0,
    );
  });
  test("stale analyst approval is rejected atomically", async () => {
    const r = await create("acc-risk", 10000000);
    await db.transfer.update({
      where: { id: r.body.id },
      data: { assessedAt: new Date(Date.now() - 3600000) },
    });
    const result = await request(
      `/analyst/cases/${r.body.case.id}/decision`,
      analystToken,
      {
        decision: "APPROVED",
        expectedRevision: 1,
        reason: "Verified synthetic legitimate transaction",
      },
      randomUUID(),
    );
    expect(result.status).toBe(409);
    expect(
      await db.caseDecision.count({ where: { caseId: r.body.case.id } }),
    ).toBe(0);
    expect(
      await db.ledgerEntry.count({ where: { transferId: r.body.id } }),
    ).toBe(0);
  });
  test("updated device evidence prevents stale approval", async () => {
    const r = await create("acc-risk", 10000000);
    await db.user.update({
      where: { id: "client" },
      data: { recentDevice: true },
    });
    try {
      expect(
        (
          await request(
            `/analyst/cases/${r.body.case.id}/decision`,
            analystToken,
            {
              decision: "APPROVED",
              expectedRevision: 1,
              reason: "Verified synthetic legitimate transaction",
            },
            randomUUID(),
          )
        ).status,
      ).toBe(409);
    } finally {
      await db.user.update({
        where: { id: "client" },
        data: { recentDevice: false },
      });
    }
  });
  test("reassessment refreshes evidence, remains held, and invalidates older decisions", async () => {
    const r = await create("acc-risk", 10000000);
    const before = await db.account.findUnique({ where: { id: "acc-main" } });
    await db.transfer.update({
      where: { id: r.body.id },
      data: { assessedAt: new Date(Date.now() - 3600000) },
    });
    const key = randomUUID();
    expect(
      (
        await request(
          `/analyst/cases/${r.body.case.id}/reassess`,
          clientToken,
          {},
          key,
        )
      ).status,
    ).toBe(403);
    // Remove registry risk: even a low score must not silently release the previous hold.
    await db.account.update({
      where: { id: "acc-risk" },
      data: { risky: false, chain: false },
    });
    let refreshed;
    try {
      refreshed = await request(
        `/analyst/cases/${r.body.case.id}/reassess`,
        analystToken,
        {},
        key,
      );
      expect(refreshed.status).toBe(201);
      expect(refreshed.body.status).toBe("HELD");
      expect(refreshed.body.score).toBeLessThan(30);
      expect(refreshed.body.assessmentRevision).toBe(2);
      const repeat = await request(
        `/analyst/cases/${r.body.case.id}/reassess`,
        analystToken,
        {},
        key,
      );
      expect(repeat.body.assessmentRevision).toBe(2);
      expect(
        await db.riskAssessment.count({ where: { transferId: r.body.id } }),
      ).toBe(2);
      expect(
        (await db.account.findUnique({ where: { id: "acc-main" } })).balance,
      ).toBe(before.balance);
      const path = `/analyst/cases/${r.body.case.id}/decision`;
      expect(
        (
          await request(
            path,
            analystToken,
            {
              decision: "APPROVED",
              expectedRevision: 1,
              reason: "Reviewed original evidence before update",
            },
            randomUUID(),
          )
        ).status,
      ).toBe(409);
      const cases = await request("/analyst/cases", analystToken);
      expect(
        cases.body.find((c: any) => c.id === r.body.case.id).transfer
          .assessments,
      ).toHaveLength(2);
      const approved = await request(
        path,
        analystToken,
        {
          decision: "APPROVED",
          expectedRevision: 2,
          reason: "Reviewed refreshed synthetic evidence",
        },
        randomUUID(),
      );
      expect(approved.body.status).toBe("EXECUTED");
      expect(
        (
          await request(
            `/analyst/cases/${r.body.case.id}/reassess`,
            analystToken,
            {},
            randomUUID(),
          )
        ).status,
      ).toBe(409);
    } finally {
      await db.account.update({
        where: { id: "acc-risk" },
        data: { risky: true, chain: true },
      });
    }
  });
  test("failed reassessment preserves revision and original evidence", async () => {
    const r = await create("acc-risk", 10000000);
    process.env.RISK_ENGINE_UNAVAILABLE = "1";
    try {
      expect(
        (
          await request(
            `/analyst/cases/${r.body.case.id}/reassess`,
            analystToken,
            {},
            randomUUID(),
          )
        ).status,
      ).toBe(503);
    } finally {
      delete process.env.RISK_ENGINE_UNAVAILABLE;
    }
    const t = await db.transfer.findUnique({ where: { id: r.body.id } });
    expect(t.assessmentRevision).toBe(1);
    expect(t.status).toBe("HELD");
    expect(await db.riskAssessment.count({ where: { transferId: t.id } })).toBe(
      1,
    );
  });
  test("validates amount, self-transfer, unknown properties, idempotency header", async () => {
    expect((await create("acc-known", 1.5)).status).toBe(400);
    expect((await create("acc-main")).status).toBe(400);
    expect(
      (
        await request(
          "/transfers",
          clientToken,
          {
            senderId: "acc-main",
            recipientId: "acc-known",
            amount: 100,
            score: 0,
          },
          randomUUID(),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await request("/transfers", clientToken, {
          senderId: "acc-main",
          recipientId: "acc-known",
          amount: 100,
        })
      ).status,
    ).toBe(400);
  });
  test("server replay persists and outbox is committed with successful mutations", async () => {
    const run = await request("/lab/runs", analystToken, {});
    expect(run.status).toBe(201);
    expect(run.body.result[0].rows).toHaveLength(8);
    expect(
      (await request("/lab/runs/" + run.body.id, clientToken)).status,
    ).toBe(403);
    expect(await db.outboxEvent.count()).toBeGreaterThan(0);
  });
});
