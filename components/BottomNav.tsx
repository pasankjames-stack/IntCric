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
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-200 bg-white pb-[max(0.25rem,calc(env(safe-area-inset-bottom)-0.875rem))]">
      <ul className="mx-auto flex max-w-2xl">
        {TABS.map((t) => (
          <li key={t.href} className="flex-1">
            <Link
              href={t.href}
              aria-current={isActive(t.href) ? "page" : undefined}
              className={`flex h-14 flex-col items-center justify-center gap-0.5 pt-1 text-xs font-medium ${
                isActive(t.href) ? "text-black" : "text-neutral-500"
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
