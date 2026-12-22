import Database from 'better-sqlite3'
import { join } from 'node:path'
import type { ModelProvider } from '@future-agi/omega-core'
import { runCycle } from '../server/omega/workflow.ts'
import type { CrewPorts } from '../server/agents/crew.ts'
import type { Candidate, Draft } from '../server/domain/maintenance.ts'

export const target = { repositoryId: 123, repository: 'fixture/example', project: 'fixture_app', branch: 'main', base: 'a'.repeat(40) }
export const issue = { key: 'one', type: 'CODE_SMELL', component: 'fixture_app:src/flag.ts', severity: 'MINOR', rule: 'typescript:S1125', line: 7 }
export const head = 'b'.repeat(40)
export const analysis = { project: target.project, repositoryId: 123, head, pr: 1, analysisId: 'fixture-analysis',
  gate: 'OK' as const, check: 'success' as const }

// Offline fixture: requests the one tool offered by Omega. No paid model or remote service.
const provider: ModelProvider = {
  id: 'fixture', supports: ['text'],
  async generate(request) {
    if (request.tools.length !== 1 || request.messages.at(-1)?.role === 'tool') throw new Error('unexpected-tool-loop')
    const name = request.tools[0].name
    return { content: '', toolCalls: [{ id: `call_${name}`, name, arguments: {} }] }
  },
}

export async function fixture(dir: string, crash?: string, changes: Partial<CrewPorts> = {}, epoch = 'fixture-1', model = provider) {
  const database = new Database(join(dir, 'app.db'))
  const remote = new Database(join(dir, 'fixture-remote.db'))
  remote.exec('CREATE TABLE IF NOT EXISTS effects (kind TEXT PRIMARY KEY, receipt TEXT NOT NULL)')
  function effect<T extends Candidate | Draft>(kind: string, receipt: T, recover: boolean): T | null {
    if (recover) {
      const item = remote.prepare('SELECT receipt FROM effects WHERE kind=?').get(kind) as {receipt:string} | undefined
      return item ? JSON.parse(item.receipt) : null
    }
    // Duplicate publication is a hard error, not a simulated idempotent success.
    remote.prepare('INSERT INTO effects VALUES(?,?)').run(kind, JSON.stringify(receipt))
    if (crash === kind) process.kill(process.pid, 'SIGKILL')
    return receipt
  }
  const ports: CrewPorts = {
    async discover() { return [issue, issue] },
    async tirion(item, alias, recover) {
      return effect<Candidate>('tirion', { alias, task: item.task, base: target.base, head, session: 'sess_abcd', status: 'success' }, recover)
    },
    async validate() { return 'passed' },
    async draft(_candidate, recover) { return effect('draft', { head, repositoryId: 123, number: 1 }, recover) },
    async analysis() { return analysis },
    async currentHead() { return head },
    ...changes,
  }
  try {
    return await runCycle({ stateDir: dir, runsDir: join(dir, 'runs'), database, epoch, target, ports, provider: model,
      afterHandoff(role) {
        if (role === crash) process.kill(process.pid, 'SIGKILL')
      },
    })
  } finally {
    database.close()
    remote.close()
  }
}
