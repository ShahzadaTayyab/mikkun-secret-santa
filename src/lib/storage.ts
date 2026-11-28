// Small per-device memory: the invite code and the session token.
// Every access is wrapped: private browsing or in-app browsers can block storage.

const INVITE = "mk-invite";
const TOKEN = "mk-token";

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
