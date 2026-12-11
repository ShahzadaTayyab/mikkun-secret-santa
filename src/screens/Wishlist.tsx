import { ApologyMeter } from "../components/ApologyMeter";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { serverNow, useSession } from "../app/sessionContext";
import { Mikkun } from "../components/mikkun";
import { Header, MikkunSays, PillButton, PillLink, Screen } from "../components/ui";
import { amazonSearchUrl, api, type WishItem } from "../lib/api";
import { errorCode, friendlyError } from "../lib/errors";
import { yen } from "../lib/time";
import { afterAdd, afterSent, applyOps, enqueue, isFinal, loadForm, loadQueue, newTempId, saveForm, saveQueue, type WishOp } from "../lib/wishQueue";

// 3 Wishlist (design/screens/Wishlist.dc.html): 3 to 5 things, budget max each.
// Every change saves itself. Tap an item to edit or remove it. Locks at the wishlist close time and after the draw.
// Changes go into a queue kept on the phone (lib/wishQueue.ts) and a loop sends them,
// retrying on a bad connection, so nothing typed is ever lost.
type SaveState = "saved" | "saving" | "error";
const RETRY_MS = [2000, 5000, 10000, 20000, 30000, 60000];

const digits = (s: string) => Number(String(s).replace(/[^0-9]/g, "")) || 0;

