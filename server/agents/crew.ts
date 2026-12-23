import { z } from 'zod'
import { analysisSchema, candidateSchema, decision, draftSchema, identity, issueSchema, prioritize,
  type Analysis, type Candidate, type Draft, type Finding, type Issue, type Target } from '../domain/maintenance.ts'
import type { Ledger } from '../persistence/ledger.ts'

// Only the trusted adapters receive capabilities. No issue text, model output, or user-supplied
// command selects a repository, test command or publishing credential.
export interface CrewPorts {
  discover(target: Target): Promise<Issue[]>
  tirion(finding: Finding, alias: string, recover: boolean): Promise<Candidate | null>
  validate(finding: Finding, candidate: Candidate): Promise<'passed' | 'unsafe' | 'failed'>
  draft(candidate: Candidate, recover: boolean): Promise<Draft | null>
  analysis(draft: Draft): Promise<Analysis | null>
  currentHead(draft: Draft): Promise<string>
}

const repair = z.object({ task: z.string(), candidate: candidateSchema }).nullable()
const review = z.object({
  status: z.enum(['no-candidate', 'blocked', 'rejected', 'human-review']),
  reason: z.enum(['no-eligible-work', 'monitor-only', 'unsafe', 'failed', 'gate']),
  draft: draftSchema.optional(), analysis: analysisSchema.nullable().optional(),
})
export const summary = z.object({
  findings: z.int().nonnegative(), attempts: z.int().nonnegative(), eligible: z.int().nonnegative(),
  decision: review, unresolved: z.int().nonnegative(),
})

export function crew(target: Target, db: Ledger, ports: CrewPorts, monitorOnly = false) {
  const findings = () => prioritize(target, db.get('scout', issueSchema.array()))
  const repairId = (task: string) => identity('tirion', task)
  return {
    async scout() {
      const queue = prioritize(target, await ports.discover(target))
      db.deliver('scout', queue.map(item => item.issue))
    },
    async repair() {
      if (monitorOnly) {
        db.deliver('repair', null)
        return
      }
      // At most one new repair per scan. Recover an interrupted attempt before looking for new work.
      const intents = db.events().filter(e => e.kind === 'tirion.intent')
      const item = findings().find(f => f.eligible && (intents.length
        ? intents.some(e => e.ref === repairId(f.task)) : !db.started(repairId(f.task))))
      if (!item) {
        if (intents.length) throw new Error('missing-repair-input')
        db.deliver('repair', null)
        return
      }
      const alias = `nir-${item.task}`
      const contract = candidateSchema.refine(c => c.task === item.task && c.alias === alias &&
        c.base === target.base && c.head !== target.base)
      const candidate = await db.operation('tirion', repairId(item.task), contract, async () => {
        const response = await ports.tirion(item, alias, false)
        if (!response) throw new Error('missing-tirion-receipt')
        return response
      }, () => ports.tirion(item, alias, true))
      db.deliver('repair', { task: item.task, candidate })
    },
    async guardian() {
      const handoff = db.get('repair', repair)
      if (monitorOnly && handoff) throw new Error('unexpected-repair')
      if (!handoff) {
        db.deliver('guardian', { status: 'no-candidate', reason: monitorOnly ? 'monitor-only' : 'no-eligible-work' })
        return
      }
      const { candidate, task } = handoff
      const item = findings().find(f => f.task === task && f.eligible)
      if (!item || candidate.task !== task || candidate.base !== target.base || candidate.alias !== `nir-${task}`) {
        throw new Error('inconsistent-candidate')
      }
      const validation = await ports.validate(item, candidate)
      if (validation !== 'passed') {
        db.deliver('guardian', review.parse({ status: 'rejected', reason: validation }))
        return
      }
      const contract = draftSchema.refine(d => d.repositoryId === target.repositoryId && d.head === candidate.head)
      const draft = await db.operation('draft', identity('draft', task, candidate.head), contract, async () => {
        const response = await ports.draft(candidate, false)
        if (!response) throw new Error('missing-draft-receipt')
        return response
      }, () => ports.draft(candidate, true))
      const analysis = analysisSchema.nullable().parse(await ports.analysis(draft))
      const status = decision(target, draft, analysis, await ports.currentHead(draft))
      db.deliver('guardian', { status, reason: 'gate', draft, analysis })
    },
    async analyst() {
      const queue = findings()
      const report = summary.parse({ findings: queue.length, unresolved: queue.length,
        attempts: db.events().filter(e => e.kind === 'tirion.receipt' || e.kind === 'tirion.reconciled').length,
        eligible: queue.filter(f => f.eligible).length, decision: db.get('guardian', review) })
      db.deliver('analyst', report)
    },
  }
}
