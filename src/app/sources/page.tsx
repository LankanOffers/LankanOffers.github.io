import type { Metadata } from "next";
import { offers, offerUrls, sourceStatus } from "@/data/load";
import { SourcesView } from "@/components/views/SourcesView";

export const metadata: Metadata = {
  title: "Offer sources",
  description: "The web pages Lanka Offers reads every 3 hours for offers, and how each one is doing.",
};

export default function SourcesPage() {
  return <SourcesView offerUrls={offerUrls} status={sourceStatus} offers={offers} />;
}
