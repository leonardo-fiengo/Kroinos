import Link from "next/link";
import HeroSection from "@/components/HeroSection";
import HomeLatestStories from "@/components/HomeLatestStories";
import HomeRegionIndex from "@/components/HomeRegionIndex";
import NewsletterCta from "@/components/NewsletterCta";
import { getArticles } from "@/lib/article-store";
import { regions } from "@/lib/data";

export const dynamic = "force-dynamic";

const wineTopics = new Set(["vino", "clima", "nolo", "no/lo"]);

export default async function HomePage() {
  const articles = await getArticles();
  const wineStories = articles.filter((article) =>
    [article.category, ...(article.tags || [])].some((topic) =>
      wineTopics.has(String(topic).trim().toLowerCase())
    )
  );
  const featured = wineStories.find((article) => article.featured) || wineStories[0];
  const recentArticles = wineStories.filter((article) => article.slug !== featured?.slug).slice(0, 4);

  return (
    <main>
      <HeroSection article={featured} articleCount={wineStories.length} />
      {recentArticles.length > 0 && <HomeLatestStories articles={recentArticles} />}
      <HomeRegionIndex regions={regions} articles={wineStories} />
      <section aria-labelledby="archive-heading" className="border-t border-charcoal/15 bg-cream px-4 py-12 text-charcoal">
        <div className="editorial-shell flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 id="archive-heading" className="font-serif text-3xl">Oltre il vino</h2>
            <p className="mt-2 max-w-xl text-sm leading-6">Le storie sul sake, sull’olio e sugli altri temi di Kroinos restano nell’archivio.</p>
          </div>
          <Link href="/articles" className="w-fit border-b border-wine pb-1 text-sm font-semibold">Sfoglia l’archivio completo <span aria-hidden="true">↗</span></Link>
        </div>
      </section>
      <NewsletterCta light />
    </main>
  );
}
