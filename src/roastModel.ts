/** Presentation-only entertainment score and multilingual roast engine.
 * Never a SonarQube metric, security assessment, or maintenance decision. */

export type RoastLanguage = 'en' | 'kn' | 'hi' | 'te'
type RoastSeverity = 'critical' | 'high' | 'medium' | 'low'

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

type VerdictCopy = Record<RoastTier, string>

interface LanguagePack {
  verdicts: VerdictCopy
  roles: Record<'SCOUT' | 'REPAIR' | 'GUARDIAN' | 'ANALYST', string>
  headlines: Record<'missing' | 'blocked' | 'clean' | 'low' | 'medium' | 'high' | 'critical', readonly string[]>
  openers: {
    missing: readonly string[]
    blocked: readonly string[]
    clean: readonly string[]
    low: readonly string[]
    medium: readonly string[]
    high: readonly string[]
    critical: readonly string[]
  }
  multiOpenSuffix: readonly string[]
  validationPassedSuffix: readonly string[]
  validationFailedSuffix: readonly string[]
  networkSuffix: readonly string[]
  noEligibleSuffix: readonly string[]
  failuresSuffix: readonly string[]
  cleanFollowUp: readonly string[]
  formula: (counts: RoastCounts, complete: boolean, score: number | null) => string
  agentLine: {
    scoutMissing: string
    scoutClean: string
    scoutOpen: (n: number, c: RoastCounts) => string
    repairMissing: string
    repairNoneEligible: string
    repairNoneOpen: string
    repairAttempts: (n: number) => string
    guardianMissing: string
    guardianVerified: (n: number, rejected: number) => string
    guardianBlocked: (blocked: number) => string
    analystMissing: string
    analystClean: string
    analystFailures: (failures: number, recoveries: number) => string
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

function fmtCounts(open: number, c: RoastCounts) {
  const parts: string[] = []
  if (c.critical > 0) parts.push(`${c.critical} critical`)
  if (c.high > 0) parts.push(`${c.high} high`)
  if (c.medium > 0) parts.push(`${c.medium} medium`)
  if (c.low > 0) parts.push(`${c.low} low`)
  return parts.length ? `${open} (${parts.join(', ')})` : `${open}`
}

const enPack: LanguagePack = {
  verdicts: {
    missing: 'Evidence Missing',
    proud: 'Amma Is Proud',
    small: 'Small Scolding',
    kitchen: 'Kitchen Lecture',
    full: 'Full Morning Scolding',
    family: 'Family-Level Disappointment',
    emergency: 'Emergency Amma Intervention',
  },
  roles: { SCOUT: 'Inspector', REPAIR: 'Helper', GUARDIAN: 'Verifier', ANALYST: 'Witness' },
  headlines: {
    missing: [
      'Show the Scan First.',
      'Where Is the Actual Report?',
      'No Receipt, No Verdict.',
    ],
    blocked: [
      'Locked Outside Your Own Kitchen.',
      'The Session Stopped Halfway.',
      'Half-Done Is Still Not Done.',
    ],
    clean: [
      'Finally, Some Peace Over Morning Coffee.',
      'Zero Open Findings? Are You Feeling Alright?',
      'The Cleanest Thing You Have Built All Week.',
    ],
    low: [
      'Tiny Messes Still Need a Broom.',
      'Almost Neat, Not Quite Finished.',
      'Do Not Leave Crumbs on the Table.',
    ],
    medium: [
      'This Code Needs a Proper Sunday Cleanup.',
      'You Swept the Bugs Under the Carpet.',
      'Confidence High, Tidiness Medium.',
    ],
    high: [
      'Look at This Morning Surprise.',
      'You Stayed Up Late for This?',
      'Serious Issues Sitting Right in Plain Sight.',
    ],
    critical: [
      'Sit Down. We Need to Talk.',
      'Even the Pressure Cooker Has Fewer Red Flags.',
      'Call a Break Before Touching Another Feature.',
    ],
  },
  openers: {
    missing: [
      'You walked in asking for marks without bringing the answer sheet. Finish a complete scan with severity details first, then I will decide whether to smile or scold.',
      'There is no complete scan data here, so I am not going to invent drama out of thin air. Bring back actual findings and we will talk properly.',
      'No full evidence, no lecture. Even my complaints are based on facts—run the scan properly and come back.',
    ],
    blocked: [
      'This session hit a roadblock before finishing cleanly. Check what blocked it first instead of pretending everything went smoothly.',
      'The watch stopped at a blocked gate, so nobody gets to celebrate yet. Clear the obstacle and run a proper check.',
      'It is like closing the kitchen door halfway through cooking and calling dinner ready. Unblock the session first.',
    ],
    clean: [
      'Zero open findings in the latest scan? I had to check twice. Good work—keep this habit tomorrow too, do not relax just because I smiled once.',
      'For once I can drink my morning coffee without lecturing anyone. Clean scan, steady hands. Do not spoil it with a midnight shortcut.',
      'Look at this—no open findings on record. Quietly impressive! Now imagine if your desk looked half this organized.',
    ],
    low: [
      'Only small issues left, which means you were ninety percent responsible and then got bored right before finishing. Sweep them up properly.',
      'Minor findings are like wet towels on the bed—small on their own, irritating every single morning. Spend ten minutes and finish cleanly.',
      'Not bad at all, honestly, though those little warnings are staring at me like unwashed tea cups in the sink.',
    ],
    medium: [
      'When I ask you to clean your room, at least you hide the mess inside the cupboard. Here you left medium issues sitting right in the middle of the living room.',
      'This looks like a project where every quick fix became a permanent resident. Tidy up the backlog before adding one more shiny feature.',
      'You have the energy to stay up tweaking small things, yet the actual warnings are quietly throwing a party inside this repository.',
    ],
    high: [
      'You stayed awake late for this? Next time just sleep on time. Even your laptop deserves some peace after looking at these high-severity warnings.',
      'Look at that confidence! Serious issues are sitting right there on the report, and you are acting like you just finished building something spotless.',
      'I asked for careful maintenance, not a thriller novel. High-severity findings do not disappear just because you scroll past them fast.',
    ],
    critical: [
      'Stop everything and pull up a chair. Critical issues are sitting inside this codebase like cracks in a load-bearing wall. No new features until you fix the foundation.',
      'I have seen festival kitchens in better order than this report. You do not push past critical findings and hope nobody notices in the morning.',
      'If this repository were a bedroom, I would not even know where to set down a glass of water. Handle the critical issues first—politely, thoroughly, today.',
    ],
  },
  multiOpenSuffix: [
    'Multiple unresolved items at once means you kept postponing yesterday’s chores until they moved in together.',
    'Several open findings in one repository? That is not a backlog anymore, that is a stubborn pile of laundry.',
    'Leaving that many issues open together only makes the morning cleanup twice as loud.',
  ],
  validationPassedSuffix: [
    'Credit where it is due: at least a candidate cleared the checks—just remember, passing a check is still not a merged fix.',
    'One bright spot: a candidate passed validation. Still review it carefully before taking a victory lap.',
  ],
  validationFailedSuffix: [
    'And a candidate failed validation? Do not act surprised when shortcuts fail inspection.',
    'One attempt even got rejected by the checks—clearly the code did not appreciate being rushed.',
  ],
  networkSuffix: [
    'Even the network needed a breather during this session. Make sure you inspect the recovery notes.',
    'A temporary interruption showed up in the log too, so check what resumed cleanly and what still needs eyes.',
  ],
  noEligibleSuffix: [
    'Zero repair attempts were made because there were no eligible tasks—that is restraint, not failure.',
    'No automatic attempts ran on ineligible items, which is honestly the most sensible decision on this page.',
  ],
  failuresSuffix: [
    'And there are recorded failures sitting in the log—read them before hitting retry with blind hope.',
    'Failures happened during the run; ignoring the incident note will not make it evaporate.',
  ],
  cleanFollowUp: [
    'Enjoy the compliment while it lasts. I will check again tomorrow morning.',
    'Keep it tidy and nobody has to raise their voice.',
  ],
  formula: (counts, complete, score) => {
    if (!complete || score === null) {
      return 'Score unavailable because the latest scan lacks complete severity data.'
    }
    return `Entertainment score: (${counts.critical}×40) + (${counts.high}×20) + (${counts.medium}×10) + (${counts.low}×3), capped at 100.`
  },
  agentLine: {
    scoutMissing: 'No completed scan available to report on yet.',
    scoutClean: 'Zero open findings in the latest recorded scan. Nice and tidy.',
    scoutOpen: (n, c) => `${fmtCounts(n, c)} open findings in the latest scan.`,
    repairMissing: 'No repair attempt data was included in this report.',
    repairNoneEligible: 'Zero repair attempts recorded because no open findings needed repair.',
    repairNoneOpen: 'Zero repair attempts recorded. No eligible automatic changes were run.',
    repairAttempts: (n) => `${n} repair ${n === 1 ? 'attempt' : 'attempts'} recorded. Attempts are not merged fixes.`,
    guardianMissing: 'No validation outcome count was included in this report.',
    guardianVerified: (n, rejected) => `${n} verified ${n === 1 ? 'candidate' : 'candidates'}${rejected > 0 ? `, ${rejected} rejected` : ''}. A candidate is not a merged fix.`,
    guardianBlocked: (blocked) => `${blocked} ${blocked === 1 ? 'candidate remains' : 'candidates remain'} unverified and blocked from celebration.`,
    analystMissing: 'No failure log count was included in this report.',
    analystClean: 'No recorded failures during this session.',
    analystFailures: (failures, recoveries) => `${failures} recorded ${failures === 1 ? 'failure' : 'failures'}${recoveries > 0 ? ` and ${recoveries} recovery ${recoveries === 1 ? 'event' : 'events'}` : ''}. Review the timeline.`,
  },
  ui: {
    kicker: 'MORNING INSPECTION',
    scoreLabel: 'ROAST SCORE',
    entertainmentTag: 'PLAYFUL CODE SCORE · NOT SONARQUBE',
    formulaTooltip: 'Calculated from latest open findings: Critical × 40, High × 20, Medium × 10, Low × 3 (capped at 100). Missing data is never penalized.',
    hearAmma: 'Hear Amma',
    stopVoice: 'Stop voice',
    speaking: 'Speaking…',
    roastAgain: 'Roast Again',
    soundOn: 'Sound on',
    soundOff: 'Sound off',
    copyRoast: 'Copy roast',
    copied: 'Copied to clipboard.',
    copyFailed: 'Clipboard unavailable. Select and copy the text manually.',
    backToReport: 'Back to Professional Report',
    closeLabel: 'Close Morning Roast',
    footerNote: 'Playful presentation from recorded session evidence · Not a SonarQube rating or proof of merge.',
    noScore: 'Score unavailable',
    severityLabels: { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' },
  },
}

const knPack: LanguagePack = {
  verdicts: {
    missing: 'ಮಾಹಿತಿ ಅಪೂರ್ಣವಾಗಿದೆ',
    proud: 'ಅಮ್ಮ ಖುಷಿಯಾಗಿದ್ದಾಳೆ',
    small: 'ಸಣ್ಣ ಗದರಿಕೆ',
    kitchen: 'ಅಡುಗೆಮನೆ ಪಾಠ',
    full: 'ಬೆಳಗಿನ ಪೂರ್ಣ ಗದರಿಕೆ',
    family: 'ಮನೆಮಂದಿ ಮುಂದೆ ಮುಜುಗರ',
    emergency: 'ತುರ್ತು ಅಮ್ಮನ ಹಸ್ತಕ್ಷೇಪ',
  },
  roles: { SCOUT: 'ಪರಿಶೀಲಕ', REPAIR: 'ಸಹಾಯಕ', GUARDIAN: 'ದೃಢೀಕರಣ', ANALYST: 'ಸಾಕ್ಷಿ' },
  headlines: {
    missing: [
      'ಮೊದಲು ಸರಿಯಾದ ಸ್ಕ್ಯಾನ್ ತೋರಿಸು!',
      'ರಿಪೋರ್ಟ್ ಇಲ್ಲದೆ ತೀರ್ಪು ಹೇಗೆ?',
      'ಸಾಕ್ಷಿ ತಗೊಂಡು ಆಮೇಲೆ ಬಾ.',
    ],
    blocked: [
      'ಅರ್ಧದಲ್ಲೇ ನಿಂತ ಕೆಲಸ ಇದು.',
      'ಬಾಗಿಲು ಹಾಕಿಕೊಂಡು ಕೆಲಸ ಮುಗೀತು ಅಂತೀಯಾ?',
      'ಮೊದಲು ತಡೆಯನ್ನು ಸರಿಮಾಡು.',
    ],
    clean: [
      'ಪರವಾಗಿಲ್ಲ, ಇವತ್ತು ಕಾಫಿ ಶಾಂತವಾಗಿ ಕುಡಿಯಬಹುದು.',
      'ಸೊನ್ನೆ ಸಮಸ್ಯೆನಾ? ನಿಜವಾಗಿಯೂ ನಂಬಲಾಗ್ತಿಲ್ಲ!',
      'ಹೀಗೇ ಸ್ವಚ್ಛವಾಗಿ ಇಟ್ಟುಕೋ, ಅದೇ ದೊಡ್ಡ ವಿಷಯ.',
    ],
    low: [
      'ಸಣ್ಣ ಕಸ ಇದ್ದರೂ ಗುಡಿಸಬೇಕು.',
      'ಚೆನ್ನಾಗಿದೆ, ಆದ್ರೆ ಇನ್ನೂ ಪೂರ್ತಿ ಮುಗಿದಿಲ್ಲ.',
      'ಕೊನೆಯ ಹಂತದಲ್ಲಿ ಸೋಮಾರಿತನ ಯಾಕೆ?',
    ],
    medium: [
      'ಏನೋ ಇದು? ಮನೆ ಸ್ವಚ್ಛ ಮಾಡಿದ ಹಾಗಿದೆ!',
      'ಮಧ್ಯಮ ಸಮಸ್ಯೆಗಳು ಸಾಲುಗಟ್ಟಿ ನಿಂತಿವೆ.',
      'ಹೊಸ ಫೀಚರ್ ಬೇಡ, ಮೊದಲು ಇದನ್ನು ತಿದ್ದಿ.',
    ],
    high: [
      'ಇಷ್ಟು ಹೊತ್ತು ಕೂತು ಇದೇನಾ ಮಾಡಿದ್ದು?',
      'ದೊಡ್ಡ ತಪ್ಪು ಇಟ್ಕೊಂಡು ಇಷ್ಟೊಂದು ಧೈರ್ಯನಾ?',
      'ರಾತ್ರಿ ನಿದ್ದೆ ಕೆಡಿಸಿದ್ದು ಇದಕ್ಕಾಗಿಯೇ?',
    ],
    critical: [
      'ಮೊದಲು ಇಲ್ಲಿ ಕೂತುಕೋ, ಮಾತಾಡಬೇಕು.',
      'ಈ ಕೋಡ್ ನೋಡಿ ಕುಕ್ಕರ್ ಸಹ ಶಾಕ್ ಆಗುತ್ತೆ.',
      'ಬೇರೆ ಏನೂ ಮುಟ್ಟಬೇಡ, ಇದನ್ನೇ ಮೊದಲು ಸರಿಮಾಡು.',
    ],
  },
  openers: {
    missing: [
      'ಪರೀಕ್ಷೆ ಪೇಪರ್ ತೋರಿಸದೇ ಮಾರ್ಕ್ಸ್ ಕೇಳಿದರೆ ಹೇಗೆ? ಮೊದಲು ಪೂರ್ಣ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ತೀವ್ರತೆ ವಿವರ ತಗೊಂಡು ಬಾ, ಆಮೇಲೆ ಬೈಯಬೇಕೋ ಹೊಗಳಬೇಕೋ ನೋಡ್ತೀನಿ.',
      'ಇಲ್ಲಿ ಪೂರ್ಣ ದಾಖಲೆ ಇಲ್ಲ. ಇಲ್ಲದ ತಪ್ಪನ್ನು ಹುಟ್ಟಿಸಿ ಹೇಳೋ ಅಭ್ಯಾಸ ನನಗಿಲ್ಲ. ಸರಿಯಾಗಿ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ವಾಪಸ್ ಬಾ.',
      'ಮಾಹಿತಿ ಅರ್ಧಕ್ಕೆ ಇದ್ದರೆ ನನ್ನ ಗದರಿಕೆಯೂ ನಿಲ್ಲುತ್ತೆ. ಮೊದಲು ವರದಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸು.',
    ],
    blocked: [
      'ಕೆಲಸ ಅರ್ಧದಲ್ಲೇ ಅಡಚಣೆಯಿಂದ ನಿಂತಿದೆ. ಅಡುಗೆ ಅರ್ಧಕ್ಕೆ ಬಿಟ್ಟು ಊಟ ರೆಡಿ ಅಂತ ಹೇಳೋ ಹಾಗೆ ಆಗ್ಬೇಡ. ಮೊದಲು ತಡೆಯನ್ನು ಬಗೆಹರಿಸು.',
      'ಈ ಸೆಷನ್ ಮುಂದೆ ಹೋಗದೆ ಬ್ಲಾಕ್ ಆಗಿದೆ. ಏನಾಯ್ತು ಅಂತ ನೋಡಿ ಸರಿಪಡಿಸಿ, ಆಮೇಲೆ ಖುಷಿಪಡು.',
      'ದಾರಿ ಮುಚ್ಚಿದ್ದರೆ ವೇಗವಾಗಿ ಓಡಿ ಏನು ಪ್ರಯೋಜನ? ಮೊದಲು ಬ್ಲಾಕ್ ತೆಗೆದು ಸರಿಯಾಗಿ ಪರಿಶೀಲಿಸು.',
    ],
    clean: [
      'ಇತ್ತೀಚಿನ ಸ್ಕ್ಯಾನ್‌ನಲ್ಲಿ ಒಂದು ಸಮಸ್ಯೆಯೂ ಇಲ್ಲವಾ? ಎರಡು ಸಲ ನೋಡಿದೆ! ಶಹಭಾಷ್, ಇವತ್ತು ಬೆಳಗ್ಗೆ ನೆಮ್ಮದಿಯಿಂದ ಕಾಫಿ ಕುಡಿಯಬಹುದು. ನಾಳೆಯೂ ಹೀಗೇ ಇರಲಿ.',
      'ನಿನ್ನ ಕೋಡ್ ನೋಡಿ ಇವತ್ತು ಕೋಪ ಬರ್ತಿಲ್ಲ, ಆಶ್ಚರ್ಯ ಆಗ್ತಿದೆ! ಇದೇ ಶಿಸ್ತು ನಿನ್ನ ಮೇಜಿನ ಮೇಲೂ ಇದ್ದರೆ ಎಷ್ಟು ಚೆನ್ನಾಗಿರುತ್ತೆ.',
      'ಸೊನ್ನೆ ಓಪನ್ ಸಮಸ್ಯೆಗಳು—ಬಹಳ ಚೆನ್ನಾಗಿದೆ. ಆದ್ರೆ ಹೊಗಳಿದೆ ಅಂತ ರಾತ್ರಿ ಶಾರ್ಟ್‌ಕಟ್ ಹೊಡೆಯಬೇಡ.',
    ],
    low: [
      'ದೊಡ್ಡ ತಪ್ಪಿಲ್ಲ, ಆದ್ರೆ ಸಣ್ಣ ಸಣ್ಣ ಕಸ ಹಂಗೆ ಬಿಟ್ಟಿದ್ದೀಯಾ. ಹತ್ತು ನಿಮಿಷ ಕೊಟ್ಟು ಸ್ವಚ್ಛ ಮಾಡಿದರೆ ಕೈ ಸವೆದು ಹೋಗುತ್ತಾ?',
      'ಸಣ್ಣ ಎಚ್ಚರಿಕೆಗಳು ಸಿಂಕ್‌ನಲ್ಲಿ ಉಳಿದ ಟೀ ಕಪ್‌ಗಳ ಹಾಗೆ. ಈಗಲೇ ತೊಳೆದುಬಿಟ್ಟರೆ ಬೆಳಗ್ಗೆ ತಲೆನೋವು ಇರಲ್ಲ.',
      'ಕೆಲಸ ಚೆನ್ನಾಗಿಯೇ ಶುರುಮಾಡಿದ್ದೀಯಾ, ಕೊನೆಯ ಎರಡು ಹೆಜ್ಜೆ ಯಾಕೆ ಬಿಟ್ಟುಬಿಟ್ಟೆ? ಪೂರ್ತಿ ಮುಗಿಸು.',
    ],
    medium: [
      'ರೂಮ್ ಸ್ವಚ್ಛ ಮಾಡು ಅಂದರೆ ಕಸನ ಬೀರು ಒಳಗೆ ಮುಚ್ಚಿಡ್ತೀಯಾ. ಇಲ್ಲಿ ಮಧ್ಯಮ ಸಮಸ್ಯೆಗಳನ್ನ ಮಧ್ಯ ಹಾಲ್‌ನಲ್ಲೇ ಬಿಟ್ಟಿದ್ದೀಯಲ್ಲೋ!',
      'ಪ್ರತಿ ತಾತ್ಕಾಲಿಕ ಜೋಡಣೆ ಈಗ ಶಾಶ್ವತ ಸಮಸ್ಯೆಯಾಗಿಬಿಟ್ಟಿದೆ. ಮೊದಲು ಈ ಕೋಡ್ ಸರಿಮಾಡು, ಆಮೇಲೆ ದೊಡ್ಡ ಡೆವಲಪರ್ ಅಂತ ಹೇಳ್ಕೋ!',
      'ಚೆನ್ನಾಗಿರುವ ಬಟನ್ ಬಣ್ಣ ಬದಲಾಯಿಸಲು ಟೈಮ್ ಇದೆ, ಆದ್ರೆ ಈ ಮಧ್ಯಮ ಎಚ್ಚರಿಕೆಗಳನ್ನು ನೋಡೋಕೆ ಟೈಮ್ ಇಲ್ವಾ?',
    ],
    high: [
      'ಏನೋ ಇದು? ಇಷ್ಟು ಹೊತ್ತು ಕೂತು ಇದೇನಾ ಮಾಡಿದ್ದು? ಮೊದಲು ಈ ಕೋಡ್ ಸರಿಮಾಡು, ಆಮೇಲೆ ದೊಡ್ಡ ಡೆವಲಪರ್ ಅಂತ ಹೇಳ್ಕೋ!',
      'ಗಂಭೀರ ಸಮಸ್ಯೆಗಳು ಕಣ್ಣ ಮುಂದೆಯೇ ಕೂತಿವೆ, ನೀನು ಮಾತ್ರ ಏನೂ ಆಗಿಲ್ಲದ ಹಾಗೆ ತಿರುಗಾಡ್ತಿದ್ದೀಯಾ. ಇಂಥ ಧೈರ್ಯ ಎಲ್ಲಿಂದ ಬರುತ್ತೆ?',
      'ಇದಕ್ಕಾಗಿಯೇ ರಾತ್ರಿ ಎಚ್ಚರ ಇದ್ದದ್ದಾ? ಮುಂದಿನ ಸಲ ಬೇಗ ಮಲಗು. ನಿನ್ನ ಲ್ಯಾಪ್‌ಟಾಪ್‌ಗೂ ಸ್ವಲ್ಪ ನೆಮ್ಮದಿ ಬೇಕು.',
    ],
    critical: [
      'ಎಲ್ಲಾ ಕೆಲಸ ನಿಲ್ಲಿಸಿ ಇಲ್ಲಿ ಕೂತುಕೋ. ಗಂಭೀರ ಸಮಸ್ಯೆಗಳು ಗೋಡೆ ಬಿರುಕು ತರಹ ಬೆಳೆದಿವೆ. ಇವನ್ನು ಮುಗಿಸದೇ ಹೊಸ ಫೀಚರ್ ಹೆಸರೂ ಎತ್ತಬೇಡ.',
      'ಮದುವೆ ಆದಮೇಲೂ ನನ್ನ ಅಡುಗೆಮನೆ ಇಷ್ಟು ಗೊಂದಲ ಆಗಿರಲಿಲ್ಲ. ಇಷ್ಟು ದೊಡ್ಡ ತಪ್ಪುಗಳನ್ನು ಇಟ್ಟುಕೊಂಡು ಪ್ರಾಜೆಕ್ಟ್ ರೆಡಿ ಅಂತ ಯಾರಿಗೆ ಹೇಳ್ತೀಯಾ?',
      'ಈ ಕೋಡ್‌ಬೇಸ್‌ಗೆ ಈಗ ಮಾತುಕತೆ ಅಲ್ಲ, ತಕ್ಷಣದ ಶುದ್ಧೀಕರಣ ಬೇಕು. ಮೊದಲು ಕ್ರಿಟಿಕಲ್ ಸಮಸ್ಯೆಗಳನ್ನು ಶಾಂತವಾಗಿ ಸರಿಮಾಡು.',
    ],
  },
  multiOpenSuffix: [
    'ಹಲವು ಸಮಸ್ಯೆಗಳು ಒಟ್ಟಿಗೆ ಉಳಿದಿವೆ ಅಂದರೆ, ನಿನ್ನೆಯ ಕೆಲಸವನ್ನು ನಾಳೆಗೆ ತಳ್ಳಿ ತಳ್ಳಿ ಬೆಟ್ಟ ಮಾಡಿದ್ದೀಯಾ.',
    'ಒಂದೇ ಕಡೆ ಇಷ್ಟೊಂದು ಸಮಸ್ಯೆಗಳು ಕೂತಿದ್ದರೆ ಬೆಳಗಿನ ಕೆಲಸ ಎರಡು ಪಟ್ಟು ಆಗುತ್ತೆ.',
  ],
  validationPassedSuffix: [
    'ಒಂದು ಸಮಾಧಾನ: ಕ್ಯಾಂಡಿಡೇಟ್ ಪರೀಕ್ಷೆಯಲ್ಲಿ ಪಾಸ್ ಆಗಿದೆ. ಆದರೂ ಅದು ಇನ್ನೂ ಮರ್ಜ್ ಆದ ಫಿಕ್ಸ್ ಅಲ್ಲ ಅನ್ನೋದು ನೆನಪಿರಲಿ.',
    'ಪರೀಕ್ಷೆ ದಾಟಿದ ಅಭ್ಯರ್ಥಿ ಇದೆ—ಒಳ್ಳೆಯದು, ಆದರೆ ಕಣ್ಣು ಮುಚ್ಚಿ ಒಪ್ಪಿಕೊಳ್ಳಬೇಡ.',
  ],
  validationFailedSuffix: [
    'ಪರೀಕ್ಷೆಯಲ್ಲಿ ಒಂದು ಪ್ರಯತ್ನ ತಿರಸ್ಕೃತವಾಗಿದೆ—ತರಾತುರಿಯಲ್ಲಿ ಮಾಡಿದ ಕೆಲಸ ಹೀಗೇ ಆಗುತ್ತೆ.',
    'ಒಂದು ಕ್ಯಾಂಡಿಡೇಟ್ ವ್ಯಾಲ್ಯಿಡೇಶನ್ ಫೇಲ್ ಆಗಿದೆ. ಸ್ವಲ್ಪ ತಾಳ್ಮೆಯಿಂದ ಮತ್ತೆ ಪರಿಶೀಲಿಸು.',
  ],
  networkSuffix: [
    'ನಡುವೆ ನೆಟ್‌ವರ್ಕ್ ಕೂಡ ಸುಸ್ತಾಗಿ ನಿಂತಿತ್ತು. ರಿಕವರಿ ಲಾಗ್ ನೋಡೋದನ್ನ ಮರೆಯಬೇಡ.',
    'ತಾತ್ಕಾಲಿಕ ಸಂಪರ್ಕ ಅಡಚಣೆಯೂ ದಾಖಲಾಗಿದೆ; ಎಲ್ಲಾ ಹಂತಗಳನ್ನೂ ಒಮ್ಮೆ ಪರಿಶೀಲಿಸು.',
  ],
  noEligibleSuffix: [
    'ಯೋಗ್ಯವಾದ ಕೆಲಸ ಇಲ್ಲದ್ದಕ್ಕೆ ಯಾವುದೇ ದುರಸ್ತಿ ಪ್ರಯತ್ನ ನಡೆದಿಲ್ಲ—ಅದು ಸೋಲಲ್ಲ, ಬುದ್ಧಿವಂತ ತಾಳ್ಮೆ.',
    'ಸರಿಪಡಿಸಬಾರದ ವಿಷಯಗಳ ಮೇಲೆ ಸುಮ್ಮನೆ ಕೈ ಹಾಕಿಲ್ಲ; ಇದು ಒಳ್ಳೆಯ ಶಿಸ್ತು.',
  ],
  failuresSuffix: [
    'ಲಾಗ್‌ನಲ್ಲಿ ವೈಫಲ್ಯಗಳೂ ಕಾಣಿಸುತ್ತಿವೆ. ಸುಮ್ಮನೆ ಮತ್ತೆ ರನ್ ಮಾಡುವ ಮೊದಲು ಕಾರಣ ಓದು.',
    'ಕೆಲವು ಹಂತಗಳು ಫೇಲ್ ಆಗಿವೆ; ಅವುಗಳನ್ನು ಬಿಟ್ಟು ಮುಂದೆ ಹೋಗಬೇಡ.',
  ],
  cleanFollowUp: [
    'ಹೊಗಳಿಕೆ ಕೇಳಿ ತಲೆ ತಿರುಗಬೇಡ, ನಾಳೆ ಬೆಳಗ್ಗೆ ಮತ್ತೆ ನೋಡ್ತೀನಿ.',
    'ಇದೇ ರೀತಿ ಶಿಸ್ತು ಕಾಪಾಡಿಕೊಂಡ್ರೆ ಮನೆಯಲ್ಲಿ ಶಾಂತಿ ಇರುತ್ತೆ.',
  ],
  formula: (counts, complete, score) => {
    if (!complete || score === null) return 'ಪೂರ್ಣ ತೀವ್ರತೆ ಮಾಹಿತಿ ಇಲ್ಲದ ಕಾರಣ ಅಂಕ ಲಭ್ಯವಿಲ್ಲ.'
    return `ವಿನೋದ ಅಂಕ: (${counts.critical}×40) + (${counts.high}×20) + (${counts.medium}×10) + (${counts.low}×3), ಗರಿಷ್ಠ 100.`
  },
  agentLine: {
    scoutMissing: 'ಇನ್ನೂ ಪೂರ್ಣಗೊಂಡ ಸ್ಕ್ಯಾನ್ ಲಭ್ಯವಿಲ್ಲ.',
    scoutClean: 'ಇತ್ತೀಚಿನ ಸ್ಕ್ಯಾನ್‌ನಲ್ಲಿ ಯಾವುದೇ ಓಪನ್ ಸಮಸ್ಯೆ ಇಲ್ಲ.',
    scoutOpen: (n, c) => `ಇತ್ತೀಚಿನ ಸ್ಕ್ಯಾನ್‌ನಲ್ಲಿ ${n} ಓಪನ್ ಸಮಸ್ಯೆಗಳು (ಕ್ರಿಟಿಕಲ್ ${c.critical}, ಹೈ ${c.high}, ಮೀಡಿಯಂ ${c.medium}, ಲೋ ${c.low}).`,
    repairMissing: 'ದುರಸ್ತಿ ಪ್ರಯತ್ನದ ಮಾಹಿತಿ ಈ ವರದಿಯಲ್ಲಿಲ್ಲ.',
    repairNoneEligible: 'ಯಾವುದೇ ಸಮಸ್ಯೆ ಇಲ್ಲದ್ದಕ್ಕೆ ದುರಸ್ತಿ ಪ್ರಯತ್ನ ನಡೆಯಲಿಲ್ಲ.',
    repairNoneOpen: 'ಯೋಗ್ಯ ದುರಸ್ತಿ ಅವಕಾಶಗಳು ಇಲ್ಲದ್ದರಿಂದ ಯಾವುದೇ ಪ್ರಯತ್ನ ಮಾಡಲಿಲ್ಲ.',
    repairAttempts: (n) => `${n} ದುರಸ್ತಿ ಪ್ರಯತ್ನಗಳು ದಾಖಲಾಗಿವೆ. ಪ್ರಯತ್ನ ಎಂದರೆ ಮರ್ಜ್ ಆದ ಫಿಕ್ಸ್ ಅಲ್ಲ.`,
    guardianMissing: 'ದೃಢೀಕರಣ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ.',
    guardianVerified: (n, rejected) => `${n} ದೃಢೀಕೃತ ಕ್ಯಾಂಡಿಡೇಟ್${rejected > 0 ? `, ${rejected} ತಿರಸ್ಕೃತ` : ''}. ಇದು ಇನ್ನೂ ಮರ್ಜ್ ಆದ ಫಿಕ್ಸ್ ಅಲ್ಲ.`,
    guardianBlocked: (blocked) => `${blocked} ಕ್ಯಾಂಡಿಡೇಟ್‌ಗಳು ಇನ್ನೂ ದೃಢೀಕರಣಗೊಳ್ಳದೆ ತಡೆಹಿಡಿಯಲ್ಪಟ್ಟಿವೆ.`,
    analystMissing: 'ವೈಫಲ್ಯಗಳ ಲೆಕ್ಕ ಈ ವರದಿಯಲ್ಲಿಲ್ಲ.',
    analystClean: 'ಈ ಸೆಷನ್‌ನಲ್ಲಿ ಯಾವುದೇ ವೈಫಲ್ಯ ದಾಖಲಾಗಿಲ್ಲ.',
    analystFailures: (failures, recoveries) => `${failures} ವೈಫಲ್ಯಗಳು${recoveries > 0 ? ` ಮತ್ತು ${recoveries} ರಿಕವರಿ ಘಟನೆಗಳು` : ''} ದಾಖಲಾಗಿವೆ.`,
  },
  ui: {
    kicker: 'ಬೆಳಗಿನ ತಪಾಸಣೆ',
    scoreLabel: 'ಗದರಿಕೆ ಅಂಕ',
    entertainmentTag: 'ವಿನೋದಕ್ಕಾಗಿ ಮಾತ್ರ · ಸೋನಾರ್‌ಕ್ಯೂಬ್ ಅಂಕವಲ್ಲ',
    formulaTooltip: 'ಇತ್ತೀಚಿನ ಓಪನ್ ಸಮಸ್ಯೆಗಳ ಮೇಲೆ: ಕ್ರಿಟಿಕಲ್ × 40, ಹೈ × 20, ಮೀಡಿಯಂ × 10, ಲೋ × 3 (ಗರಿಷ್ಠ 100). ಮಾಹಿತಿ ಇಲ್ಲದಿದ್ದರೆ ದಂಡ ಇಲ್ಲ.',
    hearAmma: 'ಅಮ್ಮನ ಧ್ವನಿ ಕೇಳಿ',
    stopVoice: 'ಧ್ವನಿ ನಿಲ್ಲಿಸಿ',
    speaking: 'ಮಾತಾಡ್ತಿದ್ದಾಳೆ…',
    roastAgain: 'ಮತ್ತೊಮ್ಮೆ ಬೈಯಿ',
    soundOn: 'ಶಬ್ದ ಆನ್',
    soundOff: 'ಶಬ್ದ ಆಫ್',
    copyRoast: 'ಕಾಪಿ ಮಾಡಿ',
    copied: 'ಕ್ಲಿಪ್‌ಬೋರ್ಡ್‌ಗೆ ಕಾಪಿ ಆಯಿತು.',
    copyFailed: 'ಕಾಪಿ ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಪಠ್ಯವನ್ನು ಕೈಯಿಂದ ಆಯ್ಕೆ ಮಾಡಿ.',
    backToReport: 'ವೃತ್ತಿಪರ ವರದಿಗೆ ಹಿಂತಿರುಗಿ',
    closeLabel: 'ಮಾರ್ನಿಂಗ್ ರೋಸ್ಟ್ ಮುಚ್ಚಿ',
    footerNote: 'ದಾಖಲಾದ ಸೆಷನ್ ಸಾಕ್ಷ್ಯದ ಆಧಾರಿತ ವಿನೋದ ಪ್ರಸ್ತುತಿ · ಸೋನಾರ್‌ಕ್ಯೂಬ್ ರೇಟಿಂಗ್ ಅಲ್ಲ.',
    noScore: 'ಅಂಕ ಲಭ್ಯವಿಲ್ಲ',
    severityLabels: { critical: 'ಕ್ರಿಟಿಕಲ್', high: 'ಹೈ', medium: 'ಮೀಡಿಯಂ', low: 'ಲೋ' },
  },
}

const hiPack: LanguagePack = {
  verdicts: {
    missing: 'सबूत अभी अधूरा है',
    proud: 'अम्मा ख़ुश है',
    small: 'हल्की डाँट',
    kitchen: 'रसोई वाली क्लास',
    full: 'सुबह की पूरी डाँट',
    family: 'पूरे परिवार के सामने शर्मिंदगी',
    emergency: 'अम्मा का आपात हस्तक्षेप',
  },
  roles: { SCOUT: 'जाँचकर्ता', REPAIR: 'मददगार', GUARDIAN: 'सत्यापन', ANALYST: 'गवाह' },
  headlines: {
    missing: [
      'पहले असली रिपोर्ट लेकर आओ।',
      'बिना स्कैन के डाँट किस बात की?',
      'अधूरी कॉपी लेकर मत आओ।',
    ],
    blocked: [
      'काम बीच में अटक गया है।',
      'आधा काम पूरा नहीं कहलाता।',
      'पहले रुकावट हटाओ।',
    ],
    clean: [
      'वाह! आज सुबह की चाय शांति से पियूँगी।',
      'शून्य दिक्कतें? तबीयत तो ठीक है ना?',
      'ऐसी ही सफाई रोज़ रखी तो मज़ा आ जाए।',
    ],
    low: [
      'छोटा कचरा भी झाड़ू माँगता है।',
      'काम अच्छा है, बस आख़िरी सफ़ाई बाक़ी है।',
      'आख़िरी दो मिनट में आलस क्यों?',
    ],
    medium: [
      'अलमारी में छुपा हुआ कूड़ा बाहर आ गया।',
      'इतनी देर बैठकर यही सफाई की है?',
      'पहले गड़बड़ ठीक करो, फ़ीचर बाद में।',
    ],
    high: [
      'इतनी देर कंप्यूटर के सामने बैठकर यही किया है?',
      'बड़ी दिक्कतें सामने हैं और चेहरा देखो!',
      'अगली बार देर रात जागने से पहले सो जाना।',
    ],
    critical: [
      'सब छोड़ो और यहीं बैठो।',
      'प्रेशर कुकर भी इससे ज़्यादा शांत रहता है।',
      'अब नया कोड मत छूना, पहले इसे संभालो।',
    ],
  },
  openers: {
    missing: [
      'बिना उत्तर-पुस्तिका दिखाए नंबर माँगने चले आए? पहले पूरा स्कैन और गंभीरता का विवरण लाओ, फिर तय करूँगी कि मुस्कुराना है या डाँटना है।',
      'यहाँ पूरा डेटा नहीं है, और बिना सबूत के शिकायत करना मेरी आदत नहीं। सही स्कैन पूरा करो और फिर आना।',
      'जब तक पूरी रिपोर्ट न दिखे, तब तक मैं किसी पर बेवजह इल्ज़ाम नहीं लगाती। पहले जाँच पूरी करो।',
    ],
    blocked: [
      'यह सेशन बीच में ही अटक गया है। गैस बंद करके आधी पकी सब्ज़ी को खाना तैयार नहीं कहते—पहले रुकावट दूर करो।',
      'रिपोर्ट साफ़ कह रही है कि काम रुका हुआ है। इसे देखकर आगे बढ़ो, अनदेखा करके नहीं।',
      'रास्ता बंद है और तुम नतीजे का इंतज़ार कर रहे हो? पहले ब्लॉक हटाओ, फिर दोबारा जाँच चलाओ।',
    ],
    clean: [
      'ताज़ा स्कैन में एक भी खुली समस्या नहीं? मैंने दोबारा पढ़ा! बहुत बढ़िया—बस मेरी एक तारीफ़ सुनकर कल शॉर्टकट मत मार देना।',
      'आख़िरकार आज सुबह की चाय बिना लेक्चर के पी पाऊँगी। साफ़-सुथरा काम है; काश तुम्हारी मेज़ भी इतनी ही सँवरी होती।',
      'शून्य दिक्कतें दर्ज हैं—मन खुश हो गया। अब यही आदत रोज़ रखो, तो घर में शांति बनी रहेगी।',
    ],
    low: [
      'बड़ी समस्या नहीं है, पर छोटी-छोटी चेतावनियाँ यूँ ही छोड़ दी हैं। दस मिनट देकर सफ़ाई कर लोगे तो क्या बिगड़ जाएगा?',
      'ये हल्की चेतावनियाँ सिंक में छूटे चाय के कप जैसी हैं—देखने में छोटी, पर रोज़ सुबह खटकती हैं।',
      'अच्छी कोशिश थी, बस आख़िरी पाँच प्रतिशत धैर्य और दिखा देते तो काम एकदम चमक जाता।',
    ],
    medium: [
      'जब मैं कमरा साफ़ करने को कहती हूँ, तो कम से कम सामान अलमारी में छुपा देते हो। यहाँ मध्यम समस्याएँ बीच बैठक में सजा रखी हैं।',
      'इतनी देर कंप्यूटर के सामने बैठकर यही किया है? पहले ये गड़बड़ ठीक करो, फिर मुझे अपनी कोडिंग की तारीफ़ सुनाना!',
      'हर जल्दी वाला जोड़-तोड़ अब पक्की मुसीबत बन चुका है। नया फ़ीचर जोड़ने से पहले पुरानी लिस्ट तो हल्की करो।',
    ],
    high: [
      'इतनी देर कंप्यूटर के सामने बैठकर यही किया है? पहले ये गड़बड़ ठीक करो, फिर मुझे अपनी कोडिंग की तारीफ़ सुनाना!',
      'गंभीर चेतावनियाँ आँखों के सामने बैठी हैं और तुम्हारा आत्मविश्वास देखो—लगता है जैसे सारा शहर संवार आए हो।',
      'इसके लिए रात भर जागे थे? अगली बार समय पर सो जाना, कम से कम लैपटॉप को तो चैन मिलेगा।',
    ],
    critical: [
      'अब सब काम रोककर कुर्सी खींचो। गंभीर समस्याएँ दीवार की दरार की तरह बैठी हैं—नींव ठीक किए बिना ऊपर मंज़िल मत बनाओ।',
      'त्योहार की शाम भी मेरी रसोई इससे ज़्यादा तरतीब में रहती है। गंभीर दिक्कतों को नज़रअंदाज़ करके सुबह शांति से कोई नहीं बैठता।',
      'इस कोडबेस को अब बहाने नहीं, सीधी मरम्मत चाहिए। पहले क्रिटिकल दिक्कतें शांति और समझदारी से ठीक करो।',
    ],
  },
  multiOpenSuffix: [
    'एक साथ इतनी समस्याएँ खुली हैं—लगता है कल का काम रोज़ परसों पर टालते रहे हो।',
    'कई खुली दिक्कतें एक जगह जमा हो गई हैं; अब यह काम नहीं, कपड़ों का ढेर बन चुका है।',
  ],
  validationPassedSuffix: [
    'चलो एक अच्छी बात रही कि एक उम्मीदवार जाँच में पास हुआ—पर याद रखो, पास होना और मर्ज होना एक बात नहीं।',
    'सत्यापन में एक चीज़ तो सही निकली; फिर भी आख़िरी नज़र ख़ुद ज़रूर डालना।',
  ],
  validationFailedSuffix: [
    'और एक प्रयास जाँच में अटक भी गया—जल्दबाज़ी का नतीजा अक्सर यही होता है।',
    'एक उम्मीदवार सत्यापन में फेल हुआ है; आराम से देखकर फिर सुधारो।',
  ],
  networkSuffix: [
    'बीच में नेटवर्क भी थककर बैठ गया था—रिकवरी नोट पढ़ना मत भूलना।',
    'अस्थायी रुकावट लॉग में दर्ज है, इसलिए एक बार पूरा क्रम देख लेना।',
  ],
  noEligibleSuffix: [
    'कोई योग्य काम नहीं था इसलिए सुधार का प्रयास नहीं हुआ—यह नाकामी नहीं, समझदारी है।',
    'जहाँ हाथ नहीं डालना चाहिए था वहाँ नहीं डाला; यह अच्छी आदत है।',
  ],
  failuresSuffix: [
    'लॉग में विफलताएँ भी दर्ज हैं। बिना वजह दोबारा चलाने से पहले असली कारण पढ़ो।',
    'इस सेशन में कुछ विफलताएँ आईं; उन्हें अनदेखा मत करो।',
  ],
  cleanFollowUp: [
    'ज़्यादा खुशफहमी में मत आना, कल सुबह फिर रिपोर्ट देखूँगी।',
    'यूँ ही मन लगाकर काम करो तो डाँट की ज़रूरत ही नहीं पड़ेगी।',
  ],
  formula: (counts, complete, score) => {
    if (!complete || score === null) return 'पूरा गंभीरता डेटा न होने से स्कोर उपलब्ध नहीं है।'
    return `मज़ेदार स्कोर: (${counts.critical}×40) + (${counts.high}×20) + (${counts.medium}×10) + (${counts.low}×3), अधिकतम 100.`
  },
  agentLine: {
    scoutMissing: 'अभी कोई पूरा स्कैन उपलब्ध नहीं है।',
    scoutClean: 'ताज़ा स्कैन में शून्य खुली समस्याएँ हैं।',
    scoutOpen: (n, c) => `ताज़ा स्कैन में ${n} खुली समस्याएँ (क्रिटिकल ${c.critical}, हाई ${c.high}, मीडियम ${c.medium}, लो ${c.low})।`,
    repairMissing: 'इस रिपोर्ट में सुधार प्रयास का आँकड़ा नहीं दिया गया।',
    repairNoneEligible: 'कोई समस्या न होने से कोई सुधार प्रयास नहीं हुआ।',
    repairNoneOpen: 'कोई योग्य स्वचालित काम न होने से प्रयास नहीं चलाया गया।',
    repairAttempts: (n) => `${n} सुधार प्रयास दर्ज हुए। प्रयास को मर्ज हुआ सुधार मत समझना।`,
    guardianMissing: 'सत्यापन संख्या इस रिपोर्ट में उपलब्ध नहीं है।',
    guardianVerified: (n, rejected) => `${n} सत्यापित उम्मीदवार${rejected > 0 ? `, ${rejected} अस्वीकृत` : ''}। यह मर्ज हुआ फिक्स नहीं है।`,
    guardianBlocked: (blocked) => `${blocked} उम्मीदवार अभी असत्यापित और रुके हुए हैं।`,
    analystMissing: 'विफलताओं की संख्या इस रिपोर्ट में नहीं मिली।',
    analystClean: 'इस सेशन में कोई विफलता दर्ज नहीं हुई।',
    analystFailures: (failures, recoveries) => `${failures} विफलताएँ${recoveries > 0 ? ` और ${recoveries} रिकवरी घटनाएँ` : ''} दर्ज हुईं।`,
  },
  ui: {
    kicker: 'सुबह की जाँच',
    scoreLabel: 'डाँट स्कोर',
    entertainmentTag: 'मनोरंजन स्कोर · सोनारक्यूब रेटिंग नहीं',
    formulaTooltip: 'ताज़ा खुली समस्याओं से: क्रिटिकल × 40, हाई × 20, मीडियम × 10, लो × 3 (अधिकतम 100)। अधूरे डेटा पर कोई दंड नहीं।',
    hearAmma: 'अम्मा को सुनो',
    stopVoice: 'आवाज़ रोकें',
    speaking: 'बोल रही हैं…',
    roastAgain: 'फिर से डाँटो',
    soundOn: 'ध्वनि चालू',
    soundOff: 'ध्वनि बंद',
    copyRoast: 'कॉपी करें',
    copied: 'क्लिपबोर्ड पर कॉपी हो गया।',
    copyFailed: 'कॉपी नहीं हो सका। टेक्स्ट हाथ से चुनकर कॉपी करें।',
    backToReport: 'प्रोफेशनल रिपोर्ट पर लौटें',
    closeLabel: 'मॉर्निंग रोस्ट बंद करें',
    footerNote: 'दर्ज सेशन सबूत पर आधारित मनोरंजक प्रस्तुति · सोनारक्यूब स्कोर नहीं।',
    noScore: 'स्कोर उपलब्ध नहीं',
    severityLabels: { critical: 'क्रिटिकल', high: 'हाई', medium: 'मीडियम', low: 'लो' },
  },
}

const tePack: LanguagePack = {
  verdicts: {
    missing: 'ఆధారాలు పూర్తిగా లేవు',
    proud: 'అమ్మ గర్వపడుతోంది',
    small: 'చిన్న మందలింపు',
    kitchen: 'వంటగది పాఠం',
    full: 'ఉదయం పూర్తి తిట్లు',
    family: 'కుటుంబం ముందు పరువు పోయింది',
    emergency: 'అమ్మ అత్యవసర జోక్యం',
  },
  roles: { SCOUT: 'పరిశీలన', REPAIR: 'సహాయం', GUARDIAN: 'నిర్ధారణ', ANALYST: 'సాక్ష్యం' },
  headlines: {
    missing: [
      'ముందు పూర్తి స్కాన్ చూపించు!',
      'రిపోర్ట్ లేకుండా తీర్పు ఎలా?',
      'ఆధారం తీసుకుని మళ్లీ రా.',
    ],
    blocked: [
      'పని మధ్యలోనే ఆగిపోయింది.',
      'సగం పనిని పూర్తి అంటారా?',
      'ముందు అడ్డంకి తొలగించు.',
    ],
    clean: [
      'హమ్మయ్య! ఈరోజు కాఫీ ప్రశాంతంగా తాగొచ్చు.',
      'సున్నా సమస్యలా? నిజమేనా ఇది?',
      'ఇదే శుభ్రత రోజూ ఉంటే ఎంత బాగుంటుంది!',
    ],
    low: [
      'చిన్న చెత్త అయినా ఊడ్చాలి కదా.',
      'బాగానే ఉంది, కానీ చివరి మెరుగు మిగిలింది.',
      'చివర్లో ఆ బద్ధకం ఎందుకు?',
    ],
    medium: [
      'బీరువాలో దాచిన గందరగోళం బయటపడింది.',
      'ముందు ఈ కోడ్ సరిగ్గా చెయ్యి!',
      'కొత్త ఫీచర్లు ఆపి పాతవి శుభ్రం చెయ్యి.',
    ],
    high: [
      'ఏంట్రా ఇది? ఇంతసేపు కూర్చుని చేసింది ఇదేనా?',
      'పెద్ద తప్పులు పెట్టుకుని ఇంత ధైర్యమా?',
      'రాత్రి మేలుకుంది దీనికోసమేనా?',
    ],
    critical: [
      'అన్నీ ఆపి ముందు ఇక్కడ కూర్చో.',
      'కుక్కర్ కూడా ఇంత హడావుడి చేయదు.',
      'వేరే ఏమీ ముట్టకు, ముందు దీన్ని సరిచెయ్యి.',
    ],
  },
  openers: {
    missing: [
      'పరీక్ష పేపర్ చూపించకుండా మార్కులు అడిగితే ఎలా? ముందు పూర్తి స్కాన్ చేసి తీవ్రత వివరాలు తీసుకురా, అప్పుడు మెచ్చుకోవాలో మందలించాలో చూస్తా.',
      'ఇక్కడ పూర్తి సమాచారం లేదు. లేని తప్పులు సృష్టించి చెప్పే అలవాటు నాకు లేదు. సరైన స్కాన్ పూర్తి చేసి మళ్లీ రా.',
      'పూర్తి రిపోర్ట్ లేకపోతే నా మందలింపు కూడా ఆగిపోతుంది. ముందు ఆధారాలు తెచ్చుకో.',
    ],
    blocked: [
      'ఈ సెషన్ మధ్యలోనే బ్లాక్ అయి ఆగిపోయింది. స్టవ్ ఆపేసి సగం ఉడికిన కూరని భోజనం రెడీ అన్నట్టు చేయకు. ముందు అడ్డంకి తొలగించు.',
      'పని ముందుకెళ్లకుండా ఆగిందని రిపోర్ట్ చెబుతోంది. దాన్ని పరిష్కరించాకే సంతోషపడు.',
      'దారి మూసుకుపోతే పరుగెత్తి ఏం లాభం? ముందు బ్లాక్ తీసేసి మళ్లీ తనిఖీ చెయ్యి.',
    ],
    clean: [
      'తాజా స్కాన్‌లో ఒక్క సమస్య కూడా లేదా? రెండు సార్లు చూసుకున్నా! భేష్—కానీ ఒక్కసారి మెచ్చుకున్నానని రేపు షార్ట్‌కట్లు వెయ్యకు.',
      'ఈరోజు ఉదయం కాఫీ ఎవరినీ తిట్టకుండా తాగుతాను. చక్కగా శుభ్రం చేశావు—నీ బల్ల కూడా ఇంతే శుభ్రంగా ఉంటే బాగుండేది!',
      'సున్నా ఓపెన్ సమస్యలు. నిజంగా ఆనందంగా ఉంది; ఇదే క్రమశిక్షణను కొనసాగించు.',
    ],
    low: [
      'పెద్ద సమస్యలేమీ లేవు, కానీ చిన్న చిన్న హెచ్చరికలను అలాగే వదిలేశావు. పది నిమిషాలు ఇచ్చి శుభ్రం చేస్తే తరిగిపోతావా?',
      'చిన్న సమస్యలు సింక్‌లో మిగిలిపోయిన టీ కప్పుల్లాంటివి—ఇప్పుడే కడిగేస్తే పొద్దున తలనొప్పి ఉండదు.',
      'మొత్తం మీద బాగానే చేశావు, కానీ ఆఖరి ఐదు శాతం శ్రద్ధ కూడా చూపించు.',
    ],
    medium: [
      'గది శుభ్రం చేయమంటే కనీసం వస్తువుల్ని బీరువాలో దాస్తావు. ఇక్కడ మధ్యస్థ సమస్యల్ని హాల్ మధ్యలోనే వదిలేశావు!',
      'ఏంట్రా ఇది? ఇంతసేపు కంప్యూటర్ ముందు కూర్చుని చేసింది ఇదేనా? ముందు ఈ కోడ్ సరిగ్గా చెయ్యి, తర్వాత గొప్పలు చెప్పు!',
      'తొందరపాటులో చేసిన ప్రతి మార్పు ఇప్పుడు పర్మనెంట్ సమస్యగా కూర్చుంది. కొత్త పని మొదలుపెట్టే ముందు పాతది క్లియర్ చెయ్యి.',
    ],
    high: [
      'ఏంట్రా ఇది? ఇంతసేపు కంప్యూటర్ ముందు కూర్చుని చేసింది ఇదేనా? ముందు ఈ కోడ్ సరిగ్గా చెయ్యి, తర్వాత గొప్పలు చెప్పు!',
      'పెద్ద హెచ్చరికలు కళ్ల ముందే ఉన్నాయి, నువ్వు మాత్రం ఏమీ జరగనట్టు నవ్వుతున్నావు. ఆ ధైర్యం చూస్తే నాకే ఆశ్చర్యంగా ఉంది.',
      'దీనికోసమే రాత్రి ఆలస్యంగా పడుకున్నావా? వచ్చేసారి త్వరగా నిద్రపో, కనీసం ల్యాప్‌టాప్‌కైనా కాస్త ప్రశాంతత దొరుకుతుంది.',
    ],
    critical: [
      'ఇక అన్నీ పక్కన పెట్టి ఇక్కడ కూర్చో. క్రిటికల్ సమస్యలు గోడ పగుళ్లలా కనిపిస్తున్నాయి—పునాది సరిచేయకుండా కొత్త అంతస్తు కట్టకు.',
      'పండుగ రోజు కూడా నా వంటగది ఇంత గందరగోళంగా ఉండదు. ఇన్ని తీవ్రమైన తప్పులను వదిలి ప్రశాంతంగా ఎలా కూర్చున్నావు?',
      'ఈ కోడ్‌బేస్‌కి ఇప్పుడు సాకులు కాదు, తక్షణ మరమ్మత్తు కావాలి. ముందు క్రిటికల్ సమస్యల్ని జాగ్రత్తగా పరిష్కరించు.',
    ],
  },
  multiOpenSuffix: [
    'ఇన్ని సమస్యలు ఒకేసారి మిగిలిపోయాయంటే, నిన్నటి పనిని రేపటికి తోసేస్తూ కొండలా పేరుకుపోనిచ్చావన్నమాట.',
    'అనేక సమస్యలు ఒకేచోట ఉంటే ఉదయం పని రెట్టింపు అవుతుంది.',
  ],
  validationPassedSuffix: [
    'ఒక మంచి విషయం: ఒక క్యాండిడేట్ తనిఖీల్లో పాసైంది. అయినా అది ఇంకా మర్జ్ అయిన ఫిక్స్ కాదని గుర్తుపెట్టుకో.',
    'నిర్ధారణ దాటిన పని ఒకటి ఉంది—బాగుంది, కానీ చివరి సమీక్ష మర్చిపోకు.',
  ],
  validationFailedSuffix: [
    'ఒక ప్రయత్నం తనిఖీలో తిరస్కరించబడింది—తొందరపడిన పని ఇలాగే ఉంటుంది.',
    'నిర్ధారణ ఫెయిల్ అయిన అంశం ఉంది; ఓపికగా సరిచూసుకో.',
  ],
  networkSuffix: [
    'మధ్యలో నెట్‌వర్క్ కూడా విరామం తీసుకుంది—రికవరీ నోట్స్ తప్పకుండా చదువు.',
    'తాత్కాలిక కనెక్షన్ అంతరాయం లాగ్‌లో ఉంది; ఏది తిరిగి మొదలైందో సరిచూడు.',
  ],
  noEligibleSuffix: [
    'అర్హమైన పనులు లేకపోవడంతో రిపేర్ ప్రయత్నాలు జరగలేదు—అది ఓటమి కాదు, సమయస్ఫూర్తి.',
    'చేయాల్సిన అవసరం లేని చోట మార్పు చేయలేదు; ఇది మంచి క్రమశిక్షణ.',
  ],
  failuresSuffix: [
    'లాగ్‌లో వైఫల్యాలు కూడా కనిపిస్తున్నాయి. గుడ్డిగా మళ్లీ రన్ చేసే ముందు కారణం చదువు.',
    'కొన్ని దశలు విఫలమయ్యాయి; వాటిని పక్కన పెట్టకు.',
  ],
  cleanFollowUp: [
    'పొగడ్త విని గర్వపడకు, రేపు ఉదయం మళ్లీ చూస్తాను.',
    'ఇలాగే శుభ్రంగా పనిచేస్తే ఎవరూ అరవాల్సిన అవసరం ఉండదు.',
  ],
  formula: (counts, complete, score) => {
    if (!complete || score === null) return 'పూర్తి తీవ్రత సమాచారం లేనందున స్కోరు అందుబాటులో లేదు.'
    return `వినోద స్కోరు: (${counts.critical}×40) + (${counts.high}×20) + (${counts.medium}×10) + (${counts.low}×3), గరిష్టం 100.`
  },
  agentLine: {
    scoutMissing: 'పూర్తయిన స్కాన్ ఇంకా అందుబాటులో లేదు.',
    scoutClean: 'తాజా స్కాన్‌లో ఓపెన్ సమస్యలు లేవు.',
    scoutOpen: (n, c) => `తాజా స్కాన్‌లో ${n} ఓపెన్ సమస్యలు (క్రిటికల్ ${c.critical}, హై ${c.high}, మీడియం ${c.medium}, లో ${c.low}).`,
    repairMissing: 'ఈ రిపోర్ట్‌లో రిపేర్ ప్రయత్నాల సమాచారం లేదు.',
    repairNoneEligible: 'సమస్యలు లేకపోవడంతో రిపేర్ ప్రయత్నాలు జరగలేదు.',
    repairNoneOpen: 'అర్హమైన ఆటోమేటిక్ పనులు లేకపోవడంతో ప్రయత్నం జరగలేదు.',
    repairAttempts: (n) => `${n} రిపేర్ ప్రయత్నాలు నమోదయ్యాయి. ప్రయత్నం అంటే మర్జ్ అయిన ఫిక్స్ కాదు.`,
    guardianMissing: 'నిర్ధారణ సంఖ్య ఈ రిపోర్ట్‌లో లేదు.',
    guardianVerified: (n, rejected) => `${n} నిర్ధారించిన క్యాండిడేట్లు${rejected > 0 ? `, ${rejected} తిరస్కరించబడ్డాయి` : ''}. ఇది మర్జ్ అయిన ఫిక్స్ కాదు.`,
    guardianBlocked: (blocked) => `${blocked} క్యాండిడేట్లు ఇంకా నిర్ధారణ కాకుండా ఆగిపోయాయి.`,
    analystMissing: 'వైఫల్యాల సంఖ్య ఈ రిపోర్ట్‌లో లేదు.',
    analystClean: 'ఈ సెషన్‌లో వైఫల్యాలు నమోదు కాలేదు.',
    analystFailures: (failures, recoveries) => `${failures} వైఫల్యాలు${recoveries > 0 ? `, ${recoveries} రికవరీ ఘటనలు` : ''} నమోదయ్యాయి.`,
  },
  ui: {
    kicker: 'ఉదయం తనిఖీ',
    scoreLabel: 'మందలింపు స్కోరు',
    entertainmentTag: 'వినోద స్కోరు · సోనార్‌క్యూబ్ రేటింగ్ కాదు',
    formulaTooltip: 'తాజా ఓపెన్ సమస్యల ఆధారంగా: క్రిటికల్ × 40, హై × 20, మీడియం × 10, లో × 3 (గరిష్టం 100). లేని డేటాకు జరిమానా లేదు.',
    hearAmma: 'అమ్మ మాట విను',
    stopVoice: 'ఆపు',
    speaking: 'మాట్లాడుతోంది…',
    roastAgain: 'మళ్లీ తిట్టు',
    soundOn: 'సౌండ్ ఆన్',
    soundOff: 'సౌండ్ ఆఫ్',
    copyRoast: 'కాపీ చెయ్యి',
    copied: 'క్లిప్‌బోర్డ్‌లో కాపీ అయింది.',
    copyFailed: 'కాపీ కాలేదు. టెక్స్ట్‌ను చేతితో ఎంచుకుని కాపీ చెయ్యి.',
    backToReport: 'ప్రొఫెషనల్ రిపోర్ట్‌కి తిరిగి వెళ్లు',
    closeLabel: 'మార్నింగ్ రోస్ట్ మూయి',
    footerNote: 'నమోదైన సెషన్ ఆధారాలపై వినోద ప్రదర్శన · సోనార్‌క్యూబ్ రేటింగ్ కాదు.',
    noScore: 'స్కోరు అందుబాటులో లేదు',
    severityLabels: { critical: 'క్రిటికల్', high: 'హై', medium: 'మీడియం', low: 'లో' },
  },
}

const PACKS: Record<RoastLanguage, LanguagePack> = {
  en: enPack,
  kn: knPack,
  hi: hiPack,
  te: tePack,
}

export function getRoastUI(language: RoastLanguage) {
  return PACKS[language].ui
}

export function hasOpenCount(evidence: RoastEvidence) {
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

type Scenario = 'missing' | 'blocked' | 'clean' | 'low' | 'medium' | 'high' | 'critical'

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

function pickVariant<T>(items: readonly T[], random: () => number, exclude: Set<number>): { item: T; index: number } {
  if (items.length <= 1) return { item: items[0], index: 0 }
  const available: number[] = []
  for (let i = 0; i < items.length; i++) {
    if (!exclude.has(i)) available.push(i)
  }
  const pool = available.length > 0 ? available : items.map((_, i) => i)
  const chosen = pool[Math.floor(Math.max(0, Math.min(0.999999, random())) * pool.length)]
  return { item: items[chosen], index: chosen }
}

export function buildRoast(evidence: RoastEvidence, options: RoastOptions = {}): RoastResult {
  const language: RoastLanguage = options.language && Object.hasOwn(PACKS, options.language) ? options.language : 'en'
  const pack = PACKS[language]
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
  const headlines = pack.headlines[scenario]
  const openers = pack.openers[scenario]

  const suffixPools: (readonly string[])[] = []
  if (scenario === 'clean') {
    suffixPools.push(pack.cleanFollowUp)
  } else if (complete && (evidence.openFindings ?? 0) >= 3) {
    suffixPools.push(pack.multiOpenSuffix)
  }
  if ((evidence.rejectedCandidates ?? 0) > 0) {
    suffixPools.push(pack.validationFailedSuffix)
  } else if ((evidence.verifiedCandidates ?? 0) > 0) {
    suffixPools.push(pack.validationPassedSuffix)
  }
  if (hasNetworkInterruption(evidence)) {
    suffixPools.push(pack.networkSuffix)
  }
  if (complete && evidence.repairAttempts === 0 && (evidence.openFindings ?? 0) === 0) {
    suffixPools.push(pack.noEligibleSuffix)
  } else if ((evidence.failures ?? 0) > 0) {
    suffixPools.push(pack.failuresSuffix)
  }

  // Pick a combination not seen in excludeIds when multiple combinations exist.
  let bestId = ''
  let bestTitle = headlines[0]
  let bestOpener = openers[0]
  let bestSuffix = ''

  const maxAttempts = Math.max(8, headlines.length * openers.length)
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const h = pickVariant(headlines, random, new Set())
    const o = pickVariant(openers, random, new Set())
    const sPool = suffixPools.length > 0 ? suffixPools[attempt % suffixPools.length] : null
    const s = sPool ? pickVariant(sPool, random, new Set()) : null
    const candidateId = `${language}:${scenario}:${h.index}-${o.index}-${s ? s.index : 'x'}`
    bestId = candidateId
    bestTitle = h.item
    bestOpener = o.item
    bestSuffix = s ? s.item : ''
    if (!excluded.has(candidateId)) break
  }

  const verdict = bestSuffix ? `${bestOpener} ${bestSuffix}` : bestOpener

  const scoutText = !hasOpenCount(evidence)
    ? pack.agentLine.scoutMissing
    : evidence.openFindings === 0
      ? pack.agentLine.scoutClean
      : pack.agentLine.scoutOpen(evidence.openFindings!, counts)

  const repairText = evidence.repairAttempts === undefined
    ? pack.agentLine.repairMissing
    : evidence.repairAttempts === 0
      ? (evidence.openFindings === 0 ? pack.agentLine.repairNoneEligible : pack.agentLine.repairNoneOpen)
      : pack.agentLine.repairAttempts(evidence.repairAttempts)

  const guardianText = (evidence.blockedCandidates ?? 0) > 0 && (evidence.verifiedCandidates ?? 0) === 0
    ? pack.agentLine.guardianBlocked(evidence.blockedCandidates!)
    : evidence.verifiedCandidates === undefined
      ? pack.agentLine.guardianMissing
      : pack.agentLine.guardianVerified(evidence.verifiedCandidates, evidence.rejectedCandidates ?? 0)

  const analystText = evidence.failures === undefined
    ? pack.agentLine.analystMissing
    : evidence.failures === 0
      ? pack.agentLine.analystClean
      : pack.agentLine.analystFailures(evidence.failures, evidence.recoveries ?? 0)

  const lines: RoastAgentLine[] = [
    { agent: 'SCOUT', role: pack.roles.SCOUT, line: scoutText },
    { agent: 'REPAIR', role: pack.roles.REPAIR, line: repairText },
    { agent: 'GUARDIAN', role: pack.roles.GUARDIAN, line: guardianText },
    { agent: 'ANALYST', role: pack.roles.ANALYST, line: analystText },
  ]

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
    verdictLabel: pack.verdicts[tier],
    title: bestTitle,
    verdict,
    scenario,
    formulaText: pack.formula(counts, complete, score),
    outcomeNote: outcomeParts.join(' · '),
    lines,
  }
}
