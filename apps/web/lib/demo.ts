import {
  assess,
  assertTransition,
  Features,
  Signal,
  Status,
  textRisk,
  validAmount,
} from "../../../packages/contracts/risk";
export type Assessment = {
  id: string;
  score: number;
  signals: Signal[];
  ruleVersion: string;
  createdAt: string;
  revision: number;
};
export type Transfer = {
  id: string;
  recipientId: string;
  recipient: string;
  amount: number;
  status: Status;
  score: number;
  signals: Signal[];
  features: Features;
  createdAt: string;
  assessedAt: string;
  assessmentRevision: number;
  assessments: Assessment[];
  ruleVersion: string;
  caseId?: string;
};
export type Event = {
  id: string;
  action: string;
  actor: string;
  entityId: string;
  reason: string;
  createdAt: string;
};
export type State = {
  balance: number;
  transfers: Transfer[];
  audit: Event[];
  keys: Record<string, string | { id: string; fingerprint: string }>;
};
export const recipients = [
  {
    id: "acc-known",
    name: "Алексей Ким",
    initials: "АК",
    known: true,
    risk: false,
  },
  {
    id: "acc-new",
    name: "Мадина Омарова",
    initials: "МО",
    known: false,
    risk: false,
  },
  {
    id: "acc-risk",
    name: "ТОО «Vector»",
    initials: "VE",
    known: false,
    risk: true,
  },
];
const blank: Features = {
  newRecipient: false,
  unusualAmount: false,
  recentDevice: false,
  suspiciousChain: false,
  riskyRecipient: false,
  socialEngineering: false,
};
function snapshot(t: Transfer): Assessment {
  return {
    id: crypto.randomUUID(),
    score: t.score,
    signals: structuredClone(t.signals),
    ruleVersion: t.ruleVersion,
    createdAt: t.assessedAt,
    revision: t.assessmentRevision,
  };
}
export function initialState(): State {
  const rows = [
    { r: 2, a: 480000, s: "HELD", h: 0.3 },
    { r: 0, a: 25000, s: "EXECUTED", h: 1 },
    { r: 1, a: 350000, s: "CHALLENGE", h: 2 },
    { r: 2, a: 720000, s: "REJECTED", h: 4 },
    { r: 0, a: 18000, s: "EXECUTED", h: 6 },
    { r: 0, a: 42000, s: "EXECUTED", h: 9 },
    { r: 1, a: 12000, s: "EXECUTED", h: 12 },
    { r: 0, a: 32000, s: "EXECUTED", h: 18 },
  ];
  const transfers: Transfer[] = rows.map((x, i) => {
    const r = recipients[x.r];
    const features = {
      ...blank,
      newRecipient: !r.known,
      unusualAmount: x.a > 300000,
      riskyRecipient: r.risk,
      suspiciousChain: r.risk,
    };
    const risk = assess(features);
    const createdAt = new Date(Date.now() - x.h * 3600000).toISOString();
    const t: Transfer = {
      id: `QG-${1048 - i}`,
      recipientId: r.id,
      recipient: r.name,
      amount: x.a * 100,
      status: x.s as Status,
      score: risk.score,
      signals: risk.signals,
      features,
      createdAt,
      assessedAt: createdAt,
      assessmentRevision: 1,
      assessments: [],
      ruleVersion: "v1.0",
      ...(["HELD", "REJECTED"].includes(x.s)
        ? { caseId: `CASE-${248 - i}` }
        : {}),
    };
    t.assessments = [snapshot(t)];
    return t;
  });
  return {
    balance: 245000000,
    transfers,
    audit: [
      {
        id: "seed",
        action: "DEMO_SEED",
        actor: "Система",
        entityId: "demo",
        reason:
          "Создан синтетический набор. Начальный доступный баланс: 2 450 000 ₸.",
        createdAt: new Date().toISOString(),
      },
    ],
    keys: {},
  };
}
export function normalizeState(value: unknown): State {
  const s = value as State;
  if (
    !s ||
    !Number.isSafeInteger(s.balance) ||
    s.balance < 0 ||
    !Array.isArray(s.transfers) ||
    !Array.isArray(s.audit) ||
    !s.keys ||
    typeof s.keys !== "object"
  )
    throw Error("Сохранённое демо повреждено / Сақталған демо бүлінген");
  for (const t of s.transfers) {
    if (
      !t ||
      !t.id ||
      !validAmount(t.amount) ||
      !t.features ||
      !Array.isArray(t.signals) ||
      !Number.isFinite(Date.parse(t.createdAt)) ||
      ![
        "DRAFT",
        "RISK_CHECK",
        "APPROVED",
        "CHALLENGE",
        "HELD",
        "REJECTED",
        "CANCELLED",
        "EXECUTED",
      ].includes(t.status)
    )
      throw Error("Некорректная операция в демо / Демодағы қате операция");
    t.assessedAt ??= t.createdAt;
    t.assessmentRevision ??= 1;
    t.assessments ??= [snapshot(t)];
  }
  return s;
}
function event(
  s: State,
  action: string,
  id: string,
  reason: string,
  actor = "Клиент",
) {
  s.audit.unshift({
    id: crypto.randomUUID(),
    action,
    entityId: id,
    reason,
    actor,
    createdAt: new Date().toISOString(),
  });
}
function execute(s: State, t: Transfer) {
  if (t.amount > s.balance) {
    assertTransition(t.status, "REJECTED");
    t.status = "REJECTED";
    event(s, "REJECTED", t.id, "Недостаточно средств", "Система");
    return;
  }
  assertTransition(t.status, "EXECUTED");
  s.balance -= t.amount;
  t.status = "EXECUTED";
  event(
    s,
    "EXECUTED",
    t.id,
    "Демо-перевод исполнен; сумма списана один раз",
    "Система",
  );
}
function currentFeatures(s: State, t: Transfer): Features {
  return {
    ...t.features,
    newRecipient:
      !recipients.find((r) => r.id === t.recipientId)?.known &&
      !s.transfers.some(
        (x) =>
          x.id !== t.id &&
          x.recipientId === t.recipientId &&
          x.status === "EXECUTED",
      ),
  };
}
function reassess(s: State, t: Transfer) {
  const f = currentFeatures(s, t);
  const risk = assess(f);
  Object.assign(t, {
    features: f,
    score: risk.score,
    signals: risk.signals,
    ruleVersion: risk.version,
    assessedAt: new Date().toISOString(),
    assessmentRevision: t.assessmentRevision + 1,
  });
  t.assessments.push(snapshot(t));
  return risk;
}
export type TransferInput = {
  recipientId: string;
  amount: number;
  message: string;
  recentDevice: boolean;
};
export function createTransfer(
  state: State,
  input: TransferInput,
  key: string,
  fingerprint = JSON.stringify([
    input.recipientId,
    input.amount,
    input.recentDevice,
    textRisk(input.message),
  ]),
): State {
  const previous = state.keys[key];
  if (previous) {
    if (typeof previous === "string" || previous.fingerprint !== fingerprint)
      throw Error(
        "Ключ уже использован. Откройте новый перевод / Кілт қолданылған",
      );
    return state;
  }
  if (!validAmount(input.amount))
    throw Error("Введите корректную сумму / Дұрыс соманы енгізіңіз");
  const s = structuredClone(state);
  const recipient = recipients.find((r) => r.id === input.recipientId);
  if (!recipient) throw Error("Получатель не найден / Алушы табылмады");
  if (input.amount > s.balance)
    throw Error("Недостаточно средств / Қаражат жеткіліксіз");
  const features = {
    ...blank,
    newRecipient:
      !recipient.known &&
      !s.transfers.some(
        (t) => t.recipientId === recipient.id && t.status === "EXECUTED",
      ),
    unusualAmount: input.amount > 30000000,
    recentDevice: input.recentDevice,
    suspiciousChain: recipient.risk,
    riskyRecipient: recipient.risk,
    socialEngineering: textRisk(input.message),
  };
  const risk = assess(features);
  const now = new Date().toISOString();
  const t: Transfer = {
    id: "QG-" + crypto.randomUUID().slice(0, 8).toUpperCase(),
    recipientId: recipient.id,
    recipient: recipient.name,
    amount: input.amount,
    status: risk.status,
    score: risk.score,
    signals: risk.signals,
    features,
    createdAt: now,
    assessedAt: now,
    assessmentRevision: 1,
    assessments: [],
    ruleVersion: risk.version,
  };
  t.assessments = [snapshot(t)];
  s.keys[key] = { id: t.id, fingerprint };
  s.transfers.unshift(t);
  event(s, "DRAFT", t.id, "Создан демо-перевод");
  event(
    s,
    "RISK_CHECK",
    t.id,
    `Оценка ${risk.score}/100 · ${risk.version}`,
    "Risk Engine",
  );
  if (t.status === "APPROVED") execute(s, t);
  else
    event(
      s,
      t.status,
      t.id,
      t.status === "HELD"
        ? "Перевод удержан без списания"
        : "Требуется дополнительное подтверждение",
      "Система",
    );
  if (t.status === "HELD")
    t.caseId = "CASE-" + crypto.randomUUID().slice(0, 6).toUpperCase();
  return s;
}
export function reassessTransfer(state: State, id: string): State {
  const s = structuredClone(state);
  const t = s.transfers.find((t) => t.id === id);
  if (!t || t.status !== "HELD")
    throw Error(
      "Проверка доступна только для удержанного перевода / Тексеру тек ұсталған аударымға қолжетімді",
    );
  reassess(s, t);
  event(
    s,
    "RISK_REASSESSED",
    id,
    `Оценка ${t.score}/100 · проверка №${t.assessmentRevision}. Перевод остаётся на удержании.`,
    "Аналитик",
  );
  return s;
}
export function actionTransfer(
  state: State,
  id: string,
  action: "cancel" | "confirm" | "approve" | "reject",
  reason = "",
  expectedRevision?: number,
): State {
  const s = structuredClone(state);
  const t = s.transfers.find((t) => t.id === id);
  if (!t) throw Error("Перевод не найден / Аударым табылмады");
  if (action === "cancel") {
    assertTransition(t.status, "CANCELLED");
    t.status = "CANCELLED";
    event(s, "CANCELLED", id, "Клиент отменил перевод");
  } else if (action === "confirm") {
    if (t.status !== "CHALLENGE")
      throw Error("Подтверждение недоступно / Растау қолжетімсіз");
    assertTransition(t.status, "RISK_CHECK");
    t.status = "RISK_CHECK";
    const risk = reassess(s, t);
    t.status = risk.status === "CHALLENGE" ? "APPROVED" : risk.status;
    event(
      s,
      "CHALLENGE_CONFIRMED",
      id,
      `Повторная проверка: ${risk.score}/100`,
    );
    if (t.status === "APPROVED") execute(s, t);
    else if (t.status === "HELD") {
      t.caseId = "CASE-" + crypto.randomUUID().slice(0, 6).toUpperCase();
      event(
        s,
        "HELD",
        id,
        "Риск вырос. Перевод удержан без списания",
        "Система",
      );
    }
  } else {
    if (t.status !== "HELD")
      throw Error("Инцидент уже закрыт / Оқиға жабылған");
    if (
      expectedRevision !== undefined &&
      expectedRevision !== t.assessmentRevision
    )
      throw Error(
        "Оценка изменилась. Изучите новую проверку / Бағалау өзгерді",
      );
    if (reason.trim().length < 10)
      throw Error(
        "Укажите основание решения (от 10 символов) / Шешім негіздемесін енгізіңіз",
      );
    if (
      action === "approve" &&
      Date.now() - Date.parse(t.assessedAt) > 15 * 60 * 1000
    )
      throw Error(
        "Оценка устарела. Повторите проверку / Бағалау ескірді. Қайта тексеріңіз",
      );
    assertTransition(t.status, action === "approve" ? "APPROVED" : "REJECTED");
    t.status = action === "approve" ? "APPROVED" : "REJECTED";
    event(
      s,
      action === "approve" ? "ANALYST_APPROVED" : "ANALYST_REJECTED",
      id,
      reason.trim(),
      "Аналитик",
    );
    if (t.status === "APPROVED") execute(s, t);
  }
  return s;
}
export const money = (minor: number) =>
  new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(
    minor / 100,
  ) + " ₸";
export function parseAmount(text: string): number {
  const normalized = text.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized))
    throw Error(
      "Введите сумму с точностью до тиына / Соманы тиынға дейін енгізіңіз",
    );
  const [whole, fraction = ""] = normalized.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!validAmount(minor)) throw Error("Недопустимая сумма / Жарамсыз сома");
  return minor;
}
