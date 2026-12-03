import { defineConfig, loadEnv, type Plugin } from "vite";
import { handleTokenRequest, type TokenEnv } from "./server/token.ts";

// Dev-only: serves /api/nuance-token from server/token.ts.
// In production, deploy handleTokenRequest on your own server (see README).
function nuanceTokenRoute(env: TokenEnv): Plugin {
  return {
    name: "nuance-token-route",
    configureServer(server) {
      server.middlewares.use("/api/nuance-token", async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const body = req.method === "POST" ? Buffer.concat(chunks) : undefined;

        const response = await handleTokenRequest(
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
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "NUANCE_");
  return { plugins: [nuanceTokenRoute(env)] };
});
