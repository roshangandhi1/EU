import { ServerAddress } from "@eu/sync/server-address";
import Constants from "expo-constants";

/**
 * Addresses of the server the phone syncs with, in the order to try them. All lead to the same
 * server; some networks block one of them. Set per build in app.json → extra.apiBases.
 */
const API_BASES = (Constants.expoConfig?.extra?.apiBases as [string, ...string[]] | undefined) ?? ["https://eu2-roan.vercel.app"];
export const server = new ServerAddress(API_BASES, {
  probe: async (base, signal) => {
    const res = await fetch(`${base}/api/public-settings`, { signal });
    return res.ok && typeof ((await res.json()) as { showPassword?: unknown }).showPassword === "object";
  },
});
export const APP_VERSION: string = Constants.expoConfig?.version ?? "0.0.0";

/** How often the app tries to sync while open. */
export const SYNC_INTERVAL_MS = 5 * 60_000;
/** Wrong PINs allowed before an online sign-in is required (unsynced data is kept). */
export const PIN_MAX_FAILURES = 5;
