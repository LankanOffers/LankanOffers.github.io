"use client";

import Link from "next/link";
import { formatColomboDateTime } from "@/lib/format";
import { useApp } from "./AppProvider";

export function Footer() {
  const { t, builtAt } = useApp();
  return (
    <footer className="mx-auto max-w-[90rem] border-t border-line px-4 pb-28 pt-6 text-sm text-ink-muted sm:px-6 lg:pb-10">
      <p>
        <strong className="text-ink">{t("app.name")}</strong>: {t("about.disclaimer")}
      </p>
      <p className="mt-2">{t("footer.updated", { time: formatColomboDateTime(builtAt) })}</p>
      <p className="mt-1 flex flex-wrap gap-x-5">
        <Link href="/sources/" className="inline-flex min-h-11 items-center font-semibold text-accent underline-offset-2 hover:underline">
          {t("nav.sources")}
        </Link>
        <Link href="/about/" className="inline-flex min-h-11 items-center font-semibold text-accent underline-offset-2 hover:underline">
          {t("about.reportTitle")}
        </Link>
      </p>
    </footer>
  );
}
