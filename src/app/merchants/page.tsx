import type { Metadata } from "next";
import { offers } from "@/data/load";
import { MerchantsDirectory } from "@/components/views/MerchantsDirectory";

export const metadata: Metadata = {
  title: "Merchants",
  description: "Sri Lankan retailers, supermarkets, restaurants and hotels with their current offers.",
};

export default function MerchantsPage() {
  return <MerchantsDirectory offers={offers} />;
}
