import { revalidatePath } from "next/cache";
import { hasAdminSession } from "@/lib/admin-auth";
import { ArticleStoreError, deleteArticle, updateArticle } from "@/lib/article-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return true;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function authorize(request) {
  if (!(await hasAdminSession())) {
    return Response.json({ error: "La sessione è scaduta. Accedi di nuovo." }, { status: 401 });
  }
  if (!sameOrigin(request)) {
    return Response.json({ error: "Origine della richiesta non valida." }, { status: 403 });
  }
  return null;
}

function refreshPublicPages(...slugs) {
  revalidatePath("/");
  revalidatePath("/articles");
  revalidatePath("/canteen");
  revalidatePath("/regions");
  slugs.filter(Boolean).forEach((slug) => revalidatePath(`/article/${slug}`));
  revalidatePath("/sitemap.xml");
  revalidatePath("/feed.xml");
}

function articleResponse(article) {
  return {
    slug: article.slug,
    title: article.title,
    url: `/article/${article.slug}`,
    publishedAt: article.publishedAt,
    date: article.date,
    category: article.category,
    image: article.image,
    imageAlt: article.imageAlt,
    blocks: article.blocks
  };
}

export async function PUT(request, { params }) {
  const unauthorized = await authorize(request);
  if (unauthorized) return unauthorized;

  const maxPayloadSize = 12 * 1024 * 1024;
  if (Number(request.headers.get("content-length") || 0) > maxPayloadSize) {
    return Response.json({ error: "L’articolo e le immagini sono troppo pesanti." }, { status: 413 });
  }

  try {
    const rawPayload = await request.text();
    if (rawPayload.length > maxPayloadSize) {
      return Response.json({ error: "L’articolo e le immagini sono troppo pesanti." }, { status: 413 });
    }

    let payload;
    try {
      payload = JSON.parse(rawPayload);
    } catch {
      return Response.json({ error: "I dati dell’articolo non sono validi." }, { status: 400 });
    }

    const article = await updateArticle((await params).slug, payload);
    refreshPublicPages((await params).slug, article.slug);
    return Response.json({ ok: true, article: articleResponse(article) });
  } catch (error) {
    if (error instanceof ArticleStoreError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Unable to update article", error);
    return Response.json({ error: "Non è stato possibile aggiornare l’articolo." }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  const unauthorized = await authorize(request);
  if (unauthorized) return unauthorized;

  try {
    const article = await deleteArticle((await params).slug);
    refreshPublicPages((await params).slug);
    return Response.json({ ok: true, article: articleResponse(article) });
  } catch (error) {
    if (error instanceof ArticleStoreError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Unable to delete article", error);
    return Response.json({ error: "Non è stato possibile eliminare l’articolo." }, { status: 500 });
  }
}
