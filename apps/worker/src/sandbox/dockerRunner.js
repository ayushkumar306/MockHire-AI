import Docker from 'dockerode';
import { PassThrough } from 'node:stream';
import { RESULT_MARKER, buildSandboxCommand, parseCompilerError } from './harnessBuilder.js';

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

export class DockerSandboxRunner {
  constructor(options = {}) {
    this.docker =
      options.docker ||
      new Docker({
        socketPath: process.env.DOCKER_SOCKET_PATH || '/var/run/docker.sock'
      });
    this.timeoutMs = Number(options.timeoutMs || process.env.SANDBOX_TIMEOUT_MS || 5000);
    this.memoryMb = Number(options.memoryMb || process.env.SANDBOX_MEMORY_MB || 256);
    this.images = { ...DEFAULT_IMAGES, ...(options.images || {}) };
  }

  /**
   * Executes untrusted candidate code inside a hardened ephemeral Docker container.
   */
  async runSubmission({ language, sourceCode, testCases = [] }) {
    const image = this.images[language];
    if (!image) {
      throw new Error(`Unsupported language: ${language}`);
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
        exitCode: statusCode
      };
    } catch (error) {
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
        exitCode: timedOut ? 137 : 1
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
