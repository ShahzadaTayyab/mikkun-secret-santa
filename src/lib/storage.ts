// Small per-device memory: the invite code and the session token.
// Every access is wrapped: private browsing or in-app browsers can block storage.
// Staging shares the origin with production, so it uses its own keys. Otherwise a
// staging visit would overwrite the production invite code and session.
import { isStaging } from "./build";

const PREFIX = isStaging ? "mk-staging-" : "mk-";
const INVITE = PREFIX + "invite";
const TOKEN = PREFIX + "token";

function get(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function set(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* storage blocked: the app still works for this visit */
  }
}

export const storage = {
  invite: () => get(INVITE),
  setInvite: (v: string | null) => set(INVITE, v),
  token: () => get(TOKEN),
  setToken: (v: string | null) => set(TOKEN, v),
};
