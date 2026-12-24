// agent.ts: an agent that answers questions by searching the documents as many times as it needs.
// It builds on Tuesday's tool round trip, wrapped in a loop, with Wednesday's RAG search as the tool.

import Anthropic from "@anthropic-ai/sdk";
import { search, pool } from "./db.js"; // Wednesday's search function and database connection

type Passage = Awaited<ReturnType<typeof search>>[number];

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from .env

// ---------------------------------------------------------------------------
// 1. Describe the tool to Claude.
//    Claude never sees our code, only this description, so it's effectively a prompt:
//    it says what the tool does, when to use it, and the strategy of searching more than once.
// ---------------------------------------------------------------------------
const tools: Anthropic.Tool[] = [
  {
    name: "search_documents",
    description:
      "Search the Harry Potter film fact files for passages relevant to a query. " +
      "Returns the 5 most relevant passages, each labelled with its source file. " +
      "Each search covers only a small part of the collection, so for questions about " +
      "several films (for example, 'all the composers'), search more than once, " +
      "such as once per film or with different wording.",
    input_schema: {
      type: "object",
      properties: {
        // The only input: what to search for. The example shows Claude what a good, specific query looks like.
        query: {
          type: "string",
          description: "What to search for, e.g. 'composer of Goblet of Fire'",
        },
      },
      required: ["query"],
    },
  },
];

// ---------------------------------------------------------------------------
// 2. Turn the results of Wednesday's search into labelled text for the tool_result.
// ---------------------------------------------------------------------------
function formatResults(results: Passage[]): string {
  return results
    .map((r) => `(${r.source} #${r.chunk_index})\n${r.content}`) // label each passage with its file and chunk
    .join("\n\n");
}

// ---------------------------------------------------------------------------
// 3. The rules and limits.
// ---------------------------------------------------------------------------
// The rules: only use search results, search as often as needed, cite sources, admit when the answer isn't there.
const system =
  "Answer questions about the Harry Potter films using ONLY the results of the search_documents tool. " +
  "Search as many times as you need to answer fully. " +
  "Cite the source file for each fact, e.g. (04-goblet-of-fire.txt). " +
  "If the searches don't contain the answer, say you don't know. Do not use outside knowledge.";

const MAX_TURNS = 8; // safety limit, so the agent can never loop forever (and keep costing money)

export type AgentOptions = {
  onSearch?: (query: string) => void; // called just before each search runs
  onText?: (text: string) => void; // called with each piece of text as it arrives
  signal?: AbortSignal; // lets the caller cancel
};

// ---------------------------------------------------------------------------
// 4. The agent loop: call Claude, run any searches it asks for, send back the results, repeat.
//    answer is null if it hit MAX_TURNS without finishing.
// ---------------------------------------------------------------------------
export async function runAgent(question: string, options: AgentOptions = {}) {
  // The conversation history. It grows each turn, because the model has no memory between calls.
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: question },
  ];

  let searches = 0; // how many searches Claude asked for
  let totalInput = 0; // tokens added up across every call
  let totalOutput = 0;
  let answer: string | null = null;
  const found = new Map<string, Passage>(); // every passage the searches returned, without duplicates

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    // Send the whole conversation so far, plus the tool and the rules.
    // Text is passed on as it arrives, but we wait for the complete message before acting on it,
    // because our code needs the whole tool_use block.
    const stream = client.messages.stream(
      {
        model: "claude-sonnet-5-5",
        max_tokens: 1500,
        system,
        tools,
        messages,
      },
      { signal: options.signal },
    );
    if (options.onText) stream.on("text", options.onText);
    const response = await stream.finalMessage();

    // Track cost across all calls. Each call resends the growing history, so this adds up fast.
    totalInput += response.usage.input_tokens;
    totalOutput += response.usage.output_tokens;

    // Finished: Claude answered instead of asking for a tool, so stop looping.
    if (response.stop_reason !== "tool_use") {
      answer = response.content
        .flatMap((block) => (block.type === "text" ? [block.text] : []))
        .join("\n\n");
      break;
    }

    // Not finished: Claude wants to search.
    // First, keep Claude's request (its tool_use blocks) in the history, exactly as it came back.
    messages.push({ role: "assistant", content: response.content });

    // Run every search Claude asked for in this turn. There may be several at once.
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue; // skip any text blocks
      const { query } = block.input as { query: string };
      searches++;
      options.onSearch?.(query); // report what the agent decided to search for, before searching
      const passages = await search(query); // our code runs the real search
      for (const passage of passages) {
        // Different searches can find the same passage: keep it once, with its best distance.
        const key = `${passage.source}#${passage.chunk_index}`;
        const seen = found.get(key);
        if (!seen || passage.distance < seen.distance) found.set(key, passage);
      }
      results.push({
        type: "tool_result",
        tool_use_id: block.id, // links this result to Claude's request
        content: formatResults(passages),
      });
    }

    // Send all the results back in ONE user message, then go round the loop again.
    messages.push({ role: "user", content: results });
  }

  const sources = [...found.values()].sort((a, b) => a.distance - b.distance);
  return { answer, sources, searches, totalInput, totalOutput };
}

// ---------------------------------------------------------------------------
// 5. Command line only (skipped when the web server imports this file):
//    run one question, report what it cost, and close the database connection so the script can exit.
// ---------------------------------------------------------------------------
if (import.meta.main) {
  const question = process.argv[2] ?? "Who wrote the music for the films?";
  let count = 0;
  const { answer, searches, totalInput, totalOutput } = await runAgent(question, {
    onSearch: (query) => console.log(`Search ${++count}: "${query}"`),
  });
  console.log(`\n${answer ?? `Stopped after ${MAX_TURNS} turns without an answer.`}`);
  console.log(
    `\n--- ${searches} searches, ${totalInput} input / ${totalOutput} output tokens ---`,
  );
  await pool.end();
}
