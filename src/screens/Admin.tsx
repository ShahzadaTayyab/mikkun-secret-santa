import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ApologyLog, DryRunButton, EnvSwitch, HealthTab, NeedsAttention, ReminderCard, PersonDrawer, Tabs, useHealth, type Tab } from "./AdminDashboard";
import { ProgressDots, useProgress } from "./adminJourney";
import { field, Section, smallBtn, Tile, type RunFn } from "./adminUi";
import { Link } from "react-router";
import { useSession } from "../app/sessionContext";
import { Mikkun } from "../components/mikkun";
import { Menu } from "../components/ui";
import { api, type AdminOverview, type BackupsInfo, type Stage } from "../lib/api";
import { announceDrawn } from "../lib/live";
import { friendlyError } from "../lib/errors";
import { fromJstInput, shortDateTime, shortDay, toJstInput, yen } from "../lib/time";

// 11 Organizer dashboard (design/screens/Admin.dc.html). Responsive.
// Pairs stay hidden behind a "Show pairs (spoils your fun)" tap. Every show is logged.

const STAGES: [Stage, string][] = [
  ["teaser", "Teaser"],
  ["registration", "Registration"],
  ["waiting", "Waiting room"],
  ["draw", "Draw night"],
  ["shopping", "Shopping"],
  ["exchange", "Exchange day"],
  ["done", "Done"],
];

const ACTIONS: Record<string, string> = {
  view_matches: "Showed the pairs",
  rename_person: "Renamed",
  reset_pin: "Reset PIN",
  run_draw: "Ran the draw",
  remove_person: "Removed",
  set_stage: "Stage",
  change_invite_code: "Changed the invite code",
  download_backup: "Downloaded a backup",
  change_exchange_day: "Moved exchange day",
  undo_draw: "Undid the draw",
  loop_repair: "Loop repair",
  staging_start_over: "Staging: started over",
  staging_redraw: "Staging: redrew",
};

const MISSING: Record<string, string> = { join: "join", wishlist: "3+ wishlist items", deal: "Mikkun's deal" };

