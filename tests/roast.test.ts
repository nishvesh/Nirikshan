import { describe, expect, it } from 'vitest'
import { buildRoast, ROAST_LANGUAGES, type RoastLanguage } from '../src/roastModel'
import { selectLocalVoice, splitSpeechChunks } from '../src/roastVoice'

const measured = (severities: string[], extra: Partial<Parameters<typeof buildRoast>[0]> = {}) =>
  buildRoast({ scans: 1, openFindings: severities.length, severities, ...extra }, { random: () => 0 })

describe('presentation-only multilingual Morning Roast engine', () => {
  it('uses verified zero findings with proud appreciation rather than fabricating issues', () => {
    const clean = buildRoast(
      { scans: 9, openFindings: 0, severities: [], repairAttempts: 0, verifiedCandidates: 0, failures: 0 },
      { language: 'en', random: () => 0 },
    )
    expect(clean.score).toBe(0)
    expect(clean.tier).toBe('proud')
    expect(clean.verdictLabel).toBe('Amma Is Proud')
    expect(clean.lines[0].line).toMatch(/Zero open findings/i)
    expect(clean.lines[1].line).toMatch(/no open findings needed repair/i)
    expect(clean.lines[2].line).toMatch(/not a merged fix/i)
    expect(clean.lines[3].line).toMatch(/No recorded failures/i)
  })

  it.each([
    [['MINOR'], 3, 'proud', 'Amma Is Proud'],
    [['HIGH'], 20, 'small', 'Small Scolding'],
    [['BLOCKER'], 40, 'kitchen', 'Kitchen Lecture'],
    [['critical', 'HIGH'], 60, 'full', 'Full Morning Scolding'],
    [['HIGH', 'HIGH', 'MEDIUM', 'MAJOR', 'medium', 'low', 'MINOR'], 76, 'family', 'Family-Level Disappointment'],
    [['BLOCKER', 'CRITICAL', 'CRITICAL'], 100, 'emergency', 'Emergency Amma Intervention'],
  ] as const)('scores %j with escalating verdict tier %s', (severities, score, tier, verdictLabel) => {
    expect(measured([...severities])).toMatchObject({ score, tier, verdictLabel })
  })

  it('groups supported severity names, normalizes case, and does not infer unknown severities', () => {
    expect(measured([' BLOCKER ', 'CRITICAL', 'HIGH', 'MAJOR', 'medium', 'MINOR', 'low', 'INFO']).counts)
      .toEqual({ critical: 2, high: 1, medium: 2, low: 3 })
  })

  it.each([
    { scans: 0, openFindings: 0, severities: [] },
    { scans: 1, openFindings: null, severities: [] },
    { scans: 1, openFindings: -1, severities: [] },
    { scans: 1, openFindings: 0, severities: null },
    { scans: 1, openFindings: 1, severities: [] },
    { scans: 1, openFindings: 1, severities: [null] },
    { scans: 1, openFindings: 1, severities: ['unknown'] },
    { scans: 1, openFindings: 1, severities: ['constructor'] },
  ])('withholds scores for incomplete evidence %j', evidence => {
    expect(buildRoast(evidence)).toMatchObject({ score: null, complete: false, tier: 'missing' })
  })

  it('removes generic banned headlines and generates all four native scripts', () => {
    const scripts: Record<RoastLanguage, RegExp> = {
      en: /[A-Za-z]/,
      kn: /[\u0C80-\u0CFF]/,
      hi: /[\u0900-\u097F]/,
      te: /[\u0C00-\u0C7F]/,
    }
    for (const { code } of ROAST_LANGUAGES) {
      const result = buildRoast(
        { scans: 1, openFindings: 4, severities: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'], failures: 1 },
        { language: code, random: () => 0 },
      )
      expect(result.title).not.toMatch(/ABSOLUTELY COOKED/i)
      expect(result.verdict).not.toMatch(/AYYO,\s*BETA/i)
      expect(result.title).toMatch(scripts[code])
      expect(result.verdict).toMatch(scripts[code])
      expect(result.verdictLabel).toMatch(scripts[code])
    }
  })

  it('handles blocked sessions, validation outcomes, and network interruptions', () => {
    const blocked = buildRoast(
      { scans: 1, openFindings: 1, severities: ['MEDIUM'], sessionStatus: 'blocked', blockedCandidates: 1 },
      { language: 'en', random: () => 0 },
    )
    expect(blocked.scenario).toBe('blocked')
    expect(blocked.lines[2].line).toMatch(/blocked|unverified/i)

    const interrupted = buildRoast(
      { scans: 1, openFindings: 1, severities: ['HIGH'], verifiedCandidates: 1, recoveries: 1,
        incidents: ['Transient network timeout'] },
      { language: 'en', random: () => 0 },
    )
    expect(interrupted.verdict).toMatch(/candidate|validation|network|interruption/i)
  })

  it('avoids immediate repetition when excludeIds are provided for Roast Again', () => {
    const evidence = { scans: 1, openFindings: 2, severities: ['HIGH', 'MEDIUM'] }
    const first = buildRoast(evidence, { language: 'en', random: () => 0 })
    const second = buildRoast(evidence, { language: 'en', excludeIds: [first.id], random: () => 0.45 })
    expect(second.id).not.toBe(first.id)
    expect(`${second.title} ${second.verdict}`).not.toBe(`${first.title} ${first.verdict}`)
  })

  it('does not equate attempts or verified candidates with merged fixes', () => {
    const result = buildRoast(
      { scans: 1, openFindings: 1, severities: ['HIGH'], repairAttempts: 1, verifiedCandidates: 1, failures: 2 },
      { language: 'en', random: () => 0 },
    )
    expect(result.lines.map(line => line.line)).toEqual([
      expect.stringContaining('1 (1 high)'),
      expect.stringContaining('Attempts are not merged fixes'),
      expect.stringContaining('not a merged fix'),
      expect.stringContaining('2 recorded failures'),
    ])
    expect(measured([]).lines[1].line).toMatch(/No repair attempt data/i)
  })
})

describe('local-only voice selection engine', () => {
  const voice = (name: string, lang: string, localService = true) =>
    ({ name, lang, localService } as SpeechSynthesisVoice)

  it('prefers local female voices for Kannada, Hindi, Telugu, and English', () => {
    const voices = [
      voice('Rishi', 'en-IN', true),
      voice('Samantha', 'en-US', true),
      voice('Remote EN', 'en-IN', false),
      voice('Soumya', 'kn-IN', true),
      voice('Lekha', 'hi-IN', true),
      voice('Geeta', 'te-IN', true),
    ]
    expect(selectLocalVoice(voices, 'kn').voice?.name).toBe('Soumya')
    expect(selectLocalVoice(voices, 'hi').voice?.name).toBe('Lekha')
    expect(selectLocalVoice(voices, 'te').voice?.name).toBe('Geeta')
    expect(selectLocalVoice(voices, 'en').voice?.lang).toBe('en-IN')
  })

  it('refuses remote-only voices and explains unsupported environments honestly', () => {
    expect(selectLocalVoice([voice('Cloud Voice', 'en-IN', false)], 'en')).toMatchObject({
      voice: null,
      reason: 'no-local-voice',
    })
    expect(selectLocalVoice(null, 'hi')).toMatchObject({
      voice: null,
      reason: 'unsupported',
    })
  })

  it('splits sentences cleanly across English and Devanagari punctuation', () => {
    expect(splitSpeechChunks('First sentence. Second one!')).toEqual(['First sentence.', 'Second one!'])
    expect(splitSpeechChunks('पहला वाक्य। दूसरा वाक्य।')).toEqual(['पहला वाक्य।', 'दूसरा वाक्य।'])
  })
})
