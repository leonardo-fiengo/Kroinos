import { requireNewsletterAdmin, readNewsletterJson, requireNewsletterConfig, parseLetter, createNewsletterCampaign, newsletterReply, newsletterErrorReply } from "@/lib/newsletter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    await requireNewsletterAdmin(request, true);
    const payload = await readNewsletterJson(request);
    const config = requireNewsletterConfig();
    const letter = parseLetter(payload, config.origin);
    return newsletterReply(await createNewsletterCampaign(config, letter), 201);
  } catch (error) {
    return newsletterErrorReply(error);
  }
}
