import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, type AdminHealth, type AdminOverview, type AdminPerson, type DryRun } from "../lib/api";
import { buildSha, buildTime, isStaging, PRODUCTION_URL, STAGING_URL } from "../lib/build";
import { friendlyError } from "../lib/errors";
import { shortDateTime, yen } from "../lib/time";
import { DealRuns, JourneyTracker } from "./adminJourney";
import { ago, hoursSince, Section, smallBtn, Status, type RunFn } from "./adminUi";

// Santa HQ dashboard parts (HANDOVER section 5): production/staging switch, tabs,
// the person drawer, the health page and the draw dry run. None of it shows pairs.

// ---------------------------------------------------------------------------
// Production / staging switch. Two separate sites with separate logins, so
// switching opens the other site's Santa HQ (log in there once).
// ---------------------------------------------------------------------------
export function EnvSwitch() {
  const other = `${isStaging ? PRODUCTION_URL : STAGING_URL}/#/admin`;
  const pill = "flex min-h-9 items-center rounded-full px-3 text-[13px] font-extrabold no-underline";
  return (
    <div className="flex items-center gap-1 rounded-full border-2 border-[#FFD3E0] bg-white p-1" role="group" aria-label="Which site">
      {isStaging ? (
        <a href={other} className={`${pill} text-muted`}>Production</a>
      ) : (
        <span className={`${pill} bg-[#1E7A4C] text-white`} aria-current="page">● Production</span>
      )}
      {isStaging ? (
        <span className={`${pill} bg-ink text-bg`} aria-current="page">● Staging</span>
      ) : (
        <a href={other} className={`${pill} text-muted`}>Staging</a>
      )}
    </div>
  );
}

export type Tab = "overview" | "people" | "health" | "pairs" | "settings";
const TABS: [Tab, string][] = [
  ["overview", "Overview"],
  ["people", "People"],
  ["health", "Health"],
  ["pairs", "Pairs & log"],
  ["settings", "Settings"],
];

