"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Live", icon: "●" },
  { href: "/fixtures", label: "Fixtures", icon: "📅" },
  { href: "/results", label: "Results", icon: "✓" },
  { href: "/news", label: "News", icon: "📰" },
  { href: "/teams", label: "Teams", icon: "★" },
];

export default function BottomNav() {
  const path = usePathname();
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-800 bg-slate-950/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-2xl">
        {TABS.map((t) => (
          <li key={t.href} className="flex-1">
            <Link
              href={t.href}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                isActive(t.href) ? "text-emerald-400" : "text-slate-400"
              }`}
            >
              <span className={`text-lg leading-none ${t.label === "Live" && isActive(t.href) ? "text-red-500" : ""}`}>{t.icon}</span>
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
