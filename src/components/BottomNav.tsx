"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType, SVGProps } from "react";
import type { MessageKey } from "@/i18n";
import { useApp } from "./AppProvider";
import { isActivePath } from "./Header";
import { BankIcon, HeartIcon, HomeIcon, InfoIcon } from "./Icons";

const ITEMS: { href: string; key: MessageKey; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { href: "/", key: "nav.home", Icon: HomeIcon },
  { href: "/banks/", key: "nav.banks", Icon: BankIcon },
  { href: "/favourites/", key: "nav.favourites", Icon: HeartIcon },
  { href: "/about/", key: "nav.about", Icon: InfoIcon },
];

/** Mobile-only bottom navigation (hidden at ≥ lg where the header shows links). */
export function BottomNav() {
  const { t } = useApp();
  const pathname = usePathname();
  return (
    <nav
      aria-label={t("nav.main")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-4">
        {ITEMS.map(({ href, key, Icon }) => {
          const active = isActivePath(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                  active ? "text-accent" : "text-ink-muted hover:text-ink"
                }`}
              >
                <Icon />
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
