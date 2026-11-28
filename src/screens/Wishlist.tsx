import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { Mikkun } from "../components/mikkun";
import { Header, MikkunSays, PillButton, Screen } from "../components/ui";
import { amazonSearchUrl, api, type WishItem } from "../lib/api";
import { friendlyError } from "../lib/errors";
import { yen } from "../lib/time";

// 3 Wishlist (design/screens/Wishlist.dc.html): 3 to 5 things, budget max each.
// Every change saves itself. Tap an item to edit or remove it. Locks after the draw.
type SaveState = "saved" | "saving" | "error";

const digits = (s: string) => Number(String(s).replace(/[^0-9]/g, "")) || 0;

export function Wishlist() {
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const budget = me?.budget_yen ?? 3000;
  const locked = Boolean(me?.drawn);

  const [items, setItems] = useState<WishItem[] | null>(null);
  const [save, setSave] = useState<SaveState>("saved");
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [price, setPrice] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busyDone, setBusyDone] = useState(false);

  useEffect(() => {
    api.myWishlist().then(setItems, (e) => setError(friendlyError(e)));
  }, []);

  const track = useCallback(async <T,>(p: Promise<T>): Promise<T | undefined> => {
    setSave("saving");
    setError(null);
    try {
      const r = await p;
      setSave("saved");
      return r;
    } catch (e) {
      setSave("error");
      setError(friendlyError(e));
      return undefined;
    }
  }, []);

  const list = items ?? [];
  const isFull = list.length >= 5;
  const p = digits(price);
  const over = !isFull && p > budget;
  const ok = !isFull && p > 0 && !over && draft.trim().length > 0;

  const add = async () => {
    if (!ok) return;
    const saved = await track(api.saveWish({ title: draft.trim(), price_yen: p }));
    if (saved) {
      setItems((prev) => [...(prev ?? []), saved]);
      setFresh(saved.id);
      setDraft("");
      setPrice("");
    }
  };

  const done = async () => {
    setBusyDone(true);
    const r = await track(api.markWishlistDone().then(() => true));
    setBusyDone(false);
    if (r) {
      await refresh();
      navigate("/deal");
    }
  };

  const status = { saved: ["Saved ✓", "#1E7A4C"], saving: ["Saving…", "#8A4B35"], error: ["Not saved", "#C40F2B"] }[save];

  return (
    <Screen className="gap-3">
      <Header back="/" step={2} right={<span className="text-[12px] font-extrabold" style={{ color: status[1] }} aria-live="polite">{status[0]}</span>} />

      <div>
        <h1 className="m-0 font-heading text-[32px] font-bold leading-[1.1]">Your wishlist</h1>
        <p className="m-0 mt-0.5 text-[13px] text-muted">
          {locked ? "The draw happened, so your list is locked. Your Santa is shopping~" : `3 to 5 things, ${yen(budget)} max each. Every change saves itself.`}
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
              onSave={async (next) => {
                const saved = await track(api.saveWish({ id: it.id, title: next.title, price_yen: next.price_yen }));
                if (saved) setItems((prev) => prev?.map((x) => (x.id === it.id ? saved : x)) ?? null);
              }}
              onRemove={async () => {
                const r = await track(api.deleteWish(it.id).then(() => true));
                if (r) {
                  setItems((prev) => prev?.filter((x) => x.id !== it.id) ?? null);
                  setEditing(null);
                }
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

      {!locked && (
        <PillButton
          className="mt-auto font-heading text-[20px]"
          disabled={list.length < 3 || save === "saving"}
          busy={busyDone}
          onClick={done}
          sub={list.length < 3 ? `Add ${3 - list.length} more first` : "Mikkun wants a word…"}
        >
          I&rsquo;m done
        </PillButton>
      )}
      {locked && (
        <div className="mt-auto flex justify-center">
          <Mikkun mood="naughty" size={120} />
        </div>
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
  onSave: (v: { title: string; price_yen: number }) => Promise<void>;
  onRemove: () => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [price, setPrice] = useState(String(item.price_yen));
  const timer = useRef<number | undefined>(undefined);
  const p = digits(price);
  const over = p > budget;
  const valid = title.trim().length > 0 && p > 0 && !over;

  useEffect(() => {
    if (!valid || (title.trim() === item.title && p === item.price_yen)) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void onSave({ title: title.trim(), price_yen: p }), 700);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, p]);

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
        <button onClick={onRemove} className="min-h-11 rounded-xl border-2 border-line bg-white px-3 text-[13px] font-extrabold text-[#C40F2B]">
          Remove
        </button>
        <button onClick={onClose} className="min-h-11 rounded-xl border-0 bg-mikan px-4 text-[14px] font-extrabold text-ink">
          Done
        </button>
      </div>
    </div>
  );
}
