-- MockHire AI Database Schema & Seed Data
-- PostgreSQL 16 + pgvector

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users & Candidate Profiles
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    target_role TEXT NOT NULL DEFAULT 'SDE-1',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

-- 2. Interview Sessions
CREATE TABLE IF NOT EXISTS interview_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id TEXT NOT NULL,
    account_id UUID REFERENCES users(id) ON DELETE SET NULL,
    candidate_name TEXT,
    topic TEXT NOT NULL,
    difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
    language TEXT NOT NULL CHECK (language IN ('python', 'cpp', 'java')),
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'AWAITING_REVIEW', 'COMPLETED')),
    current_turn INT NOT NULL DEFAULT 1,
    max_turns INT NOT NULL DEFAULT 3,
    problem_slug TEXT,
    problem_data JSONB DEFAULT '{}'::jsonb,
    scorecard JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS candidate_name TEXT;

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON interview_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_account_id ON interview_sessions (account_id);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON interview_sessions (status);

-- 2. Code Submissions
CREATE TABLE IF NOT EXISTS submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    language TEXT NOT NULL CHECK (language IN ('python', 'cpp', 'java')),
    source_code TEXT NOT NULL,
    execution_metrics JSONB DEFAULT '{}'::jsonb,
    passed_count INT NOT NULL DEFAULT 0,
    total_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submissions_session_id ON submissions (session_id, created_at DESC);

-- 3. Knowledge Chunks for Hybrid RAG (pgvector + tsvector)
CREATE TABLE IF NOT EXISTS knowledge_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    problem_slug TEXT NOT NULL,
    chunk_type TEXT NOT NULL CHECK (chunk_type IN ('PROBLEM_SPEC', 'RUBRIC', 'OPTIMAL_APPROACH', 'FOLLOW_UP')),
    title TEXT NOT NULL,
    difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
    topic TEXT NOT NULL,
    content TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding VECTOR(1536),
    search_tsv TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('english', coalesce(title, '') || ' ' || coalesce(topic, '') || ' ' || coalesce(content, ''))
    ) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_embedding_hnsw
    ON knowledge_chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_knowledge_search_tsv
    ON knowledge_chunks USING gin (search_tsv);

CREATE INDEX IF NOT EXISTS idx_knowledge_slug_type
    ON knowledge_chunks (problem_slug, chunk_type);

-- 4. Hybrid Search with Reciprocal Rank Fusion (RRF)
CREATE OR REPLACE FUNCTION hybrid_rrf_search(
    query_text TEXT,
    query_embedding VECTOR(1536) DEFAULT NULL,
    filter_topic TEXT DEFAULT NULL,
    match_count INT DEFAULT 5,
    rrf_k INT DEFAULT 60
)
RETURNS TABLE (
    id UUID,
    problem_slug TEXT,
    chunk_type TEXT,
    title TEXT,
    difficulty TEXT,
    topic TEXT,
    content TEXT,
    metadata JSONB,
    rrf_score DOUBLE PRECISION
)
LANGUAGE SQL
STABLE
AS $$
WITH vector_ranked AS (
    SELECT
        kc.id,
        ROW_NUMBER() OVER (ORDER BY kc.embedding <=> query_embedding ASC) AS rank_ix
    FROM knowledge_chunks kc
    WHERE query_embedding IS NOT NULL
      AND kc.embedding IS NOT NULL
      AND (filter_topic IS NULL OR kc.topic ILIKE '%' || filter_topic || '%')
    ORDER BY kc.embedding <=> query_embedding ASC
    LIMIT match_count * 4
),
lexical_ranked AS (
    SELECT
        kc.id,
        ROW_NUMBER() OVER (
            ORDER BY ts_rank_cd(kc.search_tsv, websearch_to_tsquery('english', query_text)) DESC
        ) AS rank_ix
    FROM knowledge_chunks kc
    WHERE query_text IS NOT NULL
      AND length(trim(query_text)) > 0
      AND kc.search_tsv @@ websearch_to_tsquery('english', query_text)
      AND (filter_topic IS NULL OR kc.topic ILIKE '%' || filter_topic || '%')
    ORDER BY ts_rank_cd(kc.search_tsv, websearch_to_tsquery('english', query_text)) DESC
    LIMIT match_count * 4
),
fused AS (
    SELECT
        COALESCE(v.id, l.id) AS chunk_id,
        COALESCE(1.0 / (rrf_k + v.rank_ix), 0.0) + COALESCE(1.0 / (rrf_k + l.rank_ix), 0.0) AS score
    FROM vector_ranked v
    FULL OUTER JOIN lexical_ranked l ON v.id = l.id
)
SELECT
    kc.id,
    kc.problem_slug,
    kc.chunk_type,
    kc.title,
    kc.difficulty,
    kc.topic,
    kc.content,
    kc.metadata,
    fused.score AS rrf_score
