"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MessageKey } from "@/i18n";
import { useApp } from "./AppProvider";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeToggle } from "./ThemeToggle";

export const NAV_ITEMS: { href: string; key: MessageKey }[] = [
  { href: "/", key: "nav.home" },
  { href: "/merchants/", key: "nav.merchants" },
  { href: "/banks/", key: "nav.banks" },
  { href: "/favourites/", key: "nav.favourites" },
  { href: "/about/", key: "nav.about" },
];

export function isActivePath(pathname: string, href: string): boolean {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return href === "/" ? path === "/" : path.startsWith(href);
}

export function Header() {
  const { t, favourites } = useApp();
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-xl focus:bg-accent focus:px-4 focus:py-2 focus:text-on-accent"
      >
        {t("app.skipToContent")}
      </a>
      <div className="mx-auto flex h-14 max-w-[90rem] items-center gap-2 px-4 sm:px-6">
        <Link href="/" className="mr-auto flex min-h-11 items-center gap-2 font-extrabold tracking-tight">
          <span aria-hidden="true" className="inline-flex size-8 items-center justify-center rounded-lg bg-accent text-sm text-on-accent">
            LO
          </span>
          <span className="text-lg">{t("app.name")}</span>
        </Link>
        <nav aria-label={t("nav.main")} className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold ${
                      active ? "bg-accent-soft text-accent-strong" : "text-ink-muted hover:bg-subtle hover:text-ink"
                    }`}
                  >
                    {t(item.key)}
                    {item.key === "nav.favourites" && favourites.length > 0 && (
                      <span className="ml-1.5 rounded-full bg-accent px-1.5 text-xs text-on-accent">{favourites.length}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
    </header>
  );
}
