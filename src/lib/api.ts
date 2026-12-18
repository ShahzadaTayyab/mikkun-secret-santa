// Typed wrappers for every RPC in supabase/migrations. The app never touches tables.
import { connectionWorks, reportError } from "./report";
import { storage } from "./storage";
import { supabase } from "./supabase";

export type Stage = "teaser" | "registration" | "waiting" | "draw" | "shopping" | "exchange" | "done";
export type Step = "invited" | "joined" | "wishlist" | "deal_done";

/** Error codes raised by the database functions, e.g. "bad_invite", "over_budget", "not_everyone_ready". */
export class ApiError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

// Routine answers that aren't worth an error report (an old session, a mistyped invite code).
const ROUTINE = new Set(["not_logged_in", "bad_invite"]);
// Background reads that poll and retry by themselves. iPhone Safari cuts them when the phone
// locks or switches apps ("Load failed"); the person never sees it, so it isn't reported.
const BACKGROUND = new Set(["get_public_state", "get_me", "log_view", "get_mikkun_pokes", "poke_mikkun", "get_apology_meter", "get_my_hints", "get_questions_for_me"]);
const NETWORK_BLIP = /Load failed|Failed to fetch|NetworkError|network/i;

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new ApiError("not_configured");
  let res;
  try {
    res = await supabase.rpc(fn, args);
  } catch (e) {
    reportError("rpc_threw", `${fn}: ${e instanceof Error ? e.message : String(e)}`, { fn });
    throw new ApiError("network_error");
  }
  const { data, error } = res;
  if (error) {
    const code = error.message || "network_error";
    const blip = BACKGROUND.has(fn) && NETWORK_BLIP.test(code);
    if (!ROUTINE.has(code) && !blip) reportError(code, `${fn} failed: ${code}`, { fn, pg_code: error.code, details: error.details, hint: error.hint });
    throw new ApiError(code);
  }
  connectionWorks();
  return data as T;
}

const tok = () => storage.token() ?? "";
const inv = () => storage.invite() ?? "";

export type RosterEntry = { id: string; first_name: string; joined: boolean; has_pin?: boolean; ready?: boolean };
export type PublicState = {
  stage: Stage; budget_yen: number; registration_at: string | null; wishlist_close_at?: string | null; draw_at: string | null;
  exchange_at: string | null; drawn: boolean; server_now: string; roster: RosterEntry[];
};
export type Me = {
  id: string; first_name: string; is_admin: boolean; can_tour?: boolean; step: Step; wishlist_count: number; stage: Stage;
  budget_yen: number; registration_at: string | null; draw_at: string | null; exchange_at: string | null;
  drawn: boolean; box_opened: boolean; new_person?: boolean; bought: boolean; on_board: boolean; server_now: string;
};
export type PokeState = {
  sentence: string | null; until: string | null; drawn: boolean; total: number; mine: number; pokers: number; server_now: string;
  /** Dec 13 petition to bring Mikkun back (totals only). */
  signatures?: number; goal?: number; signed?: boolean;
  /** The petition reached its goal: Mikkun returns right after the draw, on probation. */
  passed?: boolean;
};
export type DealOutcome = "pick" | "hate" | "skip";
export type WishItem = { id: string; title: string; price_yen: number; sort: number };
export type LoginResult =
  | { ok: true; token: string }
  | { ok: false; error: "unknown_person" | "not_joined" | "wrong_pin" | "locked"; tries_left?: number; locked_until?: string };