FROM fused
JOIN knowledge_chunks kc ON kc.id = fused.chunk_id
ORDER BY fused.score DESC
LIMIT match_count;
$$;

-- 5. Seed Problems & Rubrics (Idempotent)
INSERT INTO knowledge_chunks (problem_slug, chunk_type, title, difficulty, topic, content, metadata)
VALUES
(
    'two-sum',
    'PROBLEM_SPEC',
    'Two Sum',
    'easy',
    'arrays',
    'Given an array of integers nums and an integer target, return the indices of the two numbers such that they add up to target. You may assume that each input has exactly one solution, and you may not use the same element twice.',
    '{
      "functionName": "solve",
      "constraints": ["2 <= nums.length <= 10^4", "-10^9 <= nums[i] <= 10^9"],
      "testCases": [
        {"input": {"nums": [2, 7, 11, 15], "target": 9}, "expected": [0, 1], "isPublic": true},
        {"input": {"nums": [3, 2, 4], "target": 6}, "expected": [1, 2], "isPublic": true},
        {"input": {"nums": [3, 3], "target": 6}, "expected": [0, 1], "isPublic": false},
        {"input": {"nums": [-1, -2, -3, -4, -5], "target": -8}, "expected": [2, 4], "isPublic": false}
      ],
      "starterCode": {
        "python": "def solve(nums: list[int], target: int) -> list[int]:\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n    return []\n",
        "cpp": "#include <vector>\n#include <unordered_map>\nusing namespace std;\n\nvector<int> solve(vector<int>& nums, int target) {\n    unordered_map<int, int> seen;\n    for (int i = 0; i < (int)nums.size(); ++i) {\n        int need = target - nums[i];\n        if (seen.count(need)) return {seen[need], i};\n        seen[nums[i]] = i;\n    }\n    return {};\n}\n",
        "java": "import java.util.*;\n\nclass Solution {\n    public int[] solve(int[] nums, int target) {\n        Map<Integer, Integer> seen = new HashMap<>();\n        for (int i = 0; i < nums.length; i++) {\n            int need = target - nums[i];\n            if (seen.containsKey(need)) return new int[]{seen.get(need), i};\n            seen.put(nums[i], i);\n        }\n        return new int[]{};\n    }\n}\n"
      }
    }'::jsonb
),
(
    'two-sum',
    'OPTIMAL_APPROACH',
    'Two Sum Optimal Hash Map',
    'easy',
    'arrays',
    'Optimal solution uses a single-pass hash map storing value -> index in O(N) time and O(N) space. Brute force nested loops take O(N^2) time and O(1) space.',
    '{"optimalTime": "O(N)", "optimalSpace": "O(N)"}'::jsonb
),
(
    'two-sum',
    'RUBRIC',
    'Two Sum Evaluation Rubric',
    'easy',
    'arrays',
    'Check: 1) Single-pass hash map vs O(N^2) nested loops. 2) Handles duplicate values like [3,3] without reusing same index. 3) Handles negative numbers.',
    '{"maxScore": 100}'::jsonb
),
(
    'two-sum',
    'FOLLOW_UP',
    'Two Sum Follow-up Questions',
    'easy',
    'arrays',
    'What if the input array is already sorted? Can you solve it in O(1) auxiliary space using two pointers? How would you extend this to Three Sum without duplicate triplets?',
    '{}'::jsonb
),
(
    'number-of-islands',
    'PROBLEM_SPEC',
    'Number of Islands',
    'medium',
    'graphs',
    'Given an m x n 2D binary grid representing a map of 1s (land) and 0s (water), return the number of islands. An island is surrounded by water and is formed by connecting adjacent lands horizontally or vertically.',
    '{
      "functionName": "solve",
      "constraints": ["1 <= m, n <= 300", "grid[i][j] is 0 or 1"],
      "testCases": [
        {"input": {"grid": [["1","1","1","1","0"],["1","1","0","1","0"],["1","1","0","0","0"],["0","0","0","0","0"]]}, "expected": 1, "isPublic": true},
        {"input": {"grid": [["1","1","0","0","0"],["1","1","0","0","0"],["0","0","1","0","0"],["0","0","0","1","1"]]}, "expected": 3, "isPublic": true},
        {"input": {"grid": [["0","0"],["0","0"]]}, "expected": 0, "isPublic": false},
        {"input": {"grid": [["1"]]}, "expected": 1, "isPublic": false}
      ],
      "starterCode": {
        "python": "def solve(grid: list[list[str]]) -> int:\n    # Write your DFS/BFS solution here\n    return 0\n",
        "cpp": "#include <vector>\n#include <string>\nusing namespace std;\n\nint solve(vector<vector<string>>& grid) {\n    return 0;\n}\n",
        "java": "class Solution {\n    public int solve(String[][] grid) {\n        return 0;\n    }\n}\n"
      }
    }'::jsonb
),
(
    'number-of-islands',
    'OPTIMAL_APPROACH',
    'Number of Islands DFS/BFS',
    'medium',
    'graphs',
    'Optimal traversal visits each cell at most once using DFS or BFS in O(M*N) time. Iterative BFS avoids recursion stack overflow on large 300x300 grids.',
    '{"optimalTime": "O(M * N)", "optimalSpace": "O(M * N)"}'::jsonb
),
(
    'number-of-islands',
    'RUBRIC',
    'Number of Islands Evaluation Rubric',
    'medium',
    'graphs',
    'Check: 1) Boundary checks on grid dimensions. 2) Marking visited cells before enqueueing in BFS to avoid TLE. 3) Handling empty or all-water grids.',
    '{"maxScore": 100}'::jsonb
),
(
    'number-of-islands',
    'FOLLOW_UP',
    'Number of Islands Follow-up Questions',
    'medium',
    'graphs',
    'If the input grid is read-only and cannot be mutated, how does your space complexity change? How would you handle streaming land updates using Disjoint Set Union (Union-Find)?',
    '{}'::jsonb
),
(
    'coin-change',
    'PROBLEM_SPEC',
    'Coin Change',
    'medium',
    'dynamic-programming',
    'You are given an integer array coins representing coins of different denominations and an integer amount representing a total amount of money. Return the fewest number of coins that you need to make up that amount, or -1 if it cannot be made.',
    '{
      "functionName": "solve",
      "constraints": ["1 <= coins.length <= 12", "0 <= amount <= 10^4"],
      "testCases": [
        {"input": {"coins": [1, 2, 5], "amount": 11}, "expected": 3, "isPublic": true},
        {"input": {"coins": [2], "amount": 3}, "expected": -1, "isPublic": true},
        {"input": {"coins": [1], "amount": 0}, "expected": 0, "isPublic": false},
        {"input": {"coins": [186, 419, 83, 408], "amount": 6249}, "expected": 20, "isPublic": false}
      ],
      "starterCode": {
        "python": "def solve(coins: list[int], amount: int) -> int:\n    # Bottom-up DP\n    return -1\n",
        "cpp": "#include <vector>\nusing namespace std;\n\nint solve(vector<int>& coins, int amount) {\n    return -1;\n}\n",
        "java": "class Solution {\n    public int solve(int[] coins, int amount) {\n        return -1;\n    }\n}\n"
      }
    }'::jsonb
),
(
    'coin-change',
    'OPTIMAL_APPROACH',
    'Coin Change Bottom-Up DP',
    'medium',
    'dynamic-programming',
    'Bottom-up 1D DP table of size amount + 1 initialized to infinity (amount + 1), with dp[0] = 0. Runs in O(amount * len(coins)) time and O(amount) space. Greedy fails on non-canonical coin systems.',
    '{"optimalTime": "O(amount * N)", "optimalSpace": "O(amount)"}'::jsonb
),
(
    'coin-change',
    'FOLLOW_UP',
    'Coin Change Follow-up Questions',
    'medium',
    'dynamic-programming',
    'Why does a greedy approach fail on coins = [1, 3, 4] and amount = 6? How would you reconstruct the actual coin combination used?',
    '{}'::jsonb
),
(
    'merge-intervals',
    'PROBLEM_SPEC',
    'Merge Intervals',
    'medium',
    'intervals',
    'Given an array of intervals where intervals[i] = [start_i, end_i], merge all overlapping intervals and return an array of the non-overlapping intervals that cover all the intervals in the input.',
    '{
      "functionName": "solve",
      "constraints": ["1 <= intervals.length <= 10^4", "0 <= start_i <= end_i <= 10^4"],
      "testCases": [
        {"input": {"intervals": [[1,3],[2,6],[8,10],[15,18]]}, "expected": [[1,6],[8,10],[15,18]], "isPublic": true},
        {"input": {"intervals": [[1,4],[4,5]]}, "expected": [[1,5]], "isPublic": true},
        {"input": {"intervals": [[1,4],[2,3]]}, "expected": [[1,4]], "isPublic": false}
      ],
      "starterCode": {
        "python": "def solve(intervals: list[list[int]]) -> list[list[int]]:\n    return []\n",
        "cpp": "#include <vector>\nusing namespace std;\n\nvector<vector<int>> solve(vector<vector<int>>& intervals) {\n    return {};\n}\n",
        "java": "class Solution {\n    public int[][] solve(int[][] intervals) {\n        return new int[][]{};\n    }\n}\n"
      }
    }'::jsonb
),
(
    'lru-cache',
    'PROBLEM_SPEC',
    'Median of Two Sorted Arrays',
    'hard',
    'arrays',
    'Given two sorted arrays nums1 and nums2 of size m and n respectively, return the median of the two sorted arrays multiplied by 2 as an integer (to avoid floating point rounding). Target O(log(min(m, n))) time.',
    '{
      "functionName": "solve",
      "constraints": ["0 <= m, n <= 1000", "1 <= m + n <= 2000"],
      "testCases": [
        {"input": {"nums1": [1, 3], "nums2": [2]}, "expected": 4, "isPublic": true},
        {"input": {"nums1": [1, 2], "nums2": [3, 4]}, "expected": 5, "isPublic": true},
        {"input": {"nums1": [], "nums2": [1]}, "expected": 2, "isPublic": false}
      ],
      "starterCode": {
        "python": "def solve(nums1: list[int], nums2: list[int]) -> int:\n    return 0\n",
        "cpp": "#include <vector>\nusing namespace std;\n\nint solve(vector<int>& nums1, vector<int>& nums2) {\n    return 0;\n}\n",
        "java": "class Solution {\n    public int solve(int[] nums1, int[] nums2) {\n        return 0;\n    }\n}\n"
      }
    }'::jsonb
)
ON CONFLICT DO NOTHING;
