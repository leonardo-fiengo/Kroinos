import { requireNewsletterAdmin, readNewsletterJson, requireNewsletterConfig, sendNewsletterCampaign, newsletterReply, newsletterErrorReply } from "@/lib/newsletter";
import { parseSendConfirmation, positiveId, invalid } from "@/lib/newsletter-core.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request, { params }) {
  try {
    await requireNewsletterAdmin(request, true);
    const confirmation = parseSendConfirmation(await readNewsletterJson(request, 2048));
    const { id: rawId } = await params;
    const id = positiveId(rawId);
    if (!id) throw invalid("Bozza non valida.");
    return newsletterReply(await sendNewsletterCampaign(requireNewsletterConfig(), id, confirmation));
  } catch (error) {
    return newsletterErrorReply(error);
  }
}
