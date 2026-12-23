import { useEffect, useRef, useState } from 'react'
import { Activity, ArrowDown, ArrowRight, Bot, Check, ChevronRight, Code2, GitBranch, Search, ShieldCheck, TimerReset } from 'lucide-react'

const previewItems = [
  { label: 'Scout', eyebrow: '01 / INSPECT', title: 'Start with repository context.', lines: ['Read-only discovery', 'Findings with recorded evidence', 'No changes applied during inspection'] },
  { label: 'Repair', eyebrow: '02 / REVIEW', title: 'Keep every next step reviewable.', lines: ['A clear handoff from findings', 'Human approval before writes', 'No automatic merge'] },
  { label: 'Morning report', eyebrow: '03 / SUMMARIZE', title: 'See what happened, without the noise.', lines: ['Recorded sessions and events', 'Issues discovered', 'A concise report for the team'] },
]

export default function Landing({
  onGetStarted,
  transitioning,
  onTransitionEnd,
}: {
  onGetStarted: () => void
  transitioning: boolean
  onTransitionEnd: () => void
}) {
  const [navScrolled, setNavScrolled] = useState(false)

  useEffect(() => {
    const revealElements = document.querySelectorAll<HTMLElement>('.reveal-on-scroll')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
      revealElements.forEach((element) => element.classList.add('is-visible'))
      return
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        entry.target.classList.toggle('is-visible', entry.isIntersecting)
        entry.target.classList.toggle('is-leaving-up', !entry.isIntersecting && entry.boundingClientRect.top < 0)
        entry.target.classList.toggle('is-leaving-down', !entry.isIntersecting && entry.boundingClientRect.top >= 0)
      })
    }, { threshold: 0.14, rootMargin: '0px 0px -40px 0px' })
    revealElements.forEach((element) => observer.observe(element))
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const updateScrollProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight
      const progress = scrollable > 0 ? Math.min(window.scrollY / scrollable, 1) : 0
      document.documentElement.style.setProperty('--scroll-progress', `${(progress * 100).toFixed(2)}%`)
      setNavScrolled(window.scrollY > 18)
    }
    updateScrollProgress()
    window.addEventListener('scroll', updateScrollProgress, { passive: true })
    window.addEventListener('resize', updateScrollProgress)
    return () => {
      window.removeEventListener('scroll', updateScrollProgress)
      window.removeEventListener('resize', updateScrollProgress)
    }
  }, [])

  return (
    <div className="landing-page">
      <header className={`landing-nav ${navScrolled ? 'landing-nav-scrolled' : ''}`}>
        <a className="landing-brand" href="#top" aria-label="Nirikshan home">
          <img src="/nirikshan-logo.webp" alt="" />
          <span>NIRIKSHAN<small>REPOSITORY CARE</small></span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#project">The project</a>
          <a href="#how-it-works">How it works</a>
          <a href="#capabilities">Capabilities</a>
          <a href="#safety">Safety</a>
          <a href="#faq">FAQ</a>
        </nav>
        <button className="landing-cta" onClick={onGetStarted}>Get started <ArrowRight size={16}/></button>
      </header>

      <main className="landing-main" id="top">
        <section className="hero-section">
          <div className="hero-copy">
            <div className="hero-kicker"><span/> YOUR QUIETLY RELIABLE CODE PARTNER</div>
            <h1>
              <span className="hero-line-mask"><span className="hero-line">Better code,</span></span>
              <span className="hero-line-mask"><span className="hero-line"><em>while you</em> <span className="hero-sleep">sleep.</span></span></span>
            </h1>
            <p className="hero-description">Nirikshan brings repository health, code-quality findings, agent activity, and maintenance history into one calm workspace—so your team can see what needs attention and decide what happens next.</p>
            <div className="hero-actions"><button className="hero-primary" onClick={onGetStarted}>Get started <ArrowRight size={17}/></button><a href="#how-it-works"><ArrowDown size={15}/>See how it works</a></div>
            <div className="hero-proof"><span className="proof-mark"><Check size={14}/></span><span>Built for thoughtful, transparent repository maintenance</span></div>
          </div>
          <div
            className="hero-art"
            aria-label="Nirikshan repository maintenance preview"
            onPointerMove={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect()
              const offsetX = (event.clientX - bounds.left) / bounds.width - 0.5
              const offsetY = (event.clientY - bounds.top) / bounds.height - 0.5
              event.currentTarget.style.setProperty('--pointer-x', `${offsetX * 14}px`)
              event.currentTarget.style.setProperty('--pointer-y', `${offsetY * 14}px`)
            }}
            onPointerLeave={(event) => {
              event.currentTarget.style.setProperty('--pointer-x', '0px')
              event.currentTarget.style.setProperty('--pointer-y', '0px')
            }}
          >
            <div className="art-topline"><span>NIRIKSHAN / NIGHT SHIFT</span><span>01 — 03</span></div>
            <div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/>
            <div className="art-center"><img src="/nirikshan-logo.webp" alt="Nirikshan mark"/><span>Repository<br/>care, on watch.</span></div>
            <div className="art-note note-top"><i/> SCOUT <span>Read-only discovery</span></div>
            <div className="art-note note-bottom"><i/> REPORT <span>Morning brief</span></div>
            <div className="art-cross cross-one">✳</div><div className="art-cross cross-two">✳</div>
            <div className="art-bottomline"><span>SMALL STEPS,</span><b>BETTER TOMORROWS.</b></div>
          </div>
          <div className="hero-index"><span>01 / A MORE MINDFUL WAY TO MAINTAIN</span><span>SCROLL TO EXPLORE ↓</span></div>
        </section>

        <section className="integrations-strip reveal-on-scroll" aria-label="Available integrations">
          <span className="integration-kicker">WORKS WITH YOUR TOOLKIT</span>
          <div className="integrations-marquee">
            <div className="integrations-track">
              <span>GitHub</span><i>✳</i><span>SonarQube Cloud</span><i>✳</i><span>Future AGI Omega</span><i>✳</i><span>Tirion</span><i>✳</i>
              <span aria-hidden="true">GitHub</span><i aria-hidden="true">✳</i><span aria-hidden="true">SonarQube Cloud</span><i aria-hidden="true">✳</i><span aria-hidden="true">Future AGI Omega</span><i aria-hidden="true">✳</i><span aria-hidden="true">Tirion</span><i aria-hidden="true">✳</i>
            </div>
          </div>
        </section>

        <section className="project-overview reveal-on-scroll" id="project">
          <div className="section-label"><span>THE PROJECT</span><span>01 — WHY NIRIKSHAN</span></div>
          <div className="project-intro">
            <h2>Repository care,<br/><em>made visible.</em></h2>
            <p>Nirikshan is a repository-maintenance workspace that brings code-quality signals, agent work, and saved session history together. It is designed to replace scattered alerts and forgotten follow-ups with a clear, reviewable record of what was found and what should happen next.</p>
          </div>
          <div className="project-detail-grid">
            <article><span>01 / CONNECT CONTEXT</span><div className="project-detail-icon"><GitBranch size={19}/></div><h3>Bring useful signals together</h3><p>Authorized GitHub repository data and SonarQube Cloud findings help teams start from the same project context.</p></article>
            <article><span>02 / COORDINATE WORK</span><div className="project-detail-icon"><Bot size={19}/></div><h3>Give each agent a clear role</h3><p>Scout gathers context, Guardian checks quality evidence, Repair prepares reviewable work, and Analyst summarizes recorded activity.</p></article>
            <article><span>03 / KEEP THE RECORD</span><div className="project-detail-icon"><Activity size={19}/></div><h3>Make progress easy to follow</h3><p>Sessions, events, issues, and recovery history give people a traceable view of maintenance over time.</p></article>
          </div>
          <p className="project-boundary"><ShieldCheck size={16}/>Human review stays in control: this interface does not automatically merge changes. Sign in with your local operator secret to view private session data.</p>
        </section>

        <section className="manifesto-section reveal-on-scroll" id="how-it-works">
          <div className="section-label"><span>THE IDEA</span><span>01 — HOW IT WORKS</span></div>
          <div className="manifesto-layout"><h2>Maintenance<br/>should feel <em>lighter.</em></h2><p>Software needs care long after the first commit. Nirikshan helps teams understand repository signals, organize agent-assisted tasks, and return to a concise history of what happened. It keeps the details visible without asking people to give up the final decision.</p></div>
          <div className="steps-row agent-flow">
            <article><span>01 / SCOUT</span><div className="step-icon"><Search size={19}/></div><h3>Find what matters</h3><p>Scout gathers repository context and makes findings easier to inspect.</p></article>
            <article><span>02 / REPAIR</span><div className="step-icon"><Code2 size={19}/></div><h3>Keep changes reviewable</h3><p>With separate authorization, Repair delegates a narrowly scoped change to Tirion.</p></article>
            <article><span>03 / GUARDIAN</span><div className="step-icon"><ShieldCheck size={19}/></div><h3>Check the evidence</h3><p>Guardian checks the diff, isolated tests and the quality gate for the exact revision.</p></article>
            <article><span>04 / ANALYST</span><div className="step-icon"><Activity size={19}/></div><h3>Close the loop</h3><p>Analyst brings recorded activity and findings into a clear morning handoff.</p></article>
          </div>
        </section>

        <section className="metrics-strip reveal-on-scroll" aria-label="Nirikshan at a glance">
          <div className="section-label"><span>BUILT FOR STEADY PROGRESS</span><span>02 — AT A GLANCE</span></div>
          <div className="landing-metrics">
            <article><CountUp value={4}/><span>purposeful agents</span></article>
            <article><CountUp value={7}/><span>workspace views</span></article>
            <article><CountUp value={0}/><span>automatic merges</span></article>
          </div>
        </section>

        <ProductPreview />

        <section className="capabilities-section reveal-on-scroll" id="capabilities">
          <div className="section-label"><span>MADE FOR THE DETAILS</span><span>02 — IN YOUR CORNER</span></div>
          <div className="capabilities-heading"><h2>Less noise.<br/><em>More meaning.</em></h2><p>Move from repository signals to a clear, reviewable next step—from the first finding to the morning report.</p></div>
          <div className="capability-grid">
            <article className="capability-card"><span className="cap-number">01 / OBSERVE</span><div className="cap-symbol"><Search size={19}/></div><h3>Repository health</h3><p>Keep code-quality findings, repository details, and maintenance status close at hand.</p><span className="cap-foot">CLARITY, BEFORE ACTION <ArrowRight size={14}/></span></article>
            <article className="capability-card"><span className="cap-number">02 / COORDINATE</span><div className="cap-symbol"><Bot size={19}/></div><h3>Agent control</h3><p>Understand agent tasks, current activity, and recorded events in one workspace.</p><span className="cap-foot">EVERY STEP ACCOUNTED FOR <ArrowRight size={14}/></span></article>
            <article className="capability-card"><span className="cap-number">03 / REMEMBER</span><div className="cap-symbol"><TimerReset size={19}/></div><h3>Recovery & reports</h3><p>Follow session history and return to a concise, evidence-based morning report.</p><span className="cap-foot">READY WHEN YOU ARE <ArrowRight size={14}/></span></article>
          </div>
        </section>

        <section className="safety-section reveal-on-scroll" id="safety">
          <div className="section-label"><span>BUILT WITH CARE</span><span>03 — SAFETY FIRST</span></div>
          <div className="safety-heading"><h2>Evidence before<br/><em>execution.</em></h2><p>Maintenance should be understandable and reviewable. Nirikshan keeps its status grounded in recorded data, makes uncertainty visible, and leaves important decisions with people.</p></div>
          <div className="safety-grid">
            <article><span>01</span><h3>No automatic merges</h3><p>Nothing in this interface merges a pull request or claims an unverified repair.</p></article>
            <article><span>02</span><h3>Review before action</h3><p>External write actions require explicit authorization and a reviewable handoff.</p></article>
            <article><span>03</span><h3>Show the evidence</h3><p>Findings, session events, and integration status are presented as recorded—not guessed.</p></article>
          </div>
        </section>

        <section className="faq-section reveal-on-scroll" id="faq">
          <div className="section-label"><span>GOOD QUESTIONS</span><span>04 — FAQ</span></div>
          <div className="faq-layout"><h2>A few things<br/><em>worth knowing.</em></h2>
            <div className="faq-list">
              <details><summary>Does Nirikshan change or merge code automatically?<ChevronRight size={18}/></summary><p>No. The current workspace does not automatically repair or merge code. Any future write actions need explicit authorization and review.</p></details>
              <details><summary>Can I sign in with GitHub now?<ChevronRight size={18}/></summary><p>Use the local operator secret to sign in. Repository discovery uses a separate server-side GitHub credential, not a browser login.</p></details>
              <details><summary>What does the workspace show?<ChevronRight size={18}/></summary><p>It brings together repository records, issues, agent status, recovery events, and reports available from the configured backend.</p></details>
              <details><summary>How do I get started?<ChevronRight size={18}/></summary><p>Choose Get started, sign in and select an authorized repository. Start session runs a read-only Scout scan.</p></details>
              <details><summary>Which tools can Nirikshan connect to?<ChevronRight size={18}/></summary><p>The project has integration surfaces for GitHub, SonarQube Cloud, Future AGI Omega, and Tirion. Availability depends on server-side setup and valid credentials.</p></details>
              <details><summary>What do the agents do?<ChevronRight size={18}/></summary><p>Scout gathers repository context, Guardian checks quality evidence, Repair prepares work for review, and Analyst summarizes recorded activity.</p></details>
              <details><summary>Where is my session history stored?<ChevronRight size={18}/></summary><p>The local backend stores sessions, events and evidence in SQLite. Sign in to access them.</p></details>
              <details><summary>Can I remove a session from history?<ChevronRight size={18}/></summary><p>No. The dashboard preserves session history for recovery and review. You can stop active monitoring without deleting evidence.</p></details>
            </div>
          </div>
        </section>

        <section className="closing-section reveal-on-scroll"><div className="section-label"><span>YOUR NEXT CHAPTER</span><span>05 — BEGIN</span></div><h2>Make room for<br/><em>the good work.</em></h2><button className="hero-primary" onClick={onGetStarted}>Enter your workspace <ArrowRight size={17}/></button><span className="closing-note">NIRIKSHAN · CARE FOR WHAT YOU BUILD</span></section>
      </main>
      <footer className="landing-footer">
        <div className="footer-brand"><a className="landing-brand" href="#top"><img src="/nirikshan-logo.webp" alt=""/><span>NIRIKSHAN<small>REPOSITORY CARE</small></span></a><p>Thoughtful maintenance for the things you build.</p></div>
        <div><span className="footer-heading">EXPLORE</span><a href="#project">The project</a><a href="#how-it-works">How it works</a><a href="#capabilities">Capabilities</a><a href="#faq">FAQ</a></div>
        <div><span className="footer-heading">INTEGRATIONS</span><span>GitHub</span><span>SonarQube Cloud</span><span>Omega · Tirion</span></div>
        <div><span className="footer-heading">A NOTE ON SAFETY</span><p>No automatic merges. Review and authorization come first.</p><a href="#top">BACK TO TOP ↑</a></div>
      </footer>
      {transitioning && <div className="workspace-wipe active" aria-hidden="true" onAnimationEnd={onTransitionEnd}/>}
    </div>
  )
}

