import { useState, type FormEvent } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ask, type Mode, type Source } from "./api";

const MODES: { value: Mode; label: string }[] = [
  { value: "rag", label: "RAG" },
  { value: "agent", label: "Agent" },
];

export function App() {
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<Mode>("rag");
  const [busy, setBusy] = useState(false);

  // The current result
  const [askedMode, setAskedMode] = useState<Mode>("rag");
  const [searches, setSearches] = useState<string[]>([]);
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState("");

  const canAsk = question.trim() !== "" && !busy;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canAsk) return; // Enter can submit a form too, so check here as well as on the button

    setBusy(true);
    setAskedMode(mode);
    setSearches([]);
    setAnswer("");
    setSources([]);
    setError("");

    await ask(question.trim(), mode, (event) => {
      switch (event.type) {
        case "search":
          setSearches((prev) => [...prev, event.query]);
          setAnswer(""); // text before a search was only a "let me look that up", not the answer
          break;
        case "text":
          setAnswer((prev) => prev + event.text);
          break;
        case "sources":
          setSources(event.sources);
          break;
        case "error":
          setError(event.message);
          break;
      }
    });
    setBusy(false);
  }

  // RAG answers cite sources by number, like [1], so that list is numbered. Agent answers cite file names.
  const SourceList = askedMode === "rag" ? "ol" : "ul";

  return (
    <main>
      <h1>Harry Potter film Q&amp;A</h1>

      <form onSubmit={handleSubmit}>
        <fieldset disabled={busy}>
          <legend>Mode</legend>
          {MODES.map(({ value, label }) => (
            <label key={value}>
              <input
                type="radio"
                name="mode"
                checked={mode === value}
                onChange={() => setMode(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="ask">
          <input
            type="text"
            aria-label="Your question"
            placeholder="Who played Cedric Diggory?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            autoFocus
          />
          <button type="submit" disabled={!canAsk}>
            Ask
          </button>
        </div>
      </form>

      {searches.length > 0 && (
        <ul className="searches" aria-label="Searches">
          {searches.map((query, i) => (
            <li key={i}>Searching: {query}</li>
          ))}
        </ul>
      )}

      {busy && (
        <p className="loading" role="status">
          {answer ? "Answering…" : "Working on it…"}
        </p>
      )}
      {answer && (
        <div className="answer">
          <Markdown remarkPlugins={[remarkGfm]}>{answer}</Markdown>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {sources.length > 0 && (
        <section>
          <h2>Sources</h2>
          <SourceList className="sources">
            {sources.map((s) => (
              <li key={`${s.source}#${s.chunk_index}`}>
                {s.source} #{s.chunk_index} <small>distance {s.distance.toFixed(3)}</small>
              </li>
            ))}
          </SourceList>
        </section>
      )}
    </main>
  );
}
