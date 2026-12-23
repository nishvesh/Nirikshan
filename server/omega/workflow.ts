import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, SqliteOmegaDurableTaskJournalStore,
  SqliteWorkflowRunStore, ToolRegistry, agentStep, defineWorkflow, inputStep, outputStep, toolStep,
  type ModelProvider } from '@future-agi/omega-core'
import { agent, tool } from '@future-agi/omega-sdk'
import { createMemoryEventLog, createMemoryScopeRef, createMemorySqliteEventStore } from '@future-agi/omega-memory'
import { crew, summary, type CrewPorts } from '../agents/crew.ts'
import { candidateSchema, draftSchema, identity, targetSchema, type Target } from '../domain/maintenance.ts'
import { ledger, type Role } from '../persistence/ledger.ts'

const roles = {
  scout: 'Discover and prioritize findings for the authorized revision',
  repair: 'Delegate one eligible repair to Tirion',
  guardian: 'Validate the candidate independently and check the exact head',
  analyst: 'Report only the persisted outcomes; a draft is never a fix',
} as const

interface Cycle {
  stateDir: string
  runsDir: string
  database: Database.Database
  epoch: string
  target: Target
  ports: CrewPorts
  provider?: ModelProvider // omitted for deterministic native tool steps
  maintenance?: boolean // explicit opt-in; ordinary tool cycles are read-only
  continuous?: boolean
  afterHandoff?: (role: Role) => void
}

export function unresolvedWorkflowIdentity(requested: string, candidates: Array<{id:string;status:string}>) {
  return candidates.find(run => run.id !== requested && run.status !== 'succeeded')
}

