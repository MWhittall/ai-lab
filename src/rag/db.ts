import pg from "pg";
import { embed } from "./embed.js";

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Create the table (safe to run every time: "IF NOT EXISTS")
export async function setup() {
  await pool.query("CREATE EXTENSION IF NOT EXISTS vector");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chunks (
      id          serial PRIMARY KEY,
      source      text NOT NULL,
      chunk_index int  NOT NULL,
      content     text NOT NULL,
      embedding   vector(768) NOT NULL
    )
  `);
}

// Save one chunk and its embedding
export async function insertChunk(
  source: string,
  index: number,
  content: string,
  embedding: number[],
) {
  await pool.query(
    "INSERT INTO chunks (source, chunk_index, content, embedding) VALUES ($1, $2, $3, $4::vector)",
    [source, index, content, JSON.stringify(embedding)],
  );
}

export async function search(question: string, limit = 5) {
  const [queryEmbedding] = await embed([`search_query: ${question}`]);
  const result = await pool.query(
    `SELECT source, chunk_index, content, embedding <=> $1::vector AS distance
     FROM chunks
     ORDER BY distance
     LIMIT $2`,
    [JSON.stringify(queryEmbedding), limit],
  );
  return result.rows as {
    source: string;
    chunk_index: number;
    content: string;
    distance: number;
  }[];
}
