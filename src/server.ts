// server.ts: one process that serves the web page and answers questions at POST /api/ask.
// The Anthropic key is only used here (inside src/rag); the browser never receives it.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer as createVite } from "vite";
import { runAgent } from "./rag/agent.js";
import { runRag } from "./rag/ask.js";
import { pool } from "./rag/db.js";

const PORT = Number(process.env.PORT ?? 3000);
const MAX_BODY_BYTES = 10_000;

type Source = { source: string; chunk_index: number; distance: number };
type AskEvent =
  | { type: "search"; query: string }
  | { type: "text"; text: string }
  | { type: "sources"; sources: Source[] }
  | { type: "error"; message: string }
  | { type: "done" };

// Read and check the request. Returns null if it isn't a valid question.
async function readRequest(req: IncomingMessage) {
  // Insisting on JSON stops other websites quietly posting to this server from your browser.
  if (!req.headers["content-type"]?.startsWith("application/json")) return null;

  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > MAX_BODY_BYTES) return null;
    parts.push(part);
  }

  try {
    const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    const mode: unknown = body?.mode;
    if (!question || (mode !== "rag" && mode !== "agent")) return null;
    return { question, mode } as { question: string; mode: "rag" | "agent" };
  } catch {
    return null; // not valid JSON
  }
}

async function handleAsk(req: IncomingMessage, res: ServerResponse) {
  // Each event is one line of JSON (newline-delimited JSON).
  const send = (event: AskEvent) => {
    if (!res.destroyed) res.write(JSON.stringify(event) + "\n");
  };

  // If the browser goes away mid-answer, stop calling Claude so we don't keep paying.
  const abort = new AbortController();
  res.on("close", () => abort.abort());

  try {
    const request = await readRequest(req);
    res.writeHead(request ? 200 : 400, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    });
    if (!request) {
      send({ type: "error", message: "Please enter a question and try again." });
      return;
    }

    const onText = (text: string) => send({ type: "text", text });
    let sources: Source[];

    if (request.mode === "rag") {
      sources = (await runRag(request.question, { onText, signal: abort.signal })).results;
    } else {
      const result = await runAgent(request.question, {
        onText,
        onSearch: (query) => send({ type: "search", query }),
        signal: abort.signal,
      });
      if (result.answer === null) {
        send({
          type: "error",
          message: "The agent ran out of steps before finishing. Try a narrower question.",
        });
        return;
      }
      sources = result.sources;
    }

    // Send only the fields the page needs, not the full passage text.
    send({
      type: "sources",
      sources: sources.map(({ source, chunk_index, distance }) => ({ source, chunk_index, distance })),
    });
    send({ type: "done" });
  } catch (error) {
    if (abort.signal.aborted) return; // the browser left, so there's nobody to tell
    console.error("POST /api/ask failed:", error); // full details stay on the server
    send({ type: "error", message: "Something went wrong while answering. Please try again." });
  } finally {
    res.end();
  }
}

// Without this, losing an idle database connection would crash the server.
pool.on("error", (error) => console.error("Database connection error:", error));

const server = createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/ask") void handleAsk(req, res);
  else vite.middlewares(req, res);
});

// Vite builds and serves the page from web/, inside this same server.
const vite = await createVite({
  root: fileURLToPath(new URL("../web", import.meta.url)),
  configFile: false,
  plugins: [react()],
  server: { middlewareMode: true, hmr: { server } },
});

// "localhost" means only this computer can reach it.
server.listen(PORT, "localhost", () => console.log(`Ready at http://localhost:${PORT}`));
