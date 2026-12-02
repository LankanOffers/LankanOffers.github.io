"use client";

import Link from "next/link";
import { useApp } from "../AppProvider";

export function NotFoundView() {
  const { t } = useApp();
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <p className="text-5xl font-extrabold text-accent">404</p>
      <h1 className="mt-3 text-2xl font-bold">{t("notFound.title")}</h1>
      <p className="mt-2 text-ink-muted">{t("notFound.body")}</p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-strong"
      >
        {t("notFound.home")}
      </Link>
    </div>
  );
}
