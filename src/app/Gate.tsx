import { useEffect, type ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { InstallPrompt } from "../components/InstallPrompt";
import { PunishPopup } from "../components/PunishPopup";
import { YuzuSwitch } from "./YuzuSwitch";
import { ComebackPopup } from "../components/ComebackPopup";
import { QuestionPopup } from "../components/QuestionPopup";
import { TourBar } from "../components/TourBar";
import { MikkunMessage } from "../components/ui";
import { isStaging } from "../lib/build";
import { logView } from "../lib/report";
import { reloadIfStale } from "../lib/update";
import { SessionProvider } from "./SessionProvider";
import { useSession } from "./sessionContext";

/** Screens that need the invite code (and, with `login`, a logged-in player). */
export function Gate({ login, children }: { login?: boolean; children: ReactNode }) {
  const { status, me } = useSession();
  if (status === "loading") return <MikkunMessage mood="sleep" title="Waking Mikkun up…" />;
  if (status !== "ready") return <Navigate to="/" replace />;
  if (login && !me) return <Navigate to="/join" replace />;
  return <>{children}</>;
}

export function Root() {
  return (
    <SessionProvider>
      {isStaging && <StagingBanner />}
      <ViewLogger />
      <Outlet />
      <TourBar />
      <InstallPrompt />
      {/* Dec 12: the apology rounds and the registration nudges are over, so they are no longer mounted. */}
      <PunishPopup />
      <YuzuSwitch />
      <ComebackPopup />
      <QuestionPopup />
    </SessionProvider>
  );
}

/** Logs screen views for "last seen" (fire-and-forget, throttled). */
function ViewLogger() {
  const { pathname } = useLocation();
  const { me } = useSession();
  useEffect(() => {
    if (me) logView(pathname);
  }, [pathname, me]);
  useEffect(() => {
    reloadIfStale();   // a newer version went live: load it on the next screen change
  }, [pathname]);
  return null;
}

/** A thin strip on every staging screen, so nobody mistakes it for the real game. */
function StagingBanner() {
  useEffect(() => {
    if (!document.title.startsWith("STAGING")) document.title = "STAGING · " + document.title;
  }, []);
  return (
    <div
      aria-label="Staging site"
      className="pointer-events-none fixed inset-x-0 top-0 z-[1000] bg-ink py-0.5 text-center text-[11px] font-extrabold tracking-[0.2em] text-bg"
    >
      STAGING · TEST DATA ONLY
    </div>
  );
}
