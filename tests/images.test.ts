import { describe, expect, it } from "vitest";
import { imagesForOffers, pageWithImages, usableImage } from "../scripts/refresh/images";

const BASE = "https://www.bank.lk/cards/offers";

describe("offer pictures", () => {
  it("accepts content pictures and rejects logos, icons, svg, http and tiny images", () => {
    expect(usableImage("/media/offers/keells-25.jpg", BASE)).toBe("https://www.bank.lk/media/offers/keells-25.jpg");
    expect(usableImage("https://cdn.bank.lk/a/logo.png", BASE)).toBeNull();
    expect(usableImage("/icons/arrow-right.png", BASE)).toBeNull();
    expect(usableImage("/img/banner.svg", BASE)).toBeNull();
    expect(usableImage("http://insecure.lk/x.jpg", BASE)).toBeNull();
    expect(usableImage("data:image/png;base64,AAAA", BASE)).toBeNull();
    expect(usableImage("/x.jpg", BASE, 40, 40)).toBeNull();
  });

  it("gives each card on a listing its own picture, including lazy and background pictures", () => {
    const html = `
      <header><img src="/logo.png" alt="Bank"></header>
      <div class="card"><img data-src="/media/keells.jpg" src="/loading.gif"><h3>Keells</h3><p>25% off on groceries</p></div>
      <div class="card"><div style="background-image:url('/media/spar.webp')"></div><h3>Spar</h3><p>15% off at Spar</p></div>
      <div class="card"><h3>Arpico</h3><p>10% off at Arpico</p></div>
      <div class="card"><img srcset="/media/hilton-480.jpg 480w, /media/hilton-1200.jpg 1200w"><h3>Hilton</h3><p>20% off dining</p></div>`;
    const page = pageWithImages(html, BASE);
    expect(imagesForOffers(["25% off on groceries", "15% off at Spar", "10% off at Arpico", "20% off dining"], page)).toEqual([
      "https://www.bank.lk/media/keells.jpg",
      "https://www.bank.lk/media/spar.webp",
      null, // Spar's picture belongs to the card above
      "https://www.bank.lk/media/hilton-1200.jpg",
    ]);
  });

  it("ignores a picture repeated across a listing (an icon)", () => {
    const card = (n: string) => `<div><img src="/media/credit-card.png"><h3>${n}</h3><p>${n} 10% off</p></div>`;
    const page = pageWithImages(card("Shop A") + card("Shop B") + card("Shop C"), BASE);
    expect(imagesForOffers(["Shop A 10% off", "Shop B 10% off"], page)).toEqual([null, null]);
  });

  it("on an offer's own page, uses its picture and not the site's header pictures", () => {
    const frame = ["Home", "Cards", "Offers", "Contact us"];
    const html = `<head><meta property="og:image" content="https://www.bank.lk/media/og-default.jpg"></head>
      <nav><img src="/media/header-promo.jpg"> Home Cards Offers</nav>
      <img src="/media/offer-3839.jpg"><h1>Oceanfront Condos</h1><p>20% off for Sampath cards</p><footer>Contact us</footer>`;
    const page = pageWithImages(html, BASE);
    expect(imagesForOffers(["20% off for Sampath cards"], page, frame)).toEqual(["https://www.bank.lk/media/offer-3839.jpg"]);
    // With no picture near the offer, the page's share picture is used.
    const bare = pageWithImages(`<head><meta property="og:image" content="/media/share.jpg"></head><h1>X</h1><p>20% off</p>`, BASE);
    expect(imagesForOffers(["20% off"], bare, frame)).toEqual(["https://www.bank.lk/media/share.jpg"]);
  });
});
