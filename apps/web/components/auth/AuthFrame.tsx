import type { ReactNode } from "react";
import { Hero } from "@/components/dashboard/ui";
import { SiteNav } from "@/components/site/SiteNav";

/** Two-panel layout shared by sign-in and email-link pages: green hero on the left, card on the right. */
export function AuthFrame({ hero, children }: { hero: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen pb-12">
      <SiteNav />
      <main className="mx-auto mt-8 max-w-[980px] px-3 sm:px-6">
        <div className="rounded-[32px] bg-frame p-2 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.25)] sm:p-3">
          <div className="grid gap-3 rounded-[28px] bg-well p-3 md:grid-cols-2">
            <Hero className="flex min-h-[320px] flex-col justify-end" shapesClassName="-top-6 -right-10 h-[220px] w-[280px] sm:block">
              {hero}
            </Hero>
            <div className="flex flex-col justify-center p-2 sm:p-4">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}
