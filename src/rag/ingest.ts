import { readdir, readFile } from "node:fs/promises";
import { chunkText } from "./chunk.js";
import { embed } from "./embed.js";
import { pool, setup, insertChunk } from "./db.js";

await setup();
await pool.query("DELETE FROM chunks"); // start fresh each run, so nothing is duplicated

const files = (await readdir("docs")).filter((f) => f.endsWith(".txt"));

for (const file of files) {
  const text = await readFile(`docs/${file}`, "utf8");
  const chunks = chunkText(file, text);

  // Embed all this file's chunks in one call
  const embeddings = await embed(
    chunks.map((c) => `search_document: ${c.content}`),
  );

  for (let i = 0; i < chunks.length; i++) {
    await insertChunk(
      chunks[i].source,
      chunks[i].index,
      chunks[i].content,
      embeddings[i],
    );
  }
  console.log(`${file}: stored ${chunks.length} chunks`);
}

await pool.end();
