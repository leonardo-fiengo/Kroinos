import { requireNewsletterAdmin, newsletterConfig, newsletterStatus, newsletterReply, newsletterErrorReply } from "@/lib/newsletter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    await requireNewsletterAdmin(request);
    return newsletterReply(await newsletterStatus(newsletterConfig()));
  } catch (error) {
    return newsletterErrorReply(error);
  }
}
