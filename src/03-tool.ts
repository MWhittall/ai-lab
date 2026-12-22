import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const MODEL = "claude-sonnet-5-5";

const tools: Anthropic.Tool[] = [
  {
    name: "get_current_time",
    description:
      "Get the current date and time in an IANA time zone, e.g. Europe/London or Asia/Tokyo.",
    input_schema: {
      type: "object",
      properties: {
        timezone: { type: "string", description: "IANA time zone name" },
      },
      required: ["timezone"],
    },
  },
];

function getCurrentTime(timezone: string): string {
  return new Date().toLocaleString("en-GB", { timeZone: timezone });
}

const messages: Anthropic.MessageParam[] = [
  {
    role: "user",
    content: "What time is it in Tokyo, and is it a sensible time to call?",
  },
];

// 1. First call: the model decides whether it needs the tool
const first = await client.messages.create({
  model: MODEL,
  max_tokens: 500,
  tools,
  messages,
});
console.log("stop_reason:", first.stop_reason);
console.log(JSON.stringify(first.content, null, 2));

if (first.stop_reason === "tool_use") {
  // 2. Keep the assistant turn, including its tool_use block
  messages.push({ role: "assistant", content: first.content });

  // 3. Run each requested tool
  const results: Anthropic.ToolResultBlockParam[] = [];
  for (const block of first.content) {
    if (block.type !== "tool_use") continue;
    const { timezone } = block.input as { timezone: string };
    let output: string;
    let isError = false;
    try {
      output = getCurrentTime(timezone);
    } catch {
      output = `Unknown time zone: ${timezone}`;
      isError = true;
    }
    console.log(`ran ${block.name}(${timezone}) -> ${output}`);
    results.push({
      type: "tool_result",
      tool_use_id: block.id,
      content: output,
      is_error: isError,
    });
  }

  // 4. Send the results back as a user message
  messages.push({ role: "user", content: results });

  // 5. Second call: the model answers using the tool output
  const second = await client.messages.create({
    model: MODEL,
    max_tokens: 500,
    tools,
    messages,
  });
  for (const block of second.content) {
    if (block.type === "text") console.log("\nAnswer:", block.text);
  }
}