/** The Santa's view of a wish (Dec 13): title is Yuzu-kun's hint when there is one. */
export type SantaWish = WishItem & { search?: string; hinted?: boolean };
export type MyPerson = { receiver_id: string; first_name: string; wishlist: SantaWish[]; bought: boolean; questions_left: number };
export type HintItem = { id: string; question: string; mikkun_text: string; hint_text: string | null; answered: boolean; created_at: string };
export type QuestionForMe = { id: string; mikkun_text: string; answered: boolean; created_at: string };
export type BoardPair = { santa: string; person: string; added_at: string };
export type BackupFile = { about: string; app: string; format: number; exported_at: string; migration: string | null; tables: Record<string, unknown[]> };
type Ev = { at: string };
type Device = { device: string | null; os: string | null; browser: string | null };
export type AdminPerson = {
  person: { id: string; first_name: string; is_admin: boolean; can_tour?: boolean; step: Step; created_at: string; joined_at: string | null; has_pin: boolean; locked_until: string | null; failed_pins: number };
  wishlist: WishItem[];
  wishlist_history: (Ev & { kind: "wishlist_add" | "wishlist_edit" | "wishlist_delete"; old?: { title: string; price_yen: number } | null; new?: { title: string; price_yen: number } | null })[];
  nudge: { target: string; weight: number } | null;
  journey: Journey;
  deal_runs: (Ev & { id: number | null; started_at: string | null; outcome: "pick" | "hate" | "skip"; target: string | null; path: string[]; by_organizer: boolean })[];
  trouble: Trouble[];
  logins: (Ev & Device & { kind: string })[];
  timeline: (Ev & { kind: string; detail: Record<string, unknown> | null; device: string | null; browser: string | null })[];
  errors: (Ev & { screen: string | null; code: string | null; message: string | null; browser: string | null })[];
  hints_asked: (Ev & { question: string; mikkun_text: string; answered: boolean; hint_text: string | null })[];
  hints_answered: (Ev & { mikkun_text: string; answer: string | null })[];
  guess: string | null; forgive_vote: boolean | null; on_board: boolean; box_opened_at: string | null; bought_at: string | null;
};
/** Milestone times for one person (admin_person.journey, admin_progress.people). No names. */
export type Journey = {
  created_at: string; joined: boolean; joined_at: string | null; wishlist_count: number; wishlist_done: boolean; wishlist_at: string | null;
  deal_done: boolean; deal_at: string | null; ready: boolean; waiting_at: string | null; box_opened_at: string | null; bought_at: string | null;
  last_seen: string | null; trouble_24h: number;
};
/** Errors, wrong PINs and lockouts for one person. */
export type Trouble = Ev & Device & {
  kind: "client_error" | "login_failed" | "login_locked"; screen: string | null; code: string | null; message: string | null; fn: string | null; online: boolean | null;
};
export type AdminProgress = { drawn_at: string | null; server_now: string; people: (Journey & { id: string })[] };
export type AdminHealth = {
  system: { server_now: string; latest_migration: string | null; last_ping_at: string | null; newest_snapshot_at: string | null; snapshots: number;
    last_backup_at: string | null; db_bytes: number; events_24h: number; errors_24h: number };
  activity: (Device & { id: string; first_name: string; is_admin: boolean; step: Step; joined_at: string | null; created_at: string;
    wishlist_count: number; last_seen: string | null; errors: number; stuck: string[] })[];
  errors: (Ev & Device & { participant_id: string | null; first_name: string | null; screen: string | null; code: string | null; message: string | null; build: string | null })[];
  draw: { drawn: boolean; drawn_at: string | null; blockers: AdminOverview["blockers"]; integrity: { check: string; ok: boolean }[] | null };
};
export type DryRun = { people: number; samples: number; valid: number; ok: boolean };
export type BackupsInfo = { last_download_at: string | null; snapshots: { id: number; taken_at: string; reason: string; size_bytes: number }[] };
export type AdminOverview = {
  event: {
    stage: Stage; budget_yen: number; registration_at: string | null; draw_at: string | null; exchange_at: string | null;
    drawn_at: string | null; reveal_index: number; invite_set: boolean; wipe_due_at: string | null;
  };
  tiles: { total: number; joined: number; wishlists_done: number; deals_done: number; boxes_opened: number; gifts_bought: number };
  people: { id: string; first_name: string; is_admin: boolean; joined: boolean; has_pin: boolean; wishlist_count: number; deal_done: boolean; locked: boolean }[];
  blockers: { id: string; first_name: string; missing: ("join" | "wishlist" | "deal")[] }[];
  exclusions: { person_a: string; person_b: string; name_a: string; name_b: string; note: string | null }[];
  audit: { at: string; admin: string; action: string; reason: string | null }[];
};

