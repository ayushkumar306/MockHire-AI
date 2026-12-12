import { OpenAIEmbeddings } from '@langchain/openai';
import { TavilySearch } from '@langchain/tavily';

function hasValidKey(value) {
  return Boolean(value && !value.includes('your-') && value.length > 10);
}

export class HybridRetriever {
  constructor({ pool, embeddings = null, tavily = null, tavilyTimeoutMs = 1500 } = {}) {
    this.pool = pool;
    this.tavilyTimeoutMs = Number(tavilyTimeoutMs || 1500);
    this.embeddings =
      embeddings ||
      (hasValidKey(process.env.OPENAI_API_KEY)
        ? new OpenAIEmbeddings({
            model: process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small',
            openAIApiKey: process.env.OPENAI_API_KEY
          })
        : null);

    this.tavily =
      tavily ||
      (hasValidKey(process.env.TAVILY_API_KEY)
        ? new TavilySearch({
            maxResults: 3,
            tavilyApiKey: process.env.TAVILY_API_KEY
          })
        : null);
  }

  /**
   * Executes PostgreSQL hybrid_rrf_search (pgvector cosine + tsvector RRF)
   * with optional Tavily web fallback when local chunks are insufficient.
   */
  async retrieve({ queryText, topic = null, matchCount = 5, rrfK = 60 }) {
    let vectorLiteral = null;

    if (this.embeddings && queryText) {
      try {
        const vector = await this.embeddings.embedQuery(queryText);
        if (Array.isArray(vector) && vector.length > 0) {
          vectorLiteral = `[${vector.join(',')}]`;
        }
      } catch {
        // Fall back cleanly to lexical-only RRF search
        vectorLiteral = null;
      }
    }

    let rows = [];
    try {
      const result = await this.pool.query(
        `SELECT id, problem_slug, chunk_type, title, difficulty, topic, content, metadata, rrf_score
         FROM hybrid_rrf_search($1, $2::vector, $3, $4, $5)`,
        [queryText || '', vectorLiteral, topic, matchCount, rrfK]
      );
      rows = result.rows;
    } catch {
      // Fallback if pgvector or hybrid_rrf_search is unavailable on managed Postgres
      try {
        const fallbackRes = await this.pool.query(
          `SELECT id, problem_slug, chunk_type, title, difficulty, topic, content, metadata, 0.5::double precision AS rrf_score
           FROM knowledge_chunks
           WHERE ($1::text IS NULL OR topic ILIKE '%' || $1 || '%')
           ORDER BY created_at ASC
           LIMIT $2`,
          [topic, matchCount]
        );
        rows = fallbackRes.rows;
      } catch {
        rows = [];
      }
    }

    let webFallback = [];
    if (rows.length < 2 && this.tavily && queryText) {
      webFallback = await this.fetchTavilyFallback(queryText);
    }

    return {
      chunks: rows,
      webFallback,
      usedVectorSearch: Boolean(vectorLiteral),
      usedWebFallback: webFallback.length > 0
    };
  }

  async fetchTavilyFallback(queryText) {
    let timer;
    try {
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Tavily fallback timeout')), this.tavilyTimeoutMs);
      });
      const response = await Promise.race([
        this.tavily.invoke({ query: `algorithm interview ${queryText}` }),
        timeoutPromise
      ]);

      const rawResults = Array.isArray(response?.results)
        ? response.results
        : Array.isArray(response)
          ? response
          : [];

      return rawResults.slice(0, 3).map((item) => ({
        title: item.title || 'External Reference',
        url: item.url || '',
        content: item.content || item.snippet || ''
      }));
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }
}
