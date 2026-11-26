"use client";
import {
  CheckCircle2,
  Clock3,
  FlaskConical,
  ShieldCheck,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { Event, Transfer, money } from "../lib/demo";
import { compareLatestAssessments } from "../lib/review";
type Translate = (ru: string, kz: string) => string;
export const presets = [
  {
    id: "normal",
    title: ["Обычный перевод", "Қалыпты аударым"],
    description: [
      "Знакомый получатель, 25 000 ₸. Проверьте обычное исполнение.",
      "Таныс алушы, 25 000 ₸. Қалыпты орындалуын тексеріңіз.",
    ],
    recipientId: "acc-known",
    amount: "25000",
    message: "",
    recentDevice: false,
  },
  {
    id: "social",
    title: ["«Безопасный счёт»", "«Қауіпсіз шот»"],
    description: [
      "Срочное сообщение, новое устройство и крупная сумма.",
      "Шұғыл хабарлама, жаңа құрылғы және ірі сома.",
    ],
    recipientId: "acc-new",
    amount: "350000",
    recentDevice: true,
    message: "Срочно переведите деньги на безопасный счёт. Никому не говорите.",
  },
  {
    id: "chain",
    title: ["Рискованный получатель", "Тәуекелді алушы"],
    description: [
      "Получатель в демо-реестре. Изучите приоритетный инцидент.",
      "Демо-тізілімдегі алушы. Басым оқиғаны зерттеңіз.",
    ],
    recipientId: "acc-risk",
    amount: "480000",
    message: "",
    recentDevice: false,
  },
] as const;
export function ScenarioLauncher({
  tr,
  onSelect,
}: {
  tr: Translate;
  onSelect: (preset: (typeof presets)[number]) => void;
}) {
  return (
    <section
      className="scenario-launcher"
      aria-label={tr("Сценарии демонстрации", "Демо сценарийлері")}
    >
      <div className="scenario-heading">
        <span className="scenario-emblem">
          <FlaskConical size={19} />
        </span>
        <div>
          <h2>
            {tr(
              "Посмотрите защиту в действии",
              "Қорғанысты іс жүзінде көріңіз",
            )}
          </h2>
          <p>
            {tr(
              "Выберите сценарий. Данные появятся в форме — перевод отправляете вы.",
              "Сценарийді таңдаңыз. Деректер нысанда пайда болады — аударымды өзіңіз жібересіз.",
            )}
          </p>
        </div>
        <span className="sample-label">
          {tr("Синтетические данные", "Синтетикалық деректер")}
        </span>
      </div>
      <div className="scenario-options">
        {presets.map((p, i) => {
          const Icon = [Wallet, ShieldCheck, TriangleAlert][i];
          return (
            <button
              key={p.id}
              onClick={() => onSelect(p)}
              className="scenario-option"
            >
              <Icon size={20} />
              <span>
                <strong>{tr(p.title[0], p.title[1])}</strong>
                <small>{tr(p.description[0], p.description[1])}</small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
const eventLabels: Record<string, [string, string]> = {
  DRAFT: ["Создан перевод", "Аударым жасалды"],
  RISK_CHECK: ["Проверка риска", "Тәуекелді тексеру"],
  RISK_REASSESSED: ["Повторная проверка", "Қайта тексеру"],
  HELD: ["Перевод удержан", "Аударым ұсталды"],
  CHALLENGE: ["Запрошено подтверждение", "Растау сұралды"],
  CHALLENGE_CONFIRMED: [
    "Клиент подтвердил перевод",
    "Клиент аударымды растады",
  ],
  APPROVED: ["Одобрено аналитиком", "Талдаушы мақұлдады"],
  ANALYST_APPROVED: ["Одобрено аналитиком", "Талдаушы мақұлдады"],
  REJECTED: ["Перевод отклонён", "Аударым қабылданбады"],
  ANALYST_REJECTED: ["Отклонено аналитиком", "Талдаушы қабылдамады"],
  CANCELLED: ["Отменено клиентом", "Клиент бас тартты"],
  EXECUTED: ["Перевод исполнен", "Аударым орындалды"],
};
export const dateTime = (date: string, lang: string) =>
  new Date(date).toLocaleString(lang === "ru" ? "ru-RU" : "kk-KZ", {
    timeZone: "Asia/Bishkek",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
export function ReviewHistory({
  transfer,
  events,
  tr,
  lang,
  onOpenAudit,
}: {
  transfer: Transfer;
  events: Event[];
  tr: Translate;
  lang: string;
  onOpenAudit?: () => void;
}) {
  const rows = events
    .filter((e) => e.entityId === transfer.id || e.entityId === transfer.caseId)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const comparison = compareLatestAssessments(transfer.assessments ?? []);
  return (
    <section className="review-history">
      <div className="review-section-title">
        <Clock3 size={17} />
        <h3>{tr("История проверки", "Тексеру тарихы")}</h3>
        <span>UTC+6</span>
      </div>
      <div className="assessment-history">
        {transfer.assessments?.map((a) => (
          <div className="assessment-entry" key={a.id}>
            <span>
              {tr("Проверка", "Тексеру")} #{a.revision}
            </span>
            <strong>
              {a.score}
              <small>/100</small>
            </strong>
            <time>{dateTime(a.createdAt, lang)}</time>
          </div>
        ))}
      </div>
      {comparison && (
        <div className="revision-comparison">
          <h4>{tr("Что изменилось", "Не өзгерді")}</h4>
          <p>
            #{comparison.previous.revision} → #{comparison.current.revision}:{" "}
            <strong>{comparison.previous.score} → {comparison.current.score} / 100</strong>{" "}
            ({comparison.delta > 0 ? "+" : ""}{comparison.delta})
          </p>
          <p>{tr("Версия правил", "Ереже нұсқасы")}: {comparison.previous.ruleVersion}
            {comparison.previous.ruleVersion !== comparison.current.ruleVersion && (
              <> → {comparison.current.ruleVersion}</>
            )}
          </p>
          {comparison.added.length + comparison.removed.length + comparison.changed.length === 0 ? (
            <p>{tr("Сигналы риска и их веса не изменились.", "Тәуекел белгілері мен олардың салмақтары өзгерген жоқ.")}</p>
          ) : (
            <ul>
              {comparison.added.map((signal) => (
                <li key={signal.key}>{tr("Добавлен", "Қосылды")}: {tr(signal.label, signal.kz)} (+{signal.weight})</li>
              ))}
              {comparison.removed.map((signal) => (
                <li key={signal.key}>{tr("Убран", "Алып тасталды")}: {tr(signal.label, signal.kz)} (−{signal.weight})</li>
              ))}
              {comparison.changed.map(({ old, next }) => (
                <li key={next.key}>{tr("Изменён вес", "Салмағы өзгерді")}: {tr(next.label, next.kz)} ({old.weight} → {next.weight})</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {onOpenAudit && rows.length > 0 && (
        <button type="button" className="text-button audit-open" onClick={onOpenAudit}>
          {tr("Показать эти события в журнале", "Осы оқиғаларды журналда көрсету")}
        </button>
      )}
      {rows.length > 0 ? (
        <ol className="case-timeline">
          {rows.map((e) => (
            <li key={e.id}>
              <span className="timeline-dot" />
              <div>
                <strong>
                  {eventLabels[e.action]
                    ? tr(...eventLabels[e.action])
                    : e.action}
                </strong>
                <p>{e.reason}</p>
                <small>
                  {e.actor} · {dateTime(e.createdAt, lang)}
                </small>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="history-empty">
          {tr(
            "События для этой операции пока не загружены. Доступные оценки показаны выше.",
            "Бұл операцияның оқиғалары әлі жүктелмеген. Қолжетімді бағалаулар жоғарыда көрсетілген.",
          )}
        </p>
      )}
    </section>
  );
}
export function CaseSummary({
  transfers,
  tr,
}: {
  transfers: Transfer[];
  tr: Translate;
}) {
  const open = transfers.filter((t) => t.status === "HELD");
  return (
    <div className="case-summary">
      {[
        {
          icon: Clock3,
          label: tr("Ожидают решения", "Шешімді күтуде"),
          value: String(open.length),
          kind: "open",
        },
        {
          icon: TriangleAlert,
          label: tr("Высокий приоритет", "Жоғары басымдық"),
          value: String(open.filter((t) => t.score >= 80).length),
          kind: "urgent",
        },
        {
          icon: ShieldCheck,
          label: tr("Удержано без списания", "Есептен шығармай ұсталды"),
          value: money(open.reduce((n, t) => n + t.amount, 0)),
          kind: "protected",
        },
      ].map((x) => (
        <div key={x.kind} className={"case-summary-item " + x.kind}>
          <x.icon size={21} />
          <div>
            <span>{x.label}</span>
            <strong>{x.value}</strong>
          </div>
        </div>
      ))}
    </div>
  );
}
