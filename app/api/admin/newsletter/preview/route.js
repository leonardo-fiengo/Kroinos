import { requireNewsletterAdmin, readNewsletterJson, newsletterSiteOrigin, parseLetter, renderLetter, newsletterReply, newsletterErrorReply } from "@/lib/newsletter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    await requireNewsletterAdmin(request, true);
    const letter = parseLetter(await readNewsletterJson(request), newsletterSiteOrigin());
    return newsletterReply({ html: renderLetter(letter) });
  } catch (error) {
    return newsletterErrorReply(error);
  }
}
