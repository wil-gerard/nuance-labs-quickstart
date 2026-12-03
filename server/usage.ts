// Returns your organization's credits and limits from Nuance's GET /usage, so the
// page can show what's left. Like token.ts, it's a standard
// (Request) => Promise<Response> handler, and the nk_ API key stays on the server.

import type { TokenEnv } from "./token.ts";

export async function handleUsageRequest(req: Request, env: TokenEnv): Promise<Response> {
  if (req.method !== "GET") {
    return new Response("Method not allowed", { status: 405 });
  }
  if (!env.NUANCE_API_KEY) {
    return new Response("NUANCE_API_KEY is not set", { status: 500 });
  }

  const apiUrl = env.NUANCE_API_URL || "https://api.nuancelabs.ai";

  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl}/usage`, {
      headers: { Authorization: `Bearer ${env.NUANCE_API_KEY}` },
    });
  } catch (err) {
    return new Response(`Could not reach ${apiUrl}: ${String(err)}`, { status: 502 });
  }

  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: { "Content-Type": upstream.headers.get("content-type") ?? "text/plain" },
  });
}
