/** Presentation-only entertainment score and multilingual roast engine.
 * Never a SonarQube metric, security assessment, or maintenance decision. */

import enLocale from './roastLocales/en.json'
import hiLocale from './roastLocales/hi.json'
import knLocale from './roastLocales/kn.json'
import teLocale from './roastLocales/te.json'

export type RoastLanguage = 'en' | 'kn' | 'hi' | 'te'
type RoastSeverity = 'critical' | 'high' | 'medium' | 'low'
type Scenario = 'missing' | 'blocked' | 'clean' | 'low' | 'medium' | 'high' | 'critical'

export type RoastTier =
  | 'missing'
  | 'proud'
  | 'small'
  | 'kitchen'
  | 'full'
  | 'family'
  | 'emergency'

export interface RoastEvidence {
  scans: number
  openFindings: number | null
  severities: readonly (string | null)[] | null
  repairAttempts?: number
  verifiedCandidates?: number
  rejectedCandidates?: number
  blockedCandidates?: number
  failures?: number
  recoveries?: number
  sessionStatus?: string
  incidents?: readonly string[]
  elapsedSeconds?: number | null
}

export interface RoastOptions {
  language?: RoastLanguage
  excludeIds?: readonly string[]
  random?: () => number
}

export interface RoastLanguageMeta {
  code: RoastLanguage
  label: string
  nativeLabel: string
  locales: readonly string[]
}

export const ROAST_LANGUAGES: readonly RoastLanguageMeta[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', locales: ['en-IN', 'en-US', 'en-GB'] },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', locales: ['kn-IN', 'kn'] },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', locales: ['hi-IN', 'hi'] },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', locales: ['te-IN', 'te'] },
]

export const ROAST_WEIGHTS = { critical: 40, high: 20, medium: 10, low: 3 } as const

const aliases: Record<string, RoastSeverity> = {
  blocker: 'critical',
  critical: 'critical',
  high: 'high',
  major: 'medium',
  medium: 'medium',
  minor: 'low',
  low: 'low',
  info: 'low',
}

export interface RoastCounts {
  critical: number
  high: number
  medium: number
  low: number
}

export interface RoastAgentLine {
  agent: 'SCOUT' | 'REPAIR' | 'GUARDIAN' | 'ANALYST'
  role: string
  line: string
}

export interface RoastResult {
  id: string
  language: RoastLanguage
  counts: RoastCounts
  complete: boolean
  score: number | null
  tier: RoastTier
  verdictLabel: string
  title: string
  verdict: string
  scenario: string
  formulaText: string
  outcomeNote: string
  lines: RoastAgentLine[]
}

interface LocaleDictionary {
  verdicts: Record<RoastTier, string>
  roles: Record<'SCOUT' | 'REPAIR' | 'GUARDIAN' | 'ANALYST', string>
  headlines: Record<Scenario, readonly string[]>
  openers: Record<Scenario, readonly string[]>
  multiOpenSuffix: readonly string[]
  validationPassedSuffix: readonly string[]
  validationFailedSuffix: readonly string[]
  networkSuffix: readonly string[]
  noEligibleSuffix: readonly string[]
  failuresSuffix: readonly string[]
  cleanFollowUp: readonly string[]
  formulaUnavailable: string
  formulaTemplate: string
  agentTemplates: {
    scoutMissing: string
    scoutClean: string
    scoutOpen: string
    repairMissing: string
    repairNoneEligible: string
    repairNoneOpen: string
    repairAttemptOne: string
    repairAttemptMany: string
    guardianMissing: string
    guardianVerified: string
    guardianVerifiedWithRejected: string
    guardianBlockedOne: string
    guardianBlockedMany: string
    analystMissing: string
    analystClean: string
    analystFailure: string
    analystFailureWithRecovery: string
  }
  ui: {
    kicker: string
    scoreLabel: string
    entertainmentTag: string
    formulaTooltip: string
    hearAmma: string
    stopVoice: string
    speaking: string
    roastAgain: string
    soundOn: string
    soundOff: string
    copyRoast: string
    copied: string
    copyFailed: string
    backToReport: string
    closeLabel: string
    footerNote: string
    noScore: string
    severityLabels: Record<RoastSeverity, string>
  }
}

const LOCALES: Record<RoastLanguage, LocaleDictionary> = {
  en: enLocale,
  kn: knLocale,
  hi: hiLocale,
  te: teLocale,
}

