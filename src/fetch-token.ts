// Asks this app's server (server/token.ts) for a session token. The nk_ API key
// stays there; the page only ever holds the single-use st_ token.

import { ApiError } from "@nuancelabs/js-sdk";
import { log } from "./log.ts";

export interface CallSettings {
  persona_id: string;
  system_prompt: string;
  tools: boolean;
}

export async function fetchToken(settings: CallSettings): Promise<string> {
  const res = await fetch("/api/nuance-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON, such as the dev route's own plain-text errors.
  }
  if (!res.ok) {
    // Same error type the SDK throws, so one handler covers both.
    const detail = (body as { detail?: unknown } | null)?.detail;
    throw new ApiError(res.status, typeof detail === "string" ? detail : text, body);
  }
  const { token, warnings } = body as { token: string; warnings?: string[] };
  // Nuance lists anything to change in how you mint tokens, such as a dropped tool.
  if (warnings?.length) log("error", { type: "token.warnings", warnings });
  return token;
}
