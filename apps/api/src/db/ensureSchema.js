import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveInitSqlPath() {
  const candidates = [
    path.resolve(__dirname, '../../../../infra/init.sql'),
    path.resolve(process.cwd(), 'infra/init.sql'),
    path.resolve(process.cwd(), '../../infra/init.sql')
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

/**
 * Ensures PostgreSQL schema, pgvector extension, and seed problems exist on fresh Render DBs.
 */
export async function ensureDatabaseSchema(pool) {
  if (!pool) return;

  try {
    const tableCheck = await pool.query(
      `SELECT to_regclass('public.knowledge_chunks') AS kc_table,
              to_regclass('public.interview_sessions') AS sess_table`
    );
    const { kc_table: kcTable, sess_table: sessTable } = tableCheck.rows[0] || {};

    if (kcTable && sessTable) {
      const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM knowledge_chunks`);
      if (countRes.rows[0]?.cnt > 0) {
        return;
      }
    }

    const sqlPath = resolveInitSqlPath();
    if (!sqlPath) {
      console.warn('[mockhire-api] infra/init.sql not found; skipping automatic DB bootstrap');
      return;
    }

    const sql = fs.readFileSync(sqlPath, 'utf8');
    await pool.query(sql);
    console.log('[mockhire-api] Initialized PostgreSQL schema and seed problems from infra/init.sql');
  } catch (err) {
    console.warn('[mockhire-api] DB schema bootstrap notice:', err.message);
  }
}
