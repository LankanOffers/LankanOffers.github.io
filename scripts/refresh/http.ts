/**
 * Polite HTTP helper for refresh adapters:
 *  - identifies itself with a clear User-Agent,
 *  - checks robots.txt before fetching and refuses disallowed paths,
 *  - waits at least 2 seconds between requests to the same host,
 *  - never sends cookies or credentials, and never tries to get around
 *    logins, paywalls, CAPTCHAs or bot protection (a 401/403/429 is a stop sign),
 *  - times out after 20 seconds and reads at most 3 MB.
 */
const MIN_DELAY_MS = 2_000;
const TIMEOUT_MS = 20_000;
const MAX_BYTES = 3_000_000;
const contact = process.env.REFRESH_CONTACT_URL || "https://github.com";
export const USER_AGENT = `LankaOffersBot/0.2 (+${contact})`;

const lastRequestAt = new Map<string, number>();
const robotsCache = new Map<string, string[]>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function rateLimit(host: string) {
  const last = lastRequestAt.get(host) ?? 0;
  const wait = last + MIN_DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(host, Date.now());
}

/** Minimal robots.txt reader: Disallow rules for "*" and for our bot name. */
export function parseDisallows(robotsTxt: string, agent = "lankaoffersbot"): string[] {
  const disallows: string[] = [];
  let applies = false;
  let sawRuleInGroup = false;
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, "").trim();
    const sep = line.indexOf(":");
    if (sep === -1) continue;
    const field = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();
    if (field === "user-agent") {
      if (sawRuleInGroup) {
        applies = false;
        sawRuleInGroup = false;
      }
      const ua = value.toLowerCase();
      if (ua === "*" || agent.includes(ua) || ua.includes(agent)) applies = true;
    } else if (field === "disallow" || field === "allow") {
      sawRuleInGroup = true;
      if (applies && field === "disallow" && value) disallows.push(value);
    }
  }
  return disallows;
}

async function timedFetch(url: URL | string, accept: string): Promise<Response> {
  return fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: accept, "Accept-Language": "en-LK,en;q=0.9" },
    credentials: "omit",
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

export async function isAllowed(url: URL): Promise<boolean> {
  let rules = robotsCache.get(url.origin);
  if (!rules) {
    await rateLimit(url.host);
    try {
      const res = await timedFetch(new URL("/robots.txt", url.origin), "text/plain");
      // A 401/403 on robots.txt itself means "keep out" (RFC 9309); a 404 means no rules.
      if (res.status === 401 || res.status === 403) rules = ["/"];
      else rules = res.ok ? parseDisallows(await res.text()) : [];
    } catch {
      rules = [];
    }
    robotsCache.set(url.origin, rules);
  }
  return !rules.some((prefix) => url.pathname.startsWith(prefix));
}

export interface FetchedPage {
  /** Final URL after redirects. */
  url: string;
  contentType: string;
  body: string;
}

export async function politeFetch(input: string, accept = "text/html,application/xhtml+xml,application/xml,text/xml;q=0.9,application/json;q=0.8"): Promise<FetchedPage> {
  const url = new URL(input);
  if (url.protocol !== "https:") throw new Error(`Refusing non-https URL: ${input}`);
  if (!(await isAllowed(url))) throw new Error(`robots.txt disallows ${url.pathname} on ${url.host}`);
  await rateLimit(url.host);
  const res = await timedFetch(url, accept);
  if ([401, 403, 429].includes(res.status)) {
    throw new Error(`${url.host} answered ${res.status}. Stopping: do not try to bypass access controls.`);
  }
  if (!res.ok) throw new Error(`${url.href} answered ${res.status}`);
  const finalUrl = new URL(res.url || url.href);
  if (finalUrl.protocol !== "https:") throw new Error(`${url.href} redirected to non-https ${finalUrl.href}`);
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new Error(`${url.href} is too large (${length} bytes)`);
  const body = await res.text();
  return { url: finalUrl.href, contentType: res.headers.get("content-type") ?? "", body: body.slice(0, MAX_BYTES) };
}
