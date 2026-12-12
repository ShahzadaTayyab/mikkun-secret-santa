import { useCallback, useEffect, useState } from "react";
import { api, type AdminPerson, type AdminProgress, type Journey, type Trouble } from "../lib/api";
import { shortDateTime } from "../lib/time";
import { ago } from "./adminUi";

// Journey view for Santa HQ: where each person is, when they did each step, every
// deal run as a chat replay, and red markers where they hit trouble. Never shows pairs.

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------
type StepKey = "joined" | "wishlist" | "deal" | "waiting" | "box" | "bought";
type StepState = "done" | "current" | "stalled" | "later" | "todo";
export type JourneyStep = { key: StepKey; label: string; done: boolean; at: string | null; gap: number | null; state: StepState; since: number | null; note?: string };

const STALL_MS = 24 * 3600_000;

/** The 6 steps with their state. `since` = ms the current step has been waiting. */
export function buildSteps(j: Journey, drawnAt: string | null, now = Date.now()): JourneyStep[] {
  const raw: { key: StepKey; label: string; done: boolean; at: string | null }[] = [
    { key: "joined", label: "Joined", done: j.joined, at: j.joined_at },
    { key: "wishlist", label: "Wishlist (3+)", done: j.wishlist_done, at: j.wishlist_at },
    { key: "deal", label: "Secret deal", done: j.deal_done, at: j.deal_at },
    { key: "waiting", label: "Waiting room", done: j.ready, at: j.waiting_at },
    { key: "box", label: "Box opened", done: Boolean(j.box_opened_at), at: j.box_opened_at },
    { key: "bought", label: "Bought", done: Boolean(j.bought_at), at: j.bought_at },
  ];
  const t = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
  const current = raw.findIndex((s) => !s.done);
  let prevAt: number | null = null;
  return raw.map((s, i) => {
    const at = t(s.at);
    const gap = at !== null && prevAt !== null && at > prevAt ? at - prevAt : null;
    let state: StepState = s.done ? "done" : "todo";
    let since: number | null = null;
    let note: string | undefined;
    if (i === current) {
      // The step waits since the last thing they finished (or since the draw, or since they were added).
      const earlier = raw.slice(0, i).map((x) => t(x.at)).filter((x): x is number => x !== null);
      let ref: number | null = earlier.length ? Math.max(...earlier) : t(j.created_at);
      if (s.key === "box") {
        ref = t(drawnAt);
        if (!drawnAt) note = "Opens after the draw";
      }
      if (ref === null) {
        state = "later";
      } else {
        since = Math.max(0, now - ref);
        state = since > STALL_MS ? "stalled" : "current";
      }
    }
    if (at !== null) prevAt = Math.max(prevAt ?? 0, at);
    return { ...s, gap, state, since, note };
  });
}

