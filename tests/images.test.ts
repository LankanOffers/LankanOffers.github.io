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
    expect(usableImage("/uploads/about-us.jpg", BASE)).toBeNull();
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

describe("offer pictures named after merchants", () => {
  it("never gives one merchant's named picture to another merchant's offer", () => {
    const html = `
      <div><img src="/offers/thilakma.jpg"></div>
      <p>Thilakma 20% off</p><p>Dress Line 25% off</p><p>Orchid Plaza 15% off</p>
      <div><img src="/offers/ekoh/safari-tissa.jpg"></div><p>Hotel Suisse 25% off</p>
      <div><img src="/offers/orichid.jpg"></div><p>Dress Line 5% off</p>
      <div><img src="/offers/gitano-collection.jpg"></div><p>Gitano 0% instalments</p>
      <div><img src="/uploads/blob_409ec1594e_6554c8ab53.jpg"></div><p>Barnhouse 20% off</p>`;
    const page = pageWithImages(html, BASE);
    const evidences = ["Thilakma 20% off", "Dress Line 25% off", "Orchid Plaza 15% off", "Hotel Suisse 25% off", "Gitano 0% instalments", "Barnhouse 20% off"];
    const names = ["Thilakma – 20% off", "Dress Line – 25% off", "Orchid Plaza – 15% off", "Hotel Suisse – 25% off", "Gitano Collection – 0%", "The Barnhouse – 20% off"];
    const result = imagesForOffers(evidences, page, undefined, names);
    expect(result[0]).toBe("https://www.bank.lk/offers/thilakma.jpg");
    expect(result[1]).toBeNull(); // Dress Line never gets thilakma.jpg
    expect(result[3]).toBeNull(); // safari-tissa.jpg isn't Hotel Suisse's
    expect(result[4]).toBe("https://www.bank.lk/offers/gitano-collection.jpg");
    expect(result[5]).toBe("https://www.bank.lk/uploads/blob_409ec1594e_6554c8ab53.jpg");
  });

  it("accepts a typo in the file name", () => {
    const page = pageWithImages(`<div><img src="/offers/orichid.jpg"><p>Orchid Plaza 25% off</p></div>`, BASE);
    expect(imagesForOffers(["Orchid Plaza 25% off"], page, undefined, ["Orchid Plaza – 25% off"])).toEqual(["https://www.bank.lk/offers/orichid.jpg"]);
  });

  it("keeps a shared picture only for the merchant it is named after", () => {
    const card = (name: string) => `<div><img src="/offers/araliya-green-hill.jpg"><p>${name}</p></div>`;
    const html = card("Araliya Red 35% off") + card("Araliya Green Hill 30% off");
    const page = pageWithImages(html, BASE);
    expect(imagesForOffers(["Araliya Red 35% off", "Araliya Green Hill 30% off"], page, undefined, ["Araliya Red – 35% off", "Araliya Green Hill – 30% off"])).toEqual([
      null,
      "https://www.bank.lk/offers/araliya-green-hill.jpg",
    ]);
  });
});
