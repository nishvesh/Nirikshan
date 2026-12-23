import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, RotateCw, Square, Volume2, VolumeX, X, Info } from 'lucide-react'
import {
  buildRoast,
  getRoastUI,
  ROAST_LANGUAGES,
  type RoastEvidence,
  type RoastLanguage,
  type RoastResult,
} from './roastModel'
import {
  cancelSpeech,
  getSpeechTuning,
  getSynthesis,
  loadVoicesAsync,
  selectLocalVoice,
  splitSpeechChunks,
} from './roastVoice'
import './MorningRoast.css'

interface Props {
  evidence: RoastEvidence
  repository: string
  onClose: () => void
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function MorningRoast({ evidence, repository, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const speechToken = useRef(0)

  const [language, setLanguage] = useState<RoastLanguage>('en')
  const [recentIds, setRecentIds] = useState<string[]>([])
  const [roast, setRoast] = useState<RoastResult>(() => buildRoast(evidence, { language: 'en' }))
  const [animKey, setAnimKey] = useState(0)
  const [displayScore, setDisplayScore] = useState<number>(() =>
    prefersReducedMotion() ? (roast.score ?? 0) : 0,
  )
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [speechProgress, setSpeechProgress] = useState(0)
  const [voiceName, setVoiceName] = useState('')
  const [soundStatus, setSoundStatus] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const [showFormula, setShowFormula] = useState(false)

  const ui = useMemo(() => getRoastUI(language), [language])

  const stopVoice = useCallback(() => {
    speechToken.current += 1
    cancelSpeech()
    setIsSpeaking(false)
    setSpeechProgress(0)
  }, [])

  // Mount modal, focus close control, clean up speech & focus on close.
  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (element && !element.open) element.showModal()
    closeButton.current?.focus()
    return () => {
      speechToken.current += 1
      cancelSpeech()
      if (element?.open) element.close()
      previous?.focus()
    }
  }, [])

