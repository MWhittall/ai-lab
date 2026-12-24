// agent.ts: an agent that answers questions by searching the documents as many times as it needs.
// It builds on Tuesday's tool round trip, wrapped in a loop, with Wednesday's RAG search as the tool.

import Anthropic from "@anthropic-ai/sdk";
import { search, pool } from "./db.js"; // Wednesday's search function and database connection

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
// 2. The real function our code runs when Claude asks for the tool.
//    It reuses Wednesday's search and turns the results into labelled text for the tool_result.
// ---------------------------------------------------------------------------
async function runSearch(query: string): Promise<string> {
  const results = await search(query);
  return results
    .map((r) => `(${r.source} #${r.chunk_index})\n${r.content}`) // label each passage with its file and chunk
    .join("\n\n");
}

// ---------------------------------------------------------------------------
// 3. Set up the conversation.
// ---------------------------------------------------------------------------
const question = process.argv[2] ?? "Who wrote the music for the films?"; // question from the command line

// The rules: only use search results, search as often as needed, cite sources, admit when the answer isn't there.
const system =
  "Answer questions about the Harry Potter films using ONLY the results of the search_documents tool. " +
  "Search as many times as you need to answer fully. " +
  "Cite the source file for each fact, e.g. (04-goblet-of-fire.txt). " +
  "If the searches don't contain the answer, say you don't know. Do not use outside knowledge.";

// The conversation history. It grows each turn, because the model has no memory between calls.
const messages: Anthropic.MessageParam[] = [
  { role: "user", content: question },
];

const MAX_TURNS = 8; // safety limit, so the agent can never loop forever (and keep costing money)
let searches = 0; // how many searches Claude asked for
let totalInput = 0; // tokens added up across every call
let totalOutput = 0;

// ---------------------------------------------------------------------------
// 4. The agent loop: call Claude, run any searches it asks for, send back the results, repeat.
// ---------------------------------------------------------------------------
for (let turn = 1; turn <= MAX_TURNS; turn++) {
  // Send the whole conversation so far, plus the tool and the rules.
  // create, not stream: our code needs the complete tool_use block before it can act.
  const response = await client.messages.create({
    model: "claude-sonnet-5-5",
    max_tokens: 1500,
    system,
    tools,
    messages,
  });

  // Track cost across all calls. Each call resends the growing history, so this adds up fast.
  totalInput += response.usage.input_tokens;
  totalOutput += response.usage.output_tokens;

  // Finished: Claude answered instead of asking for a tool, so print the answer and stop looping.
  if (response.stop_reason !== "tool_use") {
    for (const block of response.content) {
      if (block.type === "text") console.log(`\n${block.text}`);
    }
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
    console.log(`Search ${searches}: "${query}"`); // show what the agent decided to search for
    results.push({
      type: "tool_result",
      tool_use_id: block.id, // links this result to Claude's request
      content: await runSearch(query), // our code runs the real search
    });
  }

  // Send all the results back in ONE user message, then go round the loop again.
  messages.push({ role: "user", content: results });
}

// ---------------------------------------------------------------------------
// 5. Report what it cost, and close the database connection so the script can exit.
// ---------------------------------------------------------------------------
console.log(
  `\n--- ${searches} searches, ${totalInput} input / ${totalOutput} output tokens ---`,
);
await pool.end();
