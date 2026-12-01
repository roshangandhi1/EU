// Preview only: in-memory stand-in for expo-secure-store (no Keystore in a browser).
const m = new Map([["eu.deviceId", "preview-device"]]);
// ?showpw=0 previews the sign-in screen with "Show password" turned off by an administrator.
if (typeof location !== "undefined" && new URLSearchParams(location.search).get("showpw") === "0") m.set("eu.showPassword", "0");
export const getItemAsync = async (k) => m.get(k) ?? null;
export const setItemAsync = async (k, v) => void m.set(k, v);
export const deleteItemAsync = async (k) => void m.delete(k);
