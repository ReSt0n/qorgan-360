import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import {
  BadRequestException,
  Body,
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Headers,
  HttpException,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Prisma, PrismaClient } from "@prisma/client";
import { compare } from "bcryptjs";
import { sign, verify } from "jsonwebtoken";
import { createHash } from "node:crypto";
import { plainToInstance } from "class-transformer";
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  validateSync,
} from "class-validator";
import { Request } from "express";
import {
  assess,
  assertTransition,
  Features,
  replay,
  Status,
  textRisk,
} from "../../../packages/contracts/risk";
export const db = new PrismaClient();
type Actor = { id: string; role: string; name: string };
type AuthRequest = Request & { actor: Actor };
type Tx = Prisma.TransactionClient;
const json = (x: unknown): any =>
  JSON.parse(
    JSON.stringify(x, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
  );
const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32 || s === "replace-with-at-least-32-random-characters")
    throw Error("JWT_SECRET must be at least 32 characters");
  return s;
};
class LoginDto {
  @IsEmail() email!: string;
  @IsString() @Length(12, 128) password!: string;
}
class TransferDto {
  @IsString() @Length(1, 100) senderId!: string;
  @IsString() @Length(1, 100) recipientId!: string;
  @IsInt() @Min(1) @Max(100000000000) amount!: number;
  @IsOptional() @IsString() @Length(0, 4000) message?: string;
}
class DecisionDto {
  @IsInt() @Min(1) expectedRevision!: number;
  @IsIn(["APPROVED", "REJECTED"]) decision!: "APPROVED" | "REJECTED";
  @IsString() @Length(10, 1000) reason!: string;
}
class ScamDto {
  @IsString() @Length(1, 4000) text!: string;
}
function dto<T extends object>(type: new () => T, body: unknown): T {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new BadRequestException("Object expected");
  const value = plainToInstance(type, body);
  const errors = validateSync(value, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length)
    throw new BadRequestException(errors.map((e) => e.constraints));
  return value;
}
@Injectable()
class AuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const bearer = req.headers.authorization;
    if (!bearer?.startsWith("Bearer ")) throw new UnauthorizedException();
    try {
      const payload = verify(bearer.slice(7), secret(), {
        algorithms: ["HS256"],
      });
      if (typeof payload === "string" || !payload.sub) throw Error();
      const user = await db.user.findUnique({ where: { id: payload.sub } });
      if (!user) throw Error();
      req.actor = { id: user.id, role: user.role, name: user.name };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
function analyst(actor: Actor) {
  if (!["ANALYST", "ADMIN"].includes(actor.role))
    throw new ForbiddenException();
}
function client(actor: Actor) {
  if (actor.role !== "CLIENT") throw new ForbiddenException();
}
async function audit(
  tx: Tx,
  actorId: string,
  action: string,
  entityId: string,
  details: unknown = {},
) {
  await tx.auditEvent.create({
    data: { actorId, action, entityId, details: json(details) },
  });
}
async function mutate(
  actor: Actor,
  route: string,
  key: string | undefined,
  body: unknown,
  fn: (tx: Tx) => Promise<unknown>,
) {
  if (!key || key.length > 128 || !/^[\w.-]+$/.test(key))
    throw new BadRequestException("Valid Idempotency-Key required");
  const dedupKey = `${actor.id}:${route}:${key}`,
    hash = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  return db.$transaction(
    async (tx) => {
      // Global transaction lock deliberately favors correctness over throughput for this prototype.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(360)`;
      const previous = await tx.requestDedup.findUnique({
        where: { key: dedupKey },
      });
      if (previous) {
        if (previous.hash !== hash)
          throw new ConflictException(
            "Idempotency key reused with a different request",
          );
        return previous.result;
      }
      const result = json(await fn(tx));
      await tx.requestDedup.create({ data: { key: dedupKey, hash, result } });
      return result;
    },
    { maxWait: 15000, timeout: 15000 },
  );
}
async function features(
  tx: Tx,
  ownerId: string,
  senderId: string,
  recipientId: string,
  amount: bigint,
  socialEngineering: boolean,
): Promise<Features> {
  if (process.env.RISK_ENGINE_UNAVAILABLE === "1")
    throw new HttpException(
      "Risk engine unavailable; transfer not executed",
      503,
    );
  const [sender, recipient, owner, known] = await Promise.all([
    tx.account.findUnique({ where: { id: senderId } }),
    tx.account.findUnique({ where: { id: recipientId } }),
    tx.user.findUnique({ where: { id: ownerId } }),
    tx.transfer.count({ where: { ownerId, recipientId, status: "EXECUTED" } }),
  ]);
  if (!sender || !recipient || !owner) throw new NotFoundException();
  return {
    newRecipient: known === 0 && recipientId !== "acc-known",
    unusualAmount: amount > sender.typicalAmount * 3n,
    recentDevice: owner.recentDevice,
    suspiciousChain: recipient.chain,
    riskyRecipient: recipient.risky,
    socialEngineering,
  };
}
async function move(
  tx: Tx,
  id: string,
  to: Status,
  actorId: string,
  reason: unknown = {},
) {
  const current = await tx.transfer.findUniqueOrThrow({ where: { id } });
  try {
    assertTransition(current.status as Status, to);
  } catch {
    throw new ConflictException(
      `Transition ${current.status} → ${to} forbidden`,
    );
  }
  await tx.transfer.update({ where: { id }, data: { status: to } });
  await audit(tx, actorId, to, id, reason);
}
async function execute(tx: Tx, id: string, actorId: string) {
  const transfer = await tx.transfer.findUniqueOrThrow({ where: { id } });
  if (transfer.status !== "APPROVED")
    throw new ConflictException("Not approved");
  if (
    transfer.ruleVersion !== "v1.0" ||
    Date.now() - transfer.assessedAt.getTime() > 15 * 60 * 1000
  )
    throw new ConflictException(
      "Stale assessment: reassess the case before approval",
    );
  const sender = await tx.account.findUniqueOrThrow({
    where: { id: transfer.senderId },
  });
  if (sender.balance < transfer.amount) {
    await move(tx, id, "REJECTED", actorId, { reason: "INSUFFICIENT_FUNDS" });
    return;
  }
  await tx.account.update({
    where: { id: transfer.senderId },
    data: { balance: { decrement: transfer.amount } },
  });
  await tx.account.update({
    where: { id: transfer.recipientId },
    data: { balance: { increment: transfer.amount } },
  });
  await tx.ledgerEntry.createMany({
    data: [
      {
        transferId: id,
        accountId: transfer.senderId,
        amount: -transfer.amount,
      },
      {
        transferId: id,
        accountId: transfer.recipientId,
        amount: transfer.amount,
      },
    ],
  });
  await move(tx, id, "EXECUTED", actorId);
}
async function result(tx: Tx, id: string) {
  const t = await tx.transfer.findUniqueOrThrow({
    where: { id },
    include: { case: true },
  });
  await tx.outboxEvent.create({
    data: {
      payload: { ownerId: t.ownerId, transferId: t.id, status: t.status },
    },
  });
  return t;
}
@Controller("auth")
class AuthController {
  @Post("login") async login(@Body() body: unknown) {
    const input = dto(LoginDto, body);
    const u = await db.user.findUnique({ where: { email: input.email } });
    if (!u || !(await compare(input.password, u.passwordHash)))
      throw new UnauthorizedException("Invalid credentials");
    return {
      token: sign({ sub: u.id }, secret(), {
        expiresIn: "30m",
        algorithm: "HS256",
      }),
      user: { id: u.id, name: u.name, role: u.role },
    };
  }
}
@Controller()
@UseGuards(AuthGuard)
class ApiController {
  @Get("accounts") async accounts(@Req() req: AuthRequest) {
    client(req.actor);
    return json(
      await db.account.findMany({
        where: { ownerId: req.actor.id },
        select: { id: true, name: true, balance: true },
      }),
    );
  }
  @Get("recipients") async recipients() {
    return db.account.findMany({
      where: { ownerId: "other" },
      select: { id: true, name: true },
    });
  }
  @Get("transfers") async transfers(@Req() req: AuthRequest) {
    client(req.actor);
    return json(
      await db.transfer.findMany({
        where: { ownerId: req.actor.id },
        include: { case: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    );
  }
  @Get("transfers/:id") async transfer(
    @Req() req: AuthRequest,
    @Param("id") id: string,
  ) {
    const t = await db.transfer.findFirst({
      where: { id, ownerId: req.actor.id },
    });
    if (!t) throw new NotFoundException();
    return json({
      ...t,
      allowedActions:
        t.status === "HELD"
          ? ["cancel"]
          : t.status === "CHALLENGE"
            ? ["confirm", "cancel"]
            : [],
    });
  }
  @Post("transfers") async create(
    @Req() req: AuthRequest,
    @Body() body: unknown,
    @Headers("idempotency-key") key?: string,
  ) {
    client(req.actor);
    const input = dto(TransferDto, body);
    return mutate(req.actor, "create", key, input, async (tx) => {
      const sender = await tx.account.findFirst({
        where: { id: input.senderId, ownerId: req.actor.id },
      });
      if (!sender) throw new NotFoundException();
      if (sender.id === input.recipientId)
        throw new BadRequestException("Self transfer is not allowed");
      if (sender.balance < BigInt(input.amount))
        throw new BadRequestException("Insufficient funds");
      const f = await features(
        tx,
        req.actor.id,
        sender.id,
        input.recipientId,
        BigInt(input.amount),
        textRisk(input.message || ""),
      );
      const risk = assess(f);
      const t = await tx.transfer.create({
        data: {
          senderId: sender.id,
          recipientId: input.recipientId,
          ownerId: req.actor.id,
          amount: BigInt(input.amount),
          status: "DRAFT",
          score: risk.score,
          signals: json(risk.signals),
          features: json(f),
          ruleVersion: risk.version,
        },
      });
      await tx.riskAssessment.create({
        data: {
          transferId: t.id,
          score: risk.score,
          signals: json(risk.signals),
          features: json(f),
          ruleVersion: risk.version,
        },
      });
      await audit(tx, req.actor.id, "DRAFT", t.id);
      await move(tx, t.id, "RISK_CHECK", req.actor.id);
      await move(tx, t.id, risk.status, req.actor.id, {
        score: risk.score,
        version: risk.version,
      });
      if (risk.status === "APPROVED") await execute(tx, t.id, req.actor.id);
      if (risk.status === "HELD")
        await tx.fraudCase.create({ data: { transferId: t.id } });
      return result(tx, t.id);
    });
  }
  @Post("transfers/:id/cancel") async cancel(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    client(req.actor);
    return mutate(req.actor, "cancel/" + id, key, {}, async (tx) => {
      const t = await tx.transfer.findFirst({
        where: { id, ownerId: req.actor.id },
      });
      if (!t) throw new NotFoundException();
      await move(tx, id, "CANCELLED", req.actor.id);
      await tx.fraudCase.updateMany({
        where: { transferId: id },
        data: { status: "CANCELLED" },
      });
      return result(tx, id);
    });
  }
  @Post("transfers/:id/confirm") async confirm(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    client(req.actor);
    return mutate(req.actor, "confirm/" + id, key, {}, async (tx) => {
      const t = await tx.transfer.findFirst({
        where: { id, ownerId: req.actor.id },
      });
      if (!t) throw new NotFoundException();
      if (t.status !== "CHALLENGE")
        throw new ConflictException("Only CHALLENGE can be confirmed");
      const f = await features(
        tx,
        t.ownerId,
        t.senderId,
        t.recipientId,
        t.amount,
        (t.features as any).socialEngineering,
      );
      const risk = assess(f);
      await move(tx, id, "RISK_CHECK", req.actor.id);
      await tx.transfer.update({
        where: { id },
        data: {
          features: json(f),
          score: risk.score,
          signals: json(risk.signals),
          ruleVersion: risk.version,
          assessedAt: new Date(),
          assessmentRevision: { increment: 1 },
        },
      });
      await tx.riskAssessment.create({
        data: {
          transferId: id,
          score: risk.score,
          signals: json(risk.signals),
          features: json(f),
          ruleVersion: risk.version,
        },
      });
      await move(
        tx,
        id,
        risk.status === "CHALLENGE" ? "APPROVED" : risk.status,
        req.actor.id,
        { demoConfirmation: true },
      );
      if (risk.status === "HELD")
        await tx.fraudCase.create({ data: { transferId: id } });
      else await execute(tx, id, req.actor.id);
      return result(tx, id);
    });
  }
  @Get("analyst/cases") async cases(@Req() req: AuthRequest) {
    analyst(req.actor);
    const cases = await db.fraudCase.findMany({
      include: { transfer: true, decisions: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    const assessments = await db.riskAssessment.findMany({
      where: { transferId: { in: cases.map((c) => c.transferId) } },
      orderBy: { createdAt: "asc" },
    });
    return json(
      cases.map((c) => ({
        ...c,
        transfer: {
          ...c.transfer,
          assessments: assessments
            .filter((a) => a.transferId === c.transferId)
            .map((a, i) => ({ ...a, revision: i + 1 })),
        },
      })),
    );
  }
  @Post("analyst/cases/:id/reassess")
  async reassessCase(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Headers("idempotency-key") key?: string,
  ) {
    analyst(req.actor);
    return mutate(req.actor, "reassess/" + id, key, {}, async (tx) => {
      const c = await tx.fraudCase.findUnique({
        where: { id },
        include: { transfer: true },
      });
      if (!c) throw new NotFoundException();
      if (c.status !== "OPEN" || c.transfer.status !== "HELD")
        throw new ConflictException("Case is closed");
      const t = c.transfer;
      const f = await features(
        tx,
        t.ownerId,
        t.senderId,
        t.recipientId,
        t.amount,
        (t.features as any).socialEngineering,
      );
      const risk = assess(f);
      await tx.transfer.update({
        where: { id: t.id },
        data: {
          features: json(f),
          score: risk.score,
          signals: json(risk.signals),
          ruleVersion: risk.version,
          assessedAt: new Date(),
          assessmentRevision: { increment: 1 },
        },
      });
      await tx.riskAssessment.create({
        data: {
          transferId: t.id,
          features: json(f),
          score: risk.score,
          signals: json(risk.signals),
          ruleVersion: risk.version,
        },
      });
      await audit(tx, req.actor.id, "RISK_REASSESSED", t.id, {
        score: risk.score,
        version: risk.version,
        revision: t.assessmentRevision + 1,
      });
      // Reassessment never releases funds, even when the new score is low.
      return result(tx, t.id);
    });
  }

  @Post("analyst/cases/:id/decision") async decide(
    @Req() req: AuthRequest,
    @Param("id") id: string,
    @Body() body: unknown,
    @Headers("idempotency-key") key?: string,
  ) {
    analyst(req.actor);
    const input = dto(DecisionDto, body);
    if (input.reason.trim().length < 10)
      throw new BadRequestException("Meaningful reason required");
    return mutate(req.actor, "decision/" + id, key, input, async (tx) => {
      const c = await tx.fraudCase.findUnique({
        where: { id },
        include: { transfer: true },
      });
      if (!c) throw new NotFoundException();
      if (c.status !== "OPEN" || c.transfer.status !== "HELD")
        throw new ConflictException("Case is closed");
      if (input.expectedRevision !== c.transfer.assessmentRevision)
        throw new ConflictException(
          "Assessment changed: review the current evidence",
        );
      if (input.decision === "APPROVED") {
        const t = c.transfer;
        const f = await features(
          tx,
          t.ownerId,
          t.senderId,
          t.recipientId,
          t.amount,
          (t.features as any).socialEngineering,
        );
        if (
          JSON.stringify(f) !== JSON.stringify(t.features) &&
          Object.keys(f).some((k) => (f as any)[k] !== (t.features as any)[k])
        )
          throw new ConflictException(
            "Risk evidence changed: reassess the case before deciding",
          );
      }
      await tx.caseDecision.create({
        data: {
          caseId: id,
          actorId: req.actor.id,
          decision: input.decision,
          reason: input.reason.trim(),
        },
      });
      await move(tx, c.transferId, input.decision, req.actor.id, {
        reason: input.reason.trim(),
        caseId: id,
      });
      if (input.decision === "APPROVED")
        await execute(tx, c.transferId, req.actor.id);
      await tx.fraudCase.update({ where: { id }, data: { status: "CLOSED" } });
      return result(tx, c.transferId);
    });
  }
  @Get("analyst/cases/:id/graph") async graph(
    @Req() req: AuthRequest,
    @Param("id") id: string,
  ) {
    analyst(req.actor);
    const c = await db.fraudCase.findUnique({
      where: { id },
      include: { transfer: true },
    });
    if (!c) throw new NotFoundException();
    const edges = await db.transfer.findMany({
      where: {
        OR: [
          { senderId: c.transfer.senderId },
          { recipientId: c.transfer.recipientId },
        ],
      },
      take: 100,
      select: {
        id: true,
        senderId: true,
        recipientId: true,
        amount: true,
        status: true,
      },
    });
    return json({
      edges,
      explanation: "Edges indicate synthetic transfers, not proof of fraud",
    });
  }
  @Get("audit") async audits(@Req() req: AuthRequest) {
    analyst(req.actor);
    return db.auditEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  }
  @Get("notifications") async notifications(@Req() req: AuthRequest) {
    return db.notification.findMany({
      where: { ownerId: req.actor.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  }
  @Post("scam/check") scam(@Body() body: unknown) {
    const { text } = dto(ScamDto, body);
    return {
      flagged: textRisk(text),
      method: "demo-keyword-rules",
      urlChecked: false,
      disclaimer: "No match does not prove safety. Text is not retained.",
    };
  }
  @Post("lab/runs") async run(@Req() req: AuthRequest) {
    analyst(req.actor);
    return db.simulationRun.create({
      data: {
        actorId: req.actor.id,
        result: json([replay("v1.0"), replay("v1.1")]),
      },
    });
  }
  @Get("lab/runs/:id") async runResult(
    @Req() req: AuthRequest,
    @Param("id") id: string,
  ) {
    analyst(req.actor);
    const run = await db.simulationRun.findUnique({ where: { id } });
    if (!run) throw new NotFoundException();
    return run;
  }
}
@Controller("health")
class HealthController {
  @Get()
  live() {
    return { status: "ok" };
  }

  @Get("ready")
  async ready() {
    try {
      await db.$queryRaw`SELECT 1`;
      await db.user.count({ take: 1 });
    } catch {
      throw new ServiceUnavailableException("Database is not ready");
    }
    return { status: "ready" };
  }
}
@Module({
  controllers: [HealthController, AuthController, ApiController],
  providers: [AuthGuard],
})
class AppModule {}
export async function createApp() {
  secret();
  const app = await NestFactory.create(AppModule, {
    logger: process.env.NODE_ENV === "test" ? false : ["error", "warn", "log"],
  });
  app.setGlobalPrefix("api/v1");
  app.enableCors({ origin: process.env.WEB_ORIGIN || "http://localhost:3000" });
  const buckets = new Map<string, { count: number; until: number }>();
  app.use((req: Request, res: any, next: () => void) => {
    const now = Date.now();
    for (const [k, v] of buckets) if (v.until < now) buckets.delete(k);
    const login = req.path.endsWith("/auth/login");
    const key = (req.ip || "unknown") + (login ? ":login" : "");
    let b = buckets.get(key);
    if (!b) {
      b = { count: 0, until: now + 60000 };
      buckets.set(key, b);
    }
    if (++b.count > (login ? 20 : 300)) {
      res.setHeader("Retry-After", "60");
      return res.status(429).json({ message: "Too many requests" });
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  const config = new DocumentBuilder()
    .setTitle("QORGAN 360 demo API")
    .setVersion("1")
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    "api/docs",
    app,
    SwaggerModule.createDocument(app, config),
  );
  await app.init();
  return app;
}
if (require.main === module)
  createApp().then((app) =>
    app.listen(Number(process.env.API_PORT || 3001), process.env.API_HOST || "127.0.0.1"),
  );
