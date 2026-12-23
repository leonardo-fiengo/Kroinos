import { hasAdminSession } from "@/lib/admin-auth";
import { analyticsReport } from "@/lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store, max-age=0" } });
}

export async function GET(request) {
  if (!(await hasAdminSession())) return reply({ error: "La sessione è scaduta. Accedi di nuovo." }, 401);
  const query = new URL(request.url).searchParams;
  if ([...query.keys()].some((key) => key !== "days") || query.getAll("days").length > 1) {
    return reply({ error: "Intervallo non valido." }, 400);
  }
  const value = query.get("days") ?? "30";
  if (!["7", "30", "90"].includes(value)) return reply({ error: "Intervallo non valido." }, 400);
  try {
    return reply(await analyticsReport(Number(value)));
  } catch {
    return reply({ error: "Le statistiche non sono disponibili al momento. Riprova più tardi." }, 503);
  }
}
