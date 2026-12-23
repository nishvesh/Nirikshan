import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fixture } from '../tests/fixture-crew.ts'

const [, , mode, dir, stage] = process.argv
if (mode === 'fixture-child') {
  await fixture(dir, stage)
} else {
  for (const boundary of ['tirion', 'draft', 'guardian']) {
    const root = mkdtempSync(join(tmpdir(), 'nir-recovery-'))
    try {
      const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'fixture-child', root, boundary],
        { encoding: 'utf8', timeout: 15000 })
      if (child.signal !== 'SIGKILL' || child.error) throw new Error(`fixture did not crash: ${child.stderr}`)
      const recovered = await fixture(root)
      const repeated = await fixture(root)
      if (recovered.recovery !== 'resumed' || repeated.recovery !== 'already-complete' ||
        recovered.report.decision.status !== 'human-review' || recovered.report.attempts !== 1) throw new Error('invalid recovery')
      console.log(JSON.stringify({ kind: 'offline-fixture', boundary, signal: child.signal,
        recovery: recovered.recovery, restart: repeated.recovery, attempts: recovered.report.attempts }))
    } finally {
      rmSync(root, { recursive: true })
    }
  }
}
