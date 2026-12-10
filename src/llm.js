// Senate — LLM access (OpenAI-compatible chat-completions endpoint).
// No SDK, no lock-in: just an endpoint + key + model. Respects OPENAI_BASE_URL,
// OPENAI_API_KEY, OPENAI_MODEL env vars. Fails soft: callers decide on fallback.

function defaults() {
  const mock = process.argv.includes("--live-mock");
  return {
    baseURL: process.env.OPENAI_BASE_URL || (mock ? "http://127.0.0.1:8791/v1" : "https://api.openai.com/v1"),
    apiKey: process.env.OPENAI_API_KEY || (mock ? "mock-key" : ""),
    model: process.env.OPENAI_MODEL || (mock ? "mock" : "gpt-4o-mini"),
  };
}

const DEFAULTS = defaults();

export function llmAvailable() {
  if (process.argv.includes("--offline")) return false;
  const mock = process.argv.includes("--live-mock");
  const d = defaults();
  return mock || Boolean(d.apiKey);
}

export function cfg() { return defaults(); }

/**
 * Single chat completion. Returns content string. Throws on non-2xx.
 * @param {{system:string, user:string, temperature?:number, maxTokens?:number}} req
 */
export async function chat(req) {
  const c = cfg();
  const res = await fetch(`${c.baseURL.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.apiKey}` },
    body: JSON.stringify({
      model: c.model,
      temperature: req.temperature ?? 0.3,
      max_tokens: req.maxTokens ?? 700,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text().catch(() => "")}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? "";
}
