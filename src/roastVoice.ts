import { ROAST_LANGUAGES, type RoastLanguage } from './roastModel'

const FEMALE_VOICE_HINTS = [
  'soumya', 'geeta', 'lekha', 'veena', 'samantha', 'karen', 'moira', 'tessa',
  'vani', 'aditi', 'raveena', 'kajal', 'kalpana', 'heera', 'swara', 'neerja',
  'sapna', 'shruti', 'zira', 'aria', 'jenny', 'ava', 'emma', 'female', 'woman',
]

export interface SelectedVoiceInfo {
  voice: SpeechSynthesisVoice | null
  reason: 'ready' | 'unsupported' | 'no-local-voice'
  message: string
}

const LANGUAGE_VOICE_LABEL: Record<RoastLanguage, string> = {
  en: 'English',
  kn: 'Kannada (ಕನ್ನಡ)',
  hi: 'Hindi (हिन्दी)',
  te: 'Telugu (తెలుగు)',
}

const LANGUAGE_SPEECH_TUNING: Record<RoastLanguage, { rate: number; pitch: number }> = {
  en: { rate: 0.94, pitch: 1.06 },
  kn: { rate: 0.92, pitch: 1.04 },
  hi: { rate: 0.94, pitch: 1.05 },
  te: { rate: 0.92, pitch: 1.05 },
}

export function getSpeechTuning(language: RoastLanguage) {
  return LANGUAGE_SPEECH_TUNING[language]
}

export function getVoiceLocales(language: RoastLanguage): readonly string[] {
  return ROAST_LANGUAGES.find(item => item.code === language)?.locales ?? ['en-IN', 'en-US']
}

function normalizeLang(lang: string | undefined) {
  return (lang ?? '').replaceAll('_', '-').toLowerCase()
}

function isFemaleHint(voice: SpeechSynthesisVoice) {
  const name = (voice.name ?? '').toLowerCase()
  return FEMALE_VOICE_HINTS.some(hint => name.includes(hint))
}

function scoreVoice(voice: SpeechSynthesisVoice, locales: readonly string[]): number {
  const vLang = normalizeLang(voice.lang)
  let langScore = -1
  for (let i = 0; i < locales.length; i++) {
    const target = normalizeLang(locales[i])
    if (vLang === target) {
      langScore = (locales.length - i) * 20
      break
    }
    const base = target.split('-')[0]
    if (vLang === base || vLang.startsWith(`${base}-`)) {
      langScore = (locales.length - i) * 10
      break
    }
  }
  if (langScore < 0) return -1
  // Prefer local, exact-locale, female-sounding voices.
  const femaleBonus = isFemaleHint(voice) ? 8 : 0
  return langScore + femaleBonus
}

/** Strict local-only voice selection: never routes text to remote/online speech providers. */
export function selectLocalVoice(
  voices: readonly SpeechSynthesisVoice[] | null | undefined,
  language: RoastLanguage,
): SelectedVoiceInfo {
  if (!voices) {
    return {
      voice: null,
      reason: 'unsupported',
      message: `Speech synthesis is not available in this browser. Read the ${LANGUAGE_VOICE_LABEL[language]} roast below.`,
    }
  }
  const locales = getVoiceLocales(language)
  const candidates = voices
    .filter(item => item.localService === true)
    .map(voice => ({ voice, score: scoreVoice(voice, locales) }))
    .filter(item => item.score >= 0)
    .sort((a, b) => b.score - a.score)

  if (candidates.length === 0) {
    return {
      voice: null,
      reason: 'no-local-voice',
      message: `No local ${LANGUAGE_VOICE_LABEL[language]} voice is installed on this device. Your text is not sent to any online service—read Amma’s roast below.`,
    }
  }
  return {
    voice: candidates[0].voice,
    reason: 'ready',
    message: '',
  }
}

export function getSynthesis(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) return null
  return window.speechSynthesis
}

/** Loads voices safely even when speechSynthesis.getVoices() starts empty. */
export function loadVoicesAsync(speech: SpeechSynthesis, timeoutMs = 900): Promise<SpeechSynthesisVoice[]> {
  const initial = speech.getVoices()
  if (initial.length > 0) return Promise.resolve(initial)
  return new Promise(resolve => {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      if (typeof speech.removeEventListener === 'function') {
        speech.removeEventListener('voiceschanged', handleChange)
      }
      resolve(speech.getVoices())
    }
    const handleChange = () => finish()
    if (typeof speech.addEventListener === 'function') {
      speech.addEventListener('voiceschanged', handleChange)
    }
    const timer = window.setTimeout(finish, timeoutMs)
  })
}

export function cancelSpeech(speech: SpeechSynthesis | null = getSynthesis()) {
  if (!speech) return
  try {
    speech.cancel()
  } catch {
    // Ignore browser teardown quirks.
  }
}

/** Split text into natural sentence chunks for slightly better motherly pacing. */
export function splitSpeechChunks(text: string): string[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  return trimmed
    .split(/(?<=[.!?।])\s+/u)
    .map(part => part.trim())
    .filter(Boolean)
}
