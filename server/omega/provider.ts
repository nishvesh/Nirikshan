import type Database from 'better-sqlite3'
import { createProviderFromModel, type ModelProvider } from '@future-agi/omega-core'
import { z } from 'zod'

const selector = 'gemini:gemini-3.5-flash-lite'
const outputLimit = 512
const requestLimit = 4 // one dispatch per role in the authorized single cycle; no retry credit
const requestBytes = 4096
const inputReviewLimit = 4096 // usage check after response, not a hard provider limit

// Only a host that verified the no-charge account may supply this route. No global
// provider discovery or gateway fallback. Count at the transport, including retries.
export function boundedGemini(db: Database.Database, session: string, model: string, apiKey: string,
  transport: typeof fetch = fetch): ModelProvider {
  if (model !== selector || !apiKey.trim()) throw new Error('approved-provider-missing')
  db.exec(`CREATE TABLE IF NOT EXISTS gemini_calls(id INTEGER PRIMARY KEY, session TEXT NOT NULL,
    at TEXT NOT NULL, input_tokens INTEGER, output_tokens INTEGER)`)
  const claim = db.transaction(() => {
    const row = db.prepare(`SELECT count(*) AS calls, count(input_tokens) AS accounted FROM gemini_calls WHERE session=?`)
      .get(session) as {calls:number;accounted:number}
    if (row.calls !== row.accounted || row.calls >= requestLimit) throw new Error('model-budget-exhausted')
    return db.prepare('INSERT INTO gemini_calls(session,at) VALUES(?,?)').run(session, new Date().toISOString()).lastInsertRowid
  })
  const provider = createProviderFromModel(selector, {
    apiKey, env: {}, oneKey: false, totalTimeoutMs: 45000,
    async fetch(url, init) {
      const endpoint = new URL(url instanceof Request ? url.url : url)
      if (endpoint.origin !== 'https://generativelanguage.googleapis.com' || typeof init?.body !== 'string' ||
          Buffer.byteLength(init.body) > requestBytes) throw new Error('model-request-blocked')
      const body = JSON.parse(init.body)
      if (body.model !== selector.split(':')[1] || body.stream || !Number.isInteger(body.max_tokens) ||
        body.max_tokens < 1 || body.max_tokens > outputLimit) throw new Error('model-limits-missing')
      const id = claim.immediate()
      const response = await transport(url, { ...init, redirect: 'error' })
      if (response.ok) {
        const { usage } = z.object({ usage: z.object({ prompt_tokens: z.int().nonnegative().max(inputReviewLimit),
          completion_tokens: z.int().nonnegative().max(outputLimit), total_tokens: z.int().nonnegative().max(inputReviewLimit + outputLimit) }) })
          .parse(await response.clone().json())
        if (usage.total_tokens !== usage.prompt_tokens + usage.completion_tokens) throw new Error('inconsistent-model-usage')
        db.prepare('UPDATE gemini_calls SET input_tokens=?,output_tokens=? WHERE id=?').run(usage.prompt_tokens, usage.completion_tokens, id)
      }
      return response
    },
  })
  if (!provider.honorsMaxOutputTokens) throw new Error('unsupported-provider-limits')
  return { id: provider.id, supports: ['text'], honorsMaxOutputTokens: true,
    generate: request => provider.generate({ ...request, maxOutputTokens: Math.min(request.maxOutputTokens ?? outputLimit, outputLimit) }) }
}
