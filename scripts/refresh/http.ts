/**
 * Polite HTTP helper for refresh adapters:
 *  - identifies itself with a clear User-Agent,
 *  - checks robots.txt before fetching and refuses disallowed paths,
 *  - waits at least 2 seconds between requests to the same host,
 *  - never sends cookies or credentials, and never tries to get around
 *    logins, paywalls, CAPTCHAs or bot protection (a 401/403/429 is a stop sign).
 */
const MIN_DELAY_MS = 2_000;
const contact = process.env.REFRESH_CONTACT_URL ?? "https://github.com";
export const USER_AGENT = `LankaOffersBot/0.1 (+${contact})`;

const lastRequestAt = new Map<string, number>();
const robotsCache = new Map<string, string[]>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function rateLimit(host: string) {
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

async function isAllowed(url: URL): Promise<boolean> {
  let rules = robotsCache.get(url.origin);
  if (!rules) {
    await rateLimit(url.host);
    const res = await fetch(new URL("/robots.txt", url.origin), {
      headers: { "User-Agent": USER_AGENT },
      credentials: "omit",
      redirect: "follow",
    });
    rules = res.ok ? parseDisallows(await res.text()) : [];
    robotsCache.set(url.origin, rules);
  }
  return !rules.some((prefix) => url.pathname.startsWith(prefix));
}

export async function politeFetch(input: string, accept = "text/html,application/json"): Promise<string> {
  const url = new URL(input);
  if (url.protocol !== "https:") throw new Error(`Refusing non-https URL: ${input}`);
  if (!(await isAllowed(url))) throw new Error(`robots.txt disallows ${url.pathname} on ${url.host}`);
  await rateLimit(url.host);
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: accept },
    credentials: "omit",
    redirect: "follow",
  });
  if ([401, 403, 429].includes(res.status)) {
    throw new Error(`${url.host} answered ${res.status}. Stopping: do not try to bypass access controls.`);
  }
  if (!res.ok) throw new Error(`${url.href} answered ${res.status}`);
  return res.text();
}
