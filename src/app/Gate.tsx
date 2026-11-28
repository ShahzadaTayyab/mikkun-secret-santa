import type { ReactNode } from "react";
import { Navigate, Outlet } from "react-router";
import { MikkunMessage } from "../components/ui";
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
      <Outlet />
    </SessionProvider>
  );
}
