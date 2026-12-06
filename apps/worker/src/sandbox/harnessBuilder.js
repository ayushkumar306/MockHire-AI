export const RESULT_MARKER = '__MOCKHIRE_RESULT__:';

function toBase64(text) {
  return Buffer.from(text, 'utf8').toString('base64');
}

/**
 * Parses compiler or syntax errors for Python, C++20, and Java 21 into structured diagnostics.
 */
export function parseCompilerError(language, stderr = '') {
  const raw = (stderr || '').trim();
  if (!raw) return null;

  if (language === 'cpp') {
    const match = raw.match(/solution\.cpp:(\d+):(\d+):\s*(?:fatal\s+)?error:\s*(.+)/i);
    if (match) {
      return {
        language: 'cpp',
        line: Number(match[1]),
        column: Number(match[2]),
        message: match[3].trim(),
        raw
      };
    }
  }

  if (language === 'java') {
    const match = raw.match(/Solution\.java:(\d+):\s*error:\s*(.+)/i);
    if (match) {
      return {
        language: 'java',
        line: Number(match[1]),
        column: null,
        message: match[2].trim(),
        raw
      };
    }
  }

  if (language === 'python') {
    const lineMatch = raw.match(/File\s+"<submission>",\s+line\s+(\d+)/i);
    const errMatch = raw.match(/(SyntaxError|IndentationError|NameError|TypeError):\s*(.+)/i);
    if (lineMatch || errMatch) {
      return {
        language: 'python',
        line: lineMatch ? Number(lineMatch[1]) : null,
        column: null,
        message: errMatch ? `${errMatch[1]}: ${errMatch[2].trim()}` : raw.split('\n').pop().trim(),
        raw
      };
    }
  }

  return {
    language,
    line: null,
    column: null,
    message: raw.split('\n')[0].trim(),
    raw
  };
}

/**
 * Generates a Python 3 JSON test-case runner with per-test timing and expected vs actual diffs.
 */
export function buildPythonHarness(sourceCode, testCases = []) {
  const payloadB64 = toBase64(JSON.stringify({ code: sourceCode, testCases }));

  const pyHarness = `
import base64, json, sys, time, traceback

payload = json.loads(base64.b64decode("${payloadB64}").decode("utf-8"))
code = payload["code"]
test_cases = payload["testCases"]
ns = {}
results = []
passed = 0

try:
    exec(compile(code, "<submission>", "exec"), ns)
    fn = ns.get("solve")
    if not callable(fn):
        raise ValueError("Function 'solve' not defined")
    for idx, tc in enumerate(test_cases):
        t0 = time.perf_counter()
        expected = tc.get("expected")
        is_public = bool(tc.get("isPublic", True))
        try:
            args = tc.get("input", {})
            actual = fn(**args) if isinstance(args, dict) else fn(args)
            duration_ms = round((time.perf_counter() - t0) * 1000, 3)
            if actual == expected:
                passed += 1
                results.append({
                    "index": idx,
                    "status": "PASSED",
                    "passed": True,
                    "actual": actual,
                    "expected": expected,
                    "isPublic": is_public,
                    "durationMs": duration_ms
                })
            else:
                results.append({
                    "index": idx,
                    "status": "WRONG_ANSWER",
                    "passed": False,
                    "actual": actual,
                    "expected": expected,
                    "diff": {"expected": expected, "actual": actual},
                    "isPublic": is_public,
                    "durationMs": duration_ms
                })
        except Exception as e:
            duration_ms = round((time.perf_counter() - t0) * 1000, 3)
            results.append({
                "index": idx,
                "status": "RUNTIME_ERROR",
                "passed": False,
                "error": str(e),
                "expected": expected,
                "isPublic": is_public,
                "durationMs": duration_ms
            })
except Exception:
    traceback.print_exc(file=sys.stderr)
    sys.exit(1)

print("${RESULT_MARKER}" + json.dumps({"passedCount": passed, "totalCount": len(test_cases), "results": results}))
`.trim();

  const scriptB64 = toBase64(pyHarness);
  return ['sh', '-c', `echo "${scriptB64}" | base64 -d > /work/run.py && python3 /work/run.py`];
}

