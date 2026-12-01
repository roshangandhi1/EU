import { phoneSettings } from "@/lib/app-settings";
import { authenticate, json } from "@/lib/http";
import { permissions } from "@/lib/registry";

/**
 * Who is signed in. Phones also read `permissions` (the roles that currently hold each configurable
 * action, as set on Admin > Settings) and `settings` (phone-visible settings) after each sync.
 */
export async function GET(req: Request) {
  const auth = await authenticate(req, { allowPasswordChange: true });
  if (!auth.ok) return auth.res;
  const p = auth.principal;
  return json({
    id: p.user.id, name: p.name, email: p.email, locale: p.locale, assignments: p.user.assignments, mustChangePassword: p.mustChangePassword,
    permissions: permissions.effective(), settings: await phoneSettings(),
  });
}
