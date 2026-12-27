/**
 * WHICH COPY OF THE APP ANSWERS AT THIS ADDRESS? Asks the computer which program listens on the port and where it was
 * started from. A pass means something only for the code that was really running: an old copy that kept the port once
 * made seven runs count for code they never touched.
 *
 * Returns the folder, or null when it can't be told (another computer, a container, a program that doesn't show its
 * folder). Null is recorded as "unknown", never as "fine".
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000, windowsHide: true }).toString();
const slashes = (s) => s.replace(/\\/g, '/').toLowerCase();
export const inside = (dir, root) => `${slashes(path.resolve(dir))}/`.startsWith(`${slashes(path.resolve(root))}/`);

/**
 * The app's folder from the command lines of the program and the ones that started it (`lines`, nearest first): the
 * project itself when one of them names a path in it, else the folder that holds its node_modules.
 */
export function folderFrom(lines, project) {
  const here = `${slashes(path.resolve(project))}/`;
  for (const line of lines) if (slashes(line).split(/["\s=]+/).some((word) => word.startsWith(here)) || slashes(line).includes(`"${here}`)) return path.resolve(project);
  for (const line of lines) {
    for (const m of line.matchAll(/"([^"]+?)[\\/]node_modules[\\/]|((?:[A-Za-z]:)?[\\/][^\s"]*?)[\\/]node_modules[\\/]/g)) {
      const root = m[1] ?? m[2];
      if (!/nodejs$|[\\/]lib$|npm$|pnpm$|nvm/i.test(root)) return path.resolve(root); // not the package manager itself
    }
  }
  return null;
}

/** Programs that start a server for you; anything else above them (a terminal, an editor) says nothing about the app. */
const STARTERS = /^(node|npm|npx|pnpm|yarn|bun|deno|cmd|sh|bash|python\d*|ruby|java|php|dotnet)(\.exe)?$/i;

let cached;
export function servedFrom(baseUrl, project) {
  if (cached?.baseUrl === baseUrl) return cached.dir;
  let dir = null;
  try {
    const url = new URL(baseUrl);
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
      dir = process.platform === 'win32' ? onWindows(port, project) : onUnix(port, project);
    }
  } catch {
    dir = null;
  }
  cached = { baseUrl, dir };
  return dir;
}

function onWindows(port, project) {
  const script = `$o=(Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction Stop | Select-Object -First 1).OwningProcess; $r=@(); for($i=0; $i -lt 5 -and $o; $i++){ $p=Get-CimInstance Win32_Process -Filter "ProcessId=$o"; if(-not $p){break}; $r+=[pscustomobject]@{name=$p.Name; line=$p.CommandLine}; $o=$p.ParentProcessId }; ConvertTo-Json -Compress @($r)`;
  const chain = JSON.parse(run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script]));
  const list = Array.isArray(chain) ? chain : [chain];
  const until = list.findIndex((p, i) => i > 0 && !STARTERS.test(p.name ?? ''));
  return folderFrom((until < 0 ? list : list.slice(0, until)).map((p) => p.line ?? ''), project);
}

function onUnix(port, project) {
  const pid = run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']).split('\n')[0].trim();
  if (!pid) return null;
  const cwd = run('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn']).split('\n').find((l) => l.startsWith('n'))?.slice(1);
  if (cwd && cwd !== '/') return inside(cwd, project) ? path.resolve(project) : cwd;
  return folderFrom([run('ps', ['-o', 'args=', '-p', pid])], project);
}
