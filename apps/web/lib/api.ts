import { State, Transfer, recipients } from "./demo";
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "";
export async function api(
  path: string,
  token: string,
  body?: unknown,
  key?: string,
  signal?: AbortSignal,
) {
  const response = await fetch(API_URL + path, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(12000)])
      : AbortSignal.timeout(12000),
    cache: "no-store",
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(
      typeof data.message === "string"
        ? data.message
        : `API ${response.status}: запрос отклонён / сұрау қабылданбады`,
    );
  return data;
}
export async function snapshot(
  token: string,
  role: string,
  signal?: AbortSignal,
): Promise<State> {
  const analyst = role === "ANALYST" || role === "ADMIN";
  const [rows, accounts, events] = await Promise.all([
    api(
      analyst ? "/analyst/cases" : "/transfers",
      token,
      undefined,
      undefined,
      signal,
    ),
    analyst
      ? Promise.resolve([])
      : api("/accounts", token, undefined, undefined, signal),
    analyst
      ? api("/audit", token, undefined, undefined, signal)
      : Promise.resolve([]),
  ]);
  const transfers: Transfer[] = rows.map((row: any) => {
    const t = analyst ? row.transfer : row;
    return {
      ...t,
      amount: Number(t.amount),
      assessmentRevision: t.assessmentRevision || 1,
      assessedAt: t.assessedAt || t.createdAt,
      assessments: t.assessments || [
        {
          id: t.id + "-current",
          score: t.score,
          signals: t.signals,
          ruleVersion: t.ruleVersion,
          createdAt: t.assessedAt || t.createdAt,
          revision: t.assessmentRevision || 1,
        },
      ],
      recipient:
        recipients.find((r) => r.id === t.recipientId)?.name || t.recipientId,
      ...(analyst ? { caseId: row.id } : t.case ? { caseId: t.case.id } : {}),
    };
  });
  return {
    balance: Number(
      accounts.find((a: any) => a.id === "acc-main")?.balance || 0,
    ),
    transfers,
    audit: events.map((e: any) => ({
      ...e,
      actor: e.actorId,
      reason:
        e.details?.reason ||
        (e.details?.score !== undefined
          ? `Оценка / Бағалау: ${e.details.score}/100`
          : e.action),
    })),
    keys: {},
  };
}
