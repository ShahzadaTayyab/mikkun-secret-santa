import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { ApologyMeter } from "../components/ApologyMeter";
import { Mikkun } from "../components/mikkun";
import { Header, MikkunFixing, MikkunMessage, PillButton, Screen } from "../components/ui";
import { amazonSearchUrl, api, type HintItem, type MyPerson } from "../lib/api";
import { CUSTOM_PREFIX, QUESTION_BANK } from "../lib/questions";
import { yen } from "../lib/time";

// Your person's wishlist, after the draw (the wishlist half of design/screens/Hints.dc.html;
// the hint mission comes in step 13). "I bought it" tells Santa HQ, never your person.

export function Person() {
  const { me, pub } = useSession();
  const drawn = Boolean(me?.drawn || pub?.drawn);   // same rule as the waiting room, no bouncing
  const [p, setP] = useState<MyPerson | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    api.myPerson().then(setP, () => setFailed(true));
  }, []);
  useEffect(() => {
    if (drawn) load();
  }, [drawn, load]);

  if (!drawn) return <Navigate to="/waiting" replace />;
  if (failed) return <MikkunFixing onRetry={load} />;
  if (!p) return <MikkunMessage mood="naughty" title="Peeking at the list…" />;

  const toggleBought = async () => {
    setBusy(true);
    try {
      await api.markBought(!p.bought);
      setP({ ...p, bought: !p.bought });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen className="gap-3">
      <Header back="/box" />
      {/* Dec 13: after the draw this is where people go, so Mikkun's petition lives here too. */}
      <ApologyMeter />
      <div className="flex items-center gap-2">
        <Mikkun mood="naughty" size={84} />
        <div>
          <p className="m-0 text-[13px] font-extrabold text-muted">You&rsquo;re Secret Santa for</p>
          <h1 className="m-0 break-words font-tag text-[44px] leading-none text-[#B3122E]">{p.first_name}</h1>
          <p className="m-0 text-[12px] text-muted">Shh. Keep it secret!</p>
        </div>
      </div>

      <h2 className="m-0 mt-1 font-heading text-[22px] font-semibold">{p.first_name}&rsquo;s wishlist</h2>
      {p.wishlist.some((it) => it.hinted) && (
        <p className="m-0 -mt-1 rounded-[14px] bg-white/70 px-3 py-2 text-[13px] font-bold leading-snug">
          Yuzu-kun turned these wishes into hints 👓 Pick something that fits, so {p.first_name} still gets a surprise.
        </p>
      )}
      <div className="flex flex-col gap-2">
        {p.wishlist.length === 0 && <p className="m-0 text-[14px] text-muted">Nothing on the list. Mikkun is shocked.</p>}
        {p.wishlist.map((it, i) => (
          <div key={it.id} className="flex flex-col gap-1.5 rounded-[18px] border-2 border-line bg-white px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="grid size-7 flex-none place-items-center rounded-full bg-mikan text-[14px] font-extrabold">{i + 1}</span>
              <span className="min-w-0 flex-1 break-words text-[15px] font-extrabold">{it.title}</span>
              <span className="whitespace-nowrap text-[15px] font-extrabold">{yen(it.price_yen)}</span>
            </div>
            <a
              href={amazonSearchUrl(it.search ?? it.title)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-10 items-center justify-center rounded-xl bg-bg text-[13px] font-extrabold text-ink no-underline"
            >
              {it.hinted ? "Get ideas on Amazon" : "Look it up on Amazon"}
            </a>
          </div>
        ))}
      </div>

      <SecretQuestions name={p.first_name} />

      <div className="mt-auto flex flex-col gap-2">
        <PillButton
          busy={busy}
          bg={p.bought ? "#FFFFFF" : undefined}
          shadow={p.bought ? "#FFC0D3" : undefined}
          sub={p.bought ? "Tap to undo" : "Only the organizer sees this"}
          onClick={() => void toggleBought()}
        >
          {p.bought ? "Bought it ✓" : "I bought it!"}
        </PillButton>
      </div>
    </Screen>
  );
}

/** Dec 16: ask your person up to 3 secret questions (design/screens/Hints.dc.html, "hint mission"). */
function SecretQuestions({ name }: { name: string }) {
  const [data, setData] = useState<{ questions_left: number; items: HintItem[] } | null>(null);
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    api.myHints().then(setData, () => {});
  }, []);
  useEffect(() => {
    load();
    const t = window.setInterval(load, 30_000);   // answers arrive while the page is open
    return () => window.clearInterval(t);
  }, [load]);

  if (!data) return null;
  const left = Math.max(0, data.questions_left);
  const asked = new Set(data.items.map((h) => h.question));
  const ask = async (question: string, mikkunText: string) => {
    setBusy(true);
    setError(false);
    try {
      await api.askQuestion(question, mikkunText);
      setOwn("");
      load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-2 rounded-[20px] border-2 border-mikan bg-white px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-heading text-[19px] font-bold">Secret questions 🕵️</span>
        <span className="text-[12px] font-extrabold text-muted">{left} left</span>
      </div>
      <p className="m-0 text-[12px] leading-snug text-muted">
        Ask {name} up to 3 questions. Mikkun asks in his own words, so {name} never knows it&rsquo;s you. Answers come back as Mikkun&rsquo;s hints, not word for word.
      </p>

      {data.items.map((h) => (
        <div key={h.id} className="flex flex-col gap-0.5 rounded-[14px] bg-[#FFF3E6] px-3 py-2">
          <span className="text-[12px] font-bold text-muted">You asked: {h.question}</span>
          <span className="text-[14px] font-extrabold">
            {!h.answered ? "Waiting for an answer… 💭" : h.hint_text ? h.hint_text : "They answered! Mikkun is decoding it into a hint… 🕵️ Check back later today."}
          </span>
        </div>
      ))}

      {left > 0 ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {QUESTION_BANK.filter((b) => !asked.has(b.label)).map((b) => (
              <button
                key={b.id}
                disabled={busy}
                onClick={() => void ask(b.label, b.mikkun)}
                className="min-h-10 rounded-full border-2 border-line bg-white px-3 text-[14px] font-extrabold text-ink disabled:opacity-60"
              >
                {b.label}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const q = own.trim();
              if (q) void ask(q, CUSTOM_PREFIX + "“" + q + "”");
            }}
          >
            <input
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              maxLength={120}
              placeholder="Or ask your own question…"
              className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-line bg-[#FFF7FA] px-3 text-[16px] text-ink outline-none focus:border-mikan"
            />
            <button type="submit" disabled={busy || !own.trim()} className="min-h-11 rounded-xl border-0 bg-mikan px-4 text-[14px] font-extrabold text-ink disabled:opacity-50">
              Ask
            </button>
          </form>
          <span className="text-[11px] text-muted">Your own question goes word for word, so write it plainly.</span>
        </>
      ) : (
        <span className="text-[13px] font-bold text-muted">Out of questions. Mikkun says: go shopping! 🛍️</span>
      )}
      {error && <span className="text-[12px] font-bold text-[#C40F2B]">Mikkun couldn&rsquo;t send that. Try again?</span>}
    </section>
  );
}
