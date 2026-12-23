import pg from "pg";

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
