import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { ApologyMeter } from "../components/ApologyMeter";
import { Mikkun } from "../components/mikkun";
import { Header, MikkunFixing, MikkunMessage, PillButton, Screen } from "../components/ui";
import { amazonSearchUrl, api, type MyPerson } from "../lib/api";
import { yen } from "../lib/time";

// Your person's wishlist, after the draw (the wishlist half of design/screens/Hints.dc.html;
// the hint mission comes in step 13). "I bought it" tells Santa HQ, never your person.

export function Person() {
  const { me } = useSession();
  const [p, setP] = useState<MyPerson | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    api.myPerson().then(setP, () => setFailed(true));
  }, []);
  useEffect(() => {
    if (me?.drawn) load();
  }, [me?.drawn, load]);

  if (!me?.drawn) return <Navigate to="/waiting" replace />;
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
        <p className="m-0 text-center text-[12px] text-muted">The hint mission (ask {p.first_name} up to 3 questions) opens soon.</p>
      </div>
    </Screen>
  );
}
