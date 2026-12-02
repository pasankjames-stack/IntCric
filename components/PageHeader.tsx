import DemoBadge from "./DemoBadge";

export default function PageHeader({ title, subtitle, demo }: { title: string; subtitle?: React.ReactNode; demo?: boolean }) {
  return (
    <header className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-neutral-600">{subtitle}</p>}
      </div>
      {demo && <DemoBadge />}
    </header>
  );
}
