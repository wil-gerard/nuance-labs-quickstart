// Mints a single-use Nuance session token. The nk_ API key stays on the server.
//
// This is a standard fetch handler: (Request) => Promise<Response>. Vite calls it
// in dev, and it runs as-is on Cloudflare Workers, Vercel, Deno, Bun, or Hono.

export interface TokenEnv {
  NUANCE_API_KEY?: string;
  NUANCE_API_URL?: string;
}

// The page picks one of these; anything else falls back to the first.
const PERSONA_IDS = ["sam", "sonia", "mira"];

// The page can send its own system prompt; blank uses Nuance's default personality.
// Longer prompts are cut here; Nuance refuses ones over its own limit.
const MAX_SYSTEM_PROMPT_CHARS = 4000;

// Nuance counts policy violations per end user. In production, send your own
// stable, non-identifying user ID (never an email or name).
const END_USER_ID = "local-dev";

export async function handleTokenRequest(req: Request, env: TokenEnv): Promise<Response> {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  if (!env.NUANCE_API_KEY) {
    return new Response("NUANCE_API_KEY is not set", { status: 500 });
  }

  const apiUrl = env.NUANCE_API_URL || "https://api.nuancelabs.ai";

  const body = (await req.json().catch(() => ({}))) as {
    persona_id?: unknown;
    system_prompt?: unknown;
  };
  const personaId =
    typeof body.persona_id === "string" && PERSONA_IDS.includes(body.persona_id)
      ? body.persona_id
      : PERSONA_IDS[0];
  const systemPrompt =
    typeof body.system_prompt === "string"
      ? body.system_prompt.trim().slice(0, MAX_SYSTEM_PROMPT_CHARS)
      : "";

  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl}/session-tokens`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.NUANCE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        end_user_id: END_USER_ID,
        personality: {
          persona_id: personaId,
          ...(systemPrompt && { system_prompt: systemPrompt }),
        },
        interface: "nuance_live",
        // Nothing on the page answers a hand-off, so the persona shouldn't make one.
        interface_setup: { delegation: { type: "none" } },
      }),
    });
  } catch (err) {
    return new Response(`Could not reach ${apiUrl}: ${String(err)}`, { status: 502 });
  }

  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: { "Content-Type": upstream.headers.get("content-type") ?? "text/plain" },
  });
}
