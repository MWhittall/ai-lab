// 1. Import
import Anthropic from "@anthropic-ai/sdk";

// 2. Client and settings
const client = new Anthropic();
const MODEL = "claude-sonnet-5-5";
const INPUT_PER_MTOK = 2; // fill in from the pricing page ($ per million input tokens)
const OUTPUT_PER_MTOK = 10; // fill in from the pricing page ($ per million output tokens)

// Take the prompt from the command line, or use a default
const prompt =
  process.argv[2] ??
  "Why does streaming matter for user experience, and roughly what one call costs";

// Timers for measuring speed
const started = Date.now();
let firstTokenAt: number | null = null;

// 3. Stream the request: .stream() instead of .create()
const stream = client.messages
  .stream({
    model: MODEL,
    max_tokens: 800,
    messages: [{ role: "user", content: prompt }],
  })
  .on("text", (text) => {
    // Fires many times, once per small chunk of text
    if (firstTokenAt === null) firstTokenAt = Date.now();
    process.stdout.write(text); // write without a new line, so the text flows
  });

// Wait for the end, then get the complete message, including usage
const final = await stream.finalMessage();

// 4. Work out the cost and print the stats
const { input_tokens, output_tokens } = final.usage;
const cost =
  (input_tokens / 1_000_000) * INPUT_PER_MTOK +
  (output_tokens / 1_000_000) * OUTPUT_PER_MTOK;

console.log("\n\n---");
console.log(`tokens: ${input_tokens} in / ${output_tokens} out`);
console.log(`cost: $${cost.toFixed(5)}`);
console.log(`time to first token: ${(firstTokenAt ?? Date.now()) - started}ms`);
console.log(`total time: ${Date.now() - started}ms`);
