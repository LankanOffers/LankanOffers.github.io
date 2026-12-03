"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useApp } from "../AppProvider";
import { ExternalIcon } from "../Icons";

const REPO_URL = (process.env.NEXT_PUBLIC_REPO_URL ?? "").replace(/\/+$/, "");
const repoUrlIsSafe = /^https:\/\/[^\s]+$/.test(REPO_URL);

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="mt-2 space-y-3 text-ink-muted">{children}</div>
    </section>
  );
}

function RepoLink({ path, children }: { path: string; children: ReactNode }) {
  const { t } = useApp();
  if (!repoUrlIsSafe) return <p className="text-sm">{t("about.repoMissing")}</p>;
  return (
    <a
      href={`${REPO_URL}${path}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 font-semibold text-on-accent hover:bg-accent-strong"
    >
      {children}
      <ExternalIcon width={16} height={16} />
      <span className="sr-only">{t("offer.opensNewTab")}</span>
    </a>
  );
}

export function AboutView({ hasSampleOffers = false }: { hasSampleOffers?: boolean }) {
  const { t } = useApp();
  return (
    <div className="mx-auto max-w-3xl space-y-5 pt-6 sm:pt-10">
      <h1 className="text-3xl font-extrabold tracking-tight">{t("about.title")}</h1>
      <Block title={t("about.whatTitle")}>
        <p>{t("about.what")}</p>
      </Block>
      <Block title={t("about.disclaimerTitle")}>
        <p>{t("about.disclaimer")}</p>
        {hasSampleOffers && <p className="rounded-xl bg-warning-soft p-3 text-sm font-medium text-warning">{t("about.sample")}</p>}
      </Block>
      <Block title={t("about.autoTitle")}>
        <p>{t("about.auto")}</p>
        <Link href="/sources/" className="inline-flex min-h-11 items-center font-semibold text-accent underline-offset-2 hover:underline">
          {t("nav.sources")}
        </Link>
      </Block>
      <Block title={t("about.reportTitle")}>
        <p>{t("about.report")}</p>
        <RepoLink path="/issues/new?template=report-offer.yml">{t("about.reportAction")}</RepoLink>
      </Block>
      <Block title={t("about.contributeTitle")}>
        <p>{t("about.contribute")}</p>
        <RepoLink path="/issues/new?template=new-offer.yml">{t("about.contributeAction")}</RepoLink>
      </Block>
      <Block title={t("about.privacyTitle")}>
        <p>{t("about.privacy")}</p>
      </Block>
    </div>
  );
}
