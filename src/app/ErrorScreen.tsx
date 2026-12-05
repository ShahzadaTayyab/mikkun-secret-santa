import { Component, useEffect, type ErrorInfo, type ReactNode } from "react";
import { useRouteError } from "react-router";
import { Mikkun } from "../components/mikkun";
import { PillButton, Screen } from "../components/ui";
import { errorText, reportError } from "../lib/report";

// Shown when a screen crashes. Reports the error (fire-and-forget) and offers a reload.
// Stands alone: no session, no router hooks, so it works whatever broke.
function Fallback() {
  return (
    <Screen className="items-center justify-center text-center">
      <Mikkun mood="sorry" size={200} />
      <h1 className="m-0 font-heading text-[28px] font-bold leading-tight">Mikkun is fixing something</h1>
      <p className="m-0 text-[15px] text-muted">Something broke on this screen, and Mikkun already told the organizer. Try again. Everything you saved is safe.</p>
      <div className="mt-2 flex w-full flex-col gap-3">
        <PillButton onClick={() => location.reload()}>Try again</PillButton>
        <PillButton
          bg="#FFFFFF"
          shadow="#FFC0D3"
          onClick={() => {
            location.hash = "#/";
            location.reload();
          }}
        >
          Back to the start
        </PillButton>
      </div>
    </Screen>
  );
}

/** errorElement for the router: crashes inside any screen land here. */
export function RouteError() {
  const err = useRouteError();
  useEffect(() => {
    const t = errorText(err);
    reportError(t.code, t.message, { kind: "route_error", stack: t.stack });
  }, [err]);
  return <Fallback />;
}

/** Last line of defence around the whole app (errors outside the router). */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    const t = errorText(error);
    reportError(t.code, t.message, { kind: "error_boundary", stack: t.stack, component: info.componentStack?.slice(0, 800) });
  }
  render() {
    return this.state.failed ? <Fallback /> : this.props.children;
  }
}