export function Admin() {
  const { me, refresh: refreshSession } = useSession();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [openId, setOpenId] = useState<string | null>(null);
  const health = useHealth();

  const load = useCallback(async () => {
    try {
      setData(await api.admin.overview());
    } catch (e) {
      setToast({ text: friendlyError(e), bad: true });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  /** Runs an admin action, shows the result, reloads the dashboard. */
  const run = useCallback(
    async (fn: () => Promise<unknown>, ok?: string) => {
      setBusy(true);
      setToast(null);
      try {
        await fn();
        if (ok) setToast({ text: ok });
        await load();
        void health.load();
        await refreshSession();
        return true;
      } catch (e) {
        setToast({ text: friendlyError(e), bad: true });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load, refreshSession, health.load],
  );

  if (!me?.is_admin) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <Mikkun mood="sus" size={140} />
          <p className="m-0 font-heading text-[22px] font-semibold">Organizers only. Nice try~</p>
          <Link to="/" className="font-extrabold text-mikan-shadow">Back</Link>
        </div>
      </div>
    );
  }

  const e = data?.event;
  const t = data?.tiles;
  const stageIdx = STAGES.findIndex(([s]) => s === e?.stage);
  const notJoined = data?.people.filter((p) => !p.joined).map((p) => p.first_name) ?? [];
  const shortLists = data?.people.filter((p) => p.joined && p.wishlist_count < 3).map((p) => p.first_name) ?? [];
  const wipeDue = e?.wipe_due_at ? new Date(e.wipe_due_at) : null;
  const wipeNow = wipeDue ? wipeDue.getTime() <= Date.now() : false;

  return (
    <div className="flex min-h-dvh flex-wrap bg-[#FFF6F9] text-ink">
      <nav aria-label="Stages" className="box-border flex max-w-full flex-[1_1_220px] flex-col gap-1.5 bg-bg px-[18px] pb-3 pt-6 sm:py-6">
        <div className="mb-1 flex items-center justify-between gap-2 sm:mb-3.5">
          <div className="flex items-center gap-2">
            <Mikkun mood="sus" size={54} />
            <div className="flex flex-col leading-[1.1]">
              <span className="font-heading text-[22px] font-bold">Santa HQ</span>
              <span className="text-[12px] text-muted">Organizers only</span>
            </div>
          </div>
          <Menu />
        </div>
        <span className="mx-1.5 my-1 text-[12px] font-extrabold text-muted">Stage</span>
        <div className="-mx-[18px] flex gap-1.5 overflow-x-auto px-[18px] pb-1 sm:mx-0 sm:flex-col sm:overflow-visible sm:px-0 sm:pb-0">
        {STAGES.map(([s, name], i) => {
          const now = s === e?.stage;
          return (
            <button
              key={s}
              disabled={busy || now}
              onClick={() => void run(() => api.admin.setStage(s), `Stage: ${name}`)}
              className="flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-xl border-2 px-3 text-left text-[15px] font-extrabold text-ink disabled:cursor-default"
              style={{ background: now ? "#FF8A1F" : "#FFFFFF", borderColor: now ? "#E8590C" : "#FFD3E0" }}
            >
              {name}
              <span className="text-[12px] text-muted">{now ? "live" : i < stageIdx ? "✓" : ""}</span>
            </button>
          );
        })}
        </div>
        <p className="mx-1.5 mt-1 text-[12px] leading-normal text-muted sm:mt-3.5">Switching stage moves every phone to that part of the app.</p>
      </nav>

      <main className="box-border flex min-w-0 flex-[999_1_560px] flex-col gap-[18px] px-4 py-6 sm:px-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="m-0 font-heading text-[30px] font-bold leading-[1.1] sm:text-[34px]">Organizer dashboard</h1>
            <p className="m-0 mt-1 text-[14px] text-muted">
              Secret Santa {new Date().getFullYear()}. Budget {yen(e?.budget_yen ?? 3000)}.
              {e?.exchange_at ? ` Exchange day ${shortDay(e.exchange_at)}.` : " Exchange day not set yet."}
            </p>
          </div>
          <EnvSwitch />
        </div>

        <Tabs
          tab={tab}
          setTab={setTab}
          alerts={{
            health: (health.health?.system.errors_24h ?? 0) + (health.health?.draw.integrity?.filter((c) => !c.ok).length ?? 0),
            people: health.health?.activity.filter((p) => p.stuck.length > 0).length ?? 0,
          }}
        />

        {toast && (
          <div
            role="status"
            className="mk-rise flex items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-[14px] font-extrabold"
            style={{ background: toast.bad ? "#FFF0F2" : "#EFFAF3", borderColor: toast.bad ? "#E0102F" : "#7BC79A", color: toast.bad ? "#C40F2B" : "#1E7A4C" }}
          >
            {toast.text}
            <button onClick={() => setToast(null)} aria-label="Dismiss" className="min-h-9 border-0 bg-transparent px-2 text-[18px] text-inherit">×</button>
          </div>
        )}

        {wipeDue && data && data.people.length > 0 && (wipeNow || wipeDue.getTime() - Date.now() < 7 * 864e5) && (
          <div className="rounded-2xl border-2 border-[#E0102F] bg-[#FFF0F2] px-4 py-3 text-[14px] font-extrabold text-[#C40F2B]">
            {wipeNow ? "Time to wipe! Exchange day was over 14 days ago. Scroll down and press “Wipe all data”." : `Reminder: wipe all data on ${shortDay(e?.wipe_due_at)} (14 days after exchange day).`}
          </div>
        )}

        {!data ? (
          <p className="text-muted">Loading…</p>
        ) : tab === "overview" ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
              <Tile label="Joined" value={`${t!.joined} / ${t!.total}`} note={notJoined.length ? `${listNames(notJoined)} missing` : "Everyone's in"} />
              <Tile label="Wishlists done" value={String(t!.wishlists_done)} note={shortLists.length ? `${listNames(shortLists)} under 3 items` : "All lists have 3+"} />
              <Tile label="Deals done" value={String(t!.deals_done)} note="Finished or skipped" />
              <Tile label="Boxes opened" value={String(t!.boxes_opened)} note={e!.drawn_at ? "Since the draw" : "After draw night"} />
              <Tile label="Gifts bought" value={String(t!.gifts_bought)} note={e!.drawn_at ? "Santas who tapped “bought it”" : "After draw night"} />
              <Tile
                label="Errors (24 h)"
                value={String(health.health?.system.errors_24h ?? "…")}
                note={health.health?.system.errors_24h ? "See Health" : "All quiet"}
                tone={health.health ? (health.health.system.errors_24h ? "bad" : "good") : undefined}
              />
            </div>
            <div className="flex flex-wrap items-start gap-[18px]">
              <div className="flex min-w-0 flex-[3_1_460px] flex-col gap-3.5">
                <NeedsAttention health={health.health} onOpen={setOpenId} />
                <ReminderCard health={health.health} />
                <ApologyLog />
                <People data={data} busy={busy} run={run} meId={me.id} onOpen={setOpenId} compact />
              </div>
              <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-3.5">
                <TheDraw data={data} busy={busy} run={run} />
                <Repair data={data} busy={busy} run={run} meId={me.id} />
                <Pairs data={data} busy={busy} run={run} />
              </div>
            </div>
          </>
        ) : tab === "people" ? (
          <People data={data} busy={busy} run={run} meId={me.id} onOpen={setOpenId} />
        ) : tab === "health" ? (
          <HealthTab h={health} onOpen={setOpenId} />
        ) : tab === "pairs" ? (
          <div className="flex flex-wrap items-start gap-[18px]">
            <Matches drawn={Boolean(e!.drawn_at)} onViewed={load} />
            <AuditLog data={data} />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start gap-[18px]">
              <Backups stage={e!.stage} onDownloaded={load} />
              <Settings data={data} busy={busy} run={run} />
            </div>
            <div className="flex flex-wrap items-start gap-[18px]">
              <Wipe busy={busy} run={run} dueAt={e!.wipe_due_at} />
            </div>
          </>
        )}
      </main>
      {openId && data && (
        <PersonDrawer id={openId} data={data} run={run} busy={busy} meId={me.id} onClose={() => setOpenId(null)} />
      )}
    </div>
  );
}

function listNames(names: string[]) {
  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} +${names.length - 3}`;
}

function People({ data, busy, run, meId, onOpen, compact }: {
  data: AdminOverview; busy: boolean; run: RunFn; meId: string; onOpen: (id: string) => void; compact?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const drawn = Boolean(data.event.drawn_at);
  const progress = useProgress(data);
  const journeyOf = (id: string) => progress?.people.find((j) => j.id === id);

  return (
    <Section
      title={compact ? `People (${data.people.length})` : "People"}
      className={compact ? "" : "flex-[3_1_460px]"}
      right={
        !drawn && (
          <button className={smallBtn} onClick={() => setAdding((a) => !a)}>
            {adding ? "Close" : "Add person"}
          </button>
        )
      }
    >
      <p className="m-0 mx-1.5 text-[12px] text-muted">
        People sign themselves up on the Join screen while the stage is Registration. You can also add a name here; they claim it when they join. Tap a name to see everything about them and fix things.
      </p>
      {adding && (
        <form
          className="flex gap-2"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (name.trim() && (await run(() => api.admin.addPerson(name.trim()), `Added ${name.trim()}`))) setName("");
          }}
        >
          <input value={name} onChange={(ev) => setName(ev.target.value)} placeholder="First name" maxLength={20} className={`${field} min-w-0 flex-1`} aria-label="First name" />
          <button type="submit" disabled={busy || !name.trim()} className="min-h-11 rounded-xl border-0 bg-mikan px-4 font-extrabold text-ink disabled:opacity-50">
            Add
          </button>
        </form>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[14px]">
          <thead>
            <tr className="text-left text-[12px] text-muted">
              <th className="px-1.5 py-2 font-extrabold">Name</th>
              <th className="px-1.5 py-2 font-extrabold">Joined</th>
              <th className="px-1.5 py-2 font-extrabold">Wishlist</th>
              <th className="px-1.5 py-2 font-extrabold">Deal</th>
              {!compact && <th className="px-1.5 py-2 text-right font-extrabold">PIN</th>}
            </tr>
          </thead>
          <tbody>
            {data.people.map((p) => (
              <tr key={p.id} className="border-t border-[#FFE0EA]">
                <td className="px-1.5 py-2 font-extrabold">
                  <button
                    title="See everything"
                    className="border-0 bg-transparent p-0 text-left font-extrabold text-ink underline decoration-dotted decoration-[#FFB3C8] underline-offset-4"
                    onClick={() => onOpen(p.id)}
                  >
                    {p.first_name}
                  </button>
                  {p.is_admin && <span className="ml-1 text-[11px] text-muted">(admin)</span>}
                  {p.locked && <span className="ml-1 text-[11px] text-[#C40F2B]">locked</span>}
                  {journeyOf(p.id) && <ProgressDots j={journeyOf(p.id)!} drawnAt={data.event.drawn_at} />}
                </td>
                <td className="whitespace-nowrap px-1.5 py-2" style={{ color: p.joined ? (p.has_pin ? "#1E7A4C" : "#B36B00") : "#C40F2B" }}>
                  {p.joined ? (p.has_pin ? "Yes" : "New PIN") : "Not yet"}
                </td>
                <td className="whitespace-nowrap px-1.5 py-2" style={{ color: p.wishlist_count >= 3 ? "#3A2117" : "#C40F2B" }}>
                  {p.wishlist_count ? `${p.wishlist_count} item${p.wishlist_count === 1 ? "" : "s"}` : p.joined ? "Empty" : "—"}
                </td>
                <td className="px-1.5 py-2 text-muted">{p.deal_done ? "Finished" : "—"}</td>
                {!compact && (
                <td className="whitespace-nowrap px-1.5 py-2 text-right">
                  {p.has_pin && (
                    <button
                      disabled={busy}
                      className="min-h-8 rounded-lg border-[1.5px] border-line bg-white px-2.5 text-[12px] font-extrabold text-ink"
                      onClick={() =>
                        window.confirm(`Reset ${p.first_name}'s PIN? They pick their name again and set a new one. Nothing else is lost.`) &&
                        void run(() => api.admin.resetPin(p.id), `${p.first_name} can set a new PIN now. Tell them right away.`)
                      }
                    >
                      Reset
                    </button>
                  )}
                  {!drawn && p.id !== meId && (
                    <button
                      disabled={busy}
                      aria-label={`Remove ${p.first_name}`}
                      className="ml-1.5 min-h-8 rounded-lg border-[1.5px] border-line bg-white px-2 text-[12px] font-extrabold text-[#C40F2B]"
                      onClick={() =>
                        window.confirm(`Remove ${p.first_name} and everything of theirs? Use this for no-shows before the draw.`) &&
                        void run(() => api.admin.removePerson(p.id), `Removed ${p.first_name}`)
                      }
                    >
                      ×
                    </button>
                  )}
                </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="m-0 mx-1.5 mt-2 text-[12px] text-muted">
        &ldquo;Deal&rdquo; shows whether someone finished Mikkun&rsquo;s chat. Dots: joined, wishlist, deal, waiting room, box, bought. Green done, orange now, amber stuck over 24 h.
      </p>
    </Section>
  );
}

