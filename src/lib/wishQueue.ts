// Wishlist changes waiting to reach the server, kept on the phone so nothing anyone
// typed is lost on a bad connection or a closed tab. The screen shows the server list
// with these applied, and a loop sends them one by one (see Wishlist.tsx).
import type { WishItem } from "./api";
import { storage } from "./storage";

export type WishOp =
  | { kind: "add"; tempId: string; title: string; price_yen: number }
  | { kind: "edit"; id: string; title: string; price_yen: number }
  | { kind: "delete"; id: string };

export const isTemp = (id: string) => id.startsWith("tmp-");
export const newTempId = () => "tmp-" + Math.random().toString(36).slice(2, 10);

const queueKey = (pid: string) => "wish-queue-" + pid;
const formKey = (pid: string) => "wish-form-" + pid;

export function loadQueue(pid: string): WishOp[] {
  try {
    const v: unknown = JSON.parse(storage.get(queueKey(pid)) ?? "[]");
    return Array.isArray(v) ? (v as WishOp[]) : [];
  } catch {
    return [];
  }
}
export function saveQueue(pid: string, q: WishOp[]) {
  storage.set(queueKey(pid), q.length ? JSON.stringify(q) : null);
}

/** The half-typed "Add something" form, so it survives a reload. */
export function loadForm(pid: string): { title: string; price: string } {
  try {
    const v = JSON.parse(storage.get(formKey(pid)) ?? "null") as { title?: unknown; price?: unknown } | null;
    return { title: typeof v?.title === "string" ? v.title : "", price: typeof v?.price === "string" ? v.price : "" };
  } catch {
    return { title: "", price: "" };
  }
}
export function saveForm(pid: string, title: string, price: string) {
  storage.set(formKey(pid), title || price ? JSON.stringify({ title, price }) : null);
}

/**
 * Adds a change to the queue, merging it with what's already waiting. Merged ops are
 * new objects, so the send loop can tell (by identity) that an op changed while it
 * was in flight and must be sent again.
 */
export function enqueue(q: WishOp[], op: WishOp): WishOp[] {
  if (op.kind === "add") return [...q, op];
  if (op.kind === "edit") {
    if (isTemp(op.id)) {
      return q.map((x) => (x.kind === "add" && x.tempId === op.id ? { ...x, title: op.title, price_yen: op.price_yen } : x));
    }
    const i = q.findIndex((x) => x.kind === "edit" && x.id === op.id);
    return i >= 0 ? q.map((x, j) => (j === i ? { ...op } : x)) : [...q, op];
  }
  // delete
  if (isTemp(op.id)) return q.filter((x) => !(x.kind === "add" && x.tempId === op.id) && !(x.kind === "edit" && x.id === op.id));
  return [...q.filter((x) => !(x.kind === "edit" && x.id === op.id)), op];
}

/** After an add reached the server: swap the temp id for the real one everywhere. */
export function afterAdd(q: WishOp[], sent: Extract<WishOp, { kind: "add" }>, realId: string): WishOp[] {
  const i = q.findIndex((x) => x.kind === "add" && x.tempId === sent.tempId);
  let next: WishOp[];
  if (i >= 0 && q[i] === sent) next = q.filter((_, j) => j !== i);
  else if (i >= 0) {
    const changed = q[i] as Extract<WishOp, { kind: "add" }>;   // edited while in flight
    next = q.map((x, j) => (j === i ? { kind: "edit", id: realId, title: changed.title, price_yen: changed.price_yen } : x));
  } else next = [{ kind: "delete", id: realId }, ...q];   // removed while in flight
  return next.map((x) => (x.kind !== "add" && x.id === sent.tempId ? { ...x, id: realId } : x));
}

/** Drops the op that was sent, unless it changed while in flight (then it goes again). */
export function afterSent(q: WishOp[], sent: WishOp): WishOp[] {
  return q.filter((x) => x !== sent);
}

/** The list as the person should see it: server items plus waiting changes. */
export function applyOps(items: WishItem[], q: WishOp[]): WishItem[] {
  let out = items.slice();
  for (const op of q) {
    if (op.kind === "add") out.push({ id: op.tempId, title: op.title, price_yen: op.price_yen, sort: 1e6 + out.length });
    else if (op.kind === "edit") out = out.map((x) => (x.id === op.id ? { ...x, title: op.title, price_yen: op.price_yen } : x));
    else out = out.filter((x) => x.id !== op.id);
  }
  return out;
}

// Answers that mean "this change can never be saved": don't retry, tell the person.
const FINAL = new Set(["over_budget", "bad_price", "empty_title", "wishlist_full", "locked_after_draw", "wishlist_closed", "not_found"]);
export const isFinal = (code: string) => FINAL.has(code);
