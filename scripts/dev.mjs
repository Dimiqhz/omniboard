import { spawn } from 'node:child_process';

const PACKAGES = ['services/api', 'apps/workspace', 'apps/admin'];

let stopping = false;

const children = PACKAGES.map((pkg) => {
  const child = spawn('npm', ['run', 'dev', '-w', pkg], { stdio: 'inherit' });
  child.on('error', (error) => {
    console.error(`[dev] ${pkg}: ${error.message}`);
    stopAll(1);
  });
  child.on('exit', (code, signal) => {
    if (!stopping) stopAll(code ?? (signal ? 1 : 0));
  });
  return child;
});

function stopAll(exitCode) {
  stopping = true;
  process.exitCode ||= exitCode;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stopAll(0));
}
