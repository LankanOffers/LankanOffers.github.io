import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { merchants, offers, offerUrls, sourceStatus } from "@/data/load";
import { indexMerchants } from "@/lib/filter";
import { rowsForMerchant } from "@/lib/sources";
import { offersForBank } from "@/lib/offers";
import { BankView } from "@/components/views/BankView";

export const dynamicParams = false;

const merchantsById = indexMerchants(merchants);

export function generateStaticParams() {
  return merchants.filter((m) => m.type === "bank").map((m) => ({ id: m.id }));
}

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const bank = merchantsById.get(id);
  if (!bank) return {};
  return {
    title: `${bank.name} card offers`,
    description: `Card promotions for ${bank.name} credit and debit cards, grouped by merchant.`,
  };
}

export default async function BankPage({ params }: Params) {
  const { id } = await params;
  const bank = merchantsById.get(id);
  if (!bank || bank.type !== "bank") notFound();
  const sources = rowsForMerchant(bank.id, offerUrls, sourceStatus);
  return <BankView bank={bank} offers={offersForBank(offers, bank.id, merchantsById)} sources={sources} />;
}
