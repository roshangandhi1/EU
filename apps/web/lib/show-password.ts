/**
 * "Show password" on the sign-in screens: on/off per app (web, phone), on by default. Set by a
 * system administrator in Administration > Settings; the phone reads it before sign-in through
 * GET /api/public-settings and keeps the last answer for offline use.
 */
export const SHOW_PASSWORD_KEY = "auth.show_password";
export interface ShowPassword { web: boolean; mobile: boolean }
export const SHOW_PASSWORD_DEFAULT: ShowPassword = { web: true, mobile: true };

/** Any stored value, made whole: a missing or malformed part counts as on. */
export function normaliseShowPassword(v: unknown): ShowPassword {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof ShowPassword, unknown>>;
  return { web: o.web !== false, mobile: o.mobile !== false };
}

export async function showPasswordSetting(): Promise<ShowPassword> {
  const { getSetting } = await import("./app-settings");
  return normaliseShowPassword(await getSetting<unknown>(SHOW_PASSWORD_KEY, SHOW_PASSWORD_DEFAULT));
}
