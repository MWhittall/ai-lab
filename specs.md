# Spec: Harry Potter Q&A web app

## Goal

A simple web page where I can ask questions about the Harry Potter films and get
answers from my RAG system, with the sources shown.

## User flow

1. I choose a mode, RAG or Agent (RAG is the default).
2. I type a question into a text box and press Ask (or Enter).
3. I see that it's working: a loading indicator, and in Agent mode, each search as it happens
   (e.g. "Searching: composer of Goblet of Fire").
4. The answer appears word by word as it arrives, followed by a list of the sources used.
5. If the sources don't contain the answer, it says it doesn't know.

## Backend

- A small server (Node + TypeScript) with one endpoint: POST /api/ask
- Request: { question: string, mode: "rag" | "agent" }
- It reuses my existing code in src/rag (search, and the agent loop). Don't rewrite it;
  small changes to let it report progress are fine.
- The response is a stream of events (Server-Sent Events or newline-delimited JSON):
  - { type: "search", query } (agent mode, each search as it happens)
  - { type: "text", text } (answer text, as it arrives)
  - { type: "sources", sources } (file name, chunk number, distance)
  - { type: "error", message } (short, user-friendly)
  - { type: "done" }
- The Anthropic API key stays on the server only. It must never be sent to the browser.
- Log full error details on the server, not in the response.

## Frontend

- React + TypeScript (Vite), a single page
- A text box, a RAG/Agent toggle, and an Ask button
- An answer area that fills in as the text streams
- A sources list under the answer
- In Agent mode, a small list showing each search as it happens

## States the UI must handle

- Empty question: the Ask button is disabled and no request is sent
- Loading: a loading indicator, and the Ask button is disabled
- Streaming: the answer appears word by word; the button stays disabled until done
- Error: a short, friendly message in the answer area (e.g. "Couldn't reach the server")

## Out of scope

- No login, no saved history, no styling beyond simple and tidy
- No requests when the question is empty
- No third-party logos or copyrighted images

## Done when

- [ ] I can ask "Who played Cedric Diggory?" and see the answer stream in with sources
- [ ] I can switch between RAG and Agent mode
- [ ] In Agent mode, "Who wrote the music for the films?" shows each search, then a full answer
- [ ] "Who directed Fantastic Beasts?" says it doesn't know
- [ ] An empty question can't be submitted
- [ ] If the server is stopped, the page shows a friendly error
- [ ] The API key doesn't appear anywhere in the browser (check DevTools)
- [ ] One command starts both the server and the front end
- [ ] My existing scripts (ingest.ts, ask.ts, agent.ts) still work
