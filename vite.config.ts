import { defineConfig, loadEnv, type Plugin } from "vite";
import { handleTokenRequest, type TokenEnv } from "./server/token.ts";
import { handleUsageRequest } from "./server/usage.ts";

type Handler = (req: Request, env: TokenEnv) => Promise<Response>;

// Dev-only: serves the handlers in server/ at /api/nuance-token and /api/nuance-usage.
// In production, deploy them on your own server (see README).
function nuanceRoutes(env: TokenEnv, routes: Record<string, Handler>): Plugin {
  return {
    name: "nuance-routes",
    configureServer(server) {
      for (const [path, handler] of Object.entries(routes)) {
        server.middlewares.use(path, async (req, res) => {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const body = req.method === "POST" ? Buffer.concat(chunks) : undefined;

          const response = await handler(
            new Request(`http://localhost${req.originalUrl ?? req.url ?? ""}`, {
              method: req.method,
              headers: { "Content-Type": req.headers["content-type"] ?? "" },
              body,
            }),
            env,
          );
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(await response.text());
        });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "NUANCE_");
  return {
    plugins: [
      nuanceRoutes(env, {
        "/api/nuance-token": handleTokenRequest,
        "/api/nuance-usage": handleUsageRequest,
      }),
    ],
  };
});
