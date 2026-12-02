import type { Metadata } from "next";
import { offers } from "@/data/load";
import { FavouritesView } from "@/components/views/FavouritesView";

export const metadata: Metadata = {
  title: "Favourites",
  description: "Offers you saved on this device.",
};

export default function FavouritesPage() {
  return <FavouritesView offers={offers} />;
}