function interpolate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''))
}

function fmtCounts(open: number, c: RoastCounts): string {
  const parts: string[] = []
  if (c.critical > 0) parts.push(`${c.critical} critical`)
  if (c.high > 0) parts.push(`${c.high} high`)
  if (c.medium > 0) parts.push(`${c.medium} medium`)
  if (c.low > 0) parts.push(`${c.low} low`)
  return parts.length ? `${open} (${parts.join(', ')})` : `${open}`
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm
}

export function getRoastUI(language: RoastLanguage) {
  return LOCALES[language].ui
}

export function hasOpenCount(evidence: RoastEvidence): boolean {
  return evidence.scans > 0 && evidence.openFindings !== null &&
    Number.isInteger(evidence.openFindings) && evidence.openFindings >= 0
}

export function tierForScore(score: number | null): RoastTier {
  if (score === null) return 'missing'
  if (score <= 10) return 'proud'
  if (score <= 30) return 'small'
  if (score <= 50) return 'kitchen'
  if (score <= 75) return 'full'
  if (score <= 90) return 'family'
  return 'emergency'
}

function detectScenario(evidence: RoastEvidence, complete: boolean, counts: RoastCounts): Scenario {
  if (!complete) return 'missing'
  if (evidence.sessionStatus?.toLowerCase() === 'blocked') return 'blocked'
  if (counts.critical > 0) return 'critical'
  if (counts.high > 0) return 'high'
  if (counts.medium > 0) return 'medium'
  if (counts.low > 0) return 'low'
  return 'clean'
}

function hasNetworkInterruption(evidence: RoastEvidence): boolean {
  if ((evidence.recoveries ?? 0) > 0) return true
  const text = (evidence.incidents ?? []).join(' ').toLowerCase()
  return /network|timeout|transient|retry|unavailable|interrupted|recovered/.test(text)
}

function pickVariant<T>(items: readonly T[], random: () => number): { item: T; index: number } {
  if (items.length <= 1) return { item: items[0], index: 0 }
  const chosen = Math.floor(Math.max(0, Math.min(0.999999, random())) * items.length)
  return { item: items[chosen], index: chosen }
}

function buildAgentLines(dict: LocaleDictionary, evidence: RoastEvidence, counts: RoastCounts): RoastAgentLine[] {
  const t = dict.agentTemplates
  const scoutText = !hasOpenCount(evidence)
    ? t.scoutMissing
    : evidence.openFindings === 0
      ? t.scoutClean
      : interpolate(t.scoutOpen, {
          open: evidence.openFindings!,
          count: fmtCounts(evidence.openFindings!, counts),
          critical: counts.critical,
          high: counts.high,
          medium: counts.medium,
          low: counts.low,
        })

  const repairText = evidence.repairAttempts === undefined
    ? t.repairMissing
    : evidence.repairAttempts === 0
      ? (evidence.openFindings === 0 ? t.repairNoneEligible : t.repairNoneOpen)
      : interpolate(evidence.repairAttempts === 1 ? t.repairAttemptOne : t.repairAttemptMany, {
          n: evidence.repairAttempts,
        })

  const blocked = evidence.blockedCandidates ?? 0
  const verified = evidence.verifiedCandidates
  const rejected = evidence.rejectedCandidates ?? 0
  const guardianText = blocked > 0 && (verified ?? 0) === 0
    ? interpolate(blocked === 1 ? t.guardianBlockedOne : t.guardianBlockedMany, { blocked })
    : verified === undefined
      ? t.guardianMissing
      : interpolate(rejected > 0 ? t.guardianVerifiedWithRejected : t.guardianVerified, {
          n: verified,
          rejected,
          candidateWord: plural(verified, 'candidate', 'candidates'),
        })

  const failures = evidence.failures
  const recoveries = evidence.recoveries ?? 0
  const analystText = failures === undefined
    ? t.analystMissing
    : failures === 0
      ? t.analystClean
      : interpolate(recoveries > 0 ? t.analystFailureWithRecovery : t.analystFailure, {
          failures,
          recoveries,
          failureWord: plural(failures, 'failure', 'failures'),
          recoveryWord: plural(recoveries, 'event', 'events'),
        })

  return [
    { agent: 'SCOUT', role: dict.roles.SCOUT, line: scoutText },
    { agent: 'REPAIR', role: dict.roles.REPAIR, line: repairText },
    { agent: 'GUARDIAN', role: dict.roles.GUARDIAN, line: guardianText },
    { agent: 'ANALYST', role: dict.roles.ANALYST, line: analystText },
  ]
}

