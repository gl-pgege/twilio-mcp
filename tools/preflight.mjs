import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const results = [];

const run = (command, args) => {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
};

const probe = async (url) => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'manual' });
    if (response.ok) return { ok: true, detail: 'reachable, server is running' };
    if (response.status === 502 || response.status === 503) {
      return { ok: true, detail: 'tunnel is up (the server is not running yet)' };
    }
    return { ok: false, detail: `tunnel not reachable (HTTP ${response.status})` };
  } catch {
    return { ok: false, detail: 'tunnel not reachable (no response)' };
  }
};

const check = (level, name, ok, detail, fix) => results.push({ level, name, ok, detail, fix });

const nodeMajor = Number(process.versions.node.split('.')[0]);
const wantedNode = Number(readFileSync(join(root, '.nvmrc'), 'utf8').trim());
check(
  'error',
  'Node',
  nodeMajor === wantedNode,
  `found ${process.versions.node}, need ${wantedNode}`,
  `brew install node@${wantedNode} (or nvm/volta/fnm)`,
);

const yarn = run('yarn', ['--version']);
check(
  'error',
  'Yarn',
  !!yarn,
  yarn ? `found ${yarn}` : 'not found',
  'corepack enable (or npm i -g yarn)',
);

const docker = run('docker', ['--version']);
const dockerRunning =
  docker !== null && run('docker', ['info', '--format', '{{.ServerVersion}}']) !== null;
check(
  'error',
  'Docker',
  dockerRunning,
  !docker ? 'not installed' : dockerRunning ? docker : 'installed but not running',
  !docker
    ? 'Install Docker Desktop, OrbStack or Colima'
    : 'Start Docker Desktop / OrbStack / colima start',
);

const cloudflared = run('cloudflared', ['--version']);
const ngrok = run('ngrok', ['version']);
check(
  'warn',
  'Tunnel (cloudflared or ngrok)',
  !!(cloudflared || ngrok),
  cloudflared
    ? cloudflared.split('\n')[0]
    : ngrok
      ? ngrok
      : 'neither installed (not included with macOS)',
  'brew install cloudflared, then: cloudflared tunnel --url http://localhost:<PORT>',
);

const envPath = join(root, '.env');
const env = existsSync(envPath)
  ? Object.fromEntries(
      readFileSync(envPath, 'utf8')
        .split('\n')
        .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/))
        .filter(Boolean)
        .map(([, key, value]) => [key, value.replace(/^["']|["']$/g, '')]),
    )
  : null;
check('error', '.env', !!env, env ? 'found' : 'missing', 'yarn setup (copies .env.example)');

if (env) {
  const missing = (keys) => keys.filter((key) => !env[key]);
  const twilio = missing(['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']);
  check(
    'warn',
    'Twilio credentials',
    twilio.length === 0,
    twilio.length ? `empty: ${twilio.join(', ')} (calls are disabled)` : 'set',
    'Twilio Console → Account info, and Phone Numbers for the from-number',
  );
  const publicUrl = env.PUBLIC_URL ?? '';
  if (!/^https:\/\//.test(publicUrl)) {
    check(
      'warn',
      'PUBLIC_URL',
      false,
      publicUrl ? `${publicUrl} is not https` : 'empty (Twilio cannot reach the server)',
      'Start a tunnel and paste its https URL. Quick-tunnel URLs change on every restart',
    );
  } else {
    const reach = await probe(`${publicUrl.replace(/\/$/, '')}/api/health`);
    check(
      'warn',
      'PUBLIC_URL',
      reach.ok,
      `${publicUrl}: ${reach.detail}`,
      'Start the tunnel (cloudflared tunnel --url http://localhost:<PORT>) and paste its new https URL into PUBLIC_URL',
    );
  }
  check(
    'warn',
    'MCP_TOKEN',
    (env.MCP_TOKEN ?? '').length >= 16,
    env.MCP_TOKEN ? 'set' : 'empty (HTTP endpoint disabled; stdio still works)',
    'openssl rand -hex 24',
  );
  check(
    'warn',
    'ALLOWED_DESTINATIONS',
    !!env.ALLOWED_DESTINATIONS,
    env.ALLOWED_DESTINATIONS ? 'set' : 'empty (every call is blocked)',
    'Your number in E.164 (+14165550123), a prefix such as +1, or *',
  );
}

let errors = 0;
for (const { level, name, ok, detail, fix } of results) {
  const mark = ok ? 'ok  ' : level === 'error' ? 'FAIL' : 'warn';
  if (!ok && level === 'error') errors += 1;
  console.log(`${mark}  ${name}: ${detail}`);
  if (!ok) console.log(`      fix: ${fix}`);
}

if (errors) {
  console.log(`\n${errors} required prerequisite(s) missing. See "Before you start" in README.md.`);
  process.exit(1);
}
const warnings = results.filter((result) => !result.ok).length;
console.log(
  warnings
    ? `\nRequired prerequisites are in place. ${warnings} warning(s) above: calls may not work until they are fixed.`
    : '\nPrerequisites look good.',
);
