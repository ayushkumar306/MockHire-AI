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

const AUTH_MIGRATION_SQL = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    target_role TEXT NOT NULL DEFAULT 'SDE-1',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS candidate_name TEXT;
CREATE INDEX IF NOT EXISTS idx_sessions_account_id ON interview_sessions (account_id);
`;

/**
 * Ensures PostgreSQL schema, auth tables, pgvector extension, and seed problems exist on startup.
 */
export async function ensureDatabaseSchema(pool) {
  if (!pool) return;

  try {
    const tableCheck = await pool.query(
      `SELECT to_regclass('public.knowledge_chunks') AS kc_table,
              to_regclass('public.interview_sessions') AS sess_table,
              to_regclass('public.users') AS users_table`
    );
    const { kc_table: kcTable, sess_table: sessTable, users_table: usersTable } =
      tableCheck.rows[0] || {};

    if (kcTable && sessTable) {
      if (!usersTable) {
        await pool.query(AUTH_MIGRATION_SQL);
        console.log('[mockhire-api] Applied users table & session profile migration');
      } else {
        await pool.query(
          `ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES users(id) ON DELETE SET NULL;
           ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS candidate_name TEXT;`
        );
      }

      const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM knowledge_chunks`);
      if (countRes.rows[0]?.cnt > 0) {
        return;
      }
    }

    const sqlPath = resolveInitSqlPath();
    if (!sqlPath) {
      await pool.query(AUTH_MIGRATION_SQL);
      console.warn('[mockhire-api] infra/init.sql not found; applied auth migration only');
      return;
    }

    const sql = fs.readFileSync(sqlPath, 'utf8');
    try {
      await pool.query(sql);
      console.log('[mockhire-api] Initialized PostgreSQL schema and seed problems from infra/init.sql');
    } catch (pgvecErr) {
      console.warn('[mockhire-api] Full init.sql failed, applying non-pgvector fallback schema:', pgvecErr.message);
      const strippedSql = sql
        .replace(/CREATE EXTENSION IF NOT EXISTS vector;/gi, '')
        .replace(/,\s*embedding\s+VECTOR\(1536\)/gi, '')
        .replace(/CREATE INDEX IF NOT EXISTS idx_knowledge_embedding_hnsw[\s\S]*?;/gi, '')
        .replace(/CREATE OR REPLACE FUNCTION hybrid_rrf_search[\s\S]*?\$\$;/gi, '');
      await pool.query(strippedSql);
      console.log('[mockhire-api] Initialized fallback PostgreSQL schema without pgvector');
    }
  } catch (err) {
    console.warn('[mockhire-api] DB schema bootstrap notice:', err.message);
  }
}