export function buildRoast(evidence: RoastEvidence, options: RoastOptions = {}): RoastResult {
  const language: RoastLanguage = options.language && Object.hasOwn(LOCALES, options.language) ? options.language : 'en'
  const dict = LOCALES[language]
  const random = options.random ?? Math.random
  const excluded = new Set(options.excludeIds ?? [])

  const counts: RoastCounts = { critical: 0, high: 0, medium: 0, low: 0 }
  let unknown = 0
  for (const severity of evidence.severities ?? []) {
    const label = (severity ?? '').trim().toLowerCase()
    if (Object.hasOwn(aliases, label)) counts[aliases[label]]++
    else unknown++
  }

  const complete = hasOpenCount(evidence) && evidence.severities?.length === evidence.openFindings && unknown === 0
  const score = complete
    ? Math.min(
        100,
        counts.critical * ROAST_WEIGHTS.critical +
          counts.high * ROAST_WEIGHTS.high +
          counts.medium * ROAST_WEIGHTS.medium +
          counts.low * ROAST_WEIGHTS.low,
      )
    : null

  const tier = tierForScore(score)
  const scenario = detectScenario(evidence, complete, counts)
  const headlines = dict.headlines[scenario]
  const openers = dict.openers[scenario]

  const suffixPools: (readonly string[])[] = []
  if (scenario === 'clean') {
    suffixPools.push(dict.cleanFollowUp)
  } else if (complete && (evidence.openFindings ?? 0) >= 3) {
    suffixPools.push(dict.multiOpenSuffix)
  }
  if ((evidence.rejectedCandidates ?? 0) > 0) {
    suffixPools.push(dict.validationFailedSuffix)
  } else if ((evidence.verifiedCandidates ?? 0) > 0) {
    suffixPools.push(dict.validationPassedSuffix)
  }
  if (hasNetworkInterruption(evidence)) {
    suffixPools.push(dict.networkSuffix)
  }
  if (complete && evidence.repairAttempts === 0 && (evidence.openFindings ?? 0) === 0) {
    suffixPools.push(dict.noEligibleSuffix)
  } else if ((evidence.failures ?? 0) > 0) {
    suffixPools.push(dict.failuresSuffix)
  }

  let bestId = ''
  let bestTitle = headlines[0]
  let bestOpener = openers[0]
  let bestSuffix = ''

  const maxAttempts = Math.max(8, headlines.length * openers.length)
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const h = pickVariant(headlines, random)
    const o = pickVariant(openers, random)
    const sPool = suffixPools.length > 0 ? suffixPools[attempt % suffixPools.length] : null
    const s = sPool ? pickVariant(sPool, random) : null
    const candidateId = `${language}:${scenario}:${h.index}-${o.index}-${s ? s.index : 'x'}`
    bestId = candidateId
    bestTitle = h.item
    bestOpener = o.item
    bestSuffix = s ? s.item : ''
    if (!excluded.has(candidateId)) break
  }

  const verdict = bestSuffix ? `${bestOpener} ${bestSuffix}` : bestOpener
  const formulaText = !complete || score === null
    ? dict.formulaUnavailable
    : interpolate(dict.formulaTemplate, {
        critical: counts.critical,
        high: counts.high,
        medium: counts.medium,
        low: counts.low,
      })

  const outcomeParts: string[] = []
  if (evidence.sessionStatus) outcomeParts.push(evidence.sessionStatus)
  if ((evidence.verifiedCandidates ?? 0) > 0) outcomeParts.push(`${evidence.verifiedCandidates} verified`)
  if ((evidence.rejectedCandidates ?? 0) > 0) outcomeParts.push(`${evidence.rejectedCandidates} rejected`)
  if ((evidence.failures ?? 0) > 0) outcomeParts.push(`${evidence.failures} failed`)
  if ((evidence.recoveries ?? 0) > 0) outcomeParts.push(`${evidence.recoveries} recovered`)

  return {
    id: bestId,
    language,
    counts,
    complete,
    score,
    tier,
    verdictLabel: dict.verdicts[tier],
    title: bestTitle,
    verdict,
    scenario,
    formulaText,
    outcomeNote: outcomeParts.join(' · '),
    lines: buildAgentLines(dict, evidence, counts),
  }
}
