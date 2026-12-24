const ATTEMPTS = 3;
const TIMEOUT_MS = 30_000;
const MAX_WAIT_MS = 20_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function waitMs(attempt: number, response?: Response): number {
  const retryAfter = Number(response?.headers.get("retry-after"));
  const backoff = 1000 * 2 ** (attempt - 1);
  return Math.min(retryAfter > 0 ? retryAfter * 1000 : backoff, MAX_WAIT_MS);
}

/** fetch with a timeout, retrying network errors, 429 and 5xx. Other statuses go back to the caller. */
export async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      await sleep(waitMs(attempt));
      continue;
    }
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === ATTEMPTS) return response;
    await response.body?.cancel();
    await sleep(waitMs(attempt, response));
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
