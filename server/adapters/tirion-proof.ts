import { z } from 'zod'

const defaultModel = 'gpt-6.3-astra'
export const limits = { requests: 1, outputTokens: 256, seconds: 45 } as const

// No tools: both the transport proof and the line-proposal adapter pass only data over stdin.
export function proofArgs(workspace: string, session: string, resume: boolean, model = defaultModel) {
  if (model !== defaultModel && model !== 'gpt-6-luna') throw new ProofError('unapproved-model')
  return [
    '--in-process', '--cd', workspace, '--prompt', '-', '--format', 'result-json',
    '--session-id', session, ...(resume ? ['--resume-existing'] : []),
    '--build-provider-profile', 'chatgpt', '--build-base-model', model, '--reasoning-effort', 'low',
    '--access', 'workspace', '--prompt-permission-mode', 'fail-on-ask', '--shell-sandbox', 'required',
    '--deny-tool', '*', '--no-subagents', '--no-memory-auto-save',
    '--max-model-requests', String(limits.requests), '--max-output-tokens', String(limits.outputTokens),
    '--timeout', String(limits.seconds),
  ]
}

function resultSchema(model: string) { return z.object({
  schema_version: z.literal(1), session_id: z.string().regex(/^sess_[0-9a-f]{4,64}$/), final_text: z.string(),
  exit_code: z.literal(0), exit_classification: z.literal('success'),
  outcome: z.object({ status: z.literal('completed') }),
  model_steps: z.literal(1), provider: z.literal('openai_codex'), effective_model: z.literal(model),
  sandbox_degraded: z.literal(false), approval_bypass: z.literal(false),
  tools: z.object({ calls: z.literal(0), denials: z.literal(0), errors: z.literal(0) }),
  permissions: z.object({ mode: z.literal('fail-on-ask'), auto_approved: z.literal(0), denied: z.literal(0) }),
  effective_restrictions: z.object({
    deny_patterns: z.tuple([z.literal('*')]), no_subagents: z.literal(true), no_memory_auto_save: z.literal(true),
    max_model_requests: z.literal(limits.requests), max_output_tokens: z.literal(limits.outputTokens),
  }),
  usage: z.object({
    pricing_status: z.array(z.object({ billing: z.literal('subscription'), provider_profile: z.literal('chatgpt') })).nonempty(),
    turn: z.object({ provider_request_attempts: z.literal(1), input_tokens: z.int().nonnegative(),
      output_tokens: z.int().positive().max(limits.outputTokens) }),
  }),
}) }

const supervised = z.object({
  status: z.literal('succeeded'), exitCode: z.literal(0), stdout: z.string(),
  timedOut: z.literal(false), cancelled: z.literal(false),
})

export class ProofError extends Error {}

export function parseJson(text: string): unknown {
  try { return JSON.parse(text) } catch { throw new ProofError('invalid-json') }
}

export function unwrapOmega(value: unknown) {
  const result = supervised.safeParse(value)
  if (!result.success) throw new ProofError('omega-worker-failed')
  return result.data.stdout
}

export function restrictedResult(stdout: string, alias: string, expectedSession?: string, model = defaultModel) {
  const raw = parseJson(stdout)
  const result = resultSchema(model).safeParse(raw)
  if (!result.success) {
    // Only schema-owned field paths and numeric usage, never the offending string values.
    const paths = result.error.issues.map(issue => issue.path.join('.')).slice(0, 8)
    const counts = z.object({ usage: z.object({ turn: z.object({
      output_tokens: z.int(), provider_request_attempts: z.int(),
    }) }) }).safeParse(raw)
    const usage = counts.success ? JSON.stringify(counts.data.usage.turn) : 'unknown'
    throw new ProofError(`invalid-tirion-result: ${paths.join(', ')}; usage=${usage}`)
  }
  const data = result.data
  if (expectedSession !== undefined && data.session_id !== expectedSession) throw new ProofError('session-mismatch')
  // Separate untrusted text from the only fields allowed in durable receipts.
  const receipt = {
    alias, session: data.session_id, provider: data.provider, model: data.effective_model, requests: data.model_steps,
    inputTokens: data.usage.turn.input_tokens, outputTokens: data.usage.turn.output_tokens,
    toolCalls: data.tools.calls, classification: data.exit_classification,
  }
  return { receipt, text: data.final_text.trim() }
}

export function proofResult(stdout: string, alias: string, challenge: string, expectedSession?: string, model = defaultModel) {
  const { receipt, text } = restrictedResult(stdout, alias, expectedSession, model)
  if (text !== challenge) throw new ProofError('challenge-mismatch')
  return receipt
}
