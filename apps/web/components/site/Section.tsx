import type { ReactNode } from "react";
import { Reveal } from "@/components/motion/Reveal";

/** Full-width page band with a centred content column. */
export function Section({
  id,
  tone = "canvas",
  className = "",
  children,
}: {
  id?: string;
  tone?: "canvas" | "white" | "forest";
  className?: string;
  children: ReactNode;
}) {
  const bg = tone === "white" ? "bg-frame" : tone === "forest" ? "bg-forest text-white" : "";
  return (
    <section id={id} className={`scroll-mt-20 ${bg} ${className}`}>
      <div className="mx-auto max-w-[1200px] px-5 py-20 sm:px-8 sm:py-28">{children}</div>
    </section>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  intro,
  align = "center",
  dark = false,
}: {
  eyebrow: string;
  title: ReactNode;
  intro?: ReactNode;
  align?: "center" | "left";
  dark?: boolean;
}) {
  return (
    <Reveal className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-xl"}>
      <p className={`text-[14px] font-semibold tracking-wide uppercase ${dark ? "text-sage" : "text-forest"}`}>{eyebrow}</p>
      <h2 className="mt-3 text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] sm:text-[46px]">{title}</h2>
      {intro && <p className={`mt-4 text-[17px] leading-relaxed ${dark ? "text-white/80" : "text-ink-secondary"}`}>{intro}</p>}
    </Reveal>
  );
}
