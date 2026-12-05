// Which build this is. The staging build lives at /<repo>/staging/ and talks to the
// staging Supabase project. It shares the origin (and so localStorage) with production,
// which is why storage keys get their own prefix there.
export const isStaging = import.meta.env.VITE_STAGING === "true";
export const buildSha = __BUILD_SHA__;
export const buildTime = __BUILD_TIME__;