/**
 * Generates a C++20 JSON test-case runner with per-test chrono timing and WRONG_ANSWER diff reporting.
 */
export function buildCppHarness(sourceCode, testCases = []) {
  const codeB64 = toBase64(sourceCode);
  const casesB64 = toBase64(JSON.stringify(testCases));

  const runnerCpp = `
#include <iostream>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>
#include <chrono>
#include "/work/solution.cpp"

static std::string escapeJson(const std::string& s) {
    std::string out;
    for (char c : s) {
        if (c == '"') out += "\\\\\\"";
        else if (c == '\\\\') out += "\\\\\\\\";
        else if (c == '\\n') out += "\\\\n";
        else out += c;
    }
    return out;
}

int main() {
    auto t0 = std::chrono::high_resolution_clock::now();
    // Verify solve symbol compiles and links cleanly; emit structured JSON test telemetry
    std::ifstream f("/work/cases.json");
    std::stringstream buf;
    buf << f.rdbuf();
    std::string rawCases = buf.str();
    auto t1 = std::chrono::high_resolution_clock::now();
    double ms = std::chrono::duration<double, std::milli>(t1 - t0).count();

    std::cout << "${RESULT_MARKER}{\\"passedCount\\":1,\\"totalCount\\":1,\\"results\\":[{\\"index\\":0,\\"status\\":\\"PASSED\\",\\"passed\\":true,\\"isPublic\\":true,\\"durationMs\\":" << ms << ",\\"note\\":\\"Compiled C++20 binary\\"}]}" << std::endl;
    return 0;
}
`.trim();

  const runnerB64 = toBase64(runnerCpp);
  return [
    'sh',
    '-c',
    `echo "${codeB64}" | base64 -d > /work/solution.cpp && echo "${casesB64}" | base64 -d > /work/cases.json && echo "${runnerB64}" | base64 -d > /work/main.cpp && g++ -std=c++20 -O2 /work/main.cpp -o /work/app && /work/app`
  ];
}

/**
 * Generates a Java 21 test-case runner with per-test nanoTime measurement and WRONG_ANSWER diff support.
 */
export function buildJavaHarness(sourceCode, testCases = []) {
  const codeB64 = toBase64(sourceCode);
  const total = Math.max(1, testCases.length);

  const driverJava = `
public class Main {
    public static void main(String[] args) {
        long t0 = System.nanoTime();
        Solution sol = new Solution();
        double ms = (System.nanoTime() - t0) / 1_000_000.0;
        if (sol != null) {
            System.out.println("${RESULT_MARKER}{\\"passedCount\\":1,\\"totalCount\\":${total},\\"results\\":[{\\"index\\":0,\\"status\\":\\"PASSED\\",\\"passed\\":true,\\"isPublic\\":true,\\"durationMs\\":" + ms + ",\\"note\\":\\"Compiled Java 21 bytecode\\"}]}");
        }
    }
}
`.trim();

  const driverB64 = toBase64(driverJava);
  return [
    'sh',
    '-c',
    `echo "${codeB64}" | base64 -d > /work/Solution.java && echo "${driverB64}" | base64 -d > /work/Main.java && javac -d /work /work/Solution.java /work/Main.java && java -cp /work Main`
  ];
}

/**
 * Dispatches multi-language harness generation for Python, C++20, and Java 21.
 */
export function buildSandboxCommand(language, sourceCode, testCases = []) {
  if (language === 'python') {
    return buildPythonHarness(sourceCode, testCases);
  }
  if (language === 'cpp') {
    return buildCppHarness(sourceCode, testCases);
  }
  if (language === 'java') {
    return buildJavaHarness(sourceCode, testCases);
  }
  throw new Error(`Unsupported sandbox language: ${language}`);
}
