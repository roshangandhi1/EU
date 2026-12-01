"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAction } from "@/lib/admin";
import { cleanOverrides, ROLE_PERMISSIONS, setSetting } from "@/lib/app-settings";
import { SHOW_PASSWORD_KEY } from "@/lib/show-password";

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};

/** Saves the role x permission grid. Every action shown on the page is listed in `actions`, so an unticked row saves as "no role". */
export async function savePermissionsAction(fd: FormData) {
  const { me, locale } = await requireAction(str(fd, "locale"), "platform.admin");
  const path = `/${locale}/admin/settings`;
  if (str(fd, "reset") === "1") {
    await setSetting(me.user.id, ROLE_PERMISSIONS, {});
    revalidatePath(path, "layout");
    redirect(`${path}?ok=reset`);
  }
  const shown = str(fd, "actions").split(",").filter(Boolean);
  const input: Record<string, string[]> = {};
  for (const name of shown) input[name] = fd.getAll(`p:${name}`).map(String);
  await setSetting(me.user.id, ROLE_PERMISSIONS, cleanOverrides(input));
  revalidatePath(`/${locale}`, "layout");
  redirect(`${path}?ok=saved`);
}

/** Saves "Show password" on/off for the web and the phone app. */
export async function saveSignInAction(fd: FormData) {
  const { me, locale } = await requireAction(str(fd, "locale"), "platform.admin");
  await setSetting(me.user.id, SHOW_PASSWORD_KEY, { web: fd.get("web") === "on", mobile: fd.get("mobile") === "on" });
  revalidatePath(`/${locale}`, "layout");
  redirect(`/${locale}/admin/settings?ok=signin#sign-in`);
}
