import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { merchants, offers, offerUrls, sourceStatus } from "@/data/load";
import { indexMerchants } from "@/lib/filter";
import { rowsForMerchant } from "@/lib/sources";
import { offersForMerchant } from "@/lib/offers";
import { MerchantView } from "@/components/views/MerchantView";

export const dynamicParams = false;

const merchantsById = indexMerchants(merchants);

export function generateStaticParams() {
  return merchants.filter((m) => m.type !== "bank").map((m) => ({ id: m.id }));
}

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const merchant = merchantsById.get(id);
  if (!merchant) return {};
  return {
    title: `${merchant.name} offers`,
    description: `Current deals and card offers at ${merchant.name}. Always confirm on the official website.`,
  };
}

export default async function MerchantPage({ params }: Params) {
  const { id } = await params;
  const merchant = merchantsById.get(id);
  if (!merchant || merchant.type === "bank") notFound();
  const sources = rowsForMerchant(merchant.id, offerUrls, sourceStatus);
  return <MerchantView merchant={merchant} offers={offersForMerchant(offers, merchant.id, merchantsById)} sources={sources} />;
}
