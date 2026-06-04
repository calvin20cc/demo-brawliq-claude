import { notFound } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";

// Dev-only route (Story 1.2, AC#5): visual verification of tokens. Not reachable in production.
export const metadata = { title: "Styleguide — BrawlIQ" };

// Literal class strings so Tailwind v4's scanner generates each utility.
const SWATCHES: { group: string; items: { cls: string; label: string }[] }[] = [
  {
    group: "Brand",
    items: [
      { cls: "bg-brand-gold", label: "brand-gold" },
      { cls: "bg-brand-gold-soft", label: "brand-gold-soft" },
      { cls: "bg-brand-gold-deep", label: "brand-gold-deep" },
      { cls: "bg-brand-ink", label: "brand-ink" },
      { cls: "bg-paper", label: "paper" },
    ],
  },
  {
    group: "Surface (theme-aware)",
    items: [
      { cls: "bg-bg", label: "bg" },
      { cls: "bg-surface", label: "surface" },
      { cls: "bg-surface-2", label: "surface-2" },
    ],
  },
  {
    group: "Functional",
    items: [
      { cls: "bg-success", label: "success" },
      { cls: "bg-warning", label: "warning" },
      { cls: "bg-danger", label: "danger" },
      { cls: "bg-info", label: "info" },
    ],
  },
  {
    group: "Prediction (no red/green)",
    items: [
      { cls: "bg-prediction-favored", label: "prediction-favored" },
      { cls: "bg-prediction-other", label: "prediction-other" },
      { cls: "bg-prediction-confidence", label: "prediction-confidence" },
      { cls: "bg-prediction-uncertain", label: "prediction-uncertain" },
    ],
  },
];

const TYPE_SCALE: { cls: string; family: string; label: string }[] = [
  { cls: "text-display", family: "font-display", label: "display 56/72" },
  { cls: "text-h1", family: "font-display", label: "h1 40/56" },
  { cls: "text-h2", family: "font-display", label: "h2 28/36" },
  { cls: "text-h3", family: "font-display", label: "h3 22/28" },
  { cls: "text-body-lg", family: "font-sans", label: "body-lg 18/28" },
  { cls: "text-body", family: "font-sans", label: "body 16/24" },
  { cls: "text-body-sm", family: "font-sans", label: "body-sm 14/20" },
  { cls: "text-stat-hero", family: "font-mono", label: "stat-hero 32/36" },
  { cls: "text-stat", family: "font-mono", label: "stat 14/18" },
  { cls: "text-mono", family: "font-mono", label: "mono 14/20" },
];

export default function StyleguidePage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="bg-bg text-text mx-auto flex w-full max-w-5xl flex-col gap-12 p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-h1">BrawlIQ Styleguide</h1>
        <ThemeToggle />
      </header>

      {SWATCHES.map((section) => (
        <section key={section.group} className="flex flex-col gap-4">
          <h2 className="font-display text-h3">{section.group}</h2>
          <div className="flex flex-wrap gap-4">
            {section.items.map((item) => (
              <div key={item.label} className="flex flex-col gap-2">
                <div className={`border-border h-16 w-32 rounded border ${item.cls}`} />
                <span className="text-text-muted text-body-sm font-mono">{item.label}</span>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-h3">Type scale</h2>
        <div className="flex flex-col gap-3">
          {TYPE_SCALE.map((t) => (
            <div key={t.cls} className="flex items-baseline gap-4">
              <span className={`${t.family} ${t.cls} tabular-nums`}>The quick brown fox 78%</span>
              <span className="text-text-muted text-body-sm font-mono">{t.label}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
