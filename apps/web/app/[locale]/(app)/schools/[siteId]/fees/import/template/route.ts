import { feeTemplateCsv } from "@/lib/fee-import";
import { currentPrincipal } from "@/lib/session";

/** The payments or exemptions import template, in French (semicolons) or English (commas). */
export async function GET(req: Request) {
  if (!(await currentPrincipal())) return new Response("Unauthorized", { status: 401 });
  const q = new URL(req.url).searchParams;
  const lang = q.get("lang") === "en" ? "en" : "fr";
  const kind = q.get("kind") === "exemptions" ? "exemptions" : "payments";
  const name = kind === "payments" ? (lang === "fr" ? "modele-import-paiements.csv" : "payments-import-template.csv") : lang === "fr" ? "modele-import-exonerations.csv" : "exemptions-import-template.csv";
  return new Response(feeTemplateCsv(kind, lang), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