export async function runCycle(options: Cycle) {
  const { stateDir, database, epoch, ports, provider } = options
  const target = targetSchema.parse(options.target)
  if (!epoch || epoch.length > 100) throw new Error('invalid-epoch')
  const id = identity(provider ? 'cycle-v1' : options.maintenance ? 'maintenance-v1' : 'monitor-v1', target.repositoryId, target.project, target.branch, epoch)
  mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  // Dedicated SQLite writer lock, separate from application transactions. The OS releases it
  // on SIGKILL; there is never a stale lockfile to delete or a lease to steal from a slow writer.
  const lock = new Database(join(stateDir, 'worker-lock.db'), { timeout: 0 })
  const close: (() => void)[] = [() => lock.close()]
  try {
    lock.exec('BEGIN IMMEDIATE')
    const db = ledger(database, id)
    const dir = join(options.runsDir, id)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const flush = () => {
      const events = db.events().map(event => JSON.stringify(event) + '\n').join('')
      writeFileSync(join(dir, 'events.tmp'), events, { mode: 0o600, flush: true })
      renameSync(join(dir, 'events.tmp'), join(dir, 'events.jsonl'))
      const receipts = database.prepare('SELECT id,kind,started,finished,receipt FROM crew_operations WHERE run=? AND receipt IS NOT NULL')
        .all(id) as {id:string;kind:string;started:string;finished:string;receipt:string}[]
      for (const row of receipts) {
        if (row.kind !== 'tirion' && row.kind !== 'draft') continue
        const schema = row.kind === 'tirion' ? candidateSchema : draftSchema
        const receipt = schema.parse(JSON.parse(row.receipt))
        const folder = join(dir, 'receipts')
        mkdirSync(folder, { recursive: true, mode: 0o700 })
        const path = join(folder, `${row.kind}.json`)
        writeFileSync(`${path}.tmp`, JSON.stringify({ ...row, receipt }, null, 2) + '\n', { mode: 0o600, flush: true })
        renameSync(`${path}.tmp`, path)
      }
    }
    const store = await SqliteWorkflowRunStore.open(join(stateDir, 'workflows.db'))
    close.push(() => store.close())
    const journal = await SqliteOmegaDurableTaskJournalStore.open(join(stateDir, 'journal.db'))
    close.push(() => journal.close())
    const memory = createMemorySqliteEventStore({ databasePath: join(stateDir, 'memory.db') })
    close.push(() => memory.close?.())
    const log = createMemoryEventLog({ eventStore: memory, strictLoad: true })
    const input = { sessionId: id, input: { cycle: id, base: target.base, repository: target.repository } }
    const existing = await store.get(id)
    if (options.continuous) {
      const modes = ['cycle-v1', 'maintenance-v1', 'monitor-v1']
      const candidates = (await Promise.all(modes.map(mode => store.get(identity(mode, target.repositoryId, target.project, target.branch, epoch)))))
        .filter((run): run is NonNullable<typeof run> => !!run)
      const unresolved = unresolvedWorkflowIdentity(id, candidates)
      if (unresolved) throw new Error('continuous-workflow-recovery-blocked')
      const completedElsewhere = candidates.find(run => run.id !== id && run.status === 'succeeded')
      if (completedElsewhere) {
        flush()
        return { id: completedElsewhere.id, report: ledger(database, completedElsewhere.id).get('analyst', summary), recovery: 'already-complete' }
      }
    }
    if (existing && JSON.stringify(existing.input.input) !== JSON.stringify(input.input)) throw new Error('revision-changed')
    if (existing?.status === 'succeeded') {
      flush()
      return { id, report: db.get('analyst', summary), recovery: 'already-complete' }
    }
    const actions = crew(target, db, ports, !provider && !options.maintenance)
    const steps = (Object.keys(roles) as Role[]).map(role => {
      const capability = tool({ name: `perform_${role}`, description: roles[role],
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        async execute() {
          if (!db.has(role)) {
            await actions[role]()
            options.afterHandoff?.(role)
          }
          const ref = identity(id, role)
          if (!log.list().some(entry => entry.id === ref)) {
            log.append({ id: ref, kind: 'observe', producer: { id: role, source: 'runtime' },
              scope: createMemoryScopeRef({ id, scope: 'session', sessionId: id }),
              content: { data: { role, handoff: ref } } })
          }
          return { role, ref }
        },
      })
      if (!provider) return toolStep(role, capability, { arguments: {} })
      const worker = agent({ id: role, name: role, instructions: `${roles[role]}. Call your sole tool once with no arguments.`,
        model: provider.id, tools: [capability], skills: [], toolUseBehavior: 'stop_on_first_tool' })
      return agentStep(role, worker, { inline: true })
    })
    const graph = defineWorkflow({ name: 'nirikshan-crew-v1', steps: [inputStep(), ...steps, outputStep()] })
    const tools = new ToolRegistry({ validateInput: true })
    for (const capability of graph.tools) tools.register(capability)
    const runtime = new OmegaRuntime({ tools, providers: provider ? new ProviderRegistry().register(provider) : undefined })
    const checkpoint = existing?.run.checkpoints.at(-1)
    if (checkpoint) db.event('resumed', checkpoint.id)
    const startedAt = existing?.startedAt ?? new Date().toISOString()
    const runner = new AgentWorkflowRunner({ runtime, maxConcurrency: 1, maxSupersteps: 10,
      durability: 'sync', journal: { store: journal, runId: id },
      async onCheckpoint(cp, context) {
        for (const role of Object.keys(roles) as Role[]) {
          if (cp.completedNodeIds.includes(role) && !db.has(role)) throw new Error('missing-handoff')
        }
        await store.appendCheckpoint({ workflow: graph.workflow, input, runId: id, workflowId: context.workflowId,
          traceId: context.traceId, checkpoint: cp, startedAt, endedAt: cp.createdAt, supersteps: cp.superstep + 1,
          status: cp.phase === 'finished' ? 'succeeded' : 'waiting', isFirst: !existing && cp.superstep === 0 })
        db.event('checkpoint', cp.id)
        flush()
      },
    })
    const result = checkpoint ? await runner.resume(graph.workflow, input, { checkpoint }) : await runner.run(graph.workflow, input)
    if (result.status !== 'succeeded') throw new Error(`workflow-${result.status}`)
    return { id, report: db.get('analyst', summary), recovery: checkpoint ? 'resumed' : 'fresh' }
  } finally {
    for (const release of close.reverse()) release()
  }
}
