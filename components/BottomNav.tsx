"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import NavIcon from "./NavIcon";

const TABS = [
  { href: "/", label: "Live", icon: "live" },
  { href: "/fixtures", label: "Fixtures", icon: "fixtures" },
  { href: "/results", label: "Results", icon: "results" },
  { href: "/news", label: "News", icon: "news" },
  { href: "/teams", label: "Teams", icon: "teams" },
] as const;

export default function BottomNav() {
  const path = usePathname();
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-800 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto flex max-w-2xl">
        {TABS.map((t) => (
          <li key={t.href} className="flex-1">
            <Link
              href={t.href}
              aria-current={isActive(t.href) ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium ${
                isActive(t.href) ? "text-emerald-400" : "text-slate-400"
              }`}
            >
              <NavIcon name={t.icon} />
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