export const api = {
  // Public
  publicState: (invite = inv()) => call<PublicState>("get_public_state", { p_invite: invite }),
  join: (personId: string, pin: string) => call<{ ok: true; token: string }>("join", { p_invite: inv(), p_participant_id: personId, p_pin: pin }),
  /** Self-signup: type your own first name. Claims an organizer-added name that has no PIN yet. */
  joinNew: (firstName: string, pin: string) =>
    call<{ ok: true; token: string; first_name: string }>("join_new", { p_invite: inv(), p_first_name: firstName, p_pin: pin }),
  login: (personId: string, pin: string) => call<LoginResult>("login", { p_invite: inv(), p_participant_id: personId, p_pin: pin }),
  logout: () => call<void>("logout", { p_token: tok() }),
  apologyMeter: () =>
    call<{ forgave: number; punish: number; deciding: number; verdict_at: string | null; server_now: string; verdict: "guilty" | "forgiven" | null }>(
      "get_apology_meter", { p_token: tok() }),
  /** Dec 12 punishment: Mikkun's overtime sentence and the team's poke total. */
  mikkunPokes: () => call<PokeState>("get_mikkun_pokes", { p_token: tok() }),
  signPetition: () => call<PokeState>("sign_mikkun_petition", { p_token: tok() }),
  pokeMikkun: (count: number) => call<PokeState>("poke_mikkun", { p_token: tok(), p_count: count }),
  me: () => call<Me>("get_me", { p_token: tok() }),

  // Wishlist
  myWishlist: () => call<WishItem[]>("get_my_wishlist", { p_token: tok() }),
  saveWish: (item: { id?: string | null; title: string; price_yen: number; sort?: number | null }) =>
    call<WishItem>("save_wishlist_item", { p_token: tok(), p_id: item.id ?? null, p_title: item.title, p_price_yen: item.price_yen, p_sort: item.sort ?? null }),
  deleteWish: (id: string) => call<void>("delete_wishlist_item", { p_token: tok(), p_id: id }),
  markWishlistDone: () => call<void>("mark_wishlist_done", { p_token: tok() }),

  // Deal: only the final nudge leaves the phone (0.5 = "pick them", 2 = "hate them"), never the chat.
  finishDeal: (nudge?: { targetId: string; weight: 0.5 | 2 }) =>
    call<void>("finish_deal", { p_token: tok(), p_target_id: nudge?.targetId ?? null, p_weight: nudge?.weight ?? null }),

  /** Saves a finished deal run (every run is kept) and sets the nudge from it. */
  finishDealRun: (r: { outcome: DealOutcome; targetId: string | null; path: string[]; startedAt: string }) =>
    call<{ ok: true; run_id: number }>("finish_deal_run", {
      p_token: tok(), p_outcome: r.outcome, p_target_id: r.targetId, p_path: r.path, p_started_at: r.startedAt,
    }),

  // After the draw
  openMyBox: () => call<{ receiver_id: string; first_name: string }>("open_my_box", { p_token: tok() }),
  myPerson: () => call<MyPerson>("get_my_person", { p_token: tok() }),
  markBought: (bought = true) => call<void>("mark_bought", { p_token: tok(), p_bought: bought }),
  askQuestion: (question: string, mikkunText: string) =>
    call<{ id: string; questions_left: number }>("ask_question", { p_token: tok(), p_question: question, p_mikkun_text: mikkunText }),
  myHints: () => call<{ questions_left: number; items: HintItem[] }>("get_my_hints", { p_token: tok() }),
  questionsForMe: () => call<QuestionForMe[]>("get_questions_for_me", { p_token: tok() }),
  answerQuestion: (id: string, answer: string, hintText: string) =>
    call<void>("answer_question", { p_token: tok(), p_question_id: id, p_answer: answer, p_hint_text: hintText }),
  boardAddMyPair: () => call<void>("board_add_my_pair", { p_token: tok() }),
  board: () => call<{ total_people: number; pairs: BoardPair[] | null }>("get_board", { p_token: tok() }),
  submitGuess: (santaId: string) => call<void>("submit_guess", { p_token: tok(), p_santa_id: santaId }),
  forgiveVote: (forgive: boolean) => call<void>("submit_forgive_vote", { p_token: tok(), p_vote: forgive }),

  // Admin
  admin: {
    overview: () => call<AdminOverview>("admin_overview", { p_token: tok() }),
    setStage: (stage: Stage) => call<void>("admin_set_stage", { p_token: tok(), p_stage: stage }),
    updateEvent: (e: { budget_yen?: number; registration_at?: string; draw_at?: string; exchange_at?: string; invite_code?: string }) =>
      call<void>("admin_update_event", {
        p_token: tok(), p_budget_yen: e.budget_yen ?? null, p_registration_at: e.registration_at ?? null,
        p_draw_at: e.draw_at ?? null, p_exchange_at: e.exchange_at ?? null, p_invite_code: e.invite_code ?? null,
      }),
    addPerson: (firstName: string) => call<string>("admin_add_person", { p_token: tok(), p_first_name: firstName }),
    removePerson: (id: string) => call<void>("admin_remove_person", { p_token: tok(), p_participant_id: id }),
    renamePerson: (id: string, firstName: string) =>
      call<void>("admin_rename_person", { p_token: tok(), p_participant_id: id, p_first_name: firstName }),
    resetPin: (id: string) => call<void>("admin_reset_pin", { p_token: tok(), p_participant_id: id }),
    person: (id: string) => call<AdminPerson>("admin_person", { p_token: tok(), p_participant_id: id }),
    health: () => call<AdminHealth>("admin_health", { p_token: tok() }),
    progress: () => call<AdminProgress>("admin_progress", { p_token: tok() }),
    dryRun: () => call<DryRun>("admin_dry_run", { p_token: tok() }),
    installStats: () => call<{ home_screen: string[]; saw_popup: string[] }>("admin_install_stats", { p_token: tok() }),
    apologyLog: () => call<{ first_name: string; steps: { at: string; screen: string }[] }[]>("admin_apology_log", { p_token: tok() }),
    unlock: (id: string) => call<void>("admin_unlock", { p_token: tok(), p_participant_id: id }),
    setTour: (id: string, on: boolean) => call<void>("admin_set_tour", { p_token: tok(), p_participant_id: id, p_on: on }),
    skipDeal: (id: string) => call<void>("admin_skip_deal", { p_token: tok(), p_participant_id: id }),
    saveWishFor: (personId: string, item: { id?: string | null; title: string; price_yen: number }) =>
      call<WishItem>("admin_save_wishlist_item", { p_token: tok(), p_participant_id: personId, p_id: item.id ?? null, p_title: item.title, p_price_yen: item.price_yen }),
    deleteWishFor: (personId: string, id: string) => call<void>("admin_delete_wishlist_item", { p_token: tok(), p_participant_id: personId, p_id: id }),
    addExclusion: (a: string, b: string, note?: string) => call<void>("admin_add_exclusion", { p_token: tok(), p_a: a, p_b: b, p_note: note ?? null }),
    removeExclusion: (a: string, b: string) => call<void>("admin_remove_exclusion", { p_token: tok(), p_a: a, p_b: b }),
    runDraw: () => call<{ ok: true; people: number }>("admin_run_draw", { p_token: tok() }),
    /** "Show pairs (spoils your fun)". Logged on the server every time. */
    viewMatches: () => call<{ santa: string; person: string; box_opened: boolean; bought: boolean }[]>("admin_view_matches", { p_token: tok() }),
    tvReveal: (step = 0) =>
      call<{ total: number; revealed: number; pairs: { santa: string; person: string; person_guessed: boolean; guessed_right: boolean }[] }>(
        "admin_tv_reveal", { p_token: tok(), p_step: step }),
    forgiveResults: () => call<{ forgive: number; never: number; total: number }>("admin_forgive_results", { p_token: tok() }),
    wipeAll: () => call<void>("admin_wipe_all", { p_token: tok(), p_confirm: "WIPE" }),
    downloadBackup: () => call<BackupFile>("admin_download_backup", { p_token: tok() }),
    backups: () => call<BackupsInfo>("admin_backups", { p_token: tok() }),
    repairInfo: () => call<{ staging: boolean; drawn: boolean; boxes_opened: number }>("admin_repair_info", { p_token: tok() }),
    undoDraw: () => call<{ ok: true }>("admin_undo_draw", { p_token: tok(), p_confirm: "UNDO" }),
    loopRepair: (id: string, ignoreDontMatch = false) =>
      call<{ ok: true; removed: string }>("admin_loop_repair", { p_token: tok(), p_participant_id: id, p_ignore_dont_match: ignoreDontMatch }),
    stagingReset: () => call<{ ok: true; fake_people: number }>("admin_staging_reset", { p_token: tok(), p_confirm: "START OVER" }),
    stagingRedraw: () => call<{ ok: true; people: number }>("admin_staging_redraw", { p_token: tok() }),
  },
};

/** Amazon Japan search link for a wishlist item (no API, the person types the price). */
export const amazonSearchUrl = (item: string) => `https://www.amazon.co.jp/s?k=${encodeURIComponent(item.trim())}`;
