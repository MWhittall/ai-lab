import { embed, cosineSimilarity } from "./embed.ts";

const [a, b, c] = await embed([
  "search_query: Who wrote the music for the films?",
  "search_document: John Williams composed the score.",
  "search_document: Scenes were filmed at Alnwick Castle.",
]);

console.log("question vs music:", cosineSimilarity(a, b).toFixed(3));
console.log("question vs castle:", cosineSimilarity(a, c).toFixed(3));
console.log("length of one embedding:", a.length);
