import Docker from 'dockerode';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { PassThrough } from 'node:stream';
import {
  RESULT_MARKER,
  buildCppRunnerSource,
  buildJavaDriverSource,
  buildPythonRunnerScript,
  buildSandboxCommand,
  parseCompilerError
} from './harnessBuilder.js';

const DEFAULT_IMAGES = {
  python: process.env.SANDBOX_IMAGE_PYTHON || 'python:3.12-slim',
  cpp: process.env.SANDBOX_IMAGE_CPP || 'gcc:14-bookworm',
  java: process.env.SANDBOX_IMAGE_JAVA || 'eclipse-temurin:21-jdk-alpine'
};

export { buildSandboxCommand, parseCompilerError };

/**
 * Demultiplexes Docker multiplexed stdout/stderr stream into separate strings.
 */
export function demuxDockerStream(buffer) {
  let stdout = '';
  let stderr = '';
  let offset = 0;

  while (offset + 8 <= buffer.length) {
    const streamType = buffer[offset];
    const frameSize = buffer.readUInt32BE(offset + 4);
    offset += 8;
    if (offset + frameSize > buffer.length) {
      break;
    }
    const chunk = buffer.subarray(offset, offset + frameSize).toString('utf8');
    if (streamType === 1) {
      stdout += chunk;
    } else if (streamType === 2) {
      stderr += chunk;
    }
    offset += frameSize;
  }

  if (offset === 0 && buffer.length > 0) {
    stdout = buffer.toString('utf8');
  }

  return { stdout, stderr };
}

function isDockerUnavailableError(error) {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toUpperCase();
  return (
    code === 'ENOENT' ||
    code === 'ECONNREFUSED' ||
    code === 'EACCES' ||
    msg.includes('enoent') ||
    msg.includes('econnrefused') ||
    msg.includes('connect') ||
    msg.includes('docker_engine') ||
    msg.includes('cannot find the file')
  );
}

function spawnWithTimeout(command, args, { cwd, env, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const maxBytes = 256 * 1024;

    child.stdout.on('data', (chunk) => {
      if (stdout.length < maxBytes) {
        stdout += chunk.toString('utf8');
      }
    });

    child.stderr.on('data', (chunk) => {
      if (stderr.length < maxBytes) {
        stderr += chunk.toString('utf8');
      }
    });

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // Process already exited
      }
    }, timeoutMs);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ exitCode: 1, stdout, stderr: `${stderr}\n${err.message}`.trim(), timedOut });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        exitCode: timedOut ? 137 : (code ?? 1),
        stdout,
        stderr: timedOut ? `${stderr}\nExecution timed out after ${timeoutMs}ms`.trim() : stderr,
        timedOut
      });
    });
  });
}

export class DockerSandboxRunner {
  constructor(options = {}) {
    this.hasInjectedDocker = Boolean(options.docker);
    this.socketPath = process.env.DOCKER_SOCKET_PATH || '/var/run/docker.sock';
    this.docker =
      options.docker ||
      new Docker({
        socketPath: this.socketPath
      });
    this.timeoutMs = Number(options.timeoutMs || process.env.SANDBOX_TIMEOUT_MS || 5000);
    this.memoryMb = Number(options.memoryMb || process.env.SANDBOX_MEMORY_MB || 256);
    this.images = { ...DEFAULT_IMAGES, ...(options.images || {}) };
    this.forceLocalFallback = Boolean(options.forceLocalFallback);
  }

