// 1. Import the library
import Anthropic from "@anthropic-ai/sdk";

// 2. Create a client. It reads ANTHROPIC_API_KEY from your .env automatically
const client = new Anthropic();

// 3. Make a request and wait for the answer
const message = await client.messages.create({
  model: "claude-sonnet-5-5", // which model
  max_tokens: 300, // the most it may write back
  system: `The current date and time is ${new Date().toString()}`,
  messages: [
    // the conversation so far
    {
      role: "user",
      content: "What is today's date and the exact time right now?",
    },
  ],
});

// 4. Do something with the response
console.log(JSON.stringify(message, null, 2));
