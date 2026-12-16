import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useSession } from "../app/sessionContext";
import { api, type QuestionForMe } from "../lib/api";
import { bankByMikkun, hintFor } from "../lib/questions";
import { comebackPending } from "./ComebackPopup";
import { Mikkun } from "./mikkun";

// Dec 16: a secret question from your Santa. Shown on any screen once something is waiting,
// one question at a time; "Later" brings it back on the next app open. Never says who asked.

export function QuestionPopup() {
  const { me } = useSession();
  const { pathname } = useLocation();
  const [queue, setQueue] = useState<QuestionForMe[]>([]);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState(false);
  const dismissed = useRef(false);
  const quiet = pathname.startsWith("/admin") || pathname.startsWith("/dev") || pathname === "/join" || pathname === "/box";
  const drawn = Boolean(me?.drawn);

  useEffect(() => {
    if (!drawn) return;
    let alive = true;
    const load = () => {
      if (dismissed.current || comebackPending()) return;
      api.questionsForMe().then((qs) => alive && setQueue(qs.filter((q) => !q.answered)), () => {});
    };
    const first = window.setTimeout(load, 1500);
    const t = window.setInterval(load, 20_000);   // also picks it up soon after the comeback story closes
    return () => {
      alive = false;
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [drawn]);

  const q = queue[0];
  if (quiet || (!q && !thanks)) return null;

  const answer = async (text: string) => {
    const a = text.trim().slice(0, 100);
    if (!a || !q) return;
    setBusy(true);
    try {
      await api.answerQuestion(q.id, a, hintFor(bankByMikkun(q.mikkun_text), a));
      setTyped("");
      setQueue((x) => x.slice(1));
      setThanks(true);
    } catch {
      /* stays open; they can try again */
    } finally {
      setBusy(false);
    }
  };
  const bank = q ? bankByMikkun(q.mikkun_text) : undefined;

  return (
    <div className="fixed inset-0 z-[965] flex items-end justify-center bg-[#3A2117]/40 px-4 pb-[max(20px,env(safe-area-inset-bottom))] sm:items-center">
      <div role="dialog" aria-label="A secret question for you" className="mk-rise flex w-full max-w-[400px] flex-col items-center gap-2.5 rounded-[28px] border-2 border-mikan bg-white px-5 pb-5 pt-4 text-center shadow-[0_8px_0_#FFC79A]">
        {thanks && !q ? (
          <>
            <Mikkun mood="naughty" size={120} animated={false} />
            <span className="font-heading text-[22px] font-bold">Shh~ Mikkun will pass it on.</span>
            <p className="m-0 text-[14px] text-muted">Your Santa gets your answer. Who they are stays a secret until exchange day 🤫</p>
            <button onClick={() => setThanks(false)} className="mt-1 min-h-12 w-full rounded-full border-0 bg-mikan font-heading text-[18px] font-bold text-ink shadow-[0_4px_0_#E8590C]">
              Okay~
            </button>
          </>
        ) : q ? (
          <>
            <span className="text-[12px] font-extrabold uppercase tracking-wide text-muted">A secret question from your Santa{queue.length > 1 ? ` · 1 of ${queue.length}` : ""}</span>
            <Mikkun mood="sus" size={110} animated={false} />
            <span className="font-heading text-[21px] font-bold leading-tight">{q.mikkun_text}</span>
            {bank && (
              <div className="flex w-full flex-wrap justify-center gap-2">
                {bank.options.map((o) => (
                  <button key={o} disabled={busy} onClick={() => void answer(o)} className="min-h-11 rounded-full border-2 border-mikan bg-[#FFF3E6] px-4 font-heading text-[16px] font-bold text-ink disabled:opacity-60">
                    {o}
                  </button>
                ))}
              </div>
            )}
            <form
              className="flex w-full gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void answer(typed);
              }}
            >
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                maxLength={100}
                placeholder={bank ? "Or type your own…" : "Type your answer…"}
                className="min-h-11 min-w-0 flex-1 rounded-xl border-2 border-line bg-[#FFF7FA] px-3 text-[16px] text-ink outline-none focus:border-mikan"
              />
              <button type="submit" disabled={busy || !typed.trim()} className="min-h-11 rounded-xl border-0 bg-mikan px-4 text-[14px] font-extrabold text-ink disabled:opacity-50">
                Send
              </button>
            </form>
            <button
              onClick={() => {
                dismissed.current = true;
                setQueue([]);
              }}
              className="min-h-10 border-0 bg-transparent text-[13px] font-extrabold text-muted"
            >
              Later
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
