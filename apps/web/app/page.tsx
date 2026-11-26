"use client";
import { useEffect, useRef, useState } from "react";
import { api, API_URL, snapshot } from "../lib/api";
import { filterAudit } from "../lib/audit";
import {
  readDemo,
  updateDemo,
  resetDemo,
  STORAGE_KEY,
  requestFingerprint,
} from "../lib/storage";
import {
  ScenarioLauncher,
  ReviewHistory,
  CaseSummary,
  presets,
  dateTime,
} from "../components/workbench";
import {
  Activity,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  FlaskConical,
  Globe2,
  LayoutDashboard,
  LockKeyhole,
  Menu,
  Network,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
  X,
  FileText,
  RefreshCw,
  CheckCircle2,
  MessageSquare,
  Info,
} from "lucide-react";
import {
  actionTransfer,
  reassessTransfer,
  parseAmount,
  createTransfer,
  initialState,
  money,
  recipients,
  State,
  Transfer,
} from "../lib/demo";
import {
  replay,
  rules,
  Status,
  textRisk,
} from "../../../packages/contracts/risk";
type View =
  | "overview"
  | "banking"
  | "cases"
  | "graph"
  | "lab"
  | "rules"
  | "audit"
  | "scam";
const labels: Record<Status, [string, string]> = {
  DRAFT: ["Черновик", "Жоба"],
  RISK_CHECK: ["Проверка", "Тексеру"],
  APPROVED: ["Одобрен", "Мақұлданды"],
  CHALLENGE: ["Подтверждение", "Растау"],
  HELD: ["На удержании", "Ұсталды"],
  REJECTED: ["Отклонён", "Қабылданбады"],
  CANCELLED: ["Отменён", "Бас тартылды"],
  EXECUTED: ["Выполнен", "Орындалды"],
};
export default function Home() {
  const [token, setToken] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [email, setEmail] = useState("client@qorgan.demo");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [lang, setLang] = useState<"ru" | "kz">("ru");
  const tr = (ru: string, kz: string) => (lang === "ru" ? ru : kz);
  const [state, setState] = useState<State | null>(null);
  const [view, setView] = useState<View>("overview");
  const [role, setRole] = useState<"ANALYST" | "CLIENT" | "ADMIN">("ANALYST");
  const [mobile, setMobile] = useState(false);
  const [large, setLarge] = useState(false);
  const [search, setSearch] = useState("");
  const [auditQuery, setAuditQuery] = useState("");
  const [auditAction, setAuditAction] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [selected, setSelected] = useState<string | null>(null);
  const [newTransfer, setNewTransfer] = useState(false);
  const [toast, setToast] = useState("");
  const [bell, setBell] = useState(false);
  const [run, setRun] = useState(false);
  const [period, setPeriod] = useState("24");
  const [recipient, setRecipient] = useState("acc-known");
  const [amount, setAmount] = useState("25000");
  const [message, setMessage] = useState("");
  const [device, setDevice] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<"approve" | "reject">("reject");
  const [scamText, setScamText] = useState("");
  const [scamResult, setScamResult] = useState<boolean | null>(null);
  const key = useRef("");
  const actionKey = useRef({ signature: "", key: "" });
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("priority");
  const [acknowledged, setAcknowledged] = useState(false);
  const [reviewedRevision, setReviewedRevision] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [syncError, setSyncError] = useState("");
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [preferencesReady, setPreferencesReady] = useState(false);
  useEffect(() => {
    try {
      const pref = JSON.parse(
        localStorage.getItem("qorgan-preferences") || "{}",
      );
      if (pref.lang === "ru" || pref.lang === "kz") setLang(pref.lang);
      setLarge(pref.large === true);
    } catch {}
    setPreferencesReady(true);
  }, []);
  useEffect(() => {
    if (preferencesReady)
      try {
        localStorage.setItem(
          "qorgan-preferences",
          JSON.stringify({ lang, large }),
        );
      } catch {}
  }, [lang, large, preferencesReady]);
  useEffect(() => setPage(1), [view, filter, search, sort]);
  useEffect(() => {
    setReason("");
    setDecision("reject");
  }, [selected]);
  useEffect(() => {
    setAcknowledged(false);
    setReviewedRevision(null);
  }, [
    selected,
    state?.transfers.find((t) => t.id === selected)?.assessmentRevision,
  ]);
  useEffect(() => {
    if (token) return;
    const receive = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        try {
          setState(readDemo());
        } catch (e) {
          setToast((e as Error).message);
        }
      }
    };
    window.addEventListener("storage", receive);
    return () => window.removeEventListener("storage", receive);
  }, [token]);
  useEffect(() => {
    if (!token || busy) return;
    let active = true;
    let pending = false;
    const controller = new AbortController();
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const next = await snapshot(token, role, controller.signal);
        if (active) {
          setState(next);
          setSyncError("");
          setLastSync(new Date().toISOString());
        }
      } catch (e) {
        if (active) setSyncError((e as Error).message);
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15000);
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [token, role, busy, refreshTick]);
  useEffect(() => {
    try {
      const next = readDemo();
      setState(next);
      if (!localStorage.getItem(STORAGE_KEY))
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      setState(initialState());
      setToast(
        "Не удалось прочитать демо. Используйте сброс / Демоны оқу мүмкін болмады",
      );
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang === "kz" ? "kk" : "ru";
  }, [lang]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNewTransfer(false);
        setSelected(null);
        setBell(false);
        setMobile(false);
        setLoginOpen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  if (!state)
    return (
      <div className="loading">
        <ShieldCheck size={40} />
        <span>QORGAN 360</span>
      </div>
    );
  const current = state.transfers.find((t) => t.id === selected);
  const held = state.transfers.filter((t) => t.status === "HELD");

  const protectedAmount = state.transfers
    .filter((t) => ["HELD", "REJECTED"].includes(t.status))
    .reduce((a, t) => a + t.amount, 0);
  const nav: [View, typeof Shield, string, string][] = [
    ["overview", LayoutDashboard, "Обзор", "Шолу"],
    ["banking", Wallet, "Демо-банкинг", "Демо-банкинг"],
    ["cases", ShieldCheck, "Центр расследований", "Тергеу орталығы"],
    ["graph", Network, "Граф связей", "Байланыстар графы"],
    ["lab", FlaskConical, "Fraud Lab", "Fraud Lab"],
    ["scam", MessageSquare, "Проверка сообщений", "Хабарламаларды тексеру"],
    [
      "rules",
      SlidersHorizontal,
      "Правила и политики",
      "Ережелер мен саясаттар",
    ],
    ["audit", FileText, "Журнал аудита", "Аудит журналы"],
  ];
  const title = nav.find((n) => n[0] === view)!;
  const go = (v: View) => {
    setView(v);
    setMobile(false);
    setFilter(v === "cases" ? "HELD" : "ALL");
    setSearch("");
  };
  const commit = (next: State) => {
    setState(next);
    setError("");
  };
  const openTransfer = () => {
    key.current = crypto.randomUUID();
    setRecipient("acc-known");
    setAmount("25000");
    setMessage("");
    setDevice(false);
    setSelected(null);
    setNewTransfer(true);
    setError("");
  };
  const launchScenario = (preset: (typeof presets)[number]) => {
    openTransfer();
    setRole("CLIENT");
    setRecipient(preset.recipientId);
    setAmount(preset.amount);
    setMessage(preset.message);
    setDevice(preset.recentDevice);
  };
  const refreshAssessment = async () => {
    if (!current || busy) return;
    setBusy(true);
    try {
      let next: State;
      if (token) {
        await api(
          `/analyst/cases/${current.caseId}/reassess`,
          token,
          {},
          crypto.randomUUID(),
        );
        next = await snapshot(token, role);
      } else next = await updateDemo((s) => reassessTransfer(s, current.id));
      commit(next);
      setReviewedRevision(null);
      setReason("");
      setToast(
        tr(
          "Оценка обновлена. Средства не списаны.",
          "Бағалау жаңартылды. Қаражат есептен шығарылмады.",
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const login = async () => {
    setBusy(true);
    try {
      const data = await api("/auth/login", "", { email, password });
      const next = await snapshot(data.token, data.user.role);
      setSelected(null);
      setRun(false);
      setLastSync(new Date().toISOString());
      setRole(data.user.role);
      setToken(data.token);
      setState(next);
      setPassword("");
      setLoginOpen(false);
      setError("");
      setToast(tr("Подключено к NestJS API", "NestJS API қосылды"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const minor = parseAmount(amount);
      if (token) {
        const result = await api(
          "/transfers",
          token,
          {
            senderId: "acc-main",
            recipientId: recipient,
            amount: minor,
            message,
          },
          key.current,
        );
        setState(await snapshot(token, role));
        setNewTransfer(false);
        setSelected(result.id);
        setError("");
        return;
      }
      const input = {
        recipientId: recipient,
        amount: minor,
        message,
        recentDevice: device,
      };
      const fingerprint = await requestFingerprint(input);
      const next = await updateDemo((s) =>
        createTransfer(s, input, key.current, fingerprint),
      );
      commit(next);
      setNewTransfer(false);
      const record = next.keys[key.current];
      setSelected(typeof record === "string" ? record : record.id);
      setToast(tr("Перевод проверен", "Аударым тексерілді"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const act = async (action: "cancel" | "confirm" | "approve" | "reject") => {
    if (busy) return;
    setBusy(true);
    try {
      const isDecision = action === "approve" || action === "reject";
      if (isDecision && reviewedRevision !== current?.assessmentRevision)
        throw Error(
          tr(
            "Изучите актуальную оценку и подтвердите ознакомление.",
            "Ағымдағы бағалауды қарап, танысқаныңызды растаңыз.",
          ),
        );
      if ((action === "approve" || action === "confirm") && !acknowledged)
        throw Error(
          tr(
            "Подтвердите проверку получателя и суммы.",
            "Алушы мен соманы тексергеніңізді растаңыз.",
          ),
        );
      const signature = JSON.stringify([
        selected,
        action,
        reason,
        reviewedRevision,
      ]);
      if (actionKey.current.signature !== signature)
        actionKey.current = { signature, key: crypto.randomUUID() };
      if (token) {
        await api(
          action === "approve" || action === "reject"
            ? `/analyst/cases/${current!.caseId}/decision`
            : `/transfers/${selected}/${action}`,
          token,
          action === "approve" || action === "reject"
            ? {
                decision: action === "approve" ? "APPROVED" : "REJECTED",
                reason,
                expectedRevision: reviewedRevision,
              }
            : {},
          actionKey.current.key,
        );
        setState(await snapshot(token, role));
        setError("");
      } else
        commit(
          await updateDemo((s) =>
            actionTransfer(
              s,
              selected!,
              action,
              reason,
              isDecision ? reviewedRevision! : undefined,
            ),
          ),
        );
      setToast(tr("Статус перевода обновлён", "Аударым күйі жаңартылды"));
      setReason("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const openDetail = (id: string) => {
    setSelected(id);
    setError("");
    setDecision("reject");
    setAcknowledged(false);
    setReviewedRevision(null);
    setReason("");
  };
  const badge = (status: Status) => (
    <span className={"badge " + status.toLowerCase()}>
      <span />
      {labels[status][lang === "ru" ? 0 : 1]}
    </span>
  );
  const auditFiltered = auditQuery.trim() !== "" || auditAction !== "";
  const auditRows = view === "audit" && role !== "CLIENT"
    ? filterAudit(state.audit, state.transfers, auditQuery, auditAction)
    : [];
  const auditActions = view === "audit" && role !== "CLIENT"
    ? [...new Set([...(auditAction ? [auditAction] : []), ...state.audit.map((e) => e.action)])].sort()
    : [];
  const exportAudit = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(auditRows.map(({ event }) => event), null, 2)], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `qorgan-${token ? "server" : "demo"}-audit${auditFiltered ? "-filtered" : ""}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const visible = state.transfers.filter(
    (t) =>
      (view !== "cases" || !!t.caseId) &&
      (filter === "ALL" || t.status === filter) &&
      `${t.recipient} ${t.id} ${t.caseId || ""} ${t.amount / 100}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  visible.sort((a, b) =>
    view === "cases" && sort === "priority"
      ? Number(b.status === "HELD") - Number(a.status === "HELD") ||
        b.score - a.score ||
        Date.parse(a.createdAt) - Date.parse(b.createdAt)
      : sort === "amount"
        ? b.amount - a.amount
        : Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / 8));
  const currentPage = Math.min(page, pageCount);
  const table = (limit?: number) => (
    <>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>{tr("Операция / получатель", "Операция / алушы")}</th>
              <th>{tr("Сумма", "Сома")}</th>
              <th>{tr("Оценка риска", "Тәуекел бағасы")}</th>
              <th>{tr("Статус", "Күйі")}</th>
              <th>{tr("Дата / UTC+6", "Күні / UTC+6")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(limit
              ? visible.slice(0, limit)
              : visible.slice((currentPage - 1) * 8, currentPage * 8)
            ).map((t) => (
              <tr key={t.id} onClick={() => openDetail(t.id)}>
                <td>
                  <div className="recipient">
                    <span
                      className={"avatar " + (t.score >= 60 ? "purple" : "")}
                    >
                      {t.recipient === "ТОО «Vector»"
                        ? "VE"
                        : t.recipient
                            .split(" ")
                            .map((s) => s[0])
                            .slice(0, 2)
                            .join("")}
                    </span>
                    <div>
                      <button
                        className="text-button row-name"
                        onClick={() => openDetail(t.id)}
                      >
                        {t.recipient}
                      </button>
                      <small>
                        {t.id} · {tr("Исходящий перевод", "Шығыс аударым")}
                      </small>
                    </div>
                  </div>
                </td>
                <td className="amount-cell">{money(t.amount)}</td>
                <td>
                  <div className="risk-inline">
                    <strong
                      className={
                        t.score >= 60
                          ? "risk-high"
                          : t.score >= 30
                            ? "risk-medium"
                            : "risk-low"
                      }
                    >
                      {t.score}
                      <small> / 100</small>
                    </strong>
                    <span className="risk-track">
                      <i
                        style={{
                          width: `${Math.max(t.score, 5)}%`,
                          background:
                            t.score >= 60
                              ? "#e38b70"
                              : t.score >= 30
                                ? "#d5a64a"
                                : "#79ad94",
                        }}
                      />
                    </span>
                  </div>
                </td>
                <td>{badge(t.status)}</td>
                <td className="muted">{dateTime(t.createdAt, lang)}</td>
                <td>
                  <ChevronRight size={16} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && (
          <div className="empty">
            {tr(
              "Операции не найдены. Измените фильтр или создайте перевод.",
              "Операциялар табылмады. Сүзгіні өзгертіңіз немесе аударым жасаңыз.",
            )}
          </div>
        )}
      </div>
      {!limit && (
        <div className="table-pagination">
          <span>
            {tr("Найдено", "Табылды")}: {visible.length}
          </span>
          <div>
            <label className="sort-control">
              {tr("Порядок", "Реті")}
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="priority">
                  {tr("По приоритету", "Басымдық бойынша")}
                </option>
                <option value="recent">
                  {tr("Сначала новые", "Алдымен жаңалары")}
                </option>
                <option value="amount">{tr("По сумме", "Сома бойынша")}</option>
              </select>
            </label>
            <button
              className="button secondary"
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
            >
              {tr("Назад", "Артқа")}
            </button>
            <span>
              {currentPage} / {pageCount}
            </span>
            <button
              className="button secondary"
              disabled={currentPage >= pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              {tr("Далее", "Келесі")}
            </button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className={"app " + (large ? "large-text" : "")}>
      <a href="#main" className="skip-link">
        {tr("Перейти к содержимому", "Мазмұнға өту")}
      </a>
      {mobile && (
        <button
          className="mobile-shade"
          onClick={() => setMobile(false)}
          aria-label="Закрыть меню"
        />
      )}
      <aside className={"sidebar " + (mobile ? "open" : "")}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            go("overview");
          }}
        >
          <span className="brand-symbol">
            <Shield size={24} strokeWidth={2.5} />
            <span />
          </span>
          <span>
            QORGAN <b>360</b>
          </span>
        </a>
        <div className="workspace">
          <span className="workspace-icon">
            <ShieldCheck size={18} />
          </span>
          <div>
            <strong>Security workspace</strong>
            <small>
              {tr("Демонстрационная среда", "Демонстрациялық орта")}
            </small>
          </div>
          <LockKeyhole size={13} />
        </div>
        <div className="nav-label">
          {tr("РАБОЧЕЕ ПРОСТРАНСТВО", "ЖҰМЫС КЕҢІСТІГІ")}
        </div>
        <nav>
          {nav.slice(0, 4).map(([v, Icon, ru, kz]) => (
            <button
              key={v}
              className={view === v ? "active" : ""}
              onClick={() => go(v)}
            >
              <Icon size={19} />
              {tr(ru, kz)}
              {v === "cases" && held.length > 0 && <em>{held.length}</em>}
            </button>
          ))}
          <div className="nav-label">{tr("ИНСТРУМЕНТЫ", "ҚҰРАЛДАР")}</div>
          {nav.slice(4).map(([v, Icon, ru, kz]) => (
            <button
              key={v}
              className={view === v ? "active" : ""}
              onClick={() => go(v)}
            >
              <Icon size={19} />
              {tr(ru, kz)}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="demo-card">
            <div>
              <span className="tiny-dot" />
              {tr("Безопасная демо-среда", "Қауіпсіз демо-орта")}
            </div>
            <p>
              {token
                ? tr(
                    "Локальный API. Синтетические данные в PostgreSQL.",
                    "Жергілікті API. PostgreSQL ішіндегі синтетикалық деректер.",
                  )
                : tr(
                    "Синтетические данные в этом браузере. Без реальных платежей.",
                    "Осы браузердегі синтетикалық деректер. Нақты төлемдерсіз.",
                  )}
            </p>
            <span>
              RULES ENGINE <b>v1.0</b>
            </span>
            {API_URL && (
              <button
                className="text-button api-connect"
                disabled={busy}
                onClick={() => {
                  if (token) {
                    setToken("");
                    try {
                      setState(readDemo());
                    } catch {
                      setState(initialState());
                      setToast(
                        tr(
                          "Локальное демо недоступно. Используйте сброс.",
                          "Жергілікті демо қолжетімсіз. Қалпына келтіріңіз.",
                        ),
                      );
                    }
                    setSelected(null);
                    setSyncError("");
                    setRole("ANALYST");
                  } else {
                    setError("");
                    setLoginOpen(true);
                  }
                }}
              >
                {token
                  ? tr("Выйти из API", "API-дан шығу")
                  : tr("Подключить API", "API-ға қосылу")}
              </button>
            )}
          </div>
          <div className="profile">
            <span className="avatar dark">
              {role === "CLIENT" ? "АС" : "ДА"}
            </span>
            <div>
              <strong>
                {role === "CLIENT"
                  ? tr("Алия Садыкова", "Әлия Садықова")
                  : tr("Дана Ахметова", "Дана Ахметова")}
              </strong>
              <select
                aria-label={tr("Демо-роль", "Демо-рөл")}
                value={role}
                disabled={!!token}
                onChange={(e) => setRole(e.target.value as typeof role)}
              >
                <option value="ANALYST">
                  {tr("Аналитик · демо", "Талдаушы · демо")}
                </option>
                <option value="CLIENT">
                  {tr("Клиент · демо", "Клиент · демо")}
                </option>
                <option value="ADMIN">
                  {tr("Администратор · демо", "Әкімші · демо")}
                </option>
              </select>
            </div>
            <ChevronDown size={14} />
          </div>
        </div>
      </aside>
      <div className="shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button menu-button"
              onClick={() => setMobile(!mobile)}
              aria-label="Меню"
            >
              <Menu size={20} />
            </button>
            <span>{tr("Рабочее пространство", "Жұмыс кеңістігі")}</span>
            <ChevronRight size={14} />
            <strong>{tr(title[2], title[3])}</strong>
          </div>
          <div className="header-actions">
            <span className="system-state">
              <span className="tiny-dot" />
              {token
                ? "NestJS · PostgreSQL"
                : tr("Локальное демо", "Жергілікті демо")}
            </span>
            <span className="divider" />
            <button
              className="language"
              onClick={() => setLang(lang === "ru" ? "kz" : "ru")}
            >
              <Globe2 size={16} />
              {lang.toUpperCase()}
              <ChevronDown size={12} />
            </button>
            <button
              className={"icon-button text-size " + (large ? "selected" : "")}
              onClick={() => setLarge(!large)}
              aria-label={tr("Крупный текст", "Үлкен мәтін")}
              aria-pressed={large}
            >
              Aa
            </button>
            <button
              className="icon-button notification"
              aria-label={tr("Уведомления", "Хабарландырулар")}
              onClick={() => setBell(!bell)}
            >
              <Bell size={19} />
              {held.length > 0 && <i />}
            </button>
          </div>
          {bell && (
            <div className="notification-panel">
              <strong>{tr("Требуют внимания", "Назар аударыңыз")}</strong>
              <p>
                {tr(
                  `На удержании: ${held.length}. Средства не списаны.`,
                  `Ұсталған аударымдар: ${held.length}. Қаражат есептен шығарылмады.`,
                )}
              </p>
              <button
                className="button secondary"
                onClick={() => {
                  go("cases");
                  setBell(false);
                }}
              >
                {tr("Открыть очередь", "Кезекті ашу")}
              </button>
            </div>
          )}
        </header>
        <main id="main">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                QORGAN 360 / {tr("ПЛАТФОРМА ЗАЩИТЫ", "ҚОРҒАУ ПЛАТФОРМАСЫ")}
              </div>
              <h1>
                {view === "overview"
                  ? tr("Центр безопасности", "Қауіпсіздік орталығы")
                  : tr(title[2], title[3])}
              </h1>
              <p>
                {view === "overview"
                  ? tr(
                      "Всё под контролем. Каждый перевод — под защитой.",
                      "Барлығы бақылауда. Әр аударым қорғалған.",
                    )
                  : view === "lab"
                    ? tr(
                        "Проверяйте гипотезы до того, как они станут правилами.",
                        "Гипотезаларды ережеге айналдырмас бұрын тексеріңіз.",
                      )
                    : tr(
                        "Объяснимые решения. Прозрачные действия.",
                        "Түсінікті шешімдер. Ашық әрекеттер.",
                      )}
              </p>
            </div>
            <div className="heading-actions">
              <button
                className="button secondary date-button"
                onClick={() => {
                  setPeriod(period === "24" ? "7" : "24");
                  setToast(
                    tr("Период графика изменён", "График кезеңі өзгерді"),
                  );
                }}
              >
                <Clock3 size={16} />
                {period === "24"
                  ? tr("Последние 24 часа", "Соңғы 24 сағат")
                  : tr("Последние 7 дней", "Соңғы 7 күн")}
                <ChevronDown size={14} />
              </button>
              <button
                className="button primary"
                disabled={!!token && role !== "CLIENT"}
                onClick={openTransfer}
              >
                <Plus size={17} />
                {tr("Новый перевод", "Жаңа аударым")}
              </button>
            </div>
          </div>
          {token && (
            <div
              className={"sync-strip " + (syncError ? "sync-failed" : "")}
              role="status"
            >
              <span>
                {syncError
                  ? tr(
                      "Не удалось обновить данные. Решения временно недоступны.",
                      "Деректер жаңартылмады. Шешімдер уақытша қолжетімсіз.",
                    )
                  : tr(
                      "Данные обновляются каждые 15 секунд",
                      "Деректер әр 15 секунд сайын жаңартылады",
                    )}
                {lastSync && !syncError && " · " + dateTime(lastSync, lang)}
              </span>
              <button
                className="text-button"
                onClick={() => setRefreshTick((n) => n + 1)}
              >
                <RefreshCw size={14} />
                {tr("Обновить", "Жаңарту")}
              </button>
              {syncError && <small>{syncError}</small>}
            </div>
          )}
          {view === "overview" && !token && (
            <ScenarioLauncher tr={tr} onSelect={launchScenario} />
          )}
          {(view === "overview" || view === "banking") && (
            <>
              <div className="metrics">
                <div className="metric">
                  <div className="metric-top">
                    {tr("Доступный баланс", "Қолжетімді теңгерім")}
                    <Wallet size={18} />
                  </div>
                  <div className="metric-value">
                    {token && role !== "CLIENT" ? "—" : money(state.balance)}
                  </div>
                  <div className="metric-foot">
                    <span className="subtle-tag">KZT</span>
                    {tr("Основной демо-счёт", "Негізгі демо-шот")}
                  </div>
                </div>
                <div className="metric">
                  <div className="metric-top">
                    {tr("Проверено переводов", "Тексерілген аударымдар")}
                    <Activity size={18} />
                  </div>
                  <div className="metric-value">
                    {state.transfers.length}
                    <span className="small-trend">
                      <Check size={13} /> rules-only
                    </span>
                  </div>
                  <div className="metric-foot">
                    {tr(
                      "В текущем наборе данных",
                      "Ағымдағы деректер жиынында",
                    )}
                  </div>
                </div>
                <div className="metric">
                  <div className="metric-top">
                    {tr("Сохранено от списания", "Есептен шығарылмаған сома")}
                    <ShieldCheck size={18} />
                  </div>
                  <div className="metric-value">{money(protectedAmount)}</div>
                  <div className="metric-foot">
                    <span className="green-dot" />
                    {tr(
                      "Удержанные и отклонённые",
                      "Ұсталған және қабылданбаған",
                    )}
                  </div>
                </div>
                <div className="metric">
                  <div className="metric-top">
                    {tr("Требуют проверки", "Тексеруді қажет етеді")}
                    <Clock3 size={18} />
                  </div>
                  <div className="metric-value">
                    {held.length.toString().padStart(2, "0")}
                    <span className="attention-tag">
                      {tr("В очереди", "Кезекте")}
                    </span>
                  </div>
                  <div className="metric-foot">
                    <button className="text-button" onClick={() => go("cases")}>
                      {tr("Перейти к расследованиям", "Тергеуге өту")}
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
              {view === "overview" && (
                <div className="overview-grid">
                  <section className="panel activity-panel">
                    <div className="panel-title">
                      <div>
                        <h2>
                          {tr(
                            "Активность переводов",
                            "Аударымдар белсенділігі",
                          )}
                        </h2>
                        <p>
                          {tr(
                            "Распределение операций по времени",
                            "Операциялардың уақыт бойынша таралуы",
                          )}
                        </p>
                      </div>
                      <span className="sample-label">
                        {tr("Демо-данные", "Демо-деректер")}
                      </span>
                    </div>
                    <div className="chart-legend">
                      <span>
                        <i className="legend-green" />
                        {tr("Все переводы", "Барлық аударымдар")}
                      </span>
                      <span>
                        <i className="legend-orange" />
                        {tr(
                          "Удержаны или отклонены",
                          "Ұсталған немесе қабылданбаған",
                        )}
                      </span>
                    </div>
                    <ActivityChart
                      transfers={state.transfers}
                      period={period}
                      lang={lang}
                    />
                  </section>
                  <section className="protection-card">
                    <div className="protection-top">
                      <span>
                        <ShieldCheck size={18} />
                        {tr("Защита активна", "Қорғаныс белсенді")}
                      </span>
                      <span className="tiny-dot" />
                    </div>
                    <div className="shield-art">
                      <div className="orbit one" />
                      <div className="orbit two" />
                      <div className="orbit three" />
                      <ShieldCheck size={61} strokeWidth={1.25} />
                      <span className="spark s1" />
                      <span className="spark s2" />
                    </div>
                    <h2>
                      {tr("Риск замечен.", "Тәуекел анықталды.")}
                      <br />
                      {tr("Деньги на месте.", "Қаражат орнында.")}
                    </h2>
                    <p>
                      {tr(
                        "Подозрительные переводы приостанавливаются до решения.",
                        "Күдікті аударымдар шешім қабылданғанша тоқтатылады.",
                      )}
                    </p>
                    <button onClick={() => go("rules")}>
                      {tr(
                        "Как работает защита",
                        "Қорғаныс қалай жұмыс істейді",
                      )}
                      <ChevronRight size={16} />
                    </button>
                  </section>
                </div>
              )}
              <section className="panel">
                <div className="panel-title">
                  <div className="title-with-count">
                    <h2>{tr("Последние операции", "Соңғы операциялар")}</h2>
                    <span className="count">{state.transfers.length}</span>
                  </div>
                  <button
                    className="text-button"
                    onClick={() =>
                      view === "overview"
                        ? go("banking")
                        : setFilter(filter === "ALL" ? "HELD" : "ALL")
                    }
                  >
                    {view === "overview"
                      ? tr("Все операции", "Барлық операциялар")
                      : tr("Показать удержанные", "Ұсталғандарды көрсету")}
                    <ChevronRight size={15} />
                  </button>
                </div>
                {view === "banking" && (
                  <Filters
                    tr={tr}
                    search={search}
                    setSearch={setSearch}
                    filter={filter}
                    setFilter={setFilter}
                  />
                )}
                {table(view === "overview" ? 5 : undefined)}
              </section>
            </>
          )}
          {view === "cases" &&
            (role === "CLIENT" ? (
              <Restricted tr={tr} />
            ) : (
              <>
                <CaseSummary transfers={state.transfers} tr={tr} />
                <div className="notice">
                  <ShieldCheck size={20} />
                  <div>
                    <strong>
                      {tr(
                        "Решение начинается с доказательств",
                        "Шешім дәлелдерден басталады",
                      )}
                    </strong>
                    <p>
                      {tr(
                        "Каждое действие аналитика требует обоснования и сохраняется в журнале аудита.",
                        "Талдаушының әр әрекеті негіздемені талап етеді және аудит журналында сақталады.",
                      )}
                    </p>
                  </div>
                  <span className="badge held">
                    {held.length} {tr("открыто", "ашық")}
                  </span>
                </div>
                <section className="panel">
                  <Filters
                    tr={tr}
                    search={search}
                    setSearch={setSearch}
                    filter={filter}
                    setFilter={setFilter}
                  />
                  {table()}
                </section>
              </>
            ))}
          {view === "graph" &&
            (role === "CLIENT" ? (
              <Restricted tr={tr} />
            ) : (
              <section className="panel graph-panel">
                <div className="panel-title">
                  <div>
                    <h2>
                      {tr(
                        "Связи, которые объясняют риск",
                        "Тәуекелді түсіндіретін байланыстар",
                      )}
                    </h2>
                    <p>
                      {tr(
                        "Граф построен по переводам текущего синтетического набора",
                        "Граф ағымдағы синтетикалық аударымдар бойынша құрылған",
                      )}
                    </p>
                  </div>
                  <span className="sample-label">PostgreSQL model</span>
                </div>
                <div className="graph">
                  <svg
                    viewBox="0 0 800 360"
                    aria-label={tr(
                      "Граф связей счетов",
                      "Шоттар байланысының графы",
                    )}
                  >
                    <defs>
                      <pattern
                        id="grid"
                        width="22"
                        height="22"
                        patternUnits="userSpaceOnUse"
                      >
                        <circle cx="1" cy="1" r="1" fill="#dbe3df" />
                      </pattern>
                    </defs>
                    <rect width="800" height="360" fill="url(#grid)" />
                    {recipients.map((r, i) => (
                      <g key={r.id}>
                        <path
                          d={`M 210 180 C 410 180 400 ${80 + i * 100} 570 ${80 + i * 100}`}
                          stroke={r.risk ? "#dc9a80" : "#9ab9a7"}
                          strokeWidth="2"
                          fill="none"
                          strokeDasharray={r.risk ? "6 5" : undefined}
                        />
                        <text
                          x="393"
                          y={70 + i * 100}
                          fontSize="12"
                          fill="#6e7b74"
                        >
                          {
                            state.transfers.filter(
                              (t) => t.recipientId === r.id,
                            ).length
                          }{" "}
                          {tr("операций", "операция")}
                        </text>
                        <circle
                          cx="600"
                          cy={80 + i * 100}
                          r="29"
                          fill={r.risk ? "#fff0e8" : "#edf4ed"}
                          stroke={r.risk ? "#dfa78a" : "#bad0be"}
                        />
                        <text
                          x="600"
                          y={85 + i * 100}
                          textAnchor="middle"
                          fontSize="14"
                          fill="#274b3a"
                        >
                          {r.initials}
                        </text>
                        <text
                          x="644"
                          y={85 + i * 100}
                          fontSize="13"
                          fill="#37463d"
                        >
                          {r.name}
                        </text>
                      </g>
                    ))}
                    <circle cx="190" cy="180" r="42" fill="#203e32" />
                    <text
                      x="190"
                      y="185"
                      textAnchor="middle"
                      fill="#d6f3a0"
                      fontSize="16"
                    >
                      АС
                    </text>
                    <text
                      x="190"
                      y="246"
                      textAnchor="middle"
                      fill="#37463d"
                      fontSize="14"
                    >
                      {tr("Основной счёт", "Негізгі шот")}
                    </text>
                  </svg>
                </div>
                <div className="graph-details">
                  <Info size={18} />
                  <p>
                    {tr(
                      "Линия означает наличие перевода, а не доказанное мошенничество. Оранжевым выделен получатель из синтетического реестра риска. Устройства и внешние связи ещё не подключены.",
                      "Сызық алаяқтықты емес, аударымның бар екенін білдіреді. Қызғылт сары — синтетикалық тәуекел тізіліміндегі алушы. Құрылғылар мен сыртқы байланыстар қосылмаған.",
                    )}
                  </p>
                </div>
              </section>
            ))}
          {view === "lab" &&
            (role === "CLIENT" ? (
              <Restricted tr={tr} />
            ) : (
              <>
                <div className="lab-hero">
                  <div className="lab-icon">
                    <FlaskConical size={32} />
                  </div>
                  <div>
                    <div className="eyebrow">POLICY REPLAY</div>
                    <h2>
                      {tr(
                        "Один набор. Две версии правил.",
                        "Бір жиын. Екі ереже нұсқасы.",
                      )}
                    </h2>
                    <p>
                      {tr(
                        "8 воспроизводимых сценариев. Без реальных клиентов и платежей.",
                        "8 қайталанатын сценарий. Нақты клиенттер мен төлемдерсіз.",
                      )}
                    </p>
                  </div>
                  <button
                    className="button primary"
                    onClick={async () => {
                      try {
                        if (token) await api("/lab/runs", token, {});
                        setRun(true);
                        setToast(
                          tr(
                            "Симуляция завершена: 16 оценок",
                            "Симуляция аяқталды: 16 бағалау",
                          ),
                        );
                      } catch (e) {
                        setToast((e as Error).message);
                      }
                    }}
                  >
                    <FlaskConical size={17} />
                    {run
                      ? tr("Запустить повторно", "Қайта іске қосу")
                      : tr("Запустить симуляцию", "Симуляцияны іске қосу")}
                  </button>
                </div>
                <div className="notice">
                  <Info size={20} />
                  <p>
                    {tr(
                      "v1.1 повышает вес подозрительной цепочки с 20 до 30. Порог удержания — 60. Это демо-гипотезы, а не измеренная банковская эффективность.",
                      "v1.1 күдікті тізбек салмағын 20-дан 30-ға көтереді. Ұстау шегі — 60. Бұл банк тиімділігінің өлшемі емес, демо-гипотезалар.",
                    )}
                  </p>
                </div>
                {run ? (
                  <>
                    <div className="comparison">
                      {["v1.0", "v1.1"].map((v) => {
                        const r = replay(v);
                        return (
                          <section className="panel" key={v}>
                            <div className="panel-title">
                              <h2>{v}</h2>
                              <span className="sample-label">
                                {v === "v1.0" ? "ACTIVE" : "SHADOW"}
                              </span>
                            </div>
                            <div className="lab-metrics">
                              <div>
                                <strong>{r.held}/8</strong>
                                <small>{tr("Удержания", "Ұстаулар")}</small>
                              </div>
                              <div>
                                <strong>{Math.round(r.recall * 100)}%</strong>
                                <small>Recall</small>
                              </div>
                              <div>
                                <strong>
                                  {Math.round(r.precision * 100)}%
                                </strong>
                                <small>Precision</small>
                              </div>
                              <div>
                                <strong>
                                  {Math.round(r.falsePositiveRate * 100)}%
                                </strong>
                                <small>FPR</small>
                              </div>
                            </div>
                          </section>
                        );
                      })}
                    </div>
                    <section className="panel">
                      <div className="panel-title">
                        <h2>
                          {tr("Результаты по сценариям", "Сценарий нәтижелері")}
                        </h2>
                      </div>
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              <th>{tr("Сценарий", "Сценарий")}</th>
                              <th>{tr("Метка набора", "Жиын белгісі")}</th>
                              <th>v1.0</th>
                              <th>v1.1</th>
                            </tr>
                          </thead>
                          <tbody>
                            {replay("v1.0").rows.map((r, i) => (
                              <tr key={r.name}>
                                <td>{tr(r.name, r.kz)}</td>
                                <td className="muted">
                                  {r.fraud
                                    ? tr("Мошенничество", "Алаяқтық")
                                    : tr("Легитимный", "Заңды")}
                                </td>
                                <td>
                                  {r.score} · {badge(r.status)}
                                </td>
                                <td>
                                  {replay("v1.1").rows[i].score} ·{" "}
                                  {badge(replay("v1.1").rows[i].status)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  </>
                ) : (
                  <div className="empty panel">
                    <FlaskConical size={36} />
                    <h3>
                      {tr(
                        "Лаборатория готова к запуску",
                        "Зертхана іске қосуға дайын",
                      )}
                    </h3>
                    <p>
                      {tr(
                        "Запустите симуляцию, чтобы сравнить результаты.",
                        "Нәтижелерді салыстыру үшін симуляцияны іске қосыңыз.",
                      )}
                    </p>
                  </div>
                )}
              </>
            ))}
          {view === "rules" && (
            <>
              <div className="notice">
                <LockKeyhole size={20} />
                <p>
                  {tr(
                    "Активная политика v1.0 · Пороговые значения зафиксированы для демо. Альтернативная версия доступна в Fraud Lab.",
                    "Белсенді саясат v1.0 · Шектер демо үшін бекітілген. Балама нұсқа Fraud Lab-та қолжетімді.",
                  )}
                </p>
              </div>
              <div className="rules-grid">
                <section className="panel">
                  <div className="panel-title">
                    <h2>{tr("Сигналы риска", "Тәуекел белгілері")}</h2>
                    <span className="sample-label">RULES-ONLY</span>
                  </div>
                  {rules.map((r) => (
                    <div className="rule-row" key={r.key}>
                      <span className="rule-check">
                        <Check size={16} />
                      </span>
                      <span>{tr(r.label, r.kz)}</span>
                      <strong>+{r.weight}</strong>
                    </div>
                  ))}
                </section>
                <section className="panel">
                  <div className="panel-title">
                    <h2>{tr("Шкала решений", "Шешім шкаласы")}</h2>
                  </div>
                  {[
                    ["0–29", "Разрешить", "Рұқсат беру", "green"],
                    [
                      "30–59",
                      "Дополнительное подтверждение",
                      "Қосымша растау",
                      "yellow",
                    ],
                    [
                      "60–79",
                      "Удержание и проверка",
                      "Ұстау және тексеру",
                      "orange",
                    ],
                    [
                      "80–100",
                      "Приоритетное расследование",
                      "Басым тергеу",
                      "red",
                    ],
                  ].map(([n, r, k, c]) => (
                    <div className="threshold" key={n}>
                      <strong className={c}>{n}</strong>
                      <span>{tr(r, k)}</span>
                    </div>
                  ))}
                  <p className="panel-note">
                    {tr(
                      "Возраст, язык и инвалидность не используются как признаки риска.",
                      "Жас, тіл және мүгедектік тәуекел белгілері ретінде қолданылмайды.",
                    )}
                  </p>
                </section>
              </div>
            </>
          )}
          {view === "audit" &&
            (role === "CLIENT" ? (
              <Restricted tr={tr} />
            ) : (
              <section className="panel">
                <div className="panel-title">
                  <div>
                    <h2>{tr("История решений", "Шешімдер тарихы")}</h2>
                    <p>
                      {token
                        ? tr(
                            "Серверный журнал PostgreSQL",
                            "PostgreSQL серверлік журналы",
                          )
                        : tr(
                            "Локальный демо-журнал · не является защищённым серверным аудитом",
                            "Жергілікті демо-журнал · қорғалған серверлік аудит емес",
                          )}
                    </p>
                  </div>
                  <button className="button secondary" onClick={exportAudit} disabled={!auditRows.length}>
                    <Download size={16} />
                    {auditFiltered ? tr("Экспорт выборки JSON", "Іріктемені JSON-ға экспорттау") : tr("Экспорт JSON", "JSON экспорты")}
                  </button>
                </div>
                <div className="audit-filters">
                  <label>
                    {tr("Поиск по журналу", "Журналдан іздеу")}
                    <input type="search" value={auditQuery} onChange={(e) => setAuditQuery(e.target.value)}
                      placeholder={tr("Перевод, дело, участник или причина", "Аударым, іс, қатысушы немесе себеп")} />
                  </label>
                  <label>
                    {tr("Тип события", "Оқиға түрі")}
                    <select value={auditAction} onChange={(e) => setAuditAction(e.target.value)}>
                      <option value="">{tr("Все события", "Барлық оқиғалар")}</option>
                      {auditActions.map((action) => <option key={action}>{action}</option>)}
                    </select>
                  </label>
                  {auditFiltered && <button type="button" className="button secondary" onClick={() => {
                    setAuditQuery("");
                    setAuditAction("");
                  }}>{tr("Сбросить фильтры", "Сүзгілерді тазарту")}</button>}
                </div>
                <p className="audit-count" role="status">
                  {tr("Найдено", "Табылды")}: {auditRows.length} / {state.audit.length}
                </p>
                <div className="audit-list">
                  {!auditRows.length && <div className="empty">{tr(
                    "Нет событий, соответствующих условиям поиска.",
                    "Іздеу шарттарына сәйкес оқиғалар жоқ.",
                  )}</div>}
                  {auditRows.map(({ event: e, transfer }) => (
                    <div className="audit-item" key={e.id}>
                      <span className="audit-icon">
                        <FileText size={17} />
                      </span>
                      <div>
                        <strong>{e.action}</strong>
                        <p>{e.reason}</p>
                        <small>
                          {e.entityId} · {e.actor}
                        </small>
                        {transfer && <button type="button" className="text-button audit-open"
                          onClick={() => openDetail(transfer.id)}>
                          {tr("Открыть перевод", "Аударымды ашу")} {transfer.id}
                        </button>}
                      </div>
                      <time>
                        {new Date(e.createdAt).toLocaleString(
                          lang === "ru" ? "ru-RU" : "kk-KZ",
                        )}
                      </time>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          {view === "scam" && (
            <section className="panel scam-panel">
              <div className="panel-title">
                <div>
                  <h2>
                    {tr(
                      "Проверьте подозрительное сообщение",
                      "Күдікті хабарламаны тексеріңіз",
                    )}
                  </h2>
                  <p>
                    {tr(
                      "Анализ только добровольно предоставленного текста. Ничего не отправляется в сеть.",
                      "Тек өз еркіңізбен берілген мәтінді талдау. Желіге ештеңе жіберілмейді.",
                    )}
                  </p>
                </div>
                <MessageSquare size={24} />
              </div>
              <div className="scam-body">
                <label>
                  {tr("Текст сообщения", "Хабарлама мәтіні")}
                  <textarea
                    value={scamText}
                    onChange={(e) => {
                      setScamText(e.target.value);
                      setScamResult(null);
                    }}
                    placeholder={tr(
                      "Вставьте текст без паролей, PIN и персональных данных…",
                      "Мәтінді құпиясөзсіз, PIN және жеке деректерсіз енгізіңіз…",
                    )}
                    maxLength={4000}
                  />
                </label>
                <button
                  disabled={!scamText.trim()}
                  className="button primary"
                  onClick={() => setScamResult(textRisk(scamText))}
                >
                  <Search size={16} />
                  {tr("Проверить текст", "Мәтінді тексеру")}
                </button>
                {scamResult !== null && (
                  <div
                    className={"scam-result " + (scamResult ? "warning" : "")}
                  >
                    <Shield size={24} />
                    <div>
                      <h3>
                        {scamResult
                          ? tr(
                              "Обнаружены тревожные формулировки",
                              "Күдікті тұжырымдар анықталды",
                            )
                          : tr(
                              "Знакомые признаки не найдены",
                              "Таныс белгілер табылмады",
                            )}
                      </h3>
                      <p>
                        {tr(
                          "Демо-проверка по ключевым фразам не доказывает безопасность сообщения. Не сообщайте коды. Свяжитесь с банком самостоятельно через официальный канал. URL не открываются и не проверяются.",
                          "Кілт сөздер бойынша демо-тексеру хабарламаның қауіпсіздігін дәлелдемейді. Кодтарды бермеңіз. Банкке ресми арна арқылы өзіңіз хабарласыңыз. URL ашылмайды және тексерілмейді.",
                        )}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
          <footer>
            <span>
              <Shield size={13} /> QORGAN 360 ·{" "}
              {tr(
                "Независимый прототип. Не является продуктом Банка ЦентрКредит.",
                "Тәуелсіз прототип. Банк ЦентрКредит өнімі емес.",
              )}
            </span>
            <button
              disabled={!!token}
              className="text-button"
              onClick={() => {
                if (
                  window.confirm(
                    tr(
                      "Сбросить локальное демо? История действий будет удалена.",
                      "Жергілікті демоны қалпына келтіресіз бе? Әрекеттер тарихы жойылады.",
                    ),
                  )
                ) {
                  void resetDemo()
                    .then((next) => {
                      setState(next);
                      setRun(false);
                      setToast(
                        tr("Демо восстановлено", "Демо қалпына келтірілді"),
                      );
                    })
                    .catch((e) => setToast(e.message));
                }
              }}
            >
              <RefreshCw size={12} />
              {tr("Сбросить демо", "Демоны қалпына келтіру")}
            </button>
          </footer>
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {toast}
        </div>
      )}
      {loginOpen && (
        <Modal
          title={tr("Вход в локальный API", "Жергілікті API-ға кіру")}
          close={() => setLoginOpen(false)}
        >
          <p className="modal-subtitle">
            {tr(
              "Учётные записи создаются командой db:seed. Пароль задаётся в DEMO_PASSWORD.",
              "Тіркелгілер db:seed пәрменімен жасалады. Құпиясөз DEMO_PASSWORD ішінде орнатылады.",
            )}
          </p>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            {tr("Пароль", "Құпиясөз")}
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" disabled={busy} onClick={login}>
            {tr("Войти", "Кіру")}
          </button>
        </Modal>
      )}
      {newTransfer && (
        <Modal
          title={tr("Новый перевод", "Жаңа аударым")}
          close={() => setNewTransfer(false)}
        >
          <p className="modal-subtitle">
            {tr(
              "Проверка риска произойдёт до списания средств.",
              "Тәуекелді тексеру қаражат есептен шығарылғанға дейін орындалады.",
            )}
          </p>
          <div className="balance-strip">
            <Wallet size={19} />
            <span>{tr("Основной счёт", "Негізгі шот")}</span>
            <strong>{money(state.balance)}</strong>
          </div>
          <label>
            {tr("Получатель", "Алушы")}
            <select
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
            >
              {recipients.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.risk
                    ? tr(" · демо-риск", " · демо-тәуекел")
                    : r.known
                      ? tr(" · знакомый", " · таныс")
                      : tr(" · новый", " · жаңа")}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr("Сумма, ₸", "Сома, ₸")}
            <input
              autoFocus
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="25 000"
            />
          </label>
          <details className="scenario-details">
            <summary>
              <FlaskConical size={16} />
              {tr(
                "Параметры синтетического сценария",
                "Синтетикалық сценарий параметрлері",
              )}
            </summary>
            <label className="checkbox-label">
              <input
                type="checkbox"
                disabled={!!token}
                checked={device}
                onChange={(e) => setDevice(e.target.checked)}
              />
              {tr("Недавняя смена устройства", "Құрылғы жақында ауыстырылды")}
            </label>
            <label>
              {tr(
                "Сообщение, переданное добровольно",
                "Өз еркіңізбен берілген хабарлама",
              )}
              <textarea
                maxLength={4000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={tr(
                  "Например: срочно переведите на безопасный счёт",
                  "Мысалы: қауіпсіз шотқа шұғыл аударыңыз",
                )}
              />
            </label>
          </details>
          <p className="privacy-note">
            <LockKeyhole size={13} />
            {token
              ? tr(
                  "Синтетическая операция через NestJS API.",
                  "NestJS API арқылы синтетикалық операция.",
                )
              : tr(
                  "Локальная симуляция. Реальные деньги не используются.",
                  "Жергілікті симуляция. Нақты қаражат пайдаланылмайды.",
                )}
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button
              className="button secondary"
              onClick={() => setNewTransfer(false)}
            >
              {tr("Отмена", "Бас тарту")}
            </button>
            <button disabled={busy} className="button primary" onClick={submit}>
              <ShieldCheck size={16} />
              {tr("Проверить и перевести", "Тексеру және аудару")}
            </button>
          </div>
        </Modal>
      )}
      {current && (
        <Modal
          title={tr("Детали перевода", "Аударым мәліметтері")}
          close={() => setSelected(null)}
        >
          <div className="transfer-summary">
            <div className="avatar purple">{current.recipient.slice(0, 2)}</div>
            <h3>{current.recipient}</h3>
            <div className="transfer-amount">{money(current.amount)}</div>
            {badge(current.status)}
            <small>{current.id}</small>
          </div>
          {current.status === "HELD" && (
            <div className="notice compact">
              <LockKeyhole size={20} />
              <p>
                {tr(
                  "Средства на счёте. Перевод ожидает решения аналитика и не исполнится по таймеру.",
                  "Қаражат шотта. Аударым талдаушының шешімін күтеді және таймер бойынша орындалмайды.",
                )}
              </p>
            </div>
          )}
          {current.status === "HELD" && !token && role === "CLIENT" && (
            <button
              className="button secondary handoff-button"
              onClick={() => {
                setRole("ANALYST");
                setReviewedRevision(null);
                setDecision("reject");
              }}
            >
              <ShieldCheck size={16} />
              {tr(
                "Исследовать в роли аналитика · демо",
                "Талдаушы ретінде зерттеу · демо",
              )}
            </button>
          )}
          {current.status === "EXECUTED" && (
            <div className="outcome-note success">
              <CheckCircle2 size={19} />
              <span>
                {tr(
                  "Перевод исполнен. Сумма списана один раз.",
                  "Аударым орындалды. Сома бір рет есептен шығарылды.",
                )}
              </span>
            </div>
          )}
          {["REJECTED", "CANCELLED"].includes(current.status) && (
            <div className="outcome-note">
              <ShieldCheck size={19} />
              <span>
                {tr(
                  "Операция завершена без списания средств.",
                  "Операция қаражатты есептен шығармай аяқталды.",
                )}
              </span>
            </div>
          )}
          <div className="risk-heading">
            <h3>{tr("Объяснение риска", "Тәуекел түсіндірмесі")}</h3>
            <strong className={current.score >= 60 ? "risk-high" : "risk-low"}>
              {current.score}
              <small> / 100</small>
            </strong>
          </div>
          {current.signals.length ? (
            current.signals.map((s) => (
              <div className="signal-row" key={s.key}>
                <span>{tr(s.label, s.kz)}</span>
                {role !== "CLIENT" && <strong>+{s.weight}</strong>}
              </div>
            ))
          ) : (
            <p className="muted">
              {tr(
                "Демонстрационные сигналы риска не обнаружены.",
                "Демонстрациялық тәуекел белгілері анықталмады.",
              )}
            </p>
          )}
          <p className="privacy-note">
            {tr("Версия правил", "Ереже нұсқасы")}: {current.ruleVersion} ·{" "}
            {tr("Синтетическая оценка", "Синтетикалық бағалау")}
          </p>
          <ReviewHistory
            transfer={current}
            events={state.audit}
            tr={tr}
            lang={lang}
            onOpenAudit={role === "CLIENT" ? undefined : () => {
              setAuditQuery(current.id);
              setAuditAction("");
              setSelected(null);
              setView("audit");
            }}
          />
          {current.status === "HELD" && role !== "CLIENT" && (
            <div className="decision-box">
              <div className="decision-title">
                <h3>{tr("Решение аналитика", "Талдаушы шешімі")}</h3>
                <button
                  className="text-button"
                  disabled={busy || !!syncError}
                  onClick={refreshAssessment}
                >
                  <RefreshCw size={15} />
                  {tr("Повторить проверку", "Қайта тексеру")}
                </button>
              </div>
              {Date.now() - Date.parse(current.assessedAt) > 15 * 60 * 1000 && (
                <p className="stale-notice">
                  {tr(
                    "Оценка старше 15 минут. Перед одобрением повторите проверку. Средства остаются на счёте.",
                    "Бағалау 15 минуттан ескі. Мақұлдамас бұрын қайта тексеріңіз. Қаражат шотта қалады.",
                  )}
                </p>
              )}
              <label className="checkbox-label review-ack">
                <input
                  type="checkbox"
                  checked={reviewedRevision === current.assessmentRevision}
                  onChange={(e) =>
                    setReviewedRevision(
                      e.target.checked ? current.assessmentRevision : null,
                    )
                  }
                />
                <span>
                  {tr(
                    "Я изучил текущие сигналы и историю проверки",
                    "Мен ағымдағы белгілер мен тексеру тарихын зерттедім",
                  )}{" "}
                  · #{current.assessmentRevision}
                </span>
              </label>
              <div className="segmented">
                <button
                  className={decision === "reject" ? "chosen" : ""}
                  onClick={() => setDecision("reject")}
                >
                  {tr("Отклонить", "Қабылдамау")}
                </button>
                <button
                  className={decision === "approve" ? "chosen" : ""}
                  onClick={() => setDecision("approve")}
                >
                  {tr("Одобрить", "Мақұлдау")}
                </button>
              </div>
              <label>
                {tr("Обоснование решения", "Шешім негіздемесі")}
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={tr(
                    "Опишите проверенные доказательства (от 10 символов)",
                    "Тексерілген дәлелдерді сипаттаңыз (10 таңбадан бастап)",
                  )}
                  maxLength={1000}
                />
              </label>
              {decision === "approve" && (
                <label className="checkbox-label approval-ack">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                  />
                  <span>
                    {tr(
                      `Разрешить перевод ${money(current.amount)} получателю ${current.recipient}. При достаточном балансе он исполнится сразу.`,
                      ` ${current.recipient} алушысына ${money(current.amount)} аударуға рұқсат беру. Теңгерім жеткілікті болса, бірден орындалады.`,
                    )}
                  </span>
                </label>
              )}
              <button
                className={
                  "button " + (decision === "reject" ? "danger" : "primary")
                }
                disabled={
                  busy ||
                  !!syncError ||
                  reason.trim().length < 10 ||
                  reviewedRevision !== current.assessmentRevision ||
                  (decision === "approve" &&
                    (!acknowledged ||
                      Date.now() - Date.parse(current.assessedAt) >
                        15 * 60 * 1000))
                }
                onClick={() => act(decision)}
              >
                {tr("Сохранить решение", "Шешімді сақтау")}
              </button>
            </div>
          )}
          {current.status === "CHALLENGE" && (
            <div className="notice compact">
              <Info size={19} />
              <p>
                {tr(
                  "Убедитесь, что вы знаете получателя и действуете самостоятельно. Если вам диктуют действия — отмените перевод.",
                  "Алушыны танитыныңызға және өз бетіңізше әрекет етіп жатқаныңызға көз жеткізіңіз. Біреу нұсқау берсе — аударымнан бас тартыңыз.",
                )}
              </p>
            </div>
          )}
          {current.status === "CHALLENGE" && (!token || role === "CLIENT") && (
            <label className="checkbox-label approval-ack">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
              />
              <span>
                {tr(
                  `Я проверил получателя ${current.recipient} и сумму ${money(current.amount)}. Перевожу по собственной инициативе.`,
                  `${current.recipient} алушысын және ${money(current.amount)} сомасын тексердім. Өз бастамаммен аударамын.`,
                )}
              </span>
            </label>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            {(!token || role === "CLIENT") &&
              ["HELD", "CHALLENGE"].includes(current.status) && (
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => act("cancel")}
                >
                  {tr("Отменить перевод", "Аударымнан бас тарту")}
                </button>
              )}
            {(!token || role === "CLIENT") &&
              current.status === "CHALLENGE" && (
                <button
                  className="button primary"
                  disabled={busy || !acknowledged || !!syncError}
                  onClick={() => act("confirm")}
                >
                  {tr("Подтвердить самостоятельно", "Өз бетімше растау")}
                </button>
              )}
            {!["HELD", "CHALLENGE"].includes(current.status) && (
              <button
                className="button secondary"
                onClick={() => setSelected(null)}
              >
                {tr("Закрыть", "Жабу")}
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const el = ref.current;
    el?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !el) return;
      const items = Array.from(
        el.querySelectorAll<HTMLElement>(
          'button:not([disabled]),input,select,textarea,summary,[tabindex="0"]',
        ),
      ).filter((x) => x.getClientRects().length > 0);
      const first = items[0],
        last = items.at(-1);
      if (
        e.shiftKey &&
        (document.activeElement === first || document.activeElement === el)
      ) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", trap);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", trap);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button
            className="icon-button"
            aria-label="Закрыть / Жабу"
            onClick={close}
          >
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function Filters({
  tr,
  search,
  setSearch,
  filter,
  setFilter,
}: {
  tr: (a: string, b: string) => string;
  search: string;
  setSearch: (v: string) => void;
  filter: string;
  setFilter: (v: string) => void;
}) {
  return (
    <div className="filters">
      <div className="filter-tabs">
        {[
          ["ALL", "Все", "Барлығы"],
          ["HELD", "На удержании", "Ұсталған"],
          ["CHALLENGE", "Подтверждение", "Растау"],
          ["EXECUTED", "Выполнены", "Орындалған"],
          ["REJECTED", "Отклонены", "Қабылданбаған"],
          ["CANCELLED", "Отменены", "Бас тартылған"],
        ].map(([v, r, k]) => (
          <button
            key={v}
            className={filter === v ? "selected" : ""}
            onClick={() => setFilter(v)}
          >
            {tr(r, k)}
          </button>
        ))}
      </div>
      <label className="search">
        <Search size={17} />
        <input
          aria-label={tr("Поиск операций", "Операцияларды іздеу")}
          placeholder={tr("Найти операцию…", "Операцияны табу…")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
    </div>
  );
}
function Restricted({ tr }: { tr: (a: string, b: string) => string }) {
  return (
    <div className="panel empty">
      <LockKeyhole size={36} />
      <h3>
        {tr(
          "Доступно аналитикам и администраторам",
          "Талдаушылар мен әкімшілерге қолжетімді",
        )}
      </h3>
      <p>
        {tr(
          "Выберите демо-роль внизу меню. Это переключатель интерфейса, не серверная авторизация.",
          "Мәзірдің төменгі жағынан демо-рөлді таңдаңыз. Бұл серверлік авторизация емес, интерфейс ауыстырғышы.",
        )}
      </p>
    </div>
  );
}
function ActivityChart({
  transfers,
  period,
  lang,
}: {
  transfers: Transfer[];
  period: string;
  lang: string;
}) {
  const count = period === "24" ? 8 : 7;
  const width = 640;
  const height = 155;
  const windowHours = period === "24" ? 24 : 168;
  const now = Date.now();
  const buckets = Array.from({ length: count }, (_, i) =>
    transfers.filter((t) => {
      const ago = (now - new Date(t.createdAt).getTime()) / 3600000;
      return (
        ago >= ((count - 1 - i) * windowHours) / count &&
        ago < ((count - i) * windowHours) / count
      );
    }),
  );
  const max = Math.max(4, ...buckets.map((b) => b.length));
  const points = buckets.map((b, i) => [
    (i * width) / (count - 1),
    height - (b.length / max) * height,
  ]);
  const path = points.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join(" ");
  const held = buckets
    .map(
      (b, i) =>
        `${i ? "L" : "M"}${(i * width) / (count - 1)},${height - (b.filter((t) => ["HELD", "REJECTED"].includes(t.status)).length / max) * height}`,
    )
    .join(" ");
  return (
    <div className="chart">
      <div className="chart-scale">
        {[
          max,
          Math.round(max * 0.75),
          Math.round(max * 0.5),
          Math.round(max * 0.25),
          0,
        ].map((n, i) => (
          <span key={i}>{n}</span>
        ))}
      </div>
      <div className="chart-main">
        <svg
          viewBox={`0 0 ${width} ${height + 10}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={
            lang === "ru"
              ? "Количество синтетических переводов по времени"
              : "Синтетикалық аударымдардың уақыт бойынша саны"
          }
        >
          <defs>
            <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#a5c9ac" stopOpacity=".38" />
              <stop offset="100%" stopColor="#d5e8cd" stopOpacity=".04" />
            </linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map((n) => (
            <line
              key={n}
              x1="0"
              x2={width}
              y1={height * n}
              y2={height * n}
              stroke="#e9eeea"
              strokeDasharray="4 5"
            />
          ))}
          <path
            d={`${path} L${width},${height} L0,${height} Z`}
            fill="url(#area)"
          />
          <path
            d={path}
            stroke="#709c80"
            strokeWidth="2.5"
            fill="none"
            strokeLinejoin="round"
          />
          <path
            d={held}
            stroke="#dba480"
            strokeWidth="2"
            strokeDasharray="5 5"
            fill="none"
          />
          {points.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="3" fill="#709c80">
              <title>{buckets[i].length}</title>
            </circle>
          ))}
        </svg>
        <div className="chart-labels">
          {buckets.map((_, i) => (
            <span key={i}>
              {period === "24"
                ? new Date(
                    now - (count - 1 - i) * 3 * 3600000,
                  ).toLocaleTimeString("ru-RU", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Bishkek",
                  })
                : new Date(now - (count - 1 - i) * 86400000).toLocaleDateString(
                    "ru-RU",
                    {
                      day: "2-digit",
                      month: "2-digit",
                      timeZone: "Asia/Bishkek",
                    },
                  )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
