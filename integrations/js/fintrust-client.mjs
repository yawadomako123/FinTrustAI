// FinTrust AI client for JavaScript (Node 18+, Deno, Bun, edge runtimes). No dependencies.
//
//   import { FinTrust, verifyWebhook } from "./fintrust-client.mjs";
//   const ft = new FinTrust({ apiKey: process.env.FINTRUST_API_KEY, baseUrl: "https://your-fintrust-api" });
//   const r = await ft.score({ reference: "PAY-123", transaction_type: "TRANSFER", amount: 2500, step: 1,
//     old_balance_origin: 2600, new_balance_origin: 100, old_balance_destination: 0, new_balance_destination: 2500,
//     name_origin: "C12345", name_destination: "C67890" });
//   if (r.recommended_action === "hold") { /* pause the payment, wait for transaction.reviewed */ }
//
// Never put the API key in a browser or mobile app: call FinTrust from your server.

export class FinTrustError extends Error {
  constructor(status, message) {
    super(`FinTrust API ${status}: ${message}`);
    this.status = status;
  }
}

export class FinTrust {
  constructor({ apiKey, baseUrl = "http://127.0.0.1:8000", timeoutMs = 10000, maxRetries = 3 }) {
    if (!apiKey) throw new Error("apiKey is required");
    this.apiKey = apiKey;
    this.base = baseUrl.replace(/\/$/, "");
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
  }

  me() { return this.#req("GET", "/v1/me"); }
  score(transaction) { return this.#req("POST", "/v1/score", transaction); }
  scoreBatch(transactions) { return this.#req("POST", "/v1/score/batch", { transactions }); }
  transaction(id) { return this.#req("GET", `/v1/transactions/${encodeURIComponent(id)}`); }
  async alerts(limit = 50) { return (await this.#req("GET", `/v1/alerts?limit=${limit}`)).alerts; }
  reportOutcome(id, outcome, note) {
    return this.#req("POST", `/v1/transactions/${encodeURIComponent(id)}/outcome`, { outcome, note });
  }

  // Retries network errors, 429 and 5xx with backoff.
  async #req(method, path, body) {
    for (let attempt = 0; ; attempt++) {
      let wait = 500 * 2 ** attempt;
      try {
        const res = await fetch(this.base + path, {
          method,
          headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (res.ok) return res.json();
        const retryable = res.status === 429 || res.status >= 500;
        if (!retryable || attempt >= this.maxRetries) {
          const detail = await res.json().then((j) => j.detail).catch(() => res.statusText);
          throw new FinTrustError(res.status, typeof detail === "string" ? detail : JSON.stringify(detail));
        }
        const ra = Number(res.headers.get("Retry-After"));
        if (ra > 0) wait = ra * 1000;
      } catch (e) {
        if (e instanceof FinTrustError) throw e;
        if (attempt >= this.maxRetries) throw new FinTrustError(0, `cannot reach ${this.base}: ${e.message}`);
      }
      await new Promise((r) => setTimeout(r, Math.min(wait, 10000)));
    }
  }
}

// True if a webhook was signed by FinTrust with your secret and is recent. Pass the RAW body string.
export async function verifyWebhook(secret, rawBody, signatureHeader, toleranceSeconds = 300) {
  const parts = Object.fromEntries((signatureHeader || "").split(",").map((p) => p.split("=", 2)));
  const ts = Number(parts.t);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > toleranceSeconds || !parts.v1) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${ts}.${rawBody}`)));
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  if (expected.length !== parts.v1.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ parts.v1.charCodeAt(i);
  return diff === 0;
}