/** "40 s", "12 min", "3 h 5 min", "2 days 4 h" */
export function span(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} day${d === 1 ? "" : "s"} ${h % 24} h` : `${d} day${d === 1 ? "" : "s"}`;
}

const COLORS: Record<StepState, { dot: string; ring: string; text: string }> = {
  done: { dot: "#1E7A4C", ring: "#1E7A4C", text: "#3A2117" },
  current: { dot: "#FF8A1F", ring: "#E8590C", text: "#3A2117" },
  stalled: { dot: "#F2B33D", ring: "#B36B00", text: "#7A4A00" },
  later: { dot: "#FFFFFF", ring: "#CDB7BF", text: "#8A4B35" },
  todo: { dot: "#FFFFFF", ring: "#E6D6DC", text: "#A8939B" },
};

// ---------------------------------------------------------------------------
// Trouble in plain words
// ---------------------------------------------------------------------------
const SCREENS: Record<string, string> = {
  "/": "Home", "/teaser": "Front page", "/join": "Join", "/wishlist": "Wishlist", "/deal": "Secret deal", "/waiting": "Waiting room",
  "/draw": "Draw night", "/box": "Box", "/person": "Their person", "/faq": "FAQ", "/admin": "Santa HQ",
};
const DOING: Record<string, string> = {
  save_wishlist_item: "saving a wishlist item", delete_wishlist_item: "removing a wishlist item", mark_wishlist_done: "finishing the wishlist",
  finish_deal_run: "saving the deal", finish_deal: "saving the deal", login: "logging in", join: "setting a PIN", join_new: "signing up",
  get_public_state: "loading the app", get_me: "loading their page", get_my_wishlist: "loading the wishlist", open_my_box: "opening the box",
  get_my_person: "loading their person", mark_bought: "marking it bought",
};
const PLAIN: Record<string, string> = {
  over_budget: "Tried to save an item over the budget (refused)",
  bad_price: "Tried to save an item with no price",
  empty_title: "Tried to save an item with no name",
  wishlist_full: "Tried to add a 6th wishlist item (refused)",
  wishlist_too_short: "Tapped Done with fewer than 3 items",
  locked_after_draw: "Tried to change something after the draw",
  wishlist_closed: "Tried to change their wishlist after it closed",
  no_sentence: "Tried to poke Mikkun after the punishment ended",
  name_taken: "Tried to sign up with a name that's taken",
  bad_name: "Typed a name the app doesn't accept",
  registration_closed: "Tried to sign up while sign-up was closed",
  bad_pin_format: "Typed a PIN that isn't 4 numbers",
  already_joined: "Tried to set a PIN on a name that already has one",
  not_found: "Tapped something that was already gone",
};

export function troubleText(t: Trouble): string {
  if (t.kind === "login_failed") return "Typed a wrong PIN";
  if (t.kind === "login_locked") return "Locked out for 10 min after 5 wrong PINs";
  const code = t.code ?? "?";
  const doing = t.fn ? DOING[t.fn] ?? t.fn : null;
  if (PLAIN[code]) return PLAIN[code];
  if (code === "rpc_threw" || code === "network_error" || /fetch|network|timeout|load failed/i.test(`${code} ${t.message ?? ""}`)) {
    return `Couldn't reach the server${doing ? ` while ${doing}` : ""}${t.online === false ? " (phone was offline)" : " (bad signal?)"}`;
  }
  if (/Error$/.test(code)) return `The app hit a bug: ${t.message ?? code}`;
  return `${doing ? `Failed ${doing}` : "Error"}: ${code}`;
}
const where = (t: Trouble) => (t.kind === "client_error" ? SCREENS[t.screen ?? ""] ?? t.screen ?? "?" : "Join");
const phone = (x: { browser: string | null; os: string | null; device: string | null }) => [x.browser, x.os, x.device].filter(Boolean).join(" · ") || "unknown phone";

/** Same problem again within 10 min (retries) shows once, with a count. Newest first in, oldest first out. */
type Marker = { t: Trouble; first: string; count: number };
function groupTrouble(list: Trouble[]): Marker[] {
  const out: Marker[] = [];
  for (const t of [...list].reverse()) {
    const last = out[out.length - 1];
    const same = last && last.t.kind === t.kind && last.t.code === t.code && last.t.fn === t.fn && last.t.browser === t.browser;
    if (same && new Date(t.at).getTime() - new Date(last.t.at).getTime() < 10 * 60_000) {
      last.count++;
      last.t = t;
    } else {
      out.push({ t, first: t.at, count: 1 });
    }
  }
  return out;
}

/** Which step was in progress when it happened. */
function stepIndexAt(steps: JourneyStep[], iso: string): number {
  const ms = new Date(iso).getTime();
  const i = steps.findIndex((s) => !s.done || (s.at !== null && new Date(s.at).getTime() >= ms));
  return i === -1 ? steps.length - 1 : i;
}

