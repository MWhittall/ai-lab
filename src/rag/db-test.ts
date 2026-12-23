import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const result = await pool.query("SELECT 1 AS ok");
console.log(result.rows);
await pool.end();