function TheDraw({ data, busy, run }: { data: AdminOverview; busy: boolean; run: RunFn }) {
  const [confirming, setConfirming] = useState(false);
  const e = data.event;
  const blockers = data.blockers;
  const ready = blockers.length === 0 && data.people.length >= 3;

  return (
    <section className="flex flex-col gap-2.5 rounded-[18px] bg-scary-deep p-4 text-[#FFE9EE]">
      <h2 className="m-0 font-heading text-[20px] font-semibold">The draw</h2>
      {e.drawn_at ? (
        <>
          <span className="text-[14px]">Done on {shortDateTime(e.drawn_at)}. {data.people.length} people, one big loop.</span>
          <span className="text-[12px] text-[#FFB3C3]">Runs once. It can be undone only until someone opens their box (see Repair).</span>
        </>
      ) : (
        <>
          <span className="text-[14px]">{e.draw_at ? `Scheduled for ${shortDateTime(e.draw_at)}` : "No date set yet (see Settings)"}</span>
          <span className="text-[12px] text-[#FFB3C3]">Runs once. One big loop, nobody gets themselves. Undo works only until someone opens their box.</span>
          <DryRunButton />
          {!confirming ? (
            <button
              disabled={busy || !ready}
              onClick={() => setConfirming(true)}
              className="min-h-12 rounded-full border-0 bg-ribbon font-heading text-[17px] font-bold text-ink shadow-[0_4px_0_#C9A21F] disabled:opacity-60"
            >
              Run the draw now
            </button>
          ) : (
            <div className="mk-rise flex flex-col gap-2 rounded-2xl border-2 border-blood p-3">
              <span className="text-[14px] font-extrabold">Sure? Once anyone opens their box, it can&rsquo;t be undone.</span>
              <div className="flex gap-2">
                <button
                  disabled={busy}
                  onClick={async () => {
                    const ok = await run(() => api.admin.runDraw(), "The draw is done! Everyone can open their box.");
                    if (ok) announceDrawn(); // every phone on draw night unlocks its box now
                    setConfirming(false);
                  }}
                  className="min-h-12 flex-1 rounded-full border-0 bg-ribbon font-heading text-[16px] font-bold text-ink shadow-[0_4px_0_#C9A21F]"
                >
                  Yes, run it
                </button>
                <button onClick={() => setConfirming(false)} className="min-h-12 rounded-full border-2 border-[#FFB3C3] bg-transparent px-4 font-extrabold text-[#FFE9EE]">
                  Not yet
                </button>
              </div>
            </div>
          )}
          {blockers.length > 0 ? (
            <div className="flex flex-col gap-1 text-[12px] text-[#FFB3C3]">
              <span className="font-extrabold">
                {blockers.length === 1 ? "1 person is" : `${blockers.length} people are`} still blocking it:
              </span>
              {blockers.map((b) => (
                <span key={b.id}>
                  {b.first_name}: {b.missing.map((m) => MISSING[m] ?? m).join(", ")}
                </span>
              ))}
              <span>Remove no-shows in People before running it.</span>
            </div>
          ) : data.people.length < 3 ? (
            <span className="text-[12px] text-[#FFB3C3]">Needs at least 3 people.</span>
          ) : (
            <span className="text-[12px] text-[#FFB3C3]">Everyone is ready.</span>
          )}
        </>
      )}
    </section>
  );
}