export function Wishlist() {
  const session = useSession();
  const { me, pub, refresh } = session;
  const navigate = useNavigate();
  const budget = me?.budget_yen ?? 3000;
  // Dec 12: wishlists close at noon. Re-render at that moment so an open screen locks by itself.
  const closeAt = pub?.wishlist_close_at ? new Date(pub.wishlist_close_at).getTime() : null;
  const [now, setNow] = useState(() => serverNow(session));
  useEffect(() => {
    if (closeAt === null) return;
    const ms = closeAt - serverNow(session);
    if (ms <= 0) return;
    const t = window.setTimeout(() => setNow(serverNow(session)), Math.min(ms + 500, 2_000_000_000));
    return () => window.clearTimeout(t);
  }, [closeAt, session]);
  const closed = !me?.drawn && closeAt !== null && now >= closeAt;
  const locked = Boolean(me?.drawn) || closed;
  const pid = me?.id ?? "anon";

  const [items, setItems] = useState<WishItem[] | null>(null);
  const [queue, setQueueState] = useState<WishOp[]>(() => loadQueue(pid));
  const [save, setSave] = useState<SaveState>(() => (loadQueue(pid).length ? "saving" : "saved"));
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState(() => loadForm(pid).title);
  const [price, setPrice] = useState(() => loadForm(pid).price);
  const [fresh, setFresh] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busyDone, setBusyDone] = useState(false);

  // The queue lives in a ref for the send loop, in state for rendering, and on the phone.
  const queueRef = useRef<WishOp[]>(queue);
  const setQueue = useCallback(
    (fn: (q: WishOp[]) => WishOp[]) => {
      queueRef.current = fn(queueRef.current);
      saveQueue(pid, queueRef.current);
      setQueueState(queueRef.current);
    },
    [pid],
  );
  const running = useRef(false);
  const retryTimer = useRef<number | undefined>(undefined);
  const failures = useRef(0);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => saveForm(pid, draft, price), [pid, draft, price]);

  /** Sends waiting changes one by one. Stops on a bad connection and tries again later. */
  const flush = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    window.clearTimeout(retryTimer.current);
    try {
      while (queueRef.current.length) {
        const op = queueRef.current[0];
        setSave("saving");
        try {
          if (op.kind === "add") {
            const saved = await api.saveWish({ title: op.title, price_yen: op.price_yen });
            setItems((prev) => [...(prev ?? []), saved]);
            setFresh(saved.id);
            setQueue((q) => afterAdd(q, op, saved.id));
          } else if (op.kind === "edit") {
            const saved = await api.saveWish({ id: op.id, title: op.title, price_yen: op.price_yen });
            setItems((prev) => prev?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
            setQueue((q) => afterSent(q, op));
          } else {
            await api.deleteWish(op.id);
            setItems((prev) => prev?.filter((x) => x.id !== op.id) ?? null);
            setQueue((q) => afterSent(q, op));
          }
          failures.current = 0;
          setError(null);
        } catch (e) {
          const code = errorCode(e);
          if (code === "not_logged_in") {
            // Keep the queue (it's saved per person). Logging in again sends it.
            setSave("error");
            void refresh();
            return;
          }
          if (isFinal(code)) {
            // This change can never be saved. Drop it, say so, and put an add back in the form.
            setQueue((q) => q.filter((x) => x !== op));
            const what = op.kind === "delete" ? "That change" : `“${op.title}”`;
            setError(`${what} wasn't saved. ${friendlyError(e)}`);
            if (op.kind === "add") {
              setDraft((d) => d || op.title);
              setPrice((pr) => pr || String(op.price_yen));
            }
            api.myWishlist().then(setItems, () => {});
            continue;
          }
          // Bad connection or a hiccup: keep everything and try again soon.
          setSave("error");
          const wait = RETRY_MS[Math.min(failures.current, RETRY_MS.length - 1)];
          failures.current++;
          retryTimer.current = window.setTimeout(() => void flushRef.current(), wait);
          return;
        }
      }
      setSave("saved");
    } finally {
      running.current = false;
    }
  }, [refresh, setQueue]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => {
    api.myWishlist().then(
      (list) => {
        setItems(list);
        void flush();
      },
      (e) => setError(friendlyError(e)),
    );
    const online = () => void flush();
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("online", online);
      window.clearTimeout(retryTimer.current);
    };
  }, [flush]);

  const change = useCallback(
    (op: WishOp) => {
      setQueue((q) => enqueue(q, op));
      void flush();
    },
    [flush, setQueue],
  );

  const list = useMemo(() => applyOps(items ?? [], queue), [items, queue]);
  const isFull = list.length >= 5;
  const p = digits(price);
  const over = !isFull && p > budget;
  const ok = !isFull && p > 0 && !over && draft.trim().length > 0;

  const add = () => {
    if (!ok) return;
    const tempId = newTempId();
    change({ kind: "add", tempId, title: draft.trim(), price_yen: p });
    setFresh(tempId);
    setDraft("");
    setPrice("");
  };

  // Used by "I'm done", which needs every change saved first.
  const track = useCallback(async <T,>(pr: Promise<T>): Promise<T | undefined> => {
    setError(null);
    try {
      return await pr;
    } catch (e) {
      setError(friendlyError(e));
      return undefined;
    }
  }, []);

  const done = async () => {
    setBusyDone(true);
    const r = await track(api.markWishlistDone().then(() => true));
    setBusyDone(false);
    if (r) {
      await refresh();
      navigate("/deal");
    }
  };

  const status = { saved: ["Saved ✓", "#1E7A4C"], saving: ["Saving…", "#8A4B35"], error: ["Not saved, tap to retry", "#C40F2B"] }[save];
  const pending = queue.length > 0;

  return (
    <Screen className="gap-3">
      <Header
        back="/"
        step={2}
        right={
          save === "error" ? (
            <button
              onClick={() => {
                failures.current = 0;
                void flush();
              }}
              className="min-h-11 border-0 bg-transparent p-0 text-right text-[12px] font-extrabold"
              style={{ color: status[1] }}
              aria-live="polite"
            >
              {status[0]}
            </button>
          ) : (
            <span className="text-[12px] font-extrabold" style={{ color: status[1] }} aria-live="polite">
              {status[0]}
            </span>
          )
        }
      />
      <ApologyMeter />

      <div>
        <h1 className="m-0 font-heading text-[32px] font-bold leading-[1.1]">Your wishlist</h1>
        <p className="m-0 mt-0.5 text-[13px] text-muted">
          {closed
            ? "Wishlists are closed. Your list is set. See you on draw night~"
            : locked
              ? "The draw happened, so your list is locked. Your Santa is shopping~"
              : `3 to 5 things, ${yen(budget)} max each. Every change saves itself.`}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        {items === null && !error && <p className="m-0 text-[14px] text-muted">Loading your list…</p>}
        {list.map((it, i) =>
          editing === it.id && !locked ? (
            <EditRow
              key={it.id}
              n={i + 1}
              item={it}
              budget={budget}
              onSave={(next) => change({ kind: "edit", id: it.id, title: next.title, price_yen: next.price_yen })}
              onRemove={() => {
                change({ kind: "delete", id: it.id });
                setEditing(null);
              }}
              onClose={() => setEditing(null)}
            />
          ) : (
            <button
              key={it.id}
              onClick={() => !locked && setEditing(it.id)}
              disabled={locked}
              aria-label={locked ? undefined : `Edit ${it.title}`}
              className={`${it.id === fresh ? "mk-rise" : ""} flex min-h-[50px] items-center gap-2.5 rounded-[18px] border-2 border-line bg-white py-1.5 pl-3 pr-2 text-left text-ink disabled:cursor-default`}
            >
              <span className="grid size-7 flex-none place-items-center rounded-full bg-mikan text-[14px] font-extrabold">{i + 1}</span>
              <span className="min-w-0 flex-1 break-words text-[15px] font-extrabold">{it.title}</span>
              <span className="whitespace-nowrap text-[15px] font-extrabold">{yen(it.price_yen)}</span>
            </button>
          ),
        )}
      </div>

      {!locked && items !== null && !isFull && (
        <div className={`${over ? "mk-shake-x" : ""} flex flex-col gap-2 rounded-[18px] border-2 bg-white px-3 py-2.5`} style={{ borderColor: over ? "#E0102F" : "#FFC0D3" }}>
          <span className="text-[12px] font-extrabold text-muted">Add something</span>
          <div className="flex gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[11px] text-muted">
              Item
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={120}
                placeholder="e.g. wireless earbuds"
                className="min-h-11 rounded-xl border-2 border-[#FFD3E0] bg-[#FFF7FA] px-2.5 text-[16px] text-ink outline-none focus:border-mikan"
              />
            </label>
            <label className="flex w-24 flex-col gap-0.5 text-[11px] text-muted">
              Price (¥)
              <input
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                inputMode="numeric"
                placeholder="1500"
                className="min-h-11 w-full rounded-xl border-2 bg-[#FFF7FA] px-2.5 text-[16px] font-extrabold outline-none focus:border-mikan"
                style={{ borderColor: over ? "#E0102F" : "#FFC0D3", color: over ? "#C40F2B" : "#3A2117" }}
                onKeyDown={(e) => e.key === "Enter" && void add()}
              />
            </label>
          </div>
          <div className="flex gap-2">
            <a
              href={amazonSearchUrl(draft.trim() || "gift")}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-bg text-[13px] font-extrabold text-ink no-underline"
            >
              Look it up on Amazon
            </a>
            <button
              onClick={add}
              disabled={!ok}
              className="min-h-11 rounded-xl border-0 px-4 text-[14px] font-extrabold text-ink"
              style={{ background: ok ? "#FF8A1F" : "#FFD9BF" }}
            >
              Add
            </button>
          </div>
        </div>
      )}

      {error && <MikkunSays className="mk-rise" mood="teary" size={84} title="Gomen ne!" sub={error} tone="alarm" />}
      {!error && over && (
        <MikkunSays className="mk-rise" mood="why" size={84} tone="alarm" title={`Nani?! ${yen(p)}?!`} sub={`That's over ${yen(budget)}. Pick something cheaper, onegai.`} />
      )}
      {!error && ok && <MikkunSays className="mk-rise" mood="cute" size={84} title="Sugoi! That fits." sub="Tap Add and it's on your list." />}
      {!error && isFull && !locked && <MikkunSays className="mk-rise" mood="naughty" size={84} title="5 things. Perfect." sub="Your Santa has options now." />}
      {/* Dec 6: people stopped at 3 wishes and never tapped I'm done, so they never met the deal. */}
      {!error && !locked && !isFull && list.length >= 3 && me?.step !== "wishlist" && me?.step !== "deal_done" && (
        <MikkunSays className="mk-rise" mood="naughty" size={84} title="Psst… you're ready!" sub="Tap I'm done below. Mikkun has a secret for you~" />
      )}

      {/* Dec 6: pinned to the bottom of the screen. On small iPhones it used to sit below the
          fold, people missed it and never reached the secret deal. */}
      {!locked && <div aria-hidden="true" className="h-[96px] shrink-0" />}
      {!locked && (
        <div className="fixed inset-x-0 bottom-0 z-[40] flex justify-center bg-gradient-to-t from-bg via-bg/95 to-transparent px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-5">
        <PillButton
          className={`w-full max-w-[390px] font-heading text-[20px] ${list.length >= 3 && !pending && me?.step !== "deal_done" ? "mk-ready-pulse" : ""}`}
          disabled={list.length < 3 || pending}
          busy={busyDone}
          onClick={done}
          sub={list.length < 3 ? `Add ${3 - list.length} more first` : pending ? "Saving your list first…" : "Mikkun wants a word…"}
        >
          I&rsquo;m done
        </PillButton>
        </div>
      )}
      {locked && (
        <div className="mt-auto flex justify-center">
          <Mikkun mood="naughty" size={120} />
        </div>
      )}
      {closed && (
        <PillLink to="/waiting" className="text-[17px]" sub="Draw night countdown">
          Go to the waiting room
        </PillLink>
      )}
    </Screen>
  );
}

