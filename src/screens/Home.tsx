import { Navigate } from "react-router";
import { useSession } from "../app/sessionContext";
import { MikkunMessage, PillButton } from "../components/ui";
import { supabaseConfigured } from "../lib/supabase";
import { InviteCode } from "./InviteCode";
import { Teaser } from "./Teaser";

/** "/" decides where you belong and resumes at your step. */
export function Home() {
  const { status, pub, me, refresh } = useSession();

  if (!supabaseConfigured) {
    return <MikkunMessage mood="sleep" title="Mikkun's Secret Santa" sub="Shh… Mikkun is still getting dressed. Come back when registration opens." />;
  }
  if (status === "loading") return <MikkunMessage mood="sleep" title="Waking Mikkun up…" />;
  if (status === "offline") {
    return (
      <MikkunMessage mood="teary" title="Mikkun can't reach the server" sub="Check your connection and try again.">
        <PillButton onClick={() => void refresh()}>Try again</PillButton>
      </MikkunMessage>
    );
  }
  if (status === "need_invite") return <InviteCode />;
  // Not logged in: the teaser is the landing page before and during registration (Join now goes to /join).
  if (!me) return pub?.stage === "teaser" || pub?.stage === "registration" ? <Teaser /> : <Navigate to="/join" replace />;
  if (me.drawn) return <Navigate to="/box" replace />;
  if (me.step === "invited" || me.step === "joined") return <Navigate to="/wishlist" replace />;
  if (me.step === "wishlist") return <Navigate to="/deal" replace />;
  return <Navigate to="/waiting" replace />;
}
