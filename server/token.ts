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

// One tool the persona can call. The page runs it in src/main.ts.
const SHOW_NOTE_TOOL = {
  type: "function",
  name: "show_note",
  description:
    "Shows a short note card beside the avatar on the user's screen. Use it when the user asks you to write something down, or to show a key point, a number or a short list they should keep.",
  parameters: {
    type: "object",
    properties: {
      title: { type: "string", description: "A few words; none when unsaid." },
      text: { type: "string", description: "The note itself, up to 280 characters." },
    },
    required: ["text"],
    additionalProperties: false,
  },
};

// Tools run through a "responses" delegation: a backend on Nuance's side decides
// when to call them, and the page answers each call.
const TOOL_DELEGATION = {
  type: "responses",
  responses: {
    model: "default",
    instructions:
      "Use show_note to show the note the user asked for, then say in one short sentence that it is on their screen.",
    tools: [SHOW_NOTE_TOOL],
  },
};

// With tools off, nothing on the page answers a hand-off, so the persona shouldn't make one.
const NO_DELEGATION = { type: "none" };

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
    tools?: unknown;
  };
  const personaId =
    typeof body.persona_id === "string" && PERSONA_IDS.includes(body.persona_id)
      ? body.persona_id
      : PERSONA_IDS[0];
  const systemPrompt =
    typeof body.system_prompt === "string"
      ? body.system_prompt.trim().slice(0, MAX_SYSTEM_PROMPT_CHARS)
      : "";
  const delegation = body.tools === false ? NO_DELEGATION : TOOL_DELEGATION;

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
        interface_setup: { delegation },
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
