import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { candidateSchema, type Candidate, type Finding } from '../domain/maintenance.ts'

const image = 'node@sha256:df75aada7d777a1df91caffb68473c444bd6c9704280d878e6d66b4f638a58d3'
const source = 'src/window.js'
const manifest = {
  'test/window.test.js': '8f547a0c80f49c2e6802a4d8db5e36bea324d85097ddf1e6ce9b783e7d6a53df',
  'package.json': 'a01124230afce13312589ab28818e4002cf0b60105d3bd32ff0b33004691f001',
}

export function allowedDiff(numstat: string, expected: string) {
  // One authorized lab source only. -z makes renames, tabs and newlines unambiguous.
  const stat = /^(\d+)\t(\d+)\t(src\/window\.js)\0$/.exec(numstat)
  if (!stat || stat[3] !== expected) return false
  const lines = Number(stat[1]) + Number(stat[2])
  return lines > 0 && lines <= 150
}

export function git(root: string, args: string[], input?: string) {
  return execFileSync('git', ['--no-replace-objects', '-C', root, '-c', 'core.hooksPath=/dev/null', ...args], {
    env: { PATH: '/usr/bin:/bin:/opt/homebrew/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'https' },
    input, timeout: 15000, maxBuffer: 128 * 1024, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  })
}

export function labTests(root: string, revision: string) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error('invalid-commit')
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'nir-guardian-')))
  const name = `nir-test-${randomUUID()}`
  const env = { PATH: '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin', HOME: process.env.HOME }
  try {
    // Materialize committed blobs, never an agent's checkout, .git, symlinks or runtime files.
    for (const path of [source, ...Object.keys(manifest)]) {
      const mode = git(root, ['ls-tree', revision, '--', path])
      if (!mode.startsWith('100644 blob ')) throw new Error('non-regular-file')
      const contents = git(root, ['show', `${revision}:${path}`])
      if (contents.includes('\0') || contents.includes('\uFFFD')) throw new Error('binary-file')
      if (path !== source && createHash('sha256').update(contents).digest('hex') !== manifest[path as keyof typeof manifest]) {
        throw new Error('test-manifest-changed')
      }
      if (path.includes('/')) mkdirSync(join(dir, path.split('/')[0]), { mode: 0o755 })
      writeFileSync(join(dir, path), contents, { flag: 'wx', mode: 0o444 })
    }
    chmodSync(dir, 0o755)
    try {
      const output = execFileSync('docker', ['run', '--rm', '--pull=never', '--name', name,
        '--network=none', '--read-only', '--user=65534:65534', '--cap-drop=ALL', '--security-opt=no-new-privileges',
        '--cpus=1', '--memory=256m', '--pids-limit=48', '--tmpfs=/tmp:rw,noexec,nosuid,size=16m',
        '--mount', `type=bind,src=${dir},dst=/app,readonly`, '--workdir=/app', '--entrypoint=node', image,
        '--test', '--test-reporter=tap', 'test/window.test.js'], {
        env, encoding: 'utf8', timeout: 600000, killSignal: 'SIGKILL', maxBuffer: 65536, stdio: ['ignore', 'pipe', 'pipe'],
      })
      return /^# pass 4$/m.test(output) && /^# fail 0$/m.test(output)
    } catch {
      try { execFileSync('docker', ['kill', name], { env, timeout: 10000, stdio: 'ignore' }) } catch { /* already removed */ }
      return false
    }
  } finally { rmSync(dir, { recursive: true }) }
}

export function validateLab(root: string, item: Finding, candidate: Candidate) {
  const { base, head, task } = candidateSchema.parse(candidate)
  if (!item.eligible || item.task !== task || item.file !== source) return 'unsafe'
  if (git(root, ['show', '-s', '--format=%P', head]).trim() !== base) return 'unsafe'
  const diff = git(root, ['diff', '--no-renames', '--no-ext-diff', '--no-textconv', '--numstat', '-z', base, head])
  if (!allowedDiff(diff, item.file)) return 'unsafe'
  return labTests(root, head) ? 'passed' : 'failed'
}
