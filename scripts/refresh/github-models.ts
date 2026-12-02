import { buildUserMessage, parseModelJson, SYSTEM_PROMPT, type Extractor } from "./extract";

/**
 * Free AI extraction through GitHub Models, called from GitHub Actions with the
 * workflow's own GITHUB_TOKEN (the workflow grants `permissions: models: read`).
 * No API key or billing is needed; the free tier is rate-limited per day and per
 * request size, so callers keep a small per-run budget and fall back to the
 * rule-based extractor when a call fails.
 */

export const GITHUB_MODELS_ENDPOINT = "https://models.github.ai/inference/chat/completions";
export const DEFAULT_GITHUB_MODEL = "openai/gpt-4.1-mini";
/** Free-tier requests have a small input limit, so long pages are cut (and the cut is logged). */
export const GITHUB_MODELS_MAX_CHARS = 16_000;

const JSON_INSTRUCTIONS = `

Answer with JSON only, in this shape:
{"offers":[{"title":string,"description":string,"kind":"percent"|"flat"|"emi"|"bogo"|"cashback"|"free_delivery"|"bundle"|"other","discountPercent":number|null,"discountAmountLKR":number|null,"emiMonths":number|null,"minSpendLKR":number|null,"maxDiscountLKR":number|null,"banks":string[],"merchants":string[],"cardTypes":("credit"|"debit")[],"days":("mon"|"tue"|"wed"|"thu"|"fri"|"sat"|"sun")[],"channel":("online"|"in_store"|"app")[],"category":string,"validFrom":"YYYY-MM-DD"|null,"validUntil":"YYYY-MM-DD"|null,"terms":string|null,"evidence":string}]}`;

export class GitHubModelsError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "GitHubModelsError";
  }
}

export function createGitHubModelsExtractor(options: { token: string; model?: string; fetchImpl?: typeof fetch; log?: (line: string) => void }): Extractor {
  const model = options.model || DEFAULT_GITHUB_MODEL;
  const doFetch = options.fetchImpl ?? fetch;
  return async (page) => {
    const pageText = page.text.slice(0, GITHUB_MODELS_MAX_CHARS);
    if (page.text.length > GITHUB_MODELS_MAX_CHARS) {
      options.log?.(`    note: ${page.url} has ${page.text.length} characters of text; GitHub Models read the first ${GITHUB_MODELS_MAX_CHARS}.`);
    }
    const body = JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 3000,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT + JSON_INSTRUCTIONS },
        { role: "user", content: buildUserMessage(page, pageText) },
      ],
    });
    const post = (url: string) =>
      doFetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.token}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body,
        // A redirect followed automatically would turn the POST into a GET; re-POST instead.
        redirect: "manual",
        signal: AbortSignal.timeout(90_000),
      });
    let res = await post(GITHUB_MODELS_ENDPOINT);
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) res = await post(new URL(location, GITHUB_MODELS_ENDPOINT).href);
    const raw = await res.text().catch(() => "");
    if (!res.ok) {
      throw new GitHubModelsError(`GitHub Models answered ${res.status}${raw ? `: ${raw.slice(0, 200)}` : ""}`, res.status);
    }
    let data: { choices?: { message?: { content?: string }; finish_reason?: string }[] };
    try {
      data = JSON.parse(raw) as typeof data;
    } catch {
      const type = res.headers.get("content-type") ?? "unknown type";
      throw new GitHubModelsError(`GitHub Models answered ${res.status} with a non-JSON body (${type}): ${JSON.stringify(raw.slice(0, 80))}`, 502);
    }
    const choice = data.choices?.[0];
    if (!choice?.message?.content) throw new GitHubModelsError("GitHub Models returned no content", 502);
    if (choice.finish_reason === "length") throw new GitHubModelsError("GitHub Models answer was cut off", 502);
    return parseModelJson(choice.message.content);
  };
}
