import { readFile, writeFile } from "node:fs/promises";

/**
 * Remembers a content hash per page so unchanged pages are not sent to the model
 * again (keeps the 3-hourly runs cheap). Only hashes are stored, never timestamps,
 * so the file changes only when a page actually changes.
 */
export interface RefreshState {
  version: 1;
  pages: Record<string, { merchantId: string; hash: string; extractor?: string }>;
}

export function emptyState(): RefreshState {
  return { version: 1, pages: {} };
}

export async function loadState(path: string): Promise<RefreshState> {
  try {
    const value = JSON.parse(await readFile(path, "utf8")) as RefreshState;
    return value && value.version === 1 && value.pages ? value : emptyState();
  } catch {
    return emptyState();
  }
}

export async function saveState(path: string, state: RefreshState): Promise<void> {
  const sorted: RefreshState = { version: 1, pages: Object.fromEntries(Object.entries(state.pages).sort(([a], [b]) => a.localeCompare(b))) };
  await writeFile(path, `${JSON.stringify(sorted, null, 2)}\n`);
}