function TroubleMarker({ m }: { m: Marker }) {
  return (
    <div className="rounded-[10px] border-l-4 border-[#E0102F] bg-[#FFF0F2] px-2.5 py-1.5 text-[12px] leading-snug">
      <span className="font-extrabold text-[#C40F2B]">{troubleText(m.t)}</span>
      {m.count > 1 && <span className="font-extrabold text-[#C40F2B]"> ({m.count} times)</span>}
      <br />
      <span className="text-muted">
        {shortDateTime(m.first)} · on {where(m.t)} · {phone(m.t)}
      </span>
      {m.t.kind === "client_error" && m.t.message && !PLAIN[m.t.code ?? ""] && (
        <details>
          <summary className="cursor-pointer text-muted">Details</summary>
          <span className="break-words font-mono text-[11px]">{m.t.code}: {m.t.message}</span>
        </details>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step tracker (top of the person drawer)
// ---------------------------------------------------------------------------
export function JourneyTracker({ p, drawnAt, budget }: { p: AdminPerson; drawnAt: string | null; budget: number }) {
  const [now] = useState(() => Date.now());
  const steps = buildSteps(p.journey, drawnAt, now);
  const markers = groupTrouble(p.trouble);
  const byStep = new Map<number, Marker[]>();
  for (const m of markers) {
    const i = stepIndexAt(steps, m.first);
    byStep.set(i, [...(byStep.get(i) ?? []), m]);
  }
  const lastView = p.timeline.find((t) => t.kind === "view");
  const overBudget = p.wishlist.filter((w) => w.price_yen > budget);

  return (
    <div className="flex flex-col gap-2 rounded-[18px] border-2 border-[#FFE0EA] bg-[#FFFBFC] px-3 py-3">
      <span className="text-[12px] text-muted">
        Last seen <span className="font-extrabold text-ink">{ago(p.journey.last_seen, now)}</span>
        {lastView?.detail?.screen ? ` on ${SCREENS[String(lastView.detail.screen)] ?? String(lastView.detail.screen)}` : ""}
        {lastView?.browser ? ` · ${lastView.browser}` : ""}
        {markers.length > 0 && <span className="font-extrabold text-[#C40F2B]"> · {markers.length} problem{markers.length === 1 ? "" : "s"}</span>}
      </span>
      <ol className="m-0 flex list-none flex-col p-0">
        {steps.map((s, i) => {
          const c = COLORS[s.state];
          const live = s.state === "current" || s.state === "stalled";
          const mk = byStep.get(i) ?? [];
          return (
            <li key={s.key} className="flex gap-2.5">
              <div className="flex w-5 shrink-0 flex-col items-center">
                <span
                  className="mt-1 grid size-5 shrink-0 place-items-center rounded-full border-[3px] text-[10px] font-extrabold text-white"
                  style={{ background: c.dot, borderColor: c.ring, boxShadow: live ? `0 0 0 4px ${s.state === "stalled" ? "#FDE7B5" : "#FFE1C4"}` : undefined }}
                  aria-hidden="true"
                >
                  {s.state === "done" ? "✓" : ""}
                </span>
                {i < steps.length - 1 && <span className="w-[3px] flex-1" style={{ background: s.done ? "#9FD6B4" : "#EFE3E7", minHeight: 14 }} />}
              </div>
              <div className={`flex min-w-0 flex-1 flex-col gap-1 ${i < steps.length - 1 ? "pb-2.5" : ""}`}>
                <div
                  className={`flex flex-wrap items-baseline justify-between gap-x-2 ${live ? "rounded-xl px-2 py-1" : ""}`}
                  style={live ? { background: s.state === "stalled" ? "#FFF4DA" : "#FFF1E3", marginLeft: -4 } : undefined}
                >
                  <span className="text-[14px] font-extrabold" style={{ color: c.text }}>
                    {s.label}
                    {s.key === "wishlist" && !s.done && p.journey.joined ? ` · ${p.journey.wishlist_count} of 3` : ""}
                  </span>
                  <span className="text-[12px]" style={{ color: s.state === "stalled" ? "#7A4A00" : "#8A4B35" }}>
                    {s.done ? (
                      <>
                        {s.gap !== null && <span className="font-extrabold">+{span(s.gap)} · </span>}
                        {s.at ? shortDateTime(s.at) : "done (time not saved)"}
                      </>
                    ) : s.note ? (
                      s.note
                    ) : s.state === "stalled" ? (
                      <span className="font-extrabold">Stuck {span(s.since ?? 0)}</span>
                    ) : s.state === "current" ? (
                      <span className="font-extrabold">Now · {span(s.since ?? 0)}</span>
                    ) : null}
                  </span>
                </div>
                {s.key === "wishlist" && overBudget.length > 0 && (
                  <div className="rounded-[10px] border-l-4 border-[#E0102F] bg-[#FFF0F2] px-2.5 py-1.5 text-[12px] font-extrabold text-[#C40F2B]">
                    Over budget on the list now: {overBudget.map((w) => w.title).join(", ")}
                  </div>
                )}
                {mk.map((m, k) => <TroubleMarker key={k} m={m} />)}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Secret deal: every run as a chat replay
// ---------------------------------------------------------------------------
type Line = { who: "mikkun" | "evil" | "them" | "note"; text: string };

/** Turns the saved path (Deal.tsx: screen names and answers, in order) into a chat. */
export function replay(path: string[]): Line[] {
  const out: Line[] = [];
  const M = (text: string) => out.push({ who: "mikkun", text });
  const E = (text: string) => out.push({ who: "evil", text });
  const T = (text: string) => out.push({ who: "them", text });
  const N = (text: string) => out.push({ who: "note", text });
  let name = "them";
  let asked = "";
  for (const s of path) {
    const cut = s.indexOf(":");
    const k = cut === -1 ? s : s.slice(0, cut);
    const arg = cut === -1 ? "" : s.slice(cut + 1);
    switch (k) {
      case "open": M("Got anyone you're hoping for? I could rig it. Nobody will know."); asked = k; break;
      case "pickList": T("Let me pick!"); M("Who? Whisper it to me."); asked = k; break;
      case "pick": name = arg; T(arg); break;
      case "rig": N(`Fake "rigging" bar for ${name}`); break;
      case "pickTroll": E(`HAHAHA. I'll make sure you DON'T get ${name}.`); break;
      case "random": T("Nah, random is fine"); break;
      case "tempt": if (arg) { name = arg; M(`Hmm... what about ${arg}?`); asked = k; } break;
      case "yes": T("Yes!"); break;
      case "no": T(asked === "hate" ? "No!!" : "Nope"); break;
      case "sure": M(`Are you sure you don't want to pick ${name}?`); asked = k; break;
      case "maybe-i-do": T("...okay, maybe I do"); break;
      case "still-no": T("Still no"); break;
      case "gotcha": E(`GOTCHA. I'll make sure you DON'T get ${name}.`); break;
      case "hate": M("Do you... secretly hate them?"); asked = k; break;
      case "maybe": T("...maybe"); break;
      case "pickFor": E(`DECIDED. I'll pick ${name} FOR you.`); break;
      case "amends": M(`Say one nice thing about ${name}. Out loud. Right now.`); break;
      case "said-it": T("I said it"); break;
      case "why": M("Then WHY? Why why why?"); asked = k; break;
      case "stop": T("STOP!!"); break;
      case "skip": N("Tapped Skip"); break;
      case "end": N("Finished"); break;
      default: N(s);
    }
  }
  return out;
}

function nudgeText(outcome: string, target: string | null): string {
  if (outcome === "pick") return `Nudge: ${target} ×0.5 (half as likely, Mikkun does the opposite)`;
  if (outcome === "hate") return `Nudge: ${target} ×2 (twice as likely)`;
  return "No nudge, fully random";
}
const OUTCOME: Record<string, string> = { pick: "Picked", hate: "Hates", skip: "Skipped" };

export function DealRuns({ p }: { p: AdminPerson }) {
  const runs = p.deal_runs;
  const [open, setOpen] = useState<number | null>(runs.length ? 0 : null);
  if (!runs.length) {
    return <span className="text-[13px] text-muted">{p.journey.deal_done ? "Done, but no run was saved (from before runs were saved)." : "Not played yet."}</span>;
  }
  return (
    <div className="flex flex-col gap-1.5">
      {runs.map((r, i) => {
        const lines = replay(r.path ?? []);
        const took = r.started_at ? new Date(r.at).getTime() - new Date(r.started_at).getTime() : null;
        const isOpen = open === i;
        return (
          <div key={i} className="overflow-hidden rounded-[14px] border-2" style={{ borderColor: i === 0 ? "#9FD6B4" : "#FFE0EA" }}>
            <button
              onClick={() => setOpen(isOpen ? null : i)}
              aria-expanded={isOpen}
              className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-0 bg-white px-3 py-2 text-left text-ink"
            >
              <span className="text-[14px] font-extrabold">
                {OUTCOME[r.outcome] ?? r.outcome}{r.target ? ` ${r.target}` : ""}
                {r.by_organizer && <span className="font-normal text-muted"> (by you)</span>}
                {i === 0 && <span className="ml-1.5 rounded-full bg-[#EFFAF3] px-2 py-0.5 text-[11px] text-[#1E7A4C]">counts</span>}
              </span>
              <span className="text-[12px] text-muted">
                {shortDateTime(r.at)}{took !== null && took > 0 ? ` · took ${span(took)}` : ""} {isOpen ? "▲" : "▼"}
              </span>
            </button>
            {isOpen && (
              <div className="flex flex-col gap-1.5 border-t-2 border-[#FFE0EA] bg-[#FFFBFC] px-3 py-2.5">
                {lines.length === 0 ? (
                  <span className="text-[12px] text-muted">{r.by_organizer ? "You skipped it for them in Santa HQ." : "No steps saved."}</span>
                ) : (
                  lines.map((l, k) =>
                    l.who === "note" ? (
                      <span key={k} className="self-center text-[11px] font-extrabold uppercase tracking-wide text-muted">{l.text}</span>
                    ) : (
                      <span
                        key={k}
                        className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-[13px] leading-snug ${l.who === "them" ? "self-end rounded-br-md font-extrabold" : "self-start rounded-bl-md"}`}
                        style={
                          l.who === "them" ? { background: "#FF8A1F", color: "#3A2117" }
                          : l.who === "evil" ? { background: "#3A0A14", color: "#FFD7DE", fontWeight: 800 }
                          : { background: "#FFFFFF", border: "2px solid #FFE0EA" }
                        }
                      >
                        {l.who !== "them" && <span className="mr-1 text-[11px] opacity-70">Mikkun:</span>}
                        {l.text}
                      </span>
                    ),
                  )
                )}
                <span className={`mt-1 rounded-xl px-2.5 py-1.5 text-[12px] font-extrabold ${i === 0 ? "bg-[#EFFAF3] text-[#1E7A4C]" : "bg-[#F4EEF0] text-muted"}`}>
                  {i === 0 ? nudgeText(r.outcome, r.target) : `Replaced by a later run. This one set: ${r.outcome === "skip" ? "no nudge" : `${r.target} ×${r.outcome === "pick" ? "0.5" : "2"}`}`}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// People tab: one strip of dots per person
// ---------------------------------------------------------------------------
export function useProgress(reloadKey: unknown) {
  const [data, setData] = useState<AdminProgress | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api.admin.progress());
    } catch {
      /* the strip is extra: the table works without it */
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, reloadKey]);
  return data;
}

export function ProgressDots({ j, drawnAt }: { j: Journey; drawnAt: string | null }) {
  const steps = buildSteps(j, drawnAt);
  const cur = steps.find((s) => s.state === "current" || s.state === "stalled");
  const label = steps.map((s) => `${s.label}: ${s.done ? "done" : s === cur ? (s.state === "stalled" ? "stuck" : "now") : "not yet"}`).join(", ");
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5" role="img" aria-label={label} title={label}>
      <span className="flex gap-[3px]">
        {steps.map((s) => {
          const c = COLORS[s.state];
          return <span key={s.key} className="size-2.5 rounded-full border-2" style={{ background: c.dot, borderColor: c.ring }} />;
        })}
      </span>
      {cur?.state === "stalled" && <span className="whitespace-nowrap text-[11px] font-extrabold text-[#B36B00]">stuck {span(cur.since ?? 0)}</span>}
      {j.trouble_24h > 0 && <span className="whitespace-nowrap text-[11px] font-extrabold text-[#C40F2B]">{j.trouble_24h} problem{j.trouble_24h === 1 ? "" : "s"}</span>}
    </span>
  );
}
