/** Long-form text styles shared by the legal pages, help articles and changelog. */
export const PROSE_CLASS = [
  "space-y-5 text-[16px] leading-relaxed text-ink-secondary",
  "[&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-[22px] [&_h2]:font-semibold [&_h2]:tracking-[-0.01em] [&_h2]:text-ink-primary",
  "[&_strong]:text-ink-primary [&_a]:text-forest [&_a]:underline",
  "[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:mt-1.5",
  "[&_code]:rounded-md [&_code]:bg-well [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[14px] [&_code]:text-ink-primary",
  "[&_pre]:overflow-x-auto [&_pre]:rounded-[16px] [&_pre]:bg-well [&_pre]:p-4 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-[13px]",
  "[&_table]:w-full [&_table]:border-collapse [&_table]:text-[15px]",
  "[&_th]:border-b [&_th]:border-border-strong [&_th]:py-2.5 [&_th]:pr-4 [&_th]:text-left [&_th]:font-semibold [&_th]:text-ink-primary",
  "[&_td]:border-b [&_td]:border-border-hairline [&_td]:py-2.5 [&_td]:pr-4 [&_td]:align-top",
].join(" ");
