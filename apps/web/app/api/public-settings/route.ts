import { showPasswordSetting } from "@/lib/show-password";

export const dynamic = "force-dynamic";

/** The few settings a sign-in screen needs before anyone is signed in. Nothing else is exposed here. */
export async function GET() {
  const showPassword = await showPasswordSetting().catch(() => ({ web: true, mobile: true }));
  return Response.json({ showPassword }, { headers: { "cache-control": "no-store" } });
}
