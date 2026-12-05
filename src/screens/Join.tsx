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
// Self-signup (Dec 5): while registration is open, "+ New here?" lets people type their
// own first name. After that it's on the roster and they log in by tapping it.
const NEW = "__new__";
export function Join() {
  const { pub, signIn } = useSession();
  const navigate = useNavigate();
  const [sel, setSel] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ mood: MikkunMood; title: string; sub?: string; alarm?: boolean } | null>(null);

  const [name, setName] = useState("");

  const roster = pub?.roster ?? [];
  const canSignUp = pub?.stage === "registration" && !pub?.drawn;
  // Nobody has joined yet: open straight on "type your name".
  const isNew = sel === NEW || (canSignUp && roster.length === 0 && sel === null);
  const person = isNew ? null : (roster.find((p) => p.id === sel) ?? null);
  // has_pin, not joined: after a PIN reset someone has joined but must set a new PIN.
  const loggingIn = Boolean(person?.has_pin ?? person?.joined);
  const cleanName = name.trim().replace(/\s+/g, " ");
  const ready = (isNew ? cleanName.length > 0 : Boolean(person)) && pin.length === 4;

  const press = (d: string) => setPin((p) => (p.length < 4 ? p + d : p));
  const pick = (id: string) => {
    setSel(id);
    setPin("");
    setMsg(null);
  };

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setMsg(null);
    try {
      if (isNew) {
        const r = await api.joinNew(cleanName, pin);
        await signIn(r.token);
        navigate("/wishlist");
      } else if (person && loggingIn) {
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
      } else if (person) {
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
      ) : isNew ? (
        <MikkunSays mood="cute" title="Hajimemashite!" sub="Type your first name. Everyone will see it, so keep it real~" />
      ) : loggingIn ? (
        <MikkunSays mood="cute" title={`Okaeri, ${person!.first_name}!`} sub="Enter your PIN." />
      ) : (
        <MikkunSays mood="cute" title="Konnichiwa! Who are you?" sub={
            canSignUp
              ? "Tap your name. Not here yet? Tap New here."
              : pub?.drawn
                ? "Tap your name to log in."
                : "Tap your name to log in. New here? Sign-up isn't open right now, so ask the organizer~"
          }
        />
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
        {canSignUp && (
          <button
            onClick={() => pick(NEW)}
            aria-pressed={isNew}
            className="flex min-h-12 flex-col items-center justify-center rounded-2xl border-2 border-dashed p-1 leading-[1.15] text-ink"
            style={{ background: isNew ? "#FF8A1F" : "#FFF6F9", borderColor: isNew ? "#E8590C" : "#FF9DB8" }}
          >
            <span className="font-heading text-[16px] font-semibold">+ New here?</span>
          </button>
        )}
      </div>

      {isNew && (
        <label className="flex flex-col gap-1">
          <span className="text-[13px] font-extrabold text-muted">Your first name</span>
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value.slice(0, 20));
              setMsg(null);
            }}
            autoFocus={roster.length > 0}
            autoComplete="given-name"
            autoCapitalize="words"
            enterKeyHint="next"
            maxLength={20}
            placeholder="e.g. Haruka"
            className="min-h-12 rounded-2xl border-2 border-line bg-white px-4 font-heading text-[20px] font-semibold text-ink outline-none focus:border-mikan"
          />
        </label>
      )}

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
            disabled={!person && !isNew}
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