  // Animate score counter smoothly when roast opens or changes.
  useEffect(() => {
    const target = roast.score
    if (target === null || prefersReducedMotion()) return
    let frame = 0
    const duration = 700
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplayScore(Math.round(target * eased))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [roast.score, animKey])

  const shownScore = roast.score === null ? null : (prefersReducedMotion() ? roast.score : displayScore)

  // Keep voices listener warm without speaking automatically.
  useEffect(() => {
    const speech = getSynthesis()
    if (!speech || typeof speech.addEventListener !== 'function') return
    const handleVoices = () => {
      const info = selectLocalVoice(speech.getVoices(), language)
      setVoiceName(info.voice?.name ?? '')
    }
    handleVoices()
    speech.addEventListener('voiceschanged', handleVoices)
    return () => speech.removeEventListener('voiceschanged', handleVoices)
  }, [language])

  function playImpactIfEnabled() {
    if (!soundEnabled || !audio.current) return
    audio.current.currentTime = 0
    void audio.current.play().catch(() => {
      setSoundStatus('Impact sound unavailable on this device.')
    })
  }

  function handleLanguageChange(next: RoastLanguage) {
    if (next === language) return
    stopVoice()
    setSoundStatus('')
    setCopyStatus('')
    setLanguage(next)
    const nextRoast = buildRoast(evidence, { language: next, excludeIds: recentIds })
    setRoast(nextRoast)
    setRecentIds(prev => [nextRoast.id, ...prev].slice(0, 8))
    setAnimKey(k => k + 1)
  }

  function handleRoastAgain() {
    stopVoice()
    setSoundStatus('')
    setCopyStatus('')
    const excluded = Array.from(new Set([roast.id, ...recentIds]))
    const nextRoast = buildRoast(evidence, { language, excludeIds: excluded })
    setRoast(nextRoast)
    setRecentIds(prev => [nextRoast.id, ...prev].slice(0, 8))
    setAnimKey(k => k + 1)
    playImpactIfEnabled()
  }

  async function toggleSound() {
    const next = !soundEnabled
    setSoundEnabled(next)
    if (next && audio.current) {
      try {
        audio.current.currentTime = 0
        await audio.current.play()
        setSoundStatus('')
      } catch {
        setSoundStatus('Sound unavailable.')
      }
    } else {
      audio.current?.pause()
      setSoundStatus('')
    }
  }

  async function hearAmma() {
    const speech = getSynthesis()
    if (!speech) {
      setSoundStatus(selectLocalVoice(null, language).message)
      return
    }
    stopVoice()
    const currentToken = speechToken.current
    const voices = await loadVoicesAsync(speech)
    if (currentToken !== speechToken.current) return

    const selection = selectLocalVoice(voices, language)
    if (!selection.voice) {
      setVoiceName('')
      setSoundStatus(selection.message)
      return
    }

    setVoiceName(selection.voice.name ?? '')
    setSoundStatus('')
    const chunks = splitSpeechChunks(`${roast.title} ${roast.verdict}`)
    if (chunks.length === 0) return

    const tuning = getSpeechTuning(language)
    setIsSpeaking(true)
    setSpeechProgress(1)

    const speakChunk = (index: number) => {
      if (currentToken !== speechToken.current) return
      if (index >= chunks.length) {
        setIsSpeaking(false)
        setSpeechProgress(100)
        window.setTimeout(() => {
          if (currentToken === speechToken.current) setSpeechProgress(0)
        }, 400)
        return
      }
      const utterance = new SpeechSynthesisUtterance(chunks[index])
      utterance.voice = selection.voice
      utterance.lang = selection.voice?.lang || (language === 'en' ? 'en-IN' : `${language}-IN`)
      utterance.rate = tuning.rate
      utterance.pitch = tuning.pitch
      utterance.onend = () => {
        if (currentToken !== speechToken.current) return
        setSpeechProgress(Math.round(((index + 1) / chunks.length) * 100))
        speakChunk(index + 1)
      }
      utterance.onerror = () => {
        if (currentToken !== speechToken.current) return
        setIsSpeaking(false)
        setSpeechProgress(0)
        setSoundStatus('Voice playback stopped. You can read Amma’s roast below.')
      }
      speech.speak(utterance)
    }
    speakChunk(0)
  }

  async function copyRoast() {
    const scoreText = roast.score === null ? 'Unavailable' : `${roast.score}/100 (${roast.verdictLabel})`
    const summary = [
      `Nirikshan | Amma’s Morning Roast (${ROAST_LANGUAGES.find(l => l.code === language)?.label ?? language})`,
      repository,
      roast.title,
      roast.verdict,
      `Roast score: ${scoreText}`,
      ...roast.lines.map(({ agent, line }) => `${agent}: ${line}`),
      'Based on recorded session evidence. Not a SonarQube quality rating or merged fix.',
    ].join('\n')
    try {
      await navigator.clipboard.writeText(summary)
      setCopyStatus(ui.copied)
    } catch {
      setCopyStatus(ui.copyFailed)
    }
  }

  const tierClass = `tier-${roast.tier}`

  return (
    <dialog
      className={`morning-roast ${tierClass}`}
      aria-labelledby="roast-title"
      aria-describedby="roast-dialogue"
      lang={language}
      ref={dialog}
      onCancel={event => {
        event.preventDefault()
        stopVoice()
        onClose()
      }}
    >
      <div className="roast-stage">
        <audio aria-hidden="true" ref={audio} src="/roast-impact.wav" preload="none" />

        <header className="roast-top">
          <div className="roast-brand">
            <span className="roast-dot" aria-hidden="true" />
            <span>NIRIKSHAN</span>
            <span className="roast-slash">/</span>
            <span className="roast-subbrand">AMMA’S MORNING ROAST</span>
          </div>

          <div className="roast-top-controls">
            <button
              type="button"
              className={`roast-chip ${soundEnabled ? 'is-on' : ''}`}
              onClick={() => void toggleSound()}
              aria-pressed={soundEnabled}
            >
              {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>{soundEnabled ? ui.soundOn : ui.soundOff}</span>
            </button>
            <button
              type="button"
              className="roast-chip roast-close-btn"
              aria-label={ui.closeLabel}
              ref={closeButton}
              onClick={() => {
                stopVoice()
                onClose()
              }}
            >
              <X size={16} />
            </button>
          </div>
        </header>

        <div className="roast-lang-bar" role="group" aria-label="Roast language">
          {ROAST_LANGUAGES.map(item => (
            <button
              key={item.code}
              type="button"
              className={`roast-lang-btn ${language === item.code ? 'active' : ''}`}
              aria-pressed={language === item.code}
              onClick={() => handleLanguageChange(item.code)}
              lang={item.code}
            >
              <span className="roast-lang-native">{item.nativeLabel}</span>
              {item.code !== 'en' && <span className="roast-lang-en">{item.label}</span>}
            </button>
          ))}
        </div>

        <div className="roast-hero" key={animKey}>
          <div className="roast-verdict-pane">
            <div className="roast-kicker-row">
              <span className="roast-kicker">{ui.kicker}</span>
              <span className={`roast-verdict-pill ${tierClass}`}>{roast.verdictLabel}</span>
            </div>

            <h1 id="roast-title" className="roast-headline">{roast.title}</h1>

            <blockquote id="roast-dialogue" className="roast-dialogue">
              {roast.verdict}
            </blockquote>

            <div className="roast-voice-bar">
              <button
                type="button"
                className="roast-listen"
                onClick={() => void hearAmma()}
                aria-busy={isSpeaking}
              >
                <Volume2 size={15} />
                <span>{isSpeaking ? ui.speaking : ui.hearAmma}</span>
              </button>

              {isSpeaking && (
                <button
                  type="button"
                  className="roast-stop"
                  onClick={stopVoice}
                >
                  <Square size={12} fill="currentColor" />
                  <span>{ui.stopVoice}</span>
                </button>
              )}

              <button
                type="button"
                className="roast-again"
                onClick={handleRoastAgain}
              >
                <RotateCw size={14} />
                <span>{ui.roastAgain}</span>
              </button>
            </div>

            {(isSpeaking || speechProgress > 0) && (
              <div className="roast-speech-track" aria-hidden="true">
                <div className="roast-speech-fill" style={{ width: `${speechProgress}%` }} />
              </div>
            )}

            <div className="roast-status-line" role="status" aria-live="polite">
              {soundStatus || (isSpeaking && voiceName ? `Local voice: ${voiceName}` : '')}
            </div>
          </div>

          <aside className="roast-scorecard" aria-label={ui.scoreLabel}>
            <div className="roast-score-header">
              <span className="roast-kicker">{ui.scoreLabel}</span>
              <button
                type="button"
                className="roast-info-btn"
                aria-label="How the roast score is calculated"
                aria-expanded={showFormula}
                title={ui.formulaTooltip}
                onClick={() => setShowFormula(prev => !prev)}
              >
                <Info size={14} />
              </button>
            </div>

            <div
              className="roast-score"
              role="img"
              aria-label={roast.score === null ? ui.noScore : `Roast score ${roast.score} out of 100`}
            >
              <span>{shownScore === null ? '—' : shownScore}</span>
              <small>/100</small>
            </div>

            <div className="roast-meter" aria-hidden="true">
              <div className="roast-meter-fill" style={{ width: `${roast.score ?? 0}%` }} />
            </div>

            <div className="roast-score-tag">{ui.entertainmentTag}</div>
            <div className="roast-repo">{repository}</div>
            {roast.outcomeNote && <div className="roast-outcome-chip">{roast.outcomeNote}</div>}
          </aside>
        </div>

        {showFormula && (
          <div className="roast-formula-drawer" role="note">
            <strong>Scoring formula:</strong> {roast.formulaText}
          </div>
        )}

        <section className="roast-severity" aria-label="Latest open findings by severity">
          {(['critical', 'high', 'medium', 'low'] as const).map(severity => (
            <div key={severity} className={`roast-severity-cell roast-${severity}`}>
              <span>{ui.severityLabels[severity]}</span>
              <strong>{roast.complete ? roast.counts[severity] : '—'}</strong>
            </div>
          ))}
        </section>

        <section className="roast-agents" aria-label="Agent commentary">
          {roast.lines.map(({ agent, role, line }) => (
            <article key={agent}>
              <div className="roast-agent-head">
                <span>{agent}</span>
                <small>{role}</small>
              </div>
              <p>{line}</p>
            </article>
          ))}
        </section>

        <footer className="roast-footer">
          <p>{ui.footerNote}</p>
          <div className="roast-footer-actions">
            <button type="button" className="roast-secondary" onClick={() => void copyRoast()}>
              <Copy size={13} />
              <span>{ui.copyRoast}</span>
            </button>
            <button
              type="button"
              className="roast-primary"
              onClick={() => {
                stopVoice()
                onClose()
              }}
            >
              {ui.backToReport}
            </button>
          </div>
          {copyStatus && <span role="status" className="roast-copy-status">{copyStatus}</span>}
        </footer>
      </div>
    </dialog>
  )
}
