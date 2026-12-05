import { useState } from "react";
import { useNavigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { Header, MikkunSays, PillButton, Screen } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { errorCode, friendlyError } from "../lib/errors";
import { shortDateTime } from "../lib/time";
import type { MikkunMood } from "../components/mikkun";

// 2 Join (design/screens/Join.dc.html): pick your name, set a 4-digit PIN.
// A name that already has a PIN switches to "enter your PIN" (log in on any phone).
export function Join() {
  const { pub, signIn } = useSession();
  const navigate = useNavigate();
  const [sel, setSel] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ mood: MikkunMood; title: string; sub?: string; alarm?: boolean } | null>(null);

  const roster = pub?.roster ?? [];
  const person = roster.find((p) => p.id === sel) ?? null;
  // has_pin, not joined: after a PIN reset someone has joined but must set a new PIN.
  const loggingIn = Boolean(person?.has_pin ?? person?.joined);
  const ready = Boolean(person) && pin.length === 4;

  const press = (d: string) => setPin((p) => (p.length < 4 ? p + d : p));
  const pick = (id: string) => {
    setSel(id);
    setPin("");
    setMsg(null);
  };

  const submit = async () => {
    if (!person || pin.length !== 4) return;
    setBusy(true);
    setMsg(null);
    try {
      if (loggingIn) {
        const r = await api.login(person.id, pin);
        if (r.ok) {
          await signIn(r.token);
          navigate("/");
          return;
        }
        setPin("");
        if (r.error === "wrong_pin") {
          setMsg({ mood: "sus", title: "Nope! Wrong PIN.", sub: `${r.tries_left} ${r.tries_left === 1 ? "try" : "tries"} left.`, alarm: true });
        } else if (r.error === "locked") {
          setMsg({
            mood: "teary",
            title: "Locked for 10 minutes.",
            sub: `Too many wrong tries. Try again after ${shortDateTime(r.locked_until)}, or ask the organizer to reset your PIN.`,
            alarm: true,
          });
        } else {
          setMsg({ mood: "why", title: friendlyError(new ApiError(r.error)), alarm: true });
        }
      } else {
        const r = await api.join(person.id, pin);
        await signIn(r.token);
        navigate("/wishlist");
      }
    } catch (e) {
      setPin("");
      const code = errorCode(e);
      setMsg({ mood: code === "registration_closed" ? "sleep" : "why", title: friendlyError(e), alarm: code !== "registration_closed" });
    } finally {
      setBusy(false);
    }
  };

  const keys: { text: string; label: string; small?: boolean; act: () => void }[] = [
    ...["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => ({ text: d, label: d, act: () => press(d) })),
    { text: "Clear", label: "Clear", small: true, act: () => setPin("") },
    { text: "0", label: "0", act: () => press("0") },
    { text: "Del", label: "Delete", small: true, act: () => setPin((p) => p.slice(0, -1)) },
  ];

  return (
    <Screen>
      <Header back="/teaser" step={1} right={<span className="text-[13px] font-extrabold text-muted">1/3</span>} />

      {msg ? (
        <MikkunSays key={msg.title} className="mk-rise" mood={msg.mood} title={msg.title} sub={msg.sub} tone={msg.alarm ? "alarm" : "sweet"} />
      ) : loggingIn ? (
        <MikkunSays mood="cute" title={`Okaeri, ${person!.first_name}!`} sub="Enter your PIN." />
      ) : (
        <MikkunSays mood="cute" title="Konnichiwa! Who are you?" sub="Tap your name." />
      )}

      <div className="grid grid-cols-3 gap-2">
        {roster.map((p) => {
          const on = p.id === sel;
          return (
            <button
              key={p.id}
              onClick={() => pick(p.id)}
              aria-pressed={on}
              className="flex min-h-12 flex-col items-center justify-center rounded-2xl border-2 p-1 leading-[1.15] text-ink"
              style={{ background: on ? "#FF8A1F" : "#FFFFFF", borderColor: on ? "#E8590C" : "#FFC0D3" }}
            >
              <span className="max-w-full truncate font-heading text-[18px] font-semibold">{p.first_name}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-1 flex flex-col items-center gap-1.5">
        <span className="font-heading text-[20px] font-semibold">{loggingIn ? "Enter your PIN" : "Set a 4-digit PIN"}</span>
        <span className="text-center text-[12px] text-muted">
          {loggingIn ? "The one you set when you joined." : "You'll need it to open your box. Don't tell anyone."}
        </span>
        <div className="mt-1.5 flex gap-3.5" role="img" aria-label={`${pin.length} of 4 digits entered`}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="size-[18px] rounded-full border-[3px] border-mikan" style={{ background: i < pin.length ? "#FF8A1F" : "#FFFFFF" }} />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 px-[18px]">
        {keys.map((k) => (
          <button
            key={k.label}
            onClick={k.act}
            aria-label={k.label}
            disabled={!person}
            className="min-h-12 rounded-2xl border-0 font-extrabold text-ink disabled:opacity-50"
            style={{
              background: k.small ? "#FFD3E0" : "#FFFFFF",
              boxShadow: `0 3px 0 ${k.small ? "#FFB3C8" : "#FFC0D3"}`,
              fontSize: k.small ? 14 : 22,
            }}
          >
            {k.text}
          </button>
        ))}
      </div>

      <PillButton className="mt-auto text-[17px]" disabled={!ready} busy={busy} onClick={submit} sub={loggingIn ? "Welcome back" : "Step 2 of 3"}>
        {loggingIn ? "Open" : "Next: your wishlist"}
      </PillButton>
    </Screen>
  );
}
