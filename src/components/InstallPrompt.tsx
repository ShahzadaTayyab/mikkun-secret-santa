import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { useSession } from "../app/sessionContext";
import { isStaging } from "../lib/build";
import { isInAppBrowser } from "../lib/device";
import { install, isIosSafari, isStandalone } from "../lib/install";
import { logView } from "../lib/report";
import { Mikkun } from "./mikkun";

// "Put Mikkun on your home screen" popup. Shows once someone has joined, a few seconds
// after a screen opens, never in the installed app, never on Santa HQ. "Later" hides it
// for 3 days. Android gets a one-tap Add button; iPhone gets the two taps (Apple has no
// install button for websites); LINE / Instagram browsers are told to open Safari/Chrome.

const KEY = (isStaging ? "mk-staging-" : "mk-") + "install-later";
const LATER_MS = 3 * 24 * 3600 * 1000;

function snoozed(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(KEY) ?? 0) < LATER_MS;
  } catch {
    return false;
  }
}
function snooze() {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* storage blocked */
  }
}

export function InstallPrompt() {
  const { me } = useSession();
  const { pathname } = useLocation();
  const [show, setShow] = useState(false);
  const [canPrompt, setCanPrompt] = useState(install.canPrompt());

  useEffect(() => install.onChange(() => setCanPrompt(install.canPrompt())), []);
  // So the organizer can see who has Mikkun on their home screen (Santa HQ).
  useEffect(() => {
    if (me && isStandalone()) logView("app:home-screen");
  }, [me]);

  const quietPage = pathname.startsWith("/admin") || pathname.startsWith("/dev") || pathname === "/join" || pathname === "/draw";
  const kind: "android" | "ios" | "inapp" | null = isStandalone()
    ? null
    : isInAppBrowser()
      ? "inapp"
      : canPrompt
        ? "android"
        : isIosSafari()
          ? "ios"
          : null;

  useEffect(() => {
    // Dec 6: only after the deal, so it never piles up with Mikkun's nudge.
    if (!me || me.step !== "deal_done" || quietPage || !kind || snoozed()) {
      setShow(false);
      return;
    }
    const t = window.setTimeout(() => {
      setShow(true);
      logView("app:install-popup-" + kind);
    }, 2500);
    return () => window.clearTimeout(t);
  }, [me, quietPage, kind]);

  if (!show || !kind) return null;
  const later = () => {
    snooze();
    setShow(false);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[950] flex justify-center px-3 pb-[max(12px,env(safe-area-inset-bottom))]" role="dialog" aria-label="Add Mikkun to your home screen">
      <div className="mk-rise flex w-full max-w-[430px] flex-col gap-2.5 rounded-[24px] border-2 border-mikan bg-white p-4 shadow-[0_8px_0_#FFC79A]">
        <div className="flex items-center gap-3">
          <Mikkun mood="naughty" size={64} />
          <div className="flex flex-col">
            <span className="font-heading text-[19px] font-bold leading-tight">Put Mikkun on your home screen~</span>
            <span className="text-[12px] text-muted">Opens like an app. No hunting for the link on draw night.</span>
          </div>
        </div>

        {kind === "android" && (
          <button
            onClick={async () => {
              if (await install.prompt()) logView("app:installed");
              snooze();
              setShow(false);
            }}
            className="min-h-12 rounded-full border-0 bg-mikan font-heading text-[17px] font-bold text-ink shadow-[0_4px_0_#E8590C]"
          >
            Add to home screen
          </button>
        )}

        {kind === "ios" && (
          <ol className="m-0 flex list-none flex-col gap-1.5 rounded-2xl bg-[#FFF6F9] p-3 text-[14px]">
            <li>
              <span className="font-extrabold text-mikan-shadow">1.</span> Tap the <span className="font-extrabold">Share</span> button{" "}
              <ShareIcon /> (bottom of Safari)
            </li>
            <li>
              <span className="font-extrabold text-mikan-shadow">2.</span> Scroll down, tap <span className="font-extrabold">Add to Home Screen</span>
            </li>
            <li className="text-[12px] text-muted">The app asks for the code and your PIN once more. Daijoubu~</li>
          </ol>
        )}

        {kind === "inapp" && (
          <div className="rounded-2xl bg-[#FFF6F9] p-3 text-[14px]">
            This chat app&rsquo;s browser can&rsquo;t add it. Tap <span className="font-extrabold">⋯</span> (top right) →{" "}
            <span className="font-extrabold">Open in Safari / Chrome</span>, then add it from there.
          </div>
        )}

        <button onClick={later} className="min-h-10 self-center border-0 bg-transparent px-4 text-[14px] font-extrabold text-muted">
          Later
        </button>
      </div>
    </div>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-label="Share icon" className="inline-block align-[-3px]">
      <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="#1E7AF5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="#1E7AF5" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
