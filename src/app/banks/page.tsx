import type { Metadata } from "next";
import { offers } from "@/data/load";
import { BanksDirectory } from "@/components/views/BanksDirectory";

export const metadata: Metadata = {
  title: "Banks & cards",
  description: "Credit and debit card promotions from Sri Lankan banks, grouped by bank.",
};

export default function BanksPage() {
  return <BanksDirectory offers={offers} />;
}
