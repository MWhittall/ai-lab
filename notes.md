# AI training notes: 21–24 December

## Monday: how LLMs work

- **Pre-training:** the model is trained on a huge amount of filtered internet text, broken into tokens, to predict the next token. The result is a **base model**: essentially an "internet document simulator" that continues text but isn't yet an assistant.
- **Post-training stage 1, supervised fine-tuning (SFT):** the base model is trained further on example conversations written by people, so it learns to behave like a helpful assistant. Its answers are in effect an imitation of how those human labellers would reply.
- **Post-training stage 2, reinforcement learning (RL):** the model practises solving problems with checkable answers (like maths) and is rewarded for correct results. This is how it learns to reason step by step, and it's where "thinking" models come from.
- **RLHF (reinforcement learning from human feedback)** is used where answers can't be checked automatically, such as writing a good joke. People rank answers, a separate "reward model" learns their preferences, and the model is trained against it. It helps, but it can be gamed, so it's used carefully.
- **Hallucinations:** models are trained to always produce a plausible next token, so they can confidently make things up. Tools (search, code) and putting facts in the context reduce this.
- **Models need tokens to think:** forcing very short answers hurts reasoning. They're also bad at maths and spelling "in their heads" because they see tokens, not letters, which is why tools help.
- **Admin:** completed the mandatory security training and set up a fresh Mac development environment (Node, Docker, Git, Claude Code).

## Tuesday: talking to a model from code

- **Read:** Anthropic's "Building effective agents": the difference between **workflows** (fixed steps written in code) and **agents** (the model decides the steps), and the common workflow patterns (chaining, routing, parallelisation, orchestrator-workers, evaluator-optimiser).
- **Built:** three TypeScript scripts using the Anthropic SDK: a first API call, streaming with token and cost tracking, and a tool call round trip.
- **Learned:** the model only knows what's in the request. Every call resends the full history, so input tokens (and cost) grow with each call. Output costs five times as much as input.
- **Learned:** `create` suits background jobs where nobody is watching; `stream` suits anything a person is waiting on, because they see the answer start straight away. Total time and cost are the same.
- **Learned:** with tools, the model only _asks_; my code runs the tool and sends the result back. That round trip, in a loop, is an agent.
- **Learned:** the model has no clock or live data. Putting facts in the request, such as today's date in the system prompt, makes it answer correctly. That's context engineering, and RAG is the same idea at scale.
- **Surprised:** Claude uses adaptive thinking, spending thinking tokens only when a question needs reasoning (the second tool call, not the first).

## Wednesday: RAG from scratch

- **Built:** a RAG system over 8 documents: chunking, embeddings with a local model (Ollama), storage and search in Postgres with pgvector (in Docker), and Claude answering with cited sources.
- **Learned:** two models work together: a small local model to embed text for searching, and Claude to read the chunks and write the answer.
- **Learned:** each chunk becomes one embedding that represents its **overall meaning**. Search compares the question's overall meaning with each chunk's, so it's good at matching topics and different wording ("music" finds "score"), but **specific details like names or rare words get diluted** and can be missed.
- **Learned:** distance shows how close in meaning a chunk is, not whether it contains the answer, so it isn't a confidence score.
- **Learned:** Claude only sees the chunks search returns. If the right chunk isn't in the top 5, Claude can't use that information, and with the "only use the sources" rule, it tells the user the sources don't contain the answer, rather than guessing (basilisk, Fantastic Beasts and Peru).
- **Learned:** answers spread across more files than the number of chunks returned (5) get missed, as with the music question.
- **Learned:** the database only knows what was last ingested, so documents must be re-ingested when they change.
- **Tested:** 10 questions: 8 correct, 1 partial, 1 failure, recall@5 of 78%. Every failure was retrieval, never the model.
- **Surprised:** the basilisk question failed with a _good-looking_ distance (0.285), because the search matched "Harry defeats an enemy" stories rather than the one chunk mentioning the basilisk. And editing a document to 999 minutes made Claude report it while flagging it as suspicious.

## Thursday: agents

- **Built:** an agent that uses Wednesday's RAG search as a tool, so Claude can search as many times as it needs before answering.
- **Plain RAG versus agent:** in plain RAG, my code does one search and Claude answers from the results. In an agent, Claude decides what to search for and how many times. The agent found all 8 composers where plain RAG found 4, and fixed the Voldemort question too.
- **The loop:** Claude only asks for searches; my code runs them, adds the request and results to the history, and loops until Claude answers (`stop_reason` isn't `"tool_use"`). A `MAX_TURNS` limit stops it looping forever.
- **The tool description is a prompt:** it tells Claude what the tool does, when to use it, and the strategy ("search more than once"). A vague description leads to the tool not being used when needed, or being used badly.
- **Planning:** the agent chose its own queries (one per film, plus a final broad check). It used its own knowledge to choose what to search for, but stuck to the sources when answering.
- **Cost:** every turn resends the whole growing history, so agents use many more tokens (13,342 against about 1,400 for the music question). Even a one-search question costs more, because it needs two calls. Use plain RAG for simple fact lookups and an agent for questions that need several searches (routing).

## Thursday afternoon: building a UI with Claude Code

- **Built:** a web app for the RAG system and the agent (React + Vite front end, a small Node server with `POST /api/ask`). Claude Code wrote the code from my spec; I reviewed the plan, tested it and checked the result.
- **Spec-driven development:** I wrote `spec.md` first: goal, user flow, behaviour, states, out of scope and "done when" checks. A clear spec meant Claude Code built what I asked for and flagged where my code didn't fit, such as the scripts closing the database pool.
- **Plan before code:** I asked for a plan and reviewed it before any code was written, which is cheaper than reviewing finished code.
- **`spec.md` vs `CLAUDE.md`:** the spec says what to build; `CLAUDE.md` holds standing rules for working on the project (don't read `.env`, reuse `src/rag`, ask before installing packages).
- **Security:** the API key stays on the server; the browser never talks to Claude directly. I also declined Claude Code's Chrome extension, because it would control my signed-in browser, which is far more access than testing a local page needs.
- **Streaming events:** the server sends newline-delimited JSON events (`search`, `text`, `sources`, `error`, `done`), so the page can show agent searches live, then the answer and sources.
- **Caught:** agent answers arrive in one burst, so the page adds a 30ms pause per piece to look like streaming. It's cosmetic; RAG mode streams for real.
- **Lesson:** commit before asking the AI for each change, so every step can be undone.
- **To revisit in January:** how the stream is read in `api.ts` (the buffer and `pop()`, and how `started` picks the error message), and `server.ts`.