export function Tabs({ tab, setTab, alerts }: { tab: Tab; setTab: (t: Tab) => void; alerts: Partial<Record<Tab, number>> }) {
  return (
    <div className="sticky top-0 z-20 -mx-4 overflow-x-auto bg-[#FFF6F9]/95 px-4 py-2 backdrop-blur sm:-mx-7 sm:px-7" role="tablist">
      <div className="flex w-max gap-1.5">
        {TABS.map(([t, name]) => {
          const on = t === tab;
          const n = alerts[t] ?? 0;
          return (
            <button
              key={t}
              role="tab"
              aria-selected={on}
              onClick={() => setTab(t)}
              className="flex min-h-10 items-center gap-1.5 rounded-full border-2 px-3.5 text-[14px] font-extrabold text-ink"
              style={{ background: on ? "#FF8A1F" : "#FFFFFF", borderColor: on ? "#E8590C" : "#FFD3E0" }}
            >
              {name}
              {n > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-[#E0102F] px-1.5 text-[11px] text-white">{n}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Health data, shared by the Overview ("needs attention") and the Health tab.
// ---------------------------------------------------------------------------
export function useHealth() {
  const [health, setHealth] = useState<AdminHealth | null>(null);
  const [fetchedAt, setFetchedAt] = useState(0);
  const [rtt, setRtt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const t0 = performance.now();
    try {
      const h = await api.admin.health();
      setRtt(Math.round(performance.now() - t0));
      setHealth(h);
      setFetchedAt(Date.now());
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { health, fetchedAt, rtt, error, load };
}

/**
 * LINE reminder (Dec 6): the team is all in one LINE group, so instead of push
 * notifications the organizer copies a ready message that names who still has to do what.
 */
export function ReminderCard({ health }: { health: AdminHealth | null }) {
  const [copied, setCopied] = useState(false);
  const [installs, setInstalls] = useState<{ home_screen: string[]; saw_popup: string[] } | null>(null);
  useEffect(() => {
    api.admin.installStats().then(setInstalls).catch(() => setInstalls(null));
  }, [health]);
  if (!health) return null;
  const players = health.activity;
  const wishlist = players.filter((p) => p.wishlist_count < 3).map((p) => p.first_name);
  const doneButton = players.filter((p) => p.wishlist_count >= 3 && p.step === "joined").map((p) => p.first_name);
  const deal = players.filter((p) => p.step === "wishlist").map((p) => p.first_name);
  const link = `${isStaging ? STAGING_URL : PRODUCTION_URL}/?openExternalBrowser=1`;
  const lines = [
    "Mikkun here 🍊 Quick reminder~",
    wishlist.length ? `• Wishlist (add 3 or more, then tap "I'm done"): ${wishlist.join(", ")}` : "",
    doneButton.length ? `• You have 3 wishes, just tap "I'm done": ${doneButton.join(", ")}` : "",
    deal.length ? `• Mikkun's secret deal is waiting for you (2 rounds): ${deal.join(", ")}` : "",
    `Open the app: ${link}`,
    "Onegai~ the draw needs everyone!",
  ].filter(Boolean);
  const everyoneDone = !wishlist.length && !doneButton.length && !deal.length;
  const text = lines.join("\n");
  return (
    <Section title="LINE reminder">
      {everyoneDone ? (
        <span className="text-[13px] text-muted">Everyone has finished the wishlist and the deal. Sugoi!</span>
      ) : (
        <>
          <pre className="m-0 whitespace-pre-wrap break-words rounded-xl bg-[#FFF6F9] p-3 font-body text-[13px] text-ink">{text}</pre>
          <button
            className={smallBtn}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2500);
              } catch {
                window.prompt("Copy this:", text);
              }
            }}
          >
            {copied ? "Copied! Paste it in LINE" : "Copy for LINE"}
          </button>
        </>
      )}
      {installs && (
        <span className="text-[12px] text-muted">
          On their home screen: {installs.home_screen.length ? installs.home_screen.join(", ") : "nobody yet"}. Saw the install popup: {installs.saw_popup.length}.
        </span>
      )}
    </Section>
  );
}

/** Mikkun's apology popup (Dec 11): who saw it and what they tapped, step by step. */
const APOLOGY_STEP: Record<string, { label: string; tone: "good" | "bad" | "warn" | "plain" }> = {
  shown: { label: "saw it 🥺", tone: "plain" },
  ask: { label: "saw it 🥺", tone: "plain" },
  sparkle: { label: "Yes ✨", tone: "good" },
  yes: { label: "Yes ✨", tone: "good" },
  thanks: { label: "Sure! Forgave ♡", tone: "good" },
  reask: { label: "changed my mind 🥺", tone: "warn" },
  no: { label: "No 😭", tone: "warn" },
  grudge: { label: "No, I don't 😈", tone: "bad" },
  closed: { label: "closed", tone: "plain" },
  round2: { label: "round 2: smug 😏", tone: "plain" },
  smugYes: { label: "Yes, I did ♡", tone: "good" },
  round3: { label: "round 3: boss 😎", tone: "plain" },
  bossOk: { label: "you're the boss 😎", tone: "good" },
  panic: { label: "punish him! 😤", tone: "warn" },
};
export function ApologyLog() {
  const [rows, setRows] = useState<{ first_name: string; steps: { at: string; screen: string }[] }[] | null>(null);
  useEffect(() => {
    api.admin.apologyLog().then(setRows).catch(() => setRows([]));
  }, []);
  if (!rows) return null;
  const parse = (screen: string) => {
    const parts = screen.split(":");
    return { run: parts.length >= 4 ? parts[1] : "old", step: parts[parts.length - 1] };
  };
  const ending = (steps: { screen: string }[]) => {
    const last = [...steps].reverse().map((s) => parse(s.screen).step).find((x) => x !== "closed" && x !== "shown");
    return last === "thanks" || last === "yes" || last === "sparkle" || last === "smugYes" || last === "bossOk" ? "forgave" : last === "grudge" ? "grudge" : last === "round2" ? "saw round 2" : last === "round3" ? "saw round 3" : last ? "still deciding" : "only saw it";
  };
  const forgave = rows.filter((r) => ending(r.steps) === "forgave").length;
  const grudges = rows.filter((r) => ending(r.steps) === "grudge").length;
  const color = { good: ["#EFFAF3", "#1E7A4C"], bad: ["#1E0A0F", "#FF6B85"], warn: ["#FFF8E8", "#B36B00"], plain: ["#F4EEF0", "#8A4B35"] };
  return (
    <Section title="Mikkun's apology" right={<span className="text-[12px] font-extrabold text-muted">{rows.length} saw it · {forgave} forgave · {grudges} 😈</span>}>
      {rows.length === 0 ? (
        <span className="text-[13px] text-muted">Nobody has opened the app since the apology went live.</span>
      ) : (
        rows.map((r) => (
          <div key={r.first_name} className="flex flex-col gap-1 rounded-xl bg-[#FFF6F9] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-extrabold">{r.first_name}</span>
              <span className="text-[11px] text-muted">{ending(r.steps)} · {ago(r.steps[r.steps.length - 1]?.at)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {r.steps.map((s, i) => {
                const st = APOLOGY_STEP[parse(s.screen).step] ?? { label: parse(s.screen).step, tone: "plain" as const };
                const [bg, fg] = color[st.tone];
                return (
                  <span key={i} className="flex items-center gap-1 text-[12px]">
                    {i > 0 && <span className="text-muted">→</span>}
                    <span className="rounded-full px-2 py-0.5 font-extrabold" style={{ background: bg, color: fg }} title={shortDateTime(s.at)}>{st.label}</span>
                  </span>
                );
              })}
            </div>
          </div>
        ))
      )}
    </Section>
  );
}

export function NeedsAttention({ health, onOpen }: { health: AdminHealth | null; onOpen: (id: string) => void }) {
  if (!health) return null;
  const stuck = health.activity.filter((p) => p.stuck.length > 0);
  if (stuck.length === 0) return null;
  return (
    <Section title="Needs a nudge" className="!border-[#F2B33D]">
      {stuck.map((p) => (
        <button
          key={p.id}
          onClick={() => onOpen(p.id)}
          className="flex flex-col items-start gap-0.5 rounded-xl border-0 bg-[#FFF8E8] px-3 py-2 text-left text-ink"
        >
          <span className="text-[14px] font-extrabold">{p.first_name}</span>
          <span className="text-[12px] text-muted">{p.stuck.join(" · ")}</span>
        </button>
      ))}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Dry run: "valid loops in 20,000 samples". Saves nothing.
// ---------------------------------------------------------------------------
export function DryRunButton() {
  const [res, setRes] = useState<DryRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            setRes(await api.admin.dryRun());
          } catch (e) {
            setErr(friendlyError(e));
          } finally {
            setBusy(false);
          }
        }}
        className="min-h-10 rounded-full border-2 border-[#FFB3C3] bg-transparent px-4 text-[13px] font-extrabold text-[#FFE9EE] disabled:opacity-60"
      >
        {busy ? "Testing…" : "Dry run (saves nothing)"}
      </button>
      {res && (
        <span className="text-[13px] font-extrabold" style={{ color: res.ok ? "#9BE3B6" : "#FF6B85" }}>
          Valid loops in {res.samples.toLocaleString()} samples: {res.valid.toLocaleString()}
          {!res.ok && (res.people < 3 ? ". Needs at least 3 people." : ". The draw will fail, loosen the don't-match pairs.")}
        </span>
      )}
      {err && <span className="text-[12px] text-[#FF6B85]">{err}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Health tab
// ---------------------------------------------------------------------------
export function HealthTab({ h, onOpen }: { h: ReturnType<typeof useHealth>; onOpen: (id: string) => void }) {
  const { health, fetchedAt, rtt, error, load } = h;
  const [who, setWho] = useState<string>("");
  if (error && !health) return <p className="text-[#C40F2B]">{error}</p>;
  if (!health) return <p className="text-muted">Checking…</p>;
  const s = health.system;
  const clockSkew = Math.round((new Date(s.server_now).getTime() - fetchedAt) / 1000);
  const snapH = hoursSince(s.newest_snapshot_at, fetchedAt);
  const pingH = hoursSince(s.last_ping_at, fetchedAt);
  const backupH = hoursSince(s.last_backup_at, fetchedAt);
  const anyone = health.activity.some((p) => p.joined_at);
  const errors = who ? health.errors.filter((e) => e.participant_id === who) : health.errors;

  return (
    <div className="flex flex-col gap-[18px]">
      <Section title="System" right={<button className={smallBtn} onClick={() => void load()}>Check again</button>}>
        <div className="flex flex-wrap gap-1.5">
          <Status ok={rtt !== null && rtt < 3000}>Database reachable{rtt !== null ? ` (${rtt} ms)` : ""}</Status>
          <Status ok={Math.abs(clockSkew) < 60}>Phone clock {Math.abs(clockSkew) < 2 ? "matches the server" : `${clockSkew > 0 ? "behind" : "ahead"} by ${Math.abs(clockSkew)} s`}</Status>
          <Status ok={pingH !== null && pingH < 30}>Keep-alive ping {ago(s.last_ping_at, fetchedAt)}</Status>
          <Status ok={!anyone || (snapH !== null && snapH < 26)}>Newest snapshot {ago(s.newest_snapshot_at, fetchedAt)} ({s.snapshots} kept)</Status>
          <Status ok={!anyone || (backupH !== null && backupH < 24)}>Backup downloaded {ago(s.last_backup_at, fetchedAt)}</Status>
          <Status ok={s.errors_24h === 0}>{s.errors_24h} errors in 24 h</Status>
        </div>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
          <dt className="font-extrabold text-muted">Site</dt>
          <dd className="m-0">{isStaging ? "Staging (test data)" : "Production (real game)"}</dd>
          <dt className="font-extrabold text-muted">Latest migration</dt>
          <dd className="m-0 break-all">{s.latest_migration ?? "?"}</dd>
          <dt className="font-extrabold text-muted">App build</dt>
          <dd className="m-0">{buildSha.slice(0, 7)} · {shortDateTime(buildTime)}</dd>
          <dt className="font-extrabold text-muted">Database size</dt>
          <dd className="m-0">{(s.db_bytes / 1048576).toFixed(1)} MB of 500 MB</dd>
          <dt className="font-extrabold text-muted">Events in 24 h</dt>
          <dd className="m-0">{s.events_24h}</dd>
        </dl>
        {anyone && backupH !== null && backupH >= 24 && (
          <span className="text-[12px] font-extrabold text-[#C40F2B]">Download a fresh backup in Settings (once a day until exchange day).</span>
        )}
      </Section>

      <Section title="Draw checks">
        {!health.draw.drawn ? (
          <>
            {health.draw.blockers.length === 0 ? (
              <Status ok>Nobody is blocking the draw</Status>
            ) : (
              <div className="flex flex-col gap-1">
                <Status ok={false}>{health.draw.blockers.length} blocking the draw</Status>
                {health.draw.blockers.map((b) => (
                  <button key={b.id} onClick={() => onOpen(b.id)} className="border-0 bg-transparent p-0 text-left text-[13px] text-ink underline decoration-dotted">
                    {b.first_name}: {b.missing.join(", ")}
                  </button>
                ))}
              </div>
            )}
            <div className="rounded-2xl bg-scary-deep p-3"><DryRunButton /></div>
          </>
        ) : (
          <div className="flex flex-col items-start gap-1.5">
            {(health.draw.integrity ?? []).map((c) => (
              <Status key={c.check} ok={c.ok}>{c.check}</Status>
            ))}
          </div>
        )}
      </Section>

      <Section title="Activity">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="px-1.5 py-2 font-extrabold">Name</th>
                <th className="px-1.5 py-2 font-extrabold">Last seen</th>
                <th className="px-1.5 py-2 font-extrabold">Phone</th>
              </tr>
            </thead>
            <tbody>
              {health.activity.map((p) => (
                <tr key={p.id} className="cursor-pointer border-t border-[#FFE0EA]" onClick={() => onOpen(p.id)}>
                  <td className="px-1.5 py-2 font-extrabold">
                    {p.first_name}
                    {p.stuck.length > 0 && <span className="ml-1 text-[#B36B00]" title={p.stuck.join(", ")}>⚠</span>}
                    {p.errors > 0 && <span className="ml-1 text-[11px] text-[#C40F2B]">{p.errors} err</span>}
                  </td>
                  <td className="whitespace-nowrap px-1.5 py-2">{ago(p.last_seen, fetchedAt)}</td>
                  <td className="px-1.5 py-2 text-muted">{[p.browser, p.os].filter(Boolean).join(" · ") || "?"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Errors"
        right={
          <select value={who} onChange={(e) => setWho(e.target.value)} className="min-h-9 rounded-xl border-2 border-[#FFD3E0] bg-white px-2 text-[13px]" aria-label="Filter by person">
            <option value="">Everyone</option>
            {health.activity.map((p) => <option key={p.id} value={p.id}>{p.first_name}</option>)}
          </select>
        }
      >
        {errors.length === 0 ? (
          <span className="text-[13px] text-muted">No errors. Sugoi!</span>
        ) : (
          <ul className="m-0 flex max-h-[420px] list-none flex-col gap-1.5 overflow-y-auto p-0">
            {errors.map((e, i) => (
              <li key={i} className="rounded-[10px] bg-[#FFF0F2] px-2.5 py-1.5 text-[12px]">
                <span className="font-extrabold">{e.first_name ?? "Someone (not logged in)"}</span> · {ago(e.at, fetchedAt)} · {e.screen ?? "?"}
                <br />
                <span className="font-extrabold text-[#C40F2B]">{e.code}</span> {e.message}
                <br />
                <span className="text-muted">{[e.browser, e.os, e.device].filter(Boolean).join(" · ")}{e.build ? ` · build ${e.build.slice(0, 7)}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Person drawer
// ---------------------------------------------------------------------------
const KIND: Record<string, string> = {
  join: "Joined", new_pin: "Set a new PIN", pin_reset: "PIN reset by organizer", login_ok: "Logged in", login_failed: "Wrong PIN",
  login_locked: "Locked out", logout: "Logged out", wishlist_add: "Added", wishlist_edit: "Changed", wishlist_delete: "Removed",
  wishlist_done: "Finished wishlist", deal_finished: "Finished the deal", view: "Opened", client_error: "Error", box_opened: "Opened their box",
  bought: "Bought the gift", unbought: "Undid bought", hint_asked: "Asked a question", hint_answered: "Answered a question",
  guess: "Guessed their Santa", vote: "Voted", board_add: "Joined the reveal board",
};
const STEP: Record<string, string> = { invited: "Not joined", joined: "Joined", wishlist: "Wishlist done", deal_done: "Deal done" };

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="m-0 text-[13px] font-extrabold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </div>
  );
}
const row = "rounded-[10px] bg-[#FFF6F9] px-2.5 py-1.5 text-[13px]";
const none = <span className="text-[13px] text-muted">Nothing yet.</span>;

export function PersonDrawer({ id, data, run, busy, meId, onClose }: {
  id: string; data: AdminOverview; run: RunFn; busy: boolean; meId: string; onClose: () => void;
}) {
  const [p, setP] = useState<AdminPerson | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [allActivity, setAllActivity] = useState(false);
  const [tourOn, setTourOn] = useState(false);
  const drawn = Boolean(data.event.drawn_at);

  const load = useCallback(async () => {
    try {
      const d = await api.admin.person(id);
      setP(d);
      setTourOn(Boolean(d.person.can_tour));
      setErr(null);
    } catch (e) {
      setErr(friendlyError(e));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  /** Runs a fix, then reloads the drawer too. */
  const fix = async (fn: () => Promise<unknown>, ok: string) => {
    const done = await run(fn, ok);
    if (done) await load();
    return done;
  };
  const askItem = (old?: { title: string; price_yen: number }) => {
    const title = window.prompt("Item", old?.title ?? "")?.trim();
    if (!title) return null;
    const price = Number(window.prompt(`Price in yen (max ${data.event.budget_yen})`, old ? String(old.price_yen) : "")?.replace(/[^\d]/g, ""));
    if (!price) return null;
    return { title, price_yen: price };
  };

  const person = p?.person;
  const timeline = p ? (allActivity ? p.timeline : p.timeline.filter((t) => t.kind !== "view").slice(0, 25)) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#3A2117]/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={person ? `${person.first_name}, everything` : "Person"}
        onClick={(e) => e.stopPropagation()}
        className="mk-rise flex max-h-[92dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[24px] bg-white sm:rounded-[24px]"
      >
        <div className="flex items-start justify-between gap-2 border-b-2 border-[#FFE0EA] px-4 pb-3 pt-4">
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-heading text-[26px] font-bold leading-[1.1]">{person?.first_name ?? "…"}</span>
            {person && (
              <span className="text-[12px] text-muted">
                {STEP[person.step]}{person.is_admin ? " · admin" : ""}
                {person.joined_at ? ` · joined ${shortDateTime(person.joined_at)}` : ` · added ${shortDateTime(person.created_at)}`}
              </span>
            )}
          </div>
          <button onClick={onClose} aria-label="Close" className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-line bg-white text-[20px] font-extrabold text-ink">×</button>
        </div>

        <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-6 pt-3">
          {err && <span className="text-[13px] text-[#C40F2B]">{err}</span>}
          {!p ? (
            !err && <span className="text-muted">Loading…</span>
          ) : (
            <>
              <JourneyTracker p={p} drawnAt={data.event.drawn_at} budget={data.event.budget_yen} />

              <div className="flex flex-wrap gap-1.5">
                {person!.locked_until && <Status ok={false}>Locked until {shortDateTime(person!.locked_until)}</Status>}
                {!person!.has_pin && person!.joined_at && <Status ok={false}>Needs a new PIN</Status>}
                {p.box_opened_at && <Status ok>Box opened {ago(p.box_opened_at)}</Status>}
                {p.bought_at && <Status ok>Bought {ago(p.bought_at)}</Status>}
                {drawn && !p.box_opened_at && <Status ok={null}>Box not opened</Status>}
              </div>

              <Block title="Fix tools (logged)">
                <div className="flex flex-wrap gap-1.5">
                  <button className={smallBtn} disabled={busy} onClick={() => {
                    const n = window.prompt(`Rename ${person!.first_name} to:`, person!.first_name)?.trim();
                    if (n && n !== person!.first_name) void fix(() => api.admin.renamePerson(id, n), `Renamed to ${n}`);
                  }}>Rename</button>
                  {person!.has_pin && (
                    <button className={smallBtn} disabled={busy} onClick={() =>
                      window.confirm(`Reset ${person!.first_name}'s PIN? They pick their name again and set a new one. Nothing else is lost.`) &&
                      void fix(() => api.admin.resetPin(id), `${person!.first_name} can set a new PIN now. Tell them right away.`)
                    }>Reset PIN</button>
                  )}
                  {isStaging && (
                    <button className={smallBtn} disabled={busy} onClick={() =>
                      void fix(() => api.admin.setTour(id, !tourOn), tourOn ? `${person!.first_name} can't tour anymore` : `${person!.first_name} can tour now. Tell them to log in on staging.`).then((ok) => ok && setTourOn(!tourOn))
                    }>{tourOn ? "Remove tour access" : "Give tour access"}</button>
                  )}
                  {person!.locked_until && (
                    <button className={smallBtn} disabled={busy} onClick={() => void fix(() => api.admin.unlock(id), `Unlocked ${person!.first_name}`)}>Unlock</button>
                  )}
                  {!drawn && person!.step !== "deal_done" && (
                    <button className={smallBtn} disabled={busy} onClick={() =>
                      window.confirm(`Mark ${person!.first_name}'s deal as skipped (no nudge), so they don't block the draw?`) &&
                      void fix(() => api.admin.skipDeal(id), `${person!.first_name}'s deal is skipped`)
                    }>Skip their deal</button>
                  )}
                  {!drawn && id !== meId && (
                    <button className={`${smallBtn} !text-[#C40F2B]`} disabled={busy} onClick={async () => {
                      if (window.confirm(`Remove ${person!.first_name} and everything of theirs? A snapshot is taken first.`)) {
                        if (await run(() => api.admin.removePerson(id), `Removed ${person!.first_name}`)) onClose();
                      }
                    }}>Remove</button>
                  )}
                </div>
              </Block>

              <Block title={`Wishlist (${p.wishlist.length})`}>
                {p.wishlist.length === 0 && none}
                {p.wishlist.map((w) => (
                  <div key={w.id} className={`${row} flex items-center justify-between gap-2`}>
                    <span className="min-w-0 break-words">{w.title} · <span className="font-extrabold">{yen(w.price_yen)}</span></span>
                    {!drawn && (
                      <span className="flex shrink-0 gap-1">
                        <button className="min-h-8 rounded-lg border-[1.5px] border-line bg-white px-2 text-[12px] font-extrabold" disabled={busy} onClick={() => {
                          const it = askItem(w);
                          if (it) void fix(() => api.admin.saveWishFor(id, { id: w.id, ...it }), "Item changed");
                        }}>Edit</button>
                        <button className="min-h-8 rounded-lg border-[1.5px] border-line bg-white px-2 text-[12px] font-extrabold text-[#C40F2B]" disabled={busy} onClick={() =>
                          window.confirm(`Remove "${w.title}" from ${person!.first_name}'s list?`) && void fix(() => api.admin.deleteWishFor(id, w.id), "Item removed")
                        } aria-label={`Remove ${w.title}`}>×</button>
                      </span>
                    )}
                  </div>
                ))}
                {!drawn && p.wishlist.length < 5 && (
                  <button className={`${smallBtn} self-start`} disabled={busy} onClick={() => {
                    const it = askItem();
                    if (it) void fix(() => api.admin.saveWishFor(id, it), "Item added");
                  }}>+ Add an item for them</button>
                )}
                {p.wishlist_history.length > 0 && (
                  <details className="text-[12px]">
                    <summary className="cursor-pointer font-extrabold text-muted">Change history ({p.wishlist_history.length})</summary>
                    <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
                      {p.wishlist_history.map((c, i) => (
                        <li key={i} className={row}>
                          <span className="text-muted">{ago(c.at)}</span> · {KIND[c.kind]}{" "}
                          {c.kind === "wishlist_edit"
                            ? <>&ldquo;{c.old?.title}&rdquo; {yen(c.old?.price_yen ?? 0)} → &ldquo;{c.new?.title}&rdquo; {yen(c.new?.price_yen ?? 0)}</>
                            : <>&ldquo;{(c.new ?? c.old)?.title}&rdquo; {yen((c.new ?? c.old)?.price_yen ?? 0)}</>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Block>

              <Block title={`Secret deal (${p.deal_runs.length} run${p.deal_runs.length === 1 ? "" : "s"})`}>
                <span className="text-[13px]">
                  Current nudge: {p.nudge ? <span className="font-extrabold">{p.nudge.weight < 1 ? "picked" : "hates"} {p.nudge.target} (×{p.nudge.weight})</span> : "none"}
                </span>
                <DealRuns p={p} />
              </Block>

              <Block title="Logins">
                {p.logins.length === 0 ? none : p.logins.slice(0, 12).map((l, i) => (
                  <div key={i} className={row}>
                    <span className="text-muted">{ago(l.at)}</span> · <span className={l.kind === "login_failed" || l.kind === "login_locked" ? "font-extrabold text-[#C40F2B]" : "font-extrabold"}>{KIND[l.kind] ?? l.kind}</span>
                    <span className="text-muted"> · {[l.browser, l.os].filter(Boolean).join(" · ") || "?"}</span>
                  </div>
                ))}
              </Block>

              {(p.hints_asked.length > 0 || p.hints_answered.length > 0) && (
                <Block title="Hints">
                  {p.hints_asked.map((h, i) => (
                    <div key={`a${i}`} className={row}>
                      <span className="font-extrabold">Asked:</span> {h.question}
                      <br /><span className="text-muted">Mikkun: {h.mikkun_text}</span>
                      {h.hint_text && <><br /><span className="text-muted">Hint back: {h.hint_text}</span></>}
                    </div>
                  ))}
                  {p.hints_answered.map((h, i) => (
                    <div key={`b${i}`} className={row}>
                      <span className="font-extrabold">Answered:</span> {h.answer}
                    </div>
                  ))}
                </Block>
              )}

              {drawn && (
                <Block title="Exchange">
                  <span className="text-[13px]">
                    Guess: {p.guess ?? "none"} · Vote: {p.forgive_vote === null ? "none" : p.forgive_vote ? "forgive" : "NEVER"} · Reveal board: {p.on_board ? "yes" : "no"}
                  </span>
                </Block>
              )}

              <Block title="Activity">
                {timeline.length === 0 ? none : timeline.map((t, i) => (
                  <div key={i} className="text-[12px]">
                    <span className="text-muted">{shortDateTime(t.at)}</span> · {KIND[t.kind] ?? t.kind}
                    {t.kind === "view" && t.detail?.screen ? ` ${String(t.detail.screen)}` : ""}
                    {t.browser ? <span className="text-muted"> · {t.browser}</span> : null}
                  </div>
                ))}
                <button className="self-start border-0 bg-transparent p-0 text-[12px] font-extrabold text-mikan-shadow underline" onClick={() => setAllActivity((v) => !v)}>
                  {allActivity ? "Hide screen views" : `Show everything (${p.timeline.length})`}
                </button>
              </Block>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
