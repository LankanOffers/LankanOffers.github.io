import { offers } from "@/data/load";
import { OfferExplorer } from "@/components/OfferExplorer";

export default function HomePage() {
  return <OfferExplorer offers={offers} />;
}
