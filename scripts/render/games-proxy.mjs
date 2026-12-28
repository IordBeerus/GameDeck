/**
 * The second Render service. It gives games their own web address: every request is passed to
 * the main service with a shared key, which tells it to answer from the game server.
 */
import http from "node:http";
import https from "node:https";

const target = new URL(process.env.APP_URL || `https://${process.env.APP_HOST}`);
const key = process.env.GAMES_PROXY_KEY;
if (!key) throw new Error("GAMES_PROXY_KEY is not set");
const client = target.protocol === "https:" ? https : http;

http
  .createServer((req, res) => {
    const upstream = client.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || undefined,
        method: req.method,
        path: req.url,
        // Cookies are never passed on: games must not carry anything to the site.
        headers: { ...req.headers, host: target.host, cookie: "", "x-gamedeck-games": key },
      },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
      res.end("The game server is starting. Reload in a minute.");
    });
    req.pipe(upstream);
  })
  .listen(Number(process.env.PORT || 10000), "0.0.0.0");
