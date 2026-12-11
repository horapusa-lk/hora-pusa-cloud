import { Client } from 'ssh2';
import { readFileSync } from 'node:fs';

function connectOpts() {
  const keyPath = process.env.PVE_SSH_KEY || '/run/secrets/pve_ssh_key';
  return {
    host: process.env.PVE_SSH_HOST || process.env.PVE_HOST,
    port: Number(process.env.PVE_SSH_PORT || 22),
    username: process.env.PVE_SSH_USER || 'root',
    privateKey: readFileSync(keyPath),
    readyTimeout: 10_000,
  };
}

export function sshExec(cmd: string, stdin?: string | Buffer, timeoutMs = 60_000): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    const timer = setTimeout(() => {
      conn.end();
      reject(new Error('SSH command timed out'));
    }, timeoutMs);
    conn
      .on('ready', () => {
        conn.exec(cmd, (err, stream) => {
          if (err) {
            clearTimeout(timer);
            conn.end();
            return reject(err);
          }
          let stdout = '';
          let stderr = '';
          stream.on('data', (d: Buffer) => (stdout += d.toString()));
          stream.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
          stream.on('close', (code: number) => {
            clearTimeout(timer);
            conn.end();
            resolve({ stdout, stderr, code: code ?? 0 });
          });
          if (stdin !== undefined) stream.end(stdin);
          else stream.end();
        });
      })
      .on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      })
      .connect(connectOpts());
  });
}

/** Single-quote a string for safe use inside a POSIX shell command. */
export const sh = (s: string) => `'${String(s).replace(/'/g, `'\\''`)}'`;