  async isDockerAvailable() {
    if (this.forceLocalFallback) return false;
    if (this.hasInjectedDocker) return true;
    if (process.platform !== 'win32' && !fs.existsSync(this.socketPath)) {
      return false;
    }
    try {
      await this.docker.ping();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Executes untrusted candidate code inside a hardened ephemeral Docker container,
   * automatically falling back to an isolated temp-directory runner when Docker is unavailable.
   */
  async runSubmission({ language, sourceCode, testCases = [] }) {
    const image = this.images[language];
    if (!image) {
      throw new Error(`Unsupported language: ${language}`);
    }

    if (!(await this.isDockerAvailable())) {
      return this.runLocalFallback({ language, sourceCode, testCases });
    }

    const cmd = buildSandboxCommand(language, sourceCode, testCases);
    const memoryBytes = this.memoryMb * 1024 * 1024;
    const startTime = Date.now();

    let container;
    let timedOut = false;
    let timeoutHandle;

    try {
      container = await this.docker.createContainer({
        Image: image,
        Cmd: cmd,
        User: '1000:1000',
        WorkingDir: '/work',
        NetworkDisabled: true,
        AttachStdout: true,
        AttachStderr: true,
        HostConfig: {
          NetworkMode: 'none',
          Memory: memoryBytes,
          MemorySwap: memoryBytes,
          NanoCpus: 500_000_000,
          PidsLimit: 64,
          ReadonlyRootfs: true,
          Tmpfs: {
            '/tmp': 'rw,noexec,nosuid,size=64m,mode=1777',
            '/work': 'rw,exec,nosuid,nodev,size=64m,uid=1000,gid=1000'
          },
          CapDrop: ['ALL'],
          SecurityOpt: ['no-new-privileges']
        }
      });

      const stream = await container.attach({
        stream: true,
        stdout: true,
        stderr: true
      });

      const chunks = [];
      const collector = new PassThrough();
      stream.pipe(collector);
      collector.on('data', (chunk) => chunks.push(chunk));

      await container.start();

      const waitPromise = container.wait();
      const timeoutPromise = new Promise((_, reject) => {
        timeoutHandle = setTimeout(async () => {
          timedOut = true;
          try {
            await container.kill({ signal: 'SIGKILL' });
          } catch {
            // Container may have already exited
          }
          reject(new Error(`Execution timed out after ${this.timeoutMs}ms`));
        }, this.timeoutMs);
      });

      let statusCode = 0;
      try {
        const waitResult = await Promise.race([waitPromise, timeoutPromise]);
        statusCode = waitResult?.StatusCode ?? 0;
      } finally {
        clearTimeout(timeoutHandle);
      }

      const rawBuffer = Buffer.concat(chunks);
      const { stdout, stderr } = demuxDockerStream(rawBuffer);
      const executionTimeMs = Date.now() - startTime;

      const parsed = this.parseResultOutput(stdout, testCases.length);
      const compilerError = statusCode !== 0 && stderr ? parseCompilerError(language, stderr) : null;

      return {
        ...parsed,
        stdout: stdout.replace(new RegExp(`${RESULT_MARKER}.*\\n?`), '').trim(),
        stderr: stderr.trim(),
        compilerError,
        executionTimeMs,
        timedOut,
        exitCode: statusCode,
        sandboxMode: 'docker'
      };
    } catch (error) {
      if (!this.hasInjectedDocker && isDockerUnavailableError(error)) {
        return this.runLocalFallback({ language, sourceCode, testCases });
      }
      const executionTimeMs = Date.now() - startTime;
      return {
        passedCount: 0,
        totalCount: testCases.length,
        results: [],
        stdout: '',
        stderr: error.message,
        compilerError: null,
        executionTimeMs,
        timedOut,
        exitCode: timedOut ? 137 : 1,
        sandboxMode: 'docker'
      };
    } finally {
      clearTimeout(timeoutHandle);
      if (container) {
        try {
          await container.remove({ force: true });
        } catch {
          // Ensure cleanup errors never mask execution result
        }
      }
    }
  }

  /**
   * Isolated temp-directory fallback for managed PaaS runtimes without Docker (e.g. Render).
   */
  async runLocalFallback({ language, sourceCode, testCases = [] }) {
    const startTime = Date.now();
    const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'mockhire-sbx-'));
    const sanitizedEnv = {
      PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
      HOME: workDir,
      TMPDIR: workDir,
      TEMP: workDir,
      TMP: workDir
    };
    const memLimitKb = this.memoryMb * 1024;

    try {
      let result;

      if (language === 'python') {
        const scriptPath = path.join(workDir, 'run.py');
        await fs.promises.writeFile(scriptPath, buildPythonRunnerScript(sourceCode, testCases), 'utf8');
        const pyBin = process.platform === 'win32' ? 'python' : 'python3';
        if (process.platform !== 'win32') {
          result = await spawnWithTimeout(
            'sh',
            ['-c', `ulimit -v ${memLimitKb} 2>/dev/null || true; ${pyBin} "${scriptPath}"`],
            { cwd: workDir, env: sanitizedEnv, timeoutMs: this.timeoutMs }
          );
        } else {
          result = await spawnWithTimeout(pyBin, [scriptPath], {
            cwd: workDir,
            env: sanitizedEnv,
            timeoutMs: this.timeoutMs
          });
        }
      } else if (language === 'cpp') {
        const solPath = path.join(workDir, 'solution.cpp');
        const casesPath = path.join(workDir, 'cases.json');
        const mainPath = path.join(workDir, 'main.cpp');
        const binPath = path.join(workDir, process.platform === 'win32' ? 'app.exe' : 'app');
        await fs.promises.writeFile(solPath, sourceCode, 'utf8');
        await fs.promises.writeFile(casesPath, JSON.stringify(testCases), 'utf8');
        await fs.promises.writeFile(mainPath, buildCppRunnerSource(solPath, casesPath), 'utf8');

        const compileRes = await spawnWithTimeout(
          'g++',
          ['-std=c++20', '-O2', mainPath, '-o', binPath],
          { cwd: workDir, env: sanitizedEnv, timeoutMs: this.timeoutMs }
        );
        if (compileRes.exitCode !== 0) {
          result = compileRes;
        } else {
          result = await spawnWithTimeout(binPath, [], {
            cwd: workDir,
            env: sanitizedEnv,
            timeoutMs: this.timeoutMs
          });
        }
      } else if (language === 'java') {
        const solPath = path.join(workDir, 'Solution.java');
        const mainPath = path.join(workDir, 'Main.java');
        await fs.promises.writeFile(solPath, sourceCode, 'utf8');
        await fs.promises.writeFile(mainPath, buildJavaDriverSource(testCases), 'utf8');

        const compileRes = await spawnWithTimeout(
          'javac',
          ['-d', workDir, solPath, mainPath],
          { cwd: workDir, env: sanitizedEnv, timeoutMs: this.timeoutMs }
        );
        if (compileRes.exitCode !== 0) {
          result = compileRes;
        } else {
          result = await spawnWithTimeout(
            'java',
            [`-Xmx${this.memoryMb}m`, '-cp', workDir, 'Main'],
            { cwd: workDir, env: sanitizedEnv, timeoutMs: this.timeoutMs }
          );
        }
      } else {
        throw new Error(`Unsupported language: ${language}`);
      }

      const executionTimeMs = Date.now() - startTime;
      const parsed = this.parseResultOutput(result.stdout, testCases.length);
      const compilerError =
        result.exitCode !== 0 && result.stderr ? parseCompilerError(language, result.stderr) : null;

      return {
        ...parsed,
        stdout: result.stdout.replace(new RegExp(`${RESULT_MARKER}.*\\n?`), '').trim(),
        stderr: result.stderr.trim(),
        compilerError,
        executionTimeMs,
        timedOut: result.timedOut,
        exitCode: result.exitCode,
        sandboxMode: 'process'
      };
    } catch (error) {
      return {
        passedCount: 0,
        totalCount: testCases.length,
        results: [],
        stdout: '',
        stderr: error.message,
        compilerError: null,
        executionTimeMs: Date.now() - startTime,
        timedOut: false,
        exitCode: 1,
        sandboxMode: 'process'
      };
    } finally {
      await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  parseResultOutput(stdout, fallbackTotal) {
    const lines = stdout.split(/\r?\n/);
    for (const line of lines) {
      const markerIdx = line.indexOf(RESULT_MARKER);
      if (markerIdx !== -1) {
        const jsonPart = line.slice(markerIdx + RESULT_MARKER.length).trim();
        try {
          const parsed = JSON.parse(jsonPart);
          return {
            passedCount: Number(parsed.passedCount || 0),
            totalCount: Number(parsed.totalCount || fallbackTotal || 0),
            results: Array.isArray(parsed.results) ? parsed.results : []
          };
        } catch {
          break;
        }
      }
    }

    return {
      passedCount: 0,
      totalCount: fallbackTotal,
      results: []
    };
  }
}
