import type { Event, Transfer } from "./demo";

export function filterAudit(
  events: readonly Event[],
  transfers: readonly Transfer[],
  query: string,
  action: string,
) {
  const linked = new Map(
    transfers.flatMap((t) => [
      [t.id, t] as const,
      ...(t.caseId ? [[t.caseId, t] as const] : []),
    ]),
  );
  const terms = query.normalize("NFKC").trim().toLowerCase().split(/\s+/).filter(Boolean);
  return events.flatMap((event) => {
    if (action && event.action !== action) return [];
    const transfer = linked.get(event.entityId);
    const content = [
      event.entityId,
      event.actor,
      event.action,
      event.reason,
      transfer?.id,
      transfer?.caseId,
    ].join(" ").normalize("NFKC").toLowerCase();
    return terms.every((term) => content.includes(term)) ? [{ event, transfer }] : [];
  });
}
