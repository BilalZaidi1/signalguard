import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteNav } from "@/components/site/SiteNav";
import { PROSE_CLASS } from "@/components/site/prose";
import { HELP_ARTICLES, HELP_UPDATED, findHelpArticle } from "@/lib/help";
import { ContactLine } from "@/components/site/LegalPage";

export function generateStaticParams() {
  return HELP_ARTICLES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const article = findHelpArticle((await params).slug);
  if (!article) return { title: "Help center — SignalGuard" };
  return { title: `${article.title} — SignalGuard Help`, description: article.summary };
}

export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const article = findHelpArticle((await params).slug);
  if (!article) notFound();
  const related = HELP_ARTICLES.filter((a) => a.group === article.group && a.slug !== article.slug);

  return (
    <div className="min-h-screen bg-frame">
      <SiteNav />
      <main className="mx-auto grid max-w-[1100px] gap-12 px-5 pt-12 pb-24 sm:px-8 lg:grid-cols-[1fr_260px]">
        <article className="min-w-0 max-w-[760px]">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[14px] text-ink-tertiary">
            <a href="/help" className="hover:text-forest">Help center</a>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{article.group}</span>
          </nav>
          <h1 className="mt-4 text-[36px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[46px]">{article.title}</h1>
          <p className="mt-4 text-[18px] leading-relaxed text-ink-secondary">{article.summary}</p>
          <div className={`mt-10 ${PROSE_CLASS}`}>{article.body}</div>
          <div className="mt-14 border-t border-border-hairline pt-6 text-[14px] text-ink-tertiary">
            <p>Last updated {HELP_UPDATED}.</p>
            <p className="mt-1">
              Still stuck? To reach us, <ContactLine />.
            </p>
          </div>
        </article>

        <aside className="lg:pt-[92px]">
          <p className="text-[13px] font-semibold tracking-wide text-ink-tertiary uppercase">More in {article.group}</p>
          <ul className="mt-4 space-y-3 text-[15px]">
            {related.map((a) => (
              <li key={a.slug}>
                <a href={`/help/${a.slug}`} className="text-ink-secondary hover:text-forest">{a.title}</a>
              </li>
            ))}
          </ul>
          <a href="/help" className="mt-6 inline-block text-[15px] font-medium text-forest hover:underline">All help articles</a>
        </aside>
      </main>
      <SiteFooter />
    </div>
  );
}
