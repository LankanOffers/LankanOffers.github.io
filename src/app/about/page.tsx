import type { Metadata } from "next";
import { offers } from "@/data/load";
import { AboutView } from "@/components/views/AboutView";

export const metadata: Metadata = {
  title: "About",
  description: "What Lanka Offers is, how the data works, and how to report or add an offer.",
};

export default function AboutPage() {
  return <AboutView hasSampleOffers={offers.some((o) => o.isSample)} />;
}