function CountUp({ value }: { value: number }) {
  const [count, setCount] = useState(() => (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window) ? value : 0
  ))
  const numberRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const element = numberRef.current
    if (!element) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return

    let frame = 0
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      const start = performance.now()
      const animate = (now: number) => {
        const progress = Math.min((now - start) / 900, 1)
        setCount(Math.round(value * progress))
        if (progress < 1) frame = requestAnimationFrame(animate)
      }
      frame = requestAnimationFrame(animate)
    }, { threshold: 0.7 })
    observer.observe(element)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [value])

  return <strong ref={numberRef} aria-label={`${value}`}>{count}</strong>
}

function ProductPreview() {
  const [activePreview, setActivePreview] = useState(0)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setTimeout(() => setActivePreview((index) => (index + 1) % previewItems.length), 6500)
    return () => window.clearTimeout(timer)
  }, [activePreview])

  const preview = previewItems[activePreview]
  return (
    <section className="preview-section reveal-on-scroll" aria-label="Product preview">
      <div className="section-label"><span>THE WORKSPACE, AT A GLANCE</span><span>02 — A QUIETER OVERVIEW</span></div>
      <div className="preview-layout">
        <div><h2>Keep the whole story<br/><em>in view.</em></h2><p className="preview-note">Illustrative interface preview. Sign in to see recorded repository data.</p></div>
        <div className="preview-window">
          <div className="preview-window-top"><span>◉ &nbsp; NIRIKSHAN / WORKSPACE</span><span>PREVIEW</span></div>
          <div className="preview-tabs" role="tablist" aria-label="Workspace preview">
            {previewItems.map((item, index) => <button key={item.label} role="tab" aria-selected={activePreview === index} className={activePreview === index ? 'active' : ''} onClick={() => setActivePreview(index)}>{item.label}</button>)}
          </div>
          <div className="preview-body" key={preview.label}>
            <span className="preview-eyebrow">{preview.eyebrow}</span>
            <h3>{preview.title}</h3>
            <ul>{preview.lines.map((line) => <li key={line}><Check size={14}/>{line}</li>)}</ul>
          </div>
          <div className="preview-progress-track"><div className="preview-progress" key={`progress-${activePreview}`}/></div>
        </div>
      </div>
    </section>
  )
}
