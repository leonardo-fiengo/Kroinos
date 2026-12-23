import { permanentRedirect } from "next/navigation";

export default async function LegacyArticleRoute({ params }) {
  permanentRedirect(`/article/${(await params).slug}`);
}
