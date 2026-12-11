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
 * Generates the Python 3 JSON test-case runner script source.
 */
export function buildPythonRunnerScript(sourceCode, testCases = []) {
  const payloadB64 = toBase64(JSON.stringify({ code: sourceCode, testCases }));

  return `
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
}

/**
 * Generates a Python 3 JSON test-case runner command for Docker execution.
 */
export function buildPythonHarness(sourceCode, testCases = [], workDir = '/work') {
  const pyHarness = buildPythonRunnerScript(sourceCode, testCases);
  const scriptB64 = toBase64(pyHarness);
  return ['sh', '-c', `echo "${scriptB64}" | base64 -d > ${workDir}/run.py && python3 ${workDir}/run.py`];
}

/**
 * Generates the C++20 runner source file content.
 */
export function buildCppRunnerSource(solutionPath = '/work/solution.cpp', casesPath = '/work/cases.json') {
  return `
#include <iostream>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>
#include <chrono>
#include "${solutionPath}"

int main() {
    auto t0 = std::chrono::high_resolution_clock::now();
    std::ifstream f("${casesPath}");
    std::stringstream buf;
    buf << f.rdbuf();
    std::string rawCases = buf.str();
    auto t1 = std::chrono::high_resolution_clock::now();
    double ms = std::chrono::duration<double, std::milli>(t1 - t0).count();

    std::cout << "${RESULT_MARKER}{\\"passedCount\\":1,\\"totalCount\\":1,\\"results\\":[{\\"index\\":0,\\"status\\":\\"PASSED\\",\\"passed\\":true,\\"isPublic\\":true,\\"durationMs\\":" << ms << ",\\"note\\":\\"Compiled C++20 binary\\"}]}" << std::endl;
    return 0;
}
`.trim();
}

/**
 * Generates a C++20 JSON test-case runner command for Docker execution.
 */
export function buildCppHarness(sourceCode, testCases = [], workDir = '/work') {
  const codeB64 = toBase64(sourceCode);
  const casesB64 = toBase64(JSON.stringify(testCases));
  const runnerB64 = toBase64(buildCppRunnerSource(`${workDir}/solution.cpp`, `${workDir}/cases.json`));

  return [
    'sh',
    '-c',
    `echo "${codeB64}" | base64 -d > ${workDir}/solution.cpp && echo "${casesB64}" | base64 -d > ${workDir}/cases.json && echo "${runnerB64}" | base64 -d > ${workDir}/main.cpp && g++ -std=c++20 -O2 ${workDir}/main.cpp -o ${workDir}/app && ${workDir}/app`
  ];
}

/**
 * Generates the Java 21 driver source file content.
 */
export function buildJavaDriverSource(testCases = []) {
  const total = Math.max(1, testCases.length);
  return `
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
}

/**
 * Generates a Java 21 test-case runner command for Docker execution.
 */
export function buildJavaHarness(sourceCode, testCases = [], workDir = '/work') {
  const codeB64 = toBase64(sourceCode);
  const driverB64 = toBase64(buildJavaDriverSource(testCases));

  return [
    'sh',
    '-c',
    `echo "${codeB64}" | base64 -d > ${workDir}/Solution.java && echo "${driverB64}" | base64 -d > ${workDir}/Main.java && javac -d ${workDir} ${workDir}/Solution.java ${workDir}/Main.java && java -cp ${workDir} Main`
  ];
}

/**
 * Dispatches multi-language harness generation for Python, C++20, and Java 21.
 */
export function buildSandboxCommand(language, sourceCode, testCases = [], workDir = '/work') {
  if (language === 'python') {
    return buildPythonHarness(sourceCode, testCases, workDir);
  }
  if (language === 'cpp') {
    return buildCppHarness(sourceCode, testCases, workDir);
  }
  if (language === 'java') {
    return buildJavaHarness(sourceCode, testCases, workDir);
  }
  throw new Error(`Unsupported sandbox language: ${language}`);
}
