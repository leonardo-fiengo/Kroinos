import { handleSignup, newsletterReply, newsletterErrorReply } from "@/lib/newsletter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    return newsletterReply(await handleSignup(request));
  } catch (error) {
    return newsletterErrorReply(error);
  }
}
