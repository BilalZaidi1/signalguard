const TABS = [
  { key: "members", label: "Members", href: "/dashboard/team" },
  { key: "roles", label: "Roles & permissions", href: "/dashboard/team/roles" },
] as const;

export function TeamTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="Team sections" className="mb-4 inline-flex rounded-full bg-well p-1">
      {TABS.map((t) => (
        <a
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`rounded-full px-4 py-1.5 text-[14px] font-medium transition-colors ${
            t.key === active ? "bg-surface text-ink-primary shadow-[0_1px_2px_rgb(0_0_0/0.06)]" : "text-ink-secondary hover:text-ink-primary"
          }`}
        >
          {t.label}
        </a>
      ))}
    </nav>
  );
}
