export type Mode = "rag" | "agent";
export type Source = { source: string; chunk_index: number; distance: number };
export type AskEvent =
  | { type: "search"; query: string }
  | { type: "text"; text: string }
  | { type: "sources"; sources: Source[] }
  | { type: "error"; message: string }
  | { type: "done" };

// After a search, the Claude API delivers the answer's text pieces in one burst.
// A short pause after each piece keeps the answer appearing gradually in both modes.
const TEXT_DELAY_MS = 30;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Send a question and call onEvent for each event as it arrives.
// Every request ends with exactly one "done" or "error" event, whatever goes wrong.
export async function ask(question: string, mode: Mode, onEvent: (event: AskEvent) => void) {
  let started = false;
  try {
    const res = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, mode }),
    });
    if (!res.body || !res.headers.get("Content-Type")?.includes("ndjson")) {
      throw new Error(`Unexpected response: ${res.status}`);
    }
    started = true;

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      // A network chunk can hold several lines, or end partway through one, so keep the leftover.
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const event = JSON.parse(line) as AskEvent;
        onEvent(event);
        if (event.type === "done" || event.type === "error") return;
        if (event.type === "text") await sleep(TEXT_DELAY_MS);
      }
    }
    throw new Error("The stream ended early");
  } catch (error) {
    console.error(error);
    onEvent({
      type: "error",
      message: started
        ? "The connection was lost before the answer finished. Please try again."
        : "Couldn't reach the server. Check it's running and try again.",
    });
  }
}
