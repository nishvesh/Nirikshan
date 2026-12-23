import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { lineRepair, proposal, reserve } from '../server/adapters/repair.ts'
import { allowedDiff, git } from '../server/adapters/sandbox.ts'
import { prioritize } from '../server/domain/maintenance.ts'
import { proofArgs, proofResult, unwrapOmega } from '../server/adapters/tirion-proof.ts'

const result = {
  schema_version: 1, session_id: 'sess_abcd1234', final_text: 'challenge', exit_code: 0,
  exit_classification: 'success', outcome: { status: 'completed' }, model_steps: 1,
  provider: 'openai_codex', effective_model: 'gpt-6.3-astra', sandbox_degraded: false, approval_bypass: false,
  tools: { calls: 0, errors: 0, denials: 0 }, permissions: { mode: 'fail-on-ask', auto_approved: 0, denied: 0 },
  effective_restrictions: { deny_patterns: ['*'], no_memory_auto_save: true, no_subagents: true,
    max_model_requests: 1, max_output_tokens: 256 },
  usage: { pricing_status: [{ billing: 'subscription', provider_profile: 'chatgpt' }],
    turn: { input_tokens: 10, output_tokens: 3, provider_request_attempts: 1 } },
}

describe('restricted Tirion line proposals', () => {
  it('accepts only the exact semantic simplification, not extra code, paths or prose', () => {
    const line = '  if (paused !== true) return 1'
    expect(proposal(line, JSON.stringify({ line: '  if (!paused) return 1' }))).toBe('  if (!paused) return 1')
    for (const text of ['not-json', '{}', '{"line":"  if (paused) return 1"}', '{"line":"malicious()"}',
      '{"line":"  if (!paused) return 1","path":".env"}']) expect(() => proposal(line, text)).toThrow()
  })
  it('charges reservations before calls and fails closed on missing or exhausted limits', () => {
    const db = new Database(':memory:')
    try {
      expect(() => reserve(db, 's', 'no-ceiling', 0)).toThrow('invalid-input-allowance')
      for (let i = 0; i < 4; i++) reserve(db, 's', String(i), 16000)
      expect(() => reserve(db, 's', 'next', 16000)).toThrow('repair-budget-exhausted')
      for (let i = 0; i < 8; i++) reserve(db, 'other', `other-${i}`, 1000)
      expect(() => reserve(db, 'other', 'final', 1000)).toThrow('repair-budget-exhausted')
    } finally { db.close() }
  })
  it('materializes only the supplied line in a private bare Git object store and recovers without another request', async () => {
    const root = mkdtempSync(join(tmpdir(), 'nir-git-'))
    const db = new Database(':memory:')
    try {
      git(root, ['init', '--bare', '--template='])
      const blob = git(root, ['hash-object', '-w', '--stdin'], 'return paused === false\n').trim()
      git(root, ['update-index', '--add', '--cacheinfo', `100644,${blob},src/window.js`])
      const tree = git(root, ['write-tree']).trim()
      const base = git(root, ['-c', 'user.name=fixture', '-c', 'user.email=test@example.invalid', 'commit-tree', tree, '-m', 'fixture']).trim()
      const target = { repository: 'fixture/app', repositoryId: 5, base, branch: 'lab', project: 'fixture' }
      const [item] = prioritize(target, [{ key: 'a', rule: 'javascript:S1125', type: 'CODE_SMELL', component: 'fixture:src/window.js', severity: 'MINOR', line: 1 }])
      const invoke = vi.fn(async () => JSON.stringify({ ...result, final_text: '{"line":"return !paused"}' }))
      const repair = lineRepair(db, 'session', target, root, 5000, invoke)
      const alias = `nir-${item.task}`
      const over = { ...target, project: 'other' }
      const [other] = prioritize(over, [{ ...item.issue, component: 'other:src/window.js' }])
      const excess = lineRepair(db, 'over', over, root, 9, async () => JSON.stringify(result))
      await expect(excess(other, `nir-${other.task}`, false)).rejects.toThrow('reported-input-over-allowance')
      expect(db.prepare('SELECT input_tokens,receipt FROM repair_budget WHERE session=?').get('over')).toEqual({ input_tokens: 10, receipt: null })
      const candidate = await repair(item, alias, false)
      expect(await repair(item, alias, true)).toEqual(candidate)
      expect(invoke).toHaveBeenCalledTimes(1)
      expect(git(root, ['show', `${candidate!.head}:src/window.js`])).toBe('return !paused\n')
      expect(allowedDiff(git(root, ['diff', '--numstat', '-z', base, candidate!.head]), item.file)).toBe(true)
      expect(JSON.stringify(db.prepare('SELECT * FROM repair_budget').all())).not.toContain('paused')
    } finally { db.close(); rmSync(root, { recursive: true }) }
  })
})

