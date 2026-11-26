import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { Queue } from "bullmq";
import { PrismaClient } from "@prisma/client";

const enabled = !!process.env.QORGAN_TEST_DATABASE_URL;
(enabled ? describe : describe.skip)("Outbox and notification worker", () => {
  let worker: ChildProcess;
  let db: PrismaClient;
  let queue: Queue;

  const waitFor = async (check: () => Promise<boolean>) => {
    const until = Date.now() + 15000;
    while (Date.now() < until) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw Error("Worker result timeout");
  };

  beforeAll(async () => {
    const database = process.env.QORGAN_TEST_DATABASE_URL!;
    if (new URL(database).pathname !== "/qorgan_test")
      throw Error("Tests require isolated qorgan_test database");
    const redis = new URL(process.env.QORGAN_TEST_REDIS_URL ?? "redis://127.0.0.1:6379/15");
    if (redis.protocol !== "redis:" || redis.pathname !== "/15")
      throw Error("Worker tests require an isolated Redis instance using DB 15");
    db = new PrismaClient({ datasourceUrl: database });
    queue = new Queue("notifications", {
      connection: {
        host: redis.hostname, port: Number(redis.port || 6379), db: 15,
        password: redis.password || undefined, maxRetriesPerRequest: 1,
      },
    });
    await queue.obliterate({ force: true });
    worker = spawn(process.execPath, ["--import", "tsx", "apps/api/src/worker.ts"], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: database, REDIS_URL: redis.href },
      stdio: "ignore",
    });
  });

  afterAll(async () => {
    if (worker && worker.exitCode === null && worker.signalCode === null) {
      const exited = once(worker, "exit");
      worker.kill("SIGTERM");
      const deadline = setTimeout(() => worker.kill("SIGKILL"), 4000);
      try { await exited; } finally { clearTimeout(deadline); }
    }
    await queue?.close();
    await db?.$disconnect();
  });

  test("a genuinely reprocessed event creates no duplicate notification or ledger entry", async () => {
    const before = await db.ledgerEntry.count();
    const payload = { ownerId: "client", transferId: "worker-test", status: "HELD" };
    const row = await db.outboxEvent.create({ data: { payload } });
    await waitFor(async () => (await queue.getJobState(row.id)) === "completed");
    await waitFor(async () => !!(await db.outboxEvent.findUnique({ where: { id: row.id } }))?.delivered);
    expect(await db.notification.count({ where: { id: row.id } })).toBe(1);

    const completed = await queue.getJob(row.id);
    await completed!.remove();
    expect(await queue.getJobState(row.id)).toBe("unknown");
    await queue.add("transfer-update", payload, { jobId: row.id });
    await waitFor(async () => (await queue.getJobState(row.id)) === "completed");
    expect(await db.notification.count({ where: { id: row.id } })).toBe(1);
    expect(await db.ledgerEntry.count()).toBe(before);
  }, 35000);
});