/**
 * Repair tools (HANDOVER 3.8). Undo the draw (only while no box is opened) and loop repair
 * (someone drops out after the draw: their Santa inherits their person). On staging only:
 * Start over and Redraw. Every action takes a snapshot first and is logged.
 */
function Repair({ data, busy, run, meId }: { data: AdminOverview; busy: boolean; run: RunFn; meId: string }) {
  const [info, setInfo] = useState<{ staging: boolean; drawn: boolean; boxes_opened: number } | null>(null);
  const [undoTyped, setUndoTyped] = useState("");
  const [who, setWho] = useState("");
  const [ignore, setIgnore] = useState(false);
  const [sure, setSure] = useState(false);
  const [startTyped, setStartTyped] = useState("");
  const drawnAt = data.event.drawn_at;
  const boxes = data.tiles.boxes_opened;

  useEffect(() => {
    api.admin.repairInfo().then(setInfo, () => setInfo(null));
  }, [drawnAt, boxes, data.people.length]);

  if (!drawnAt && !info?.staging) return null;
  const others = data.people.filter((p) => p.id !== meId);
  const name = others.find((p) => p.id === who)?.first_name ?? "";

  return (
    <Section title="Repair">
      {drawnAt && (
        <>
          <h3 className="m-0 text-[14px] font-extrabold">Undo the draw</h3>
          {boxes > 0 ? (
            <span className="text-[13px] text-muted">
              {boxes === 1 ? "Someone has" : `${boxes} people have`} opened their box, so undo is off. If someone drops out, use the tool below.
            </span>
          ) : (
            <>
              <span className="text-[13px] text-muted">
                Nobody has opened a box yet, so the draw can still be undone. Wishlists unlock again and deal answers stay. A snapshot is taken first.
              </span>
              <input value={undoTyped} onChange={(ev) => setUndoTyped(ev.target.value)} placeholder="Type UNDO" aria-label="Type UNDO to confirm" className={field} />
              <button
                disabled={busy || undoTyped !== "UNDO"}
                onClick={async () => {
                  if (await run(() => api.admin.undoDraw(), "The draw is undone. Run it again when you're ready.")) setUndoTyped("");
                }}
                className="min-h-11 rounded-full border-0 bg-[#C40F2B] font-extrabold text-white disabled:opacity-40"
              >
                Undo the draw
              </button>
            </>
          )}

          <h3 className="m-0 mt-2 text-[14px] font-extrabold">Someone dropped out</h3>
          <span className="text-[13px] text-muted">
            Their Santa gets their person instead. Only that Santa sees a new person (their box closes again, with a note from Mikkun). Everyone else keeps theirs. A snapshot is taken first.
          </span>
          <select
            value={who}
            onChange={(ev) => {
              setWho(ev.target.value);
              setSure(false);
            }}
            aria-label="Who dropped out"
            className={field}
          >
            <option value="">Who dropped out?</option>
            {others.map((p) => (
              <option key={p.id} value={p.id}>
                {p.first_name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-[12px] text-muted">
            <input type="checkbox" checked={ignore} onChange={(ev) => setIgnore(ev.target.checked)} />
            Allow it even if it matches a don&rsquo;t-match pair
          </label>
          {!sure ? (
            <button disabled={busy || !who} onClick={() => setSure(true)} className={smallBtn}>
              Remove {name || "them"} and repair the loop…
            </button>
          ) : (
            <div className="mk-rise flex flex-col gap-2 rounded-2xl border-2 border-[#E0102F] p-3">
              <span className="text-[13px] font-extrabold">Remove {name} for good? Their wishlist and answers go too (they stay in the backups).</span>
              <div className="flex gap-2">
                <button
                  disabled={busy}
                  onClick={async () => {
                    if (await run(() => api.admin.loopRepair(who, ignore), `${name} is out. Their Santa has a new person.`)) {
                      setWho("");
                      setIgnore(false);
                    }
                    setSure(false);
                  }}
                  className="min-h-11 flex-1 rounded-full border-0 bg-[#C40F2B] font-extrabold text-white"
                >
                  Yes, remove {name}
                </button>
                <button onClick={() => setSure(false)} className={smallBtn}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {info?.staging && (
        <>
          <h3 className="m-0 mt-2 text-[14px] font-extrabold">Staging only</h3>
          <span className="text-[13px] text-muted">For testing. These buttons refuse to work on the real site.</span>
          <button
            disabled={busy || data.blockers.length > 0 || data.people.length < 3}
            onClick={async () => {
              if (await run(() => api.admin.stagingRedraw(), "Redrawn. Everyone has a new person.")) announceDrawn();
            }}
            className={smallBtn}
          >
            {drawnAt ? "Redraw now" : "Run the draw now"}
          </button>
          <input value={startTyped} onChange={(ev) => setStartTyped(ev.target.value)} placeholder="Type START OVER" aria-label="Type START OVER to confirm" className={field} />
          <button
            disabled={busy || startTyped !== "START OVER"}
            onClick={async () => {
              if (await run(() => api.admin.stagingReset(), "Fresh start: 12 fake people, registration open.")) setStartTyped("");
            }}
            className="min-h-11 rounded-full border-0 bg-ink font-extrabold text-bg disabled:opacity-40"
          >
            Start over (remove everyone but you, add 12 fake people)
          </button>
        </>
      )}
    </Section>
  );
}

function Pairs({ data, busy, run }: { data: AdminOverview; busy: boolean; run: RunFn }) {
  const [adding, setAdding] = useState(false);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [note, setNote] = useState("");
  const drawn = Boolean(data.event.drawn_at);

  return (
    <Section title="Don't-match pairs">
      {data.exclusions.length === 0 && <span className="text-[13px] text-muted">None yet. Couples or desk-mates go here.</span>}
      {data.exclusions.map((x) => (
        <div key={x.person_a + x.person_b} className="flex items-center justify-between gap-2 rounded-[10px] bg-[#FFF6F9] px-2.5 py-2 text-[14px] font-extrabold">
          <span>{[x.name_a, x.name_b].sort((m, n) => m.localeCompare(n)).join(" ↔ ")}</span>
          <span className="flex items-center gap-1.5">
            {x.note && <span className="text-[12px] font-bold text-muted">{x.note}</span>}
            {!drawn && (
              <button
                aria-label={`Remove pair ${x.name_a} and ${x.name_b}`}
                disabled={busy}
                onClick={() => void run(() => api.admin.removeExclusion(x.person_a, x.person_b))}
                className="min-h-8 rounded-lg border-0 bg-transparent px-2 text-[16px] text-[#C40F2B]"
              >
                ×
              </button>
            )}
          </span>
        </div>
      ))}
      {!drawn && adding && (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (await run(() => api.admin.addExclusion(a, b, note), "Pair added")) {
              setA("");
              setB("");
              setNote("");
              setAdding(false);
            }
          }}
        >
          <div className="flex gap-2">
            {[
              [a, setA, "First person"],
              [b, setB, "Second person"],
            ].map(([v, set, label]) => (
              <select
                key={label as string}
                aria-label={label as string}
                value={v as string}
                onChange={(ev) => (set as (s: string) => void)(ev.target.value)}
                className={`${field} min-w-0 flex-1`}
              >
                <option value="">Pick…</option>
                {data.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.first_name}
                  </option>
                ))}
              </select>
            ))}
          </div>
          <input value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={40} placeholder="Why? e.g. couple (optional)" className={field} />
          <button type="submit" disabled={busy || !a || !b || a === b} className="min-h-10 rounded-full border-0 bg-mikan font-extrabold text-ink disabled:opacity-50">
            Add pair
          </button>
        </form>
      )}
      {!drawn && !adding && (
        <button className={smallBtn} onClick={() => setAdding(true)}>
          Add pair
        </button>
      )}
    </Section>
  );
}

function Matches({ drawn, onViewed }: { drawn: boolean; onViewed: () => Promise<void> }) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof api.admin.viewMatches>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const show = async () => {
    setBusy(true);
    setError(null);
    try {
      setRows(await api.admin.viewMatches());
      await onViewed();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Pairs" className="flex-[3_1_460px]">
      {!drawn ? (
        <span className="text-[13px] text-muted">Nothing to see before the draw.</span>
      ) : rows === null ? (
        <>
          <span className="text-[13px] text-muted">Hidden so you don&rsquo;t spoil your own fun. Only to fix a problem. Every time you show them, it&rsquo;s logged on this page.</span>
          {error && <span className="text-[13px] font-bold text-[#C40F2B]">{error}</span>}
          <button className={smallBtn} disabled={busy} onClick={() => void show()}>
            {busy ? "One moment…" : "Show pairs (spoils your fun)"}
          </button>
        </>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr className="text-left text-[12px] text-muted">
                  <th className="px-1.5 py-2 font-extrabold">Santa</th>
                  <th className="px-1.5 py-2 font-extrabold">Gives to</th>
                  <th className="px-1.5 py-2 font-extrabold">Box</th>
                  <th className="px-1.5 py-2 font-extrabold">Bought</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.santa} className="border-t border-[#FFE0EA]">
                    <td className="px-1.5 py-2 font-extrabold">{r.santa}</td>
                    <td className="px-1.5 py-2 font-extrabold">{r.person}</td>
                    <td className="px-1.5 py-2 text-muted">{r.box_opened ? "Opened" : "Not yet"}</td>
                    <td className="px-1.5 py-2 text-muted">{r.bought ? "Yes" : "Not yet"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className={smallBtn} onClick={() => setRows(null)}>
            Hide pairs
          </button>
        </>
      )}
    </Section>
  );
}

function AuditLog({ data }: { data: AdminOverview }) {
  return (
    <Section title="Admin log" className="flex-[1_1_280px]">
      {data.audit.length === 0 && <span className="text-[13px] text-muted">Nothing yet.</span>}
      <ul className="m-0 flex max-h-72 list-none flex-col gap-1.5 overflow-y-auto p-0">
        {data.audit.map((a, i) => (
          <li key={i} className="rounded-[10px] px-2.5 py-1.5 text-[13px]" style={{ background: a.action === "view_matches" ? "#FFF0F2" : "#FFF6F9" }}>
            <span className="font-extrabold">{ACTIONS[a.action] ?? a.action}</span>
            {a.reason && <span>: {a.action === "set_stage" ? (STAGES.find(([k]) => k === a.reason)?.[1] ?? a.reason) : a.reason}</span>}
            <span className="block text-[11px] text-muted">
              {shortDateTime(a.at)} · {a.admin}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Settings({ data, busy, run }: { data: AdminOverview; busy: boolean; run: RunFn }) {
  const e = data.event;
  const [budget, setBudget] = useState(String(e.budget_yen));
  const [reg, setReg] = useState(toJstInput(e.registration_at));
  const [draw, setDraw] = useState(toJstInput(e.draw_at));
  const [exch, setExch] = useState(toJstInput(e.exchange_at));

  return (
    <Section title="Settings" className="flex-[3_1_460px]">
      <form
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        onSubmit={async (ev) => {
          ev.preventDefault();
          await run(
            () =>
              api.admin.updateEvent({
                budget_yen: e.drawn_at ? undefined : Number(budget) || undefined,
                registration_at: fromJstInput(reg),
                draw_at: fromJstInput(draw),
                exchange_at: fromJstInput(exch),
              }),
            "Saved",
          );
        }}
      >
        <Field label="Budget per item (¥)">
          <input value={budget} onChange={(ev) => setBudget(ev.target.value)} inputMode="numeric" disabled={Boolean(e.drawn_at)} className={field} />
        </Field>
        <Field label="Registration opens (Japan time)">
          <input type="datetime-local" value={reg} onChange={(ev) => setReg(ev.target.value)} className={field} />
        </Field>
        <Field label="Draw night (Japan time)">
          <input type="datetime-local" value={draw} onChange={(ev) => setDraw(ev.target.value)} className={field} />
        </Field>
        <Field label="Exchange day (Japan time)">
          <input type="datetime-local" value={exch} onChange={(ev) => setExch(ev.target.value)} className={field} />
        </Field>
        <Field label="Invite code">
          <span className="flex min-h-11 items-center text-[13px] text-muted">Set once and locked (no changes from here). It stays the same for the whole game.</span>
        </Field>
        <div className="flex items-end">
          <button type="submit" disabled={busy} className="min-h-11 w-full rounded-full border-0 bg-mikan font-heading text-[16px] font-bold text-ink shadow-[0_4px_0_#E8590C] disabled:opacity-60">
            Save settings
          </button>
        </div>
      </form>
    </Section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1 text-[12px] font-extrabold text-muted">{label}{children}</label>;
}

/** Backup age turns red past 24 hours while real data is coming in (registration to exchange day). */
const BACKUP_WATCH: Stage[] = ["registration", "waiting", "draw", "shopping", "exchange"];

function Backups({ stage, onDownloaded }: { stage: Stage; onDownloaded: () => Promise<void> }) {
  const [info, setInfo] = useState<BackupsInfo | null>(null);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    try {
      const b = await api.admin.backups();
      setInfo(b);
      setNow(Date.now());
    } catch (e) {
      setMsg({ text: friendlyError(e), bad: true });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const download = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const file = await api.admin.downloadBackup();
      // Japan time in the file name, like every time on this page.
      const stamp = new Date(new Date(file.exported_at).getTime() + 9 * 36e5).toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
      const blob = new Blob([JSON.stringify(file, null, 1)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mikkun-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setMsg({ text: "Saved. Keep it somewhere private (it has everyone's wishlists and the pairs)." });
      await Promise.all([load(), onDownloaded()]);
    } catch (e) {
      setMsg({ text: friendlyError(e), bad: true });
    } finally {
      setBusy(false);
    }
  };

  const last = info?.last_download_at ? new Date(info.last_download_at).getTime() : null;
  const hours = last === null || !now ? null : (now - last) / 36e5;
  const stale = BACKUP_WATCH.includes(stage) && info !== null && (hours === null || hours > 24);
  const snaps = info?.snapshots ?? [];

  return (
    <Section title="Backups" className="flex-[1_1_280px]">
      <span className="text-[13px] font-extrabold" style={{ color: stale ? "#C40F2B" : undefined }}>
        {info === null ? "Loading…" : last === null ? "Never downloaded" : `Last download: ${shortDateTime(info.last_download_at)} (${ageText(hours!)})`}
        {stale && ". Download one now, onegai."}
      </span>
      <button disabled={busy} onClick={() => void download()} className="min-h-11 rounded-full border-0 bg-ink font-extrabold text-bg disabled:opacity-50">
        {busy ? "Packing it up…" : "Download full backup"}
      </button>
      {msg && <span className="text-[13px] font-bold" style={{ color: msg.bad ? "#C40F2B" : "#1E7A4C" }}>{msg.text}</span>}
      <span className="text-[12px] text-muted">
        One JSON file with everything (people, wishlists, deal answers, pairs, logs). No PINs: after a restore everyone just sets a new one. Restoring is done in the Supabase SQL editor (see README).
      </span>
      <h3 className="m-0 mt-1 text-[14px] font-extrabold">Snapshots in the database</h3>
      {snaps.length === 0 && <span className="text-[13px] text-muted">None yet. One is taken every day once people join, and before the draw or removing someone.</span>}
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {(all ? snaps : snaps.slice(0, 5)).map((s) => (
          <li key={s.id} className="flex justify-between gap-2 rounded-[10px] bg-[#FFF6F9] px-2.5 py-1.5 text-[13px]">
            <span>
              <span className="font-extrabold">#{s.id}</span> {s.reason}
              <span className="block text-[11px] text-muted">{shortDateTime(s.taken_at)}</span>
            </span>
            <span className="shrink-0 text-[12px] text-muted">{Math.max(1, Math.round(s.size_bytes / 1024))} KB</span>
          </li>
        ))}
      </ul>
      {snaps.length > 5 && (
        <button className={smallBtn} onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${snaps.length}`}
        </button>
      )}
    </Section>
  );
}

function ageText(hours: number) {
  if (hours < 1) return "just now";
  if (hours < 48) return `${Math.floor(hours)}h ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

function Wipe({ busy, run, dueAt }: { busy: boolean; run: RunFn; dueAt: string | null }) {
  const [typed, setTyped] = useState("");
  const [now] = useState(() => Date.now());
  const due = dueAt !== null && new Date(dueAt).getTime() <= now;
  return (
    <Section title="Wipe all data" className="flex-[1_1_280px] !border-[#E0102F]">
      {!due && (
        <span className="text-[13px] font-extrabold text-[#C40F2B]">
          {dueAt ? `Locked until ${shortDateTime(dueAt)} (14 days after exchange day).` : "Locked until exchange day is set (it unlocks 14 days after)."}
        </span>
      )}
      <span className="text-[13px] text-muted">
        Due 14 days after exchange day. Deletes every person, wishlist, match, hint and vote, and the invite code. Can&rsquo;t be undone. Download a full backup first if you want one (Backups, above).
      </span>
      <input value={typed} onChange={(ev) => setTyped(ev.target.value)} disabled={!due} placeholder="Type WIPE" aria-label="Type WIPE to confirm" className={field} />
      <button
        disabled={busy || !due || typed !== "WIPE"}
        onClick={() => void run(() => api.admin.wipeAll(), "Everything is wiped. Mata ne!")}
        className="min-h-11 rounded-full border-0 bg-[#C40F2B] font-extrabold text-white disabled:opacity-40"
      >
        Wipe all data
      </button>
    </Section>
  );
}