/** An item being edited. Saves itself 700 ms after you stop typing (if the price fits). */
function EditRow({
  n,
  item,
  budget,
  onSave,
  onRemove,
  onClose,
}: {
  n: number;
  item: WishItem;
  budget: number;
  onSave: (v: { title: string; price_yen: number }) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [price, setPrice] = useState(String(item.price_yen));
  const timer = useRef<number | undefined>(undefined);
  const p = digits(price);
  const over = p > budget;
  const valid = title.trim().length > 0 && p > 0 && !over;

  // A change waiting for the 700 ms pause. Closing the row (Done, or tapping another
  // item) saves it right away instead of dropping it.
  const waiting = useRef<{ title: string; price_yen: number } | null>(null);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  });
  const saveNow = () => {
    window.clearTimeout(timer.current);
    if (waiting.current) onSaveRef.current(waiting.current);
    waiting.current = null;
  };

  useEffect(() => {
    if (!valid || (title.trim() === item.title && p === item.price_yen)) {
      waiting.current = null;
      return;
    }
    waiting.current = { title: title.trim(), price_yen: p };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(saveNow, 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, p]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => saveNow(), []);

  return (
    <div className="flex flex-col gap-2 rounded-[18px] border-2 border-mikan bg-white px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="grid size-7 flex-none place-items-center rounded-full bg-mikan text-[14px] font-extrabold">{n}</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={120}
          aria-label="Item"
          className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-[#FFD3E0] bg-[#FFF7FA] px-2.5 text-[16px] font-extrabold text-ink outline-none focus:border-mikan"
        />
        <input
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          inputMode="numeric"
          aria-label="Price in yen"
          className="min-h-11 w-[84px] rounded-xl border-2 bg-[#FFF7FA] px-2.5 text-[16px] font-extrabold outline-none focus:border-mikan"
          style={{ borderColor: over ? "#E0102F" : "#FFD3E0", color: over ? "#C40F2B" : "#3A2117" }}
        />
      </div>
      {over && <span className="text-[12px] font-bold text-[#C40F2B]">Nani?! Over {yen(budget)}. That won&rsquo;t be saved.</span>}
      <div className="flex gap-2">
        <a
          href={amazonSearchUrl(title)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-bg text-[13px] font-extrabold text-ink no-underline"
        >
          Amazon
        </a>
        <button
          onClick={() => {
            waiting.current = null; // removing it: don't save the half-typed edit first
            window.clearTimeout(timer.current);
            onRemove();
          }}
          className="min-h-11 rounded-xl border-2 border-line bg-white px-3 text-[13px] font-extrabold text-[#C40F2B]"
        >
          Remove
        </button>
        <button
          onClick={() => {
            saveNow();
            onClose();
          }}
          className="min-h-11 rounded-xl border-0 bg-mikan px-4 text-[14px] font-extrabold text-ink"
        >
          Done
        </button>
      </div>
    </div>
  );
}
