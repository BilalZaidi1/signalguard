import type { Metadata } from "next";
import { Reveal } from "@/components/motion/Reveal";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteNav } from "@/components/site/SiteNav";
import { CHANGELOG } from "@/lib/changelog";

export const metadata: Metadata = {
  title: "Changelog — SignalGuard",
  description: "What's new in SignalGuard.",
};

export default function ChangelogPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-frame">
      <SiteNav />
      <main className="mx-auto max-w-[900px] px-5 pt-14 pb-24 sm:px-8">
        <Reveal>
          <p className="text-[14px] font-semibold tracking-wide text-forest uppercase">Changelog</p>
          <h1 className="mt-3 text-[38px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[48px]">What&apos;s new</h1>
          <p className="mt-4 text-[18px] text-ink-secondary">Every release of SignalGuard, newest first.</p>
        </Reveal>
        <ol className="mt-14 space-y-14">
          {CHANGELOG.map((release) => (
            <li key={release.version} className="grid gap-4 border-t border-border-hairline pt-8 sm:grid-cols-[160px_1fr]">
              <div>
                <p className="inline-flex rounded-full bg-sage-soft px-3 py-1 text-[13px] font-semibold text-forest">Release {release.version}</p>
                <p className="mt-2 text-[14px] text-ink-tertiary">{release.date}</p>
              </div>
              <div>
                <h2 className="text-[24px] font-semibold tracking-[-0.02em]">{release.title}</h2>
                <ul className="mt-4 list-disc space-y-2 pl-5 text-[16px] leading-relaxed text-ink-secondary">
                  {release.changes.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      </main>
      <SiteFooter />
    </div>
  );
}
