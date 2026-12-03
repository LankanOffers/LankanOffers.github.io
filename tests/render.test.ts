import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { htmlToText } from "../scripts/refresh/html";
import { createRenderer, type Renderer } from "../scripts/refresh/render";

/**
 * A page that builds its offers with JavaScript: category tabs are buttons, and the
 * "Hotels" tab has a "Load more" button. Skipped when no headless browser is installed.
 */
const PAGE = `<!doctype html><html><body><nav><a href="/">Home</a></nav>
<div class="offer-tabs"><button role="tab" data-c="dining">Dining</button><button role="tab" data-c="hotels">Hotels</button></div>
<div id="list"></div>
<script>
const data = {
  dining: ["Pizza Palace – 20% off with Sampath Credit Cards"],
  hotels: ["Hill Resort – 30% off with Sampath Credit Cards", "Beach Villa – 25% off with Sampath Credit Cards"],
};
let shown = 1;
function show(c) {
  const list = document.getElementById("list");
  list.innerHTML = data[c].slice(0, c === "hotels" ? shown : 9).map((o) => "<div class=card><h3>" + o.split(" – ")[0] + "</h3><p>" + o + "</p></div>").join("");
  if (c === "hotels" && shown < data.hotels.length) list.innerHTML += '<button id=more>Load more</button>';
  const more = document.getElementById("more");
  if (more) more.onclick = () => { shown++; show("hotels"); };
}
document.querySelectorAll("[role=tab]").forEach((b) => (b.onclick = () => show(b.dataset.c)));
setTimeout(() => show("dining"), 50);
</script></body></html>`;

let server: Server;
let base = "";
let renderer: Renderer | null = null;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === "/robots.txt") return void res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  renderer = await createRenderer(() => {}, { allowLocalHttpForTests: true });
}, 30_000);

afterAll(async () => {
  await renderer?.close();
  server?.close();
});

describe("headless renderer", () => {
  it("collects offers from every tab, including ones behind 'Load more'", async (ctx) => {
    if (!renderer) ctx.skip();
    const page = await renderer!.render(`${base}/offers`);
    const text = htmlToText(page.body);
    expect(text).toContain("Pizza Palace – 20% off");
    expect(text).toContain("Hill Resort – 30% off");
    expect(text).toContain("Beach Villa – 25% off");
  }, 60_000);

  it("refuses plain http outside the local test server", async (ctx) => {
    if (!renderer) ctx.skip();
    await expect(renderer!.render("http://example.com/")).rejects.toThrow("non-https");
  });
});