describe('read-only Tirion proof', () => {
  it('keeps the workspace as a single argument and only resumes when requested', () => {
    const dir = '/tmp/fixture space; other'
    const args = proofArgs(dir, 'nir-test', false)
    expect(args[args.indexOf('--cd') + 1]).toBe(dir)
    expect(args[args.indexOf('--deny-tool') + 1]).toBe('*')
    expect(args).not.toContain('--resume-existing')
    expect(proofArgs(dir, 'nir-test', true)).toContain('--resume-existing')
    const lunaArgs = proofArgs(dir, 'nir-test', false, 'gpt-6-luna')
    expect(lunaArgs[lunaArgs.indexOf('--build-base-model') + 1]).toBe('gpt-6-luna')
    expect(() => proofArgs(dir, 'nir-test', false, 'unapproved-model')).toThrow('unapproved-model')
  })

  it('accepts only the exact Luna subscription model receipt when continuous mode selects Luna', () => {
    const luna = { ...result, effective_model: 'gpt-6-luna' }
    expect(proofResult(JSON.stringify(luna), 'nir-test', 'challenge', undefined, 'gpt-6-luna').model).toBe('gpt-6-luna')
    expect(() => proofResult(JSON.stringify(result), 'nir-test', 'challenge', undefined, 'gpt-6-luna')).toThrow('effective_model')
  })

  it('returns only sanitized receipt fields', () => {
    const text = JSON.stringify({ ...result, diagnostics: 'private' })
    expect(proofResult(text, 'nir-test', 'challenge')).toEqual({ alias: 'nir-test', session: 'sess_abcd1234', requests: 1,
      inputTokens: 10, outputTokens: 3, toolCalls: 0, classification: 'success',
      provider: 'openai_codex', model: 'gpt-6.3-astra' })
  })

  it.each([
    { permissions: { ...result.permissions, denied: 1 } }, { tools: { ...result.tools, calls: 1 } },
    { exit_code: 1 }, { outcome: { status: 'incomplete' } }, { session_id: 'other' }, { final_text: 'forgot' },
    { effective_restrictions: {} }, { sandbox_degraded: true }, { usage: {} }, { provider: 'other' },
  ])('rejects inconsistent evidence: %j', patch => {
    expect(() => proofResult(JSON.stringify({ ...result, ...patch }), 'nir-test', 'challenge')).toThrow()
  })

  it('requires the same canonical session even if the alias and answer match', () => {
    expect(() => proofResult(JSON.stringify(result), 'nir-test', 'challenge', 'sess_9999')).toThrow('session-mismatch')
  })

  it('does not echo malformed provider text', () => {
    expect(() => proofResult('secret', 'nir-test', 'challenge')).toThrow(/^invalid-json$/)
  })

  it('refuses a timed-out or cancelled supervisor even if stdout looks successful', () => {
    const worker = { status: 'succeeded', exitCode: 0, timedOut: false, cancelled: false, stdout: JSON.stringify(result) }
    expect(unwrapOmega(worker)).toBe(worker.stdout)
    expect(() => unwrapOmega({ ...worker, timedOut: true })).toThrow()
    expect(() => unwrapOmega({ ...worker, cancelled: true })).toThrow()
  })
})
