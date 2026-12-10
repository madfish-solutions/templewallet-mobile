// Spawn one command and keep its output. Shared by the comparison modules.
import { spawn } from 'node:child_process';
import fs from 'node:fs';

export const run = (command, commandArgs, { cwd, env = process.env, log, quiet = false, timeoutMs } = {}) =>
  new Promise(resolve => {
    const child = spawn(command, commandArgs, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let settled = false;
    const started = Date.now();
    const finish = status => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (log) fs.appendFileSync(log, out);
      resolve({ ms: Date.now() - started, status, out });
    };
    const timer = timeoutMs
      ? setTimeout(() => {
          child.kill('SIGKILL');
        }, timeoutMs)
      : null;
    const collect = chunk => {
      const text = chunk.toString();
      out += text;
      if (!quiet) process.stdout.write(text);
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', () => finish(1));
    child.on('close', code => finish(code ?? 1));
  });

export const resultLine = (log, payload) => {
  fs.appendFileSync(log, `RESULT ${JSON.stringify(payload)}\n`);
};
