# Nuance Labs Quickstart

A minimal Vite + TypeScript app that talks to a [Nuance Labs](https://docs.nuancelabs.ai) video persona using `@nuancelabs/js-sdk`.

![The quickstart page: the persona's video on the left; credits, persona, instructions, tool switch and event log on the right](docs/screenshot.png)

## Prerequisites

- Node 22.12 or later (`nvm use` picks up `.nvmrc`)
- A Nuance API key (`nk_...`) from [platform.nuancelabs.ai](https://platform.nuancelabs.ai) → **API keys**

## Run

```sh
cp .env.example .env   # paste your nk_ API key
npm install
npm run dev
```

Open the printed localhost URL, pick a persona, optionally write instructions for it, click **Start**, and allow the camera and microphone. Your camera shows in the corner of the persona's video. The persona greets you first; every lifecycle, `nuance_live` and tool event shows in the log beside the video.

To see a tool call, ask the persona to write something down, such as "Can you note the three things we just discussed?" It calls `show_note`, and the note appears on the video.

## Tool calling

When the **Tool** switch on the page is on, the session token gives the persona one tool, `show_note`, through a `responses` delegation: a backend on Nuance's side decides when to call it, the page runs it, and the result goes back so the persona can carry on.

- **Define** the tool in `server/token.ts` (`SHOW_NOTE_TOOL`), with a JSON Schema for its arguments. Tools are fixed when the token is minted.
- **Run** it in the page: `conversation.onToolCall` in `src/main.ts` receives each call, `showNote` in `src/note.ts` checks the arguments and shows the card, and `conversation.sendToolResult` answers. Every call needs an answer, so unknown tools get an error result.

To add your own tool, add it to `tools` in `server/token.ts` and handle its name in `onToolCall`. See [Delegation and tools](https://docs.nuancelabs.ai/delegation) for the full round trip, failed calls, and results the persona shouldn't reply to.

## How it works

```
browser ──POST /api/nuance-token──▶ server/token.ts ──POST /session-tokens──▶ Nuance API
   ▲                                       │  (uses your nk_ key)
   └──────────── st_ session token ◀───────┘
```

- **`server/token.ts`** exchanges your API key for a single-use `st_` session token. The key never reaches the browser. It also sets the persona, your instructions, and the `show_note` tool the persona can call.
- **`server/usage.ts`** reads today's credits from Nuance's `GET /usage` with the same key, for the meter on the page.
- **`vite.config.ts`** serves those handlers at `/api/nuance-token` and `/api/nuance-usage` while `npm run dev` runs.
- **`src/main.ts`** creates the conversation, attaches the persona's video and audio and your camera self-view, asks the persona to speak first with `response.create`, runs the persona's tool calls, and counts down the call's time left in the status badge. Start here.
- **`src/`** also holds the supporting pieces: `fetch-token.ts` gets a session token from the server, `note.ts` draws the `show_note` card, `credits.ts` runs the credits meter (refreshed every 30 seconds during a call), `errors.ts` turns API errors into plain messages, and `log.ts` writes the event log.

## Customize

| What | Where |
| --- | --- |
| Persona (`sam`, `sonia`, `mira`) | The dropdown on the page; the allowed list is `PERSONA_IDS` in `server/token.ts` |
| System prompt | The **Instructions** box on the page; blank uses Nuance's default personality |
| Tools | The **Tool** switch on the page; definitions in `SHOW_NOTE_TOOL` and `TOOL_DELEGATION` in `server/token.ts`, and `onToolCall` in `src/main.ts` |
| Opening line | `OPENING_INSTRUCTIONS` in `src/main.ts` |

## Deploy

The API routes only exist in the dev server, so `npm run build` produces a frontend with no backend. To deploy, serve the built `dist/` folder and host `handleTokenRequest` at `/api/nuance-token` and `handleUsageRequest` at `/api/nuance-usage`. Both are standard `(Request) => Promise<Response>` handlers, so they run on most platforms unchanged.

**Cloudflare Workers**

```ts
import { handleTokenRequest } from "./server/token";
import { handleUsageRequest } from "./server/usage";

export default {
  fetch(req: Request, env: Record<string, string>) {
    const { pathname } = new URL(req.url);
    if (pathname === "/api/nuance-token") return handleTokenRequest(req, env);
    if (pathname === "/api/nuance-usage") return handleUsageRequest(req, env);
    return new Response("Not found", { status: 404 });
  },
};
```

**Hono (Node, Bun, Deno, Workers)**

```ts
import { Hono } from "hono";
import { handleTokenRequest } from "./server/token";
import { handleUsageRequest } from "./server/usage";

const app = new Hono();
app.post("/api/nuance-token", (c) => handleTokenRequest(c.req.raw, process.env));
app.get("/api/nuance-usage", (c) => handleUsageRequest(c.req.raw, process.env));
export default app;
```

Store `NUANCE_API_KEY` as a secret on your platform, never in client code.

## Security

- **Don't expose the dev server.** The token route has no auth, so anyone who can reach it can start sessions billed to your key. Don't run `vite --host` on a shared network.
- **Protect the routes in production.** Put your own auth in front of `/api/nuance-token` so only signed-in users can mint tokens. `/api/nuance-usage` shows your whole organization's credits, so keep it to your own team, or leave it out of what you ship to users.
- **Set the system prompt on your server in production.** The page sends its instructions to the token route so you can try prompts quickly. In your own app, build the prompt on your server instead, so visitors can't make the persona say anything they like on your key.
- **Send a real `end_user_id`.** Nuance counts policy violations per end user. Replace `"local-dev"` in `server/token.ts` with your own stable, non-identifying user ID (never an email or name). See [Safety and acceptable use](https://docs.nuancelabs.ai/safety).

## Data and privacy

Conversations send your voice and camera video to Nuance. Nuance's [Terms](https://app.nuancelabs.ai/terms) and [Privacy Policy](https://app.nuancelabs.ai/privacy) allow this data to be used for model training unless you opt out. The opt-out is the **Research and training** switch at [app.nuancelabs.ai/settings](https://app.nuancelabs.ai/settings); it applies to future conversations only. To delete your org's conversations, use **Settings → Delete all organization data** on the developer platform. For other data requests, email privacy@nuancelabs.ai.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `NUANCE_API_KEY is not set` | Missing `.env`, or you didn't restart `npm run dev` after creating it |
| `401` from the token route | Wrong or revoked API key |
| `400` from the token route | The system prompt was refused under the [Acceptable Use Policy](https://app.nuancelabs.ai/acceptable-use) |
| Nothing happens after **Start** | Camera or microphone permission was blocked; allow it in the browser's site settings |
| The credits meter turns amber | You're near today's limit. A call that's running isn't cut off at zero: it finishes, and the overrun is charged against today |
| "Out of credits for today" | Your API keys spent today's credits. They renew at 00:00 UTC; the message shows that time in your timezone, and **Overview** on the platform shows what's left |
| "Another call is still running" | Your plan allows one call at a time and an earlier call hasn't closed yet, such as after a page reload mid-call |
| `JoinTimeoutError` | A VPN or privacy extension is blocking the call's media connection |
| `policy_curfew` or `organization_paused` | Repeated policy violations; see [Safety and acceptable use](https://docs.nuancelabs.ai/safety) |

## License

[MIT](LICENSE)
