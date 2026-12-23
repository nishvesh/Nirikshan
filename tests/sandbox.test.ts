import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { allowedDiff, git, labTests, validateLab } from '../server/adapters/sandbox.ts'

let tempDir: string | undefined
afterEach(() => {
  if (tempDir) rmSync(tempDir, { recursive: true, force: true })
  tempDir = undefined
})

describe('isolated lab diff authorization', () => {
  it('accepts only bounded changes to the single authorized source file', () => {
    expect(allowedDiff('2\t1\tsrc/window.js\0', 'src/window.js')).toBe(true)
    expect(allowedDiff('150\t0\tsrc/window.js\0', 'src/window.js')).toBe(true)
    expect(allowedDiff('151\t0\tsrc/window.js\0', 'src/window.js')).toBe(false)
    expect(allowedDiff('0\t0\tsrc/window.js\0', 'src/window.js')).toBe(false)
    expect(allowedDiff('1\t0\tsrc/other.js\0', 'src/window.js')).toBe(false)
    expect(allowedDiff('1\t0\tsrc/window.js', 'src/window.js')).toBe(false)
    expect(allowedDiff('1\t0\tsrc/window.js\0src/extra.js\0', 'src/window.js')).toBe(false)
    expect(allowedDiff('1\t0\tsrc/window.js\0', 'src/other.js')).toBe(false)
  })

  it('uses non-interactive Git and rejects invalid repository roots', () => {
    tempDir = mkdtempSync(join(tmpdir(), 'nir-sandbox-git-'))
    expect(() => git(tempDir!, ['rev-parse', '--show-toplevel'])).toThrow()
    expect(() => git(tempDir!, ['status', '--short'])).toThrow()
  })

  it('rejects invalid revisions and unsafe candidates before lab execution', () => {
    expect(() => labTests('.', 'not-a-commit')).toThrow('invalid-commit')
    const head = git(process.cwd(), ['rev-parse', 'HEAD']).trim()
    expect(() => labTests(process.cwd(), head)).toThrow('non-regular-file')
    const candidate = { task: 'a'.repeat(64), base: 'b'.repeat(40), head: 'c'.repeat(40),
      session: 'sess_1234', alias: `nir-${'a'.repeat(64)}`, status: 'success' as const }
    expect(validateLab('.', { eligible: false, task: candidate.task, file: 'src/window.js' } as never, candidate)).toBe('unsafe')
    expect(validateLab('.', { eligible: true, task: 'wrong-task', file: 'src/window.js' } as never, candidate)).toBe('unsafe')
    expect(validateLab('.', { eligible: true, task: candidate.task, file: 'src/other.js' } as never, candidate)).toBe('unsafe')
    expect(validateLab(process.cwd(), { eligible: true, task: candidate.task, file: 'src/window.js' } as never,
      { ...candidate, head: git(process.cwd(), ['rev-parse', 'HEAD']).trim() })).toBe('unsafe')
    expect(() => validateLab('.', { eligible: true, task: candidate.task, file: 'src/window.js' } as never,
      { ...candidate, head: 'invalid' } as never)).toThrow()
  })
})
