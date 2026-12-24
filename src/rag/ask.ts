import Anthropic from "@anthropic-ai/sdk";
import { search, pool } from "./db.js";

const client = new Anthropic();

export type RagOptions = {
  onText?: (text: string) => void; // called with each piece of text as it arrives
  signal?: AbortSignal; // lets the caller cancel
};

export async function runRag(question: string, options: RagOptions = {}) {
  // 1. Retrieve: find the 5 closest chunks (your Step 4 search)
  const results = await search(question);

  // 2. Number the sources so Claude can cite them
  const sources = results
    .map((r, i) => `[${i + 1}] (${r.source})\n${r.content}`)
    .join("\n\n");

  // 3. Ask Claude: rules in the system prompt, sources and question in the message
  const stream = client.messages.stream(
    {
      model: "claude-sonnet-5-5",
      max_tokens: 800,
      system:
        "Answer the question using ONLY the numbered sources provided. " +
        "Cite sources inline like [1] or [2]. " +
        "If the sources do not contain the answer, say you don't know. Do not use outside knowledge.",
      messages: [
        {
          role: "user",
          content: `Sources:\n\n${sources}\n\nQuestion: ${question}`,
        },
      ],
    },
    { signal: options.signal },
  );
  if (options.onText) stream.on("text", options.onText);

  const final = await stream.finalMessage();
  return { results, usage: final.usage };
}

// Command line only (skipped when the web server imports this file)
if (import.meta.main) {
  const question = process.argv[2] ?? "Who played Cedric Diggory?";
  const { results, usage } = await runRag(question, {
    onText: (text) => process.stdout.write(text),
  });

  // 4. Show which sources were sent, and the cost
  console.log("\n\n--- Sources ---");
  results.forEach((r, i) =>
    console.log(
      `[${i + 1}] ${r.source} #${r.chunk_index} (distance ${r.distance.toFixed(3)})`,
    ),
  );
  console.log(
    `\nTokens: ${usage.input_tokens} in / ${usage.output_tokens} out`,
  );

  await pool.end();
}
