import { spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { CommandSubagentRunner, LocalSandbox, createShellSubagentProfile } from '@future-agi/omega-core'
import { z } from 'zod'
import { limits, parseJson, ProofError, proofArgs, proofResult, unwrapOmega } from '../server/adapters/tirion-proof.ts'

const root = realpathSync(mkdtempSync(join(tmpdir(), 'nir-proof-')))
const workspace = join(root, 'fixture')
const file = join(workspace, 'challenge.txt')
const challenge = randomBytes(8).toString('hex')
const session = `nir-${randomUUID()}`
const start = new Date().toISOString()
const stages: object[] = []
const env = {
  HOME: homedir(), TMPDIR: root, OMEGA_NO_UPDATE_CHECK: '1',
  PATH: `${dirname(process.execPath)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
}
const timeoutMs = (limits.seconds + 10) * 1000
let phase = 'preflight'
let failure: string | undefined
let tirionVersion: string | undefined
let omegaVersion: string | undefined

function run(bin: string, args: string[], input = '') {
  const result = spawnSync(bin, args, { cwd: root, env, input, encoding: 'utf8', shell: false,
    timeout: timeoutMs + 5000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 })
  if (result.error || result.status !== 0) {
    if (result.error && 'code' in result.error && result.error.code === 'ETIMEDOUT') throw new ProofError('timeout')
    throw new ProofError('process-failed')
  }
  return result.stdout.trim()
}

function unchanged() {
  return lstatSync(workspace).isDirectory() && readdirSync(workspace).length === 1 &&
    lstatSync(file).isFile() && readFileSync(file, 'utf8') === challenge
}

function record(stdout: string, id: string, started: number, expectedSession?: string) {
  const result = proofResult(stdout, id, challenge, expectedSession)
  if (!unchanged()) throw new ProofError('fixture-changed')
  stages.push({ phase, at: new Date().toISOString(), durationMs: Date.now() - started, ...result })
  return result.session
}

try {
  mkdirSync(workspace, { mode: 0o700 })
  writeFileSync(file, challenge, { mode: 0o400, flag: 'wx' })
  const tirion = realpathSync(process.env.TIRION_BIN || join(homedir(), '.local/bin/tirion'))
  const omega = realpathSync('/opt/homebrew/bin/omega')
  tirionVersion = z.string().regex(/^tirion 0\.6\.0\.998\+810b44006d6a$/).parse(run(tirion, ['--version']))
  omegaVersion = z.literal('1.9.0').parse(run(omega, ['--version']))
  phase = 'subscription'
  const auth = parseJson(run(tirion, ['auth', 'status', 'chatgpt', '--json']))
  const route = z.object({ data: z.object({ statuses: z.tuple([z.object({
    section: z.literal('openai_codex'), profile: z.literal('chatgpt'), oauth_configured: z.literal(true),
  })]) }) })
  if (!route.safeParse(auth).success) throw new ProofError('subscription-unavailable')

  // Feed the controlled fixture through stdin. No agent gets a filesystem tool.
  const task = `Return only the following fixture value, no punctuation or explanation: ${readFileSync(file, 'utf8')}`
  phase = 'direct'
  const direct = `nir-${randomUUID()}`
  let started = Date.now()
  record(run(tirion, proofArgs(workspace, direct, false), task), direct, started)

  phase = 'omega-cli'
  const args = proofArgs(workspace, session, false)
  started = Date.now()
  const cli = parseJson(run(omega, ['subagent', 'run', '--command', tirion,
    ...args.flatMap(arg => ['--arg', arg]), '--cwd', root, '--store', join(root, 'sessions.json'),
    '--task', task, '--json']))
  const envelope = z.object({ status: z.literal('succeeded'), result: z.unknown() }).safeParse(cli)
  if (!envelope.success) throw new ProofError('invalid-omega-envelope')
  const canonicalId = record(unwrapOmega(envelope.data.result), session, started)

  // --resume-existing can silently start a new session. Require recall of the nonce, not just the ID.
  phase = 'omega-core-resume'
  const sandbox = new LocalSandbox({ mode: 'local', root, inheritEnv: false, env })
  const profile = createShellSubagentProfile({ id: 'tirion-readonly', command: tirion,
    args: proofArgs(workspace, session, true), timeoutMs })
  started = Date.now()
  const resumed = await new CommandSubagentRunner().run({ profile, sandbox, traceValueFree: true,
    task: 'Repeat only the fixture value you returned on the previous turn. Do not use tools.' })
  record(unwrapOmega(resumed), session, started, canonicalId)
} catch (error) {
  failure = error instanceof ProofError ? error.message : 'setup-or-runtime-error'
  process.exitCode = 1
} finally {
  let fixtureUnchanged = false
  try { fixtureUnchanged = unchanged() } catch { /* missing or inaccessible fixture fails closed */ }
  rmSync(root, { recursive: true })
  const dir = join('runs', session)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const receipt = { kind: 'readonly-transport-proof', start, end: new Date().toISOString(),
    tirionVersion, omegaVersion, limits, stages, fixtureUnchanged, failedAt: failure ? phase : undefined, failure,
    passed: !failure && fixtureUnchanged && stages.length === 3 }
  const path = join(dir, 'proof.json')
  writeFileSync(path, JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
  console.log(path, receipt)
  if (!receipt.passed) process.exitCode = 1
}
