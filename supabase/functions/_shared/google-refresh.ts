// One in-flight exchange per service, account and encrypted credential in this worker.
// Never persist the returned token or share a failed promise with subsequent calls.
export function refreshCoordinator() {
  const active = new Map<string, Promise<string>>();
  return (owner: string, credential: string, exchange: () => Promise<string>) => {
    const key = JSON.stringify([owner, credential]);
    const running = active.get(key);
    if (running) return running;
    const pending = Promise.resolve().then(exchange).finally(() => active.delete(key));
    active.set(key, pending);
    return pending;
  };
}

export class GoogleAccessRevoked extends Error {}
export class GoogleRefreshUnavailable extends Error {}

export async function exchangeRefresh(body: URLSearchParams) {
  if (body.get("grant_type") !== "refresh_token") throw new GoogleRefreshUnavailable();
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", redirect: "error", body, signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new GoogleRefreshUnavailable();
    }
    const retry = response.headers.get("Retry-After");
    if (attempt === 0 && [429, 502, 503, 504].includes(response.status) &&
        (retry === "0" || retry === "1" || (retry === null && response.status !== 429))) {
      await response.body?.cancel().catch(() => {});
      await new Promise(resolve => setTimeout(resolve, retry === null ? 500 : Number(retry) * 1000));
      continue;
    }
    const token = await response.json().catch(() => null);
    if (response.status === 400 && token?.error === "invalid_grant") throw new GoogleAccessRevoked();
    if (!response.ok || typeof token?.access_token !== "string" || !token.access_token.trim()) {
      throw new GoogleRefreshUnavailable();
    }
    return token;
  }
  throw new GoogleRefreshUnavailable();
}
