import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Sinhala, Noto_Sans_Tamil } from "next/font/google";
import type { ReactNode } from "react";
import { merchants } from "@/data/load";
import { colomboDate } from "@/lib/dates";
import { withBasePath } from "@/lib/withBasePath";
import { AppProvider } from "@/components/AppProvider";
import { BottomNav } from "@/components/BottomNav";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { InstallPrompt } from "@/components/InstallPrompt";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { StorageNotice } from "@/components/StorageNotice";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
// Only applied (and so only downloaded) when Sinhala or Tamil is the active language.
const sinhala = Noto_Sans_Sinhala({ subsets: ["sinhala"], display: "swap", variable: "--font-sinhala", preload: false });
const tamil = Noto_Sans_Tamil({ subsets: ["tamil"], display: "swap", variable: "--font-tamil", preload: false });

const description =
  "Find and compare current deals, discounts and bank card promotions from Sri Lankan retailers, supermarkets, restaurants, hotels and banks.";

export const metadata: Metadata = {
  title: { default: "Lanka Offers: deals & card promotions in Sri Lanka", template: "%s · Lanka Offers" },
  description,
  applicationName: "Lanka Offers",
  referrer: "strict-origin-when-cross-origin",
  manifest: withBasePath("/manifest.webmanifest"),
  icons: {
    icon: [{ url: withBasePath("/icons/icon.svg"), type: "image/svg+xml" }],
    apple: [{ url: withBasePath("/icons/apple-touch-icon.png"), sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "Lanka Offers", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  openGraph: { type: "website", siteName: "Lanka Offers", title: "Lanka Offers", description, locale: "en_LK" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f766e",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  // Build-time "today" in Asia/Colombo; the client switches to the real date after hydrating.
  const now = new Date();
  const buildToday = colomboDate(now);
  return (
    <html lang="en" className={`${inter.variable} ${sinhala.variable} ${tamil.variable}`} suppressHydrationWarning>
      <head>
        {/* Blocking on purpose: sets the theme class before first paint (no flash). Same-origin, so allowed by the CSP. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src={withBasePath("/theme-init.js")} />
      </head>
      <body className="min-h-dvh font-sans">
        <AppProvider merchants={merchants} buildToday={buildToday} builtAt={now.toISOString()}>
          <Header />
          <StorageNotice />
          <main id="main" tabIndex={-1} className="mx-auto max-w-[90rem] px-4 pb-12 focus:outline-none sm:px-6">
            {children}
          </main>
          <Footer />
          <BottomNav />
          <InstallPrompt />
          <ServiceWorkerRegister />
        </AppProvider>
      </body>
    </html>
  );
}
