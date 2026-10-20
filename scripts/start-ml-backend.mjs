import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const pythonPath = path.join(
  projectRoot,
  '.venv-type-v2',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
);
const servicePath = path.join(projectRoot, 'ml', 'scripts', 'serve_category_model.py');

if (!existsSync(pythonPath)) {
  console.error(
    `[color-backend] Cannot start: ML Python interpreter not found at ${pythonPath}`,
  );
  console.error(
    '[color-backend] Restore the existing .venv-type-v2 environment before running npm run dev:all.',
  );
  process.exit(1);
}

if (!existsSync(servicePath)) {
  console.error(
    `[color-backend] Cannot start: inference service not found at ${servicePath}`,
  );
  process.exit(1);
}

console.log(`[color-backend] Starting with ${pythonPath}`);

const backend = spawn(pythonPath, ['-u', servicePath], {
  cwd: projectRoot,
  env: { ...process.env, PYTHONUNBUFFERED: '1' },
  stdio: 'inherit',
});
let stopping = false;
let shutdownExitCode = 0;

backend.on('error', (error) => {
  console.error(`[color-backend] Failed to start: ${error.message}`);
  process.exitCode = 1;
});

backend.on('exit', (code, signal) => {
  if (stopping) {
    process.exitCode = shutdownExitCode;
    return;
  }

  if (signal) {
    console.error(`[color-backend] Stopped by ${signal}.`);
    process.exitCode = signal === 'SIGINT' ? 130 : 1;
    return;
  }

  if (code !== 0) {
    console.error(`[color-backend] Exited with code ${code}.`);
  }
  process.exitCode = code ?? 1;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    if (stopping) {
      return;
    }

    stopping = true;
    shutdownExitCode = signal === 'SIGINT' ? 130 : 143;

    if (process.platform === 'win32' && backend.pid) {
      const killer = spawn(
        'taskkill.exe',
        ['/pid', String(backend.pid), '/T', '/F'],
        { stdio: 'ignore' },
      );
      killer.on('error', () => backend.kill());
      killer.on('exit', () => process.exit(shutdownExitCode));
      return;
    }

    backend.kill(signal);
    setTimeout(() => backend.kill('SIGKILL'), 5_000).unref();
  });
}
