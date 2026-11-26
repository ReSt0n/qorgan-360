import { filterAudit } from "../apps/web/lib/audit";
import { createTransfer, initialState } from "../apps/web/lib/demo";

const state = createTransfer(initialState(), {
  recipientId: "acc-risk", amount: 48000000, message: "", recentDevice: false,
}, "audit-test");
const transfer = state.transfers[0];
const event = {
  id: "audit", entityId: transfer.id, actor: "Аналитик", action: "REJECTED",
  reason: "Проверка получателя", createdAt: transfer.createdAt,
};
const events = [event, ...state.audit];

test("audit search matches both case and transfer identifiers and multiple terms", () => {
  expect(filterAudit(events, state.transfers, `АНАЛИТИК  ${transfer.caseId}`, "REJECTED"))
    .toEqual([{ event, transfer }]);
  expect(filterAudit(events, state.transfers, `проверка ${transfer.id}`, "OTHER")).toEqual([]);
});

test("case-linked audit records can be opened without hiding unrelated events", () => {
  const caseEvent = { ...event, entityId: transfer.caseId! };
  const rows = filterAudit([caseEvent, ...state.audit], state.transfers, " ", "");
  expect(rows[0]).toEqual({ event: caseEvent, transfer });
  expect(rows.map(({ event }) => event)).toEqual([caseEvent, ...state.audit]);
  expect(rows.at(-1)?.transfer).toBeUndefined();
});
