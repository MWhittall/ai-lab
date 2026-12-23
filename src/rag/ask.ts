import { search, pool } from "./db.js";

const question = process.argv[2] ?? "Who composed the music?";
const results = await search(question);

console.log(`Question: ${question}\n`);
for (const r of results) {
  console.log(`${r.distance.toFixed(3)}  ${r.source} #${r.chunk_index}`);
  console.log(`   ${r.content.slice(0, 120).replace(/\n/g, " ")}...\n`);
}

await pool.end();
