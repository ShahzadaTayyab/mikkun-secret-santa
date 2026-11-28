import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useSession } from "../app/sessionContext";
import { Mikkun } from "../components/mikkun";
import { Menu, PillButton, Screen } from "../components/ui";
import { friendlyError } from "../lib/errors";

// Not in the designs: the invite-code gate. The code is in the group chat; a link
// with ?code=… fills it in. The phone remembers it after the first use.
export function InviteCode() {
  const { submitInvite } = useSession();
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get("code") ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(false);

  const go = async (value: string) => {
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await submitInvite(value.trim());
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const fromLink = params.get("code");
    if (fromLink && !tried.current) {
      tried.current = true;
      void go(fromLink);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Screen className="justify-center">
      <div className="absolute right-5 top-[18px]">
        <Menu />
      </div>
      <div className="flex flex-col items-center text-center">
        <span className="text-[12px] font-extrabold opacity-80">Mikkun&rsquo;s</span>
        <span className="font-heading text-[28px] font-bold leading-none">Secret Santa</span>
      </div>
      <div className="flex justify-center">
        <Mikkun mood={error ? "sus" : "naughty"} size={200} />
      </div>
      <div className="mk-rise rounded-[22px] border-2 border-line bg-white px-4 py-3 text-center">
        <div className="font-heading text-[22px] font-semibold">Psst… what&rsquo;s the secret code?</div>
        <div className="text-[13px] text-muted">It&rsquo;s in the group chat.</div>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void go(code);
        }}
      >
        <label className="flex flex-col gap-1 text-[12px] font-extrabold text-muted">
          Invite code
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            placeholder="MIKAN-XXXX"
            className="min-h-14 rounded-2xl border-2 bg-[#FFF7FA] px-4 text-center font-heading text-[22px] font-semibold tracking-wider text-ink outline-none focus:border-mikan"
            style={{ borderColor: error ? "#E0102F" : "#FFD3E0" }}
          />
        </label>
        {error && (
          <p role="alert" className="m-0 text-center text-[14px] font-bold text-[#C40F2B]">
            {error}
          </p>
        )}
        <PillButton type="submit" busy={busy} disabled={!code.trim()}>
          Let me in
        </PillButton>
      </form>
    </Screen>
  );
}
