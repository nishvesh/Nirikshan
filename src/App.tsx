import { useEffect, useRef, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowDown, ArrowRight, Bot, Check, ChevronLeft, ChevronRight, Clock3, Code2,
  GitBranch, LayoutDashboard, ListFilter, Play, Search, Settings, ShieldCheck,
  Terminal, TimerReset, Trash2, Upload, UserRound, X,
} from 'lucide-react'
import './App.css'

type Page = 'Overview' | 'Agent Control' | 'Issue Queue' | 'Repositories' | 'Recovery' | 'Morning Report' | 'Settings'
type Agent = { id: string; name: string; status: string; currentTask: string; duration: string; lastActivity: string | null; recentLogs: string[]; errors: string[]; completedTasks: number }
type Issue = { id: string; repository: string; file_path: string; line_number: number; description: string; severity: string; risk: string; repairable: number; status: string }

const nav = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Agent Control', icon: Bot },
  { name: 'Issue Queue', icon: ListFilter, badge: true },
  { name: 'Repositories', icon: GitBranch },
  { name: 'Recovery', icon: TimerReset },
  { name: 'Morning Report', icon: Activity },
] as const

const previewItems = [
  { label: 'Scout', eyebrow: '01 / INSPECT', title: 'Start with repository context.', lines: ['Read-only discovery', 'Findings with recorded evidence', 'No changes applied during inspection'] },
  { label: 'Repair', eyebrow: '02 / REVIEW', title: 'Keep every next step reviewable.', lines: ['A clear handoff from findings', 'Human approval before writes', 'No automatic merge'] },
  { label: 'Morning report', eyebrow: '03 / SUMMARIZE', title: 'See what happened, without the noise.', lines: ['Recorded sessions and events', 'Issues discovered', 'A concise report for the team'] },
]

function App() {
  const [page, setPage] = useState<Page>('Overview')
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [workspace, setWorkspace] = useState(false)
  const [wipeActive, setWipeActive] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [confirmAction, setConfirmAction] = useState<{ type: 'delete-session'; session: any } | { type: 'sign-out' } | null>(null)
  const [accountMode, setAccountMode] = useState<'signin' | 'create'>('signin')
  const [authNotice, setAuthNotice] = useState('')
  const [workspaceError, setWorkspaceError] = useState('')
  const [workspaceInfo, setWorkspaceInfo] = useState('')
  const [sessionSearchOpen, setSessionSearchOpen] = useState(false)
  const [sessionQuery, setSessionQuery] = useState('')
  const [agents, setAgents] = useState<Agent[]>([])
  const [issues, setIssues] = useState<Issue[]>([])
  const [sessions, setSessions] = useState<any[]>([])
  const [repositories, setRepositories] = useState<any[]>([])
  const [events, setEvents] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [composer, setComposer] = useState('')
  const [messages, setMessages] = useState([
    { role: 'assistant', text: 'Nirikshan is ready. Connect a repository and start a maintenance session.' },
  ])
  const sessionSearchInput = useRef<HTMLInputElement>(null)
  const confirmCancelButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!workspace) return
    let active = true
    Promise.all([
      fetch('/api/dashboard').then((response) => {
        if (!response.ok) throw new Error(`Dashboard request failed (${response.status})`)
        return response.json()
      }),
      fetch('/api/agents').then((response) => {
        if (!response.ok) throw new Error(`Agent request failed (${response.status})`)
        return response.json()
      }),
      fetch('/api/issues').then((response) => {
        if (!response.ok) throw new Error(`Issue request failed (${response.status})`)
        return response.json()
      }),
      fetch('/api/recovery').then((response) => {
        if (!response.ok) throw new Error(`Recovery request failed (${response.status})`)
        return response.json()
      }),
    ]).then(([dashboard, agentData, issueData, recovery]) => {
      if (!active) return
      setSessions(dashboard.sessions || [])
      setRepositories(dashboard.repositories || [])
      setAgents(agentData)
      setIssues(issueData.items || [])
      setEvents(recovery.timeline || [])
      setWorkspaceError('')
    }).catch((error: unknown) => {
      if (!active) return
      setWorkspaceError(error instanceof Error ? error.message : 'Could not load workspace data.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [workspace])

  useEffect(() => {
    if (sessionSearchOpen) sessionSearchInput.current?.focus()
  }, [sessionSearchOpen])

  useEffect(() => {
    if (confirmAction) confirmCancelButton.current?.focus()
  }, [confirmAction])

  useEffect(() => {
    function handleKeyboard(event: KeyboardEvent) {
      if (workspace && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSessionSearchOpen(true)
        if (window.matchMedia('(max-width: 700px)').matches) setMobileNavOpen(true)
        else setCollapsed(false)
      }
      if (event.key === 'Escape') {
        if (confirmAction) setConfirmAction(null)
        else if (authOpen) setAuthOpen(false)
        else if (sessionSearchOpen) {
          setSessionSearchOpen(false)
          setSessionQuery('')
          setMobileNavOpen(false)
        }
        else if (mobileNavOpen) setMobileNavOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyboard)
    return () => window.removeEventListener('keydown', handleKeyboard)
  }, [authOpen, confirmAction, mobileNavOpen, sessionSearchOpen, workspace])

  async function startSession() {
    const repository = repositories[0]?.fullName || 'owner/repository'
    try {
      const response = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Nightly maintenance', repository }),
      })
      if (!response.ok) throw new Error(`Could not create session (${response.status}).`)
      const session = await response.json()
      setSessions((items) => [session, ...items])
      setWorkspaceError('')
      setWorkspaceInfo('')
      setMessages((items) => [...items, { role: 'user', text: `Start maintenance for ${repository}` }, {
        role: 'assistant', text: `Session ${session.id.slice(0, 8)} created. Scout is ready to inspect the repository.`,
      }])
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : 'Could not create a session.')
    }
  }

  async function confirmDestructiveAction() {
    if (!confirmAction) return
    if (confirmAction.type === 'sign-out') {
      setConfirmAction(null)
      setAuthOpen(false)
      setWorkspaceInfo('Sign-out is a frontend preview; authentication is not connected yet.')
      return
    }

    const { session } = confirmAction
    try {
      const response = await fetch(`/api/sessions/${encodeURIComponent(session.id)}`, { method: 'DELETE' })
      if (!response.ok) {
        const result = await response.json().catch(() => null)
        throw new Error(result?.error || `Could not delete session (${response.status}).`)
      }
      setSessions((items) => items.filter((item) => item.id !== session.id))
      setEvents((items) => items.filter((item) => item.session_id !== session.id))
      setWorkspaceError('')
      setWorkspaceInfo('')
      setConfirmAction(null)
    } catch (error) {
      setWorkspaceError(error instanceof Error ? error.message : 'Could not delete session.')
      setConfirmAction(null)
    }
  }

  function sendMessage() {
    const text = composer.trim()
    if (!text) return
    setMessages((items) => [...items, { role: 'user', text }, {
      role: 'assistant', text: `I’ll process “${text}” against the selected repository. Start a session to persist and execute this work.`,
    }])
    setComposer('')
  }

  function toggleNavigation() {
    if (window.matchMedia('(max-width: 700px)').matches) {
      setMobileNavOpen((value) => !value)
    } else {
      setCollapsed((value) => !value)
    }
  }

  function openSessionSearch() {
    setSessionSearchOpen(true)
    if (window.matchMedia('(max-width: 700px)').matches) setMobileNavOpen(true)
    else setCollapsed(false)
  }

  if (!workspace) {
    return (
      <Landing
        onGetStarted={() => setWipeActive(true)}
        transitioning={wipeActive}
        onTransitionEnd={() => {
          setWipeActive(false)
          setWorkspace(true)
        }}
      />
    )
  }

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''} ${mobileNavOpen ? 'mobile-nav-open' : ''}`}>
      {mobileNavOpen && <button className="nav-backdrop" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation" />}
      <aside className="sidebar">
        <div className="brand">
          <img src="/nirikshan-logo.webp" alt="Nirikshan" />
          <div><strong>Nirikshan</strong><span>Repository care</span></div>
        </div>
        <button className="new-session" onClick={startSession} aria-label="New session" title={collapsed ? 'New session' : undefined}><span>＋</span><b>New session</b></button>
        {sessionSearchOpen ? (
          <div className="session-search-active">
            <Search size={14} />
            <input ref={sessionSearchInput} value={sessionQuery} onChange={(event) => setSessionQuery(event.target.value)} onKeyDown={(event) => {
              if (event.key === 'Enter') {
                const match = sessions.find((session) => `${session.title} ${session.repository} ${session.id}`.toLowerCase().includes(sessionQuery.trim().toLowerCase()))
                if (match) setPage('Overview')
                setSessionSearchOpen(false)
                setSessionQuery('')
                setMobileNavOpen(false)
              }
            }} aria-label="Search sessions" placeholder="Search sessions" />
            <button onClick={() => { setSessionSearchOpen(false); setSessionQuery('') }} aria-label="Close session search"><X size={14}/></button>
          </div>
        ) : (
          <button className="session-search" onClick={openSessionSearch} aria-label="Search sessions" title="Search sessions">
            <Search size={14}/><span>Search sessions</span><kbd>⌘ / Ctrl K</kbd>
          </button>
        )}
        <nav>
          <span className="nav-label">Workspace</span>
          {nav.map(({ name, icon: Icon }) => (
            <button key={name} className={page === name ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(name); setMobileNavOpen(false) }} aria-label={name} aria-current={page === name ? 'page' : undefined} title={collapsed ? name : undefined}>
              <Icon size={17} /><span>{name}</span>
              {name === 'Issue Queue' && issues.length > 0 && <b>{issues.length}</b>}
            </button>
          ))}
        </nav>
        <div className="session-history">
          <span className="nav-label">Today</span>
          {sessions.filter((session) => !sessionQuery.trim() || `${session.title} ${session.repository} ${session.id}`.toLowerCase().includes(sessionQuery.trim().toLowerCase())).slice(0, 3).map((session) => (
            <div className="history-row" key={session.id}>
              <button className="history-item" onClick={() => { setPage('Overview'); setSessionSearchOpen(false); setSessionQuery(''); setMobileNavOpen(false) }}>
                <span className={`history-status ${session.status}`} />
                <div><strong>{session.title}</strong><small>{session.repository}</small></div>
              </button>
              <button className="session-delete" onClick={() => setConfirmAction({ type: 'delete-session', session })} aria-label={`Delete session ${session.title}`} title="Delete session"><Trash2 size={15}/></button>
            </div>
          ))}
          {sessions.length === 0 ? <div className="history-empty">No previous sessions</div> : sessionQuery.trim() && sessions.every((session) => !`${session.title} ${session.repository} ${session.id}`.toLowerCase().includes(sessionQuery.trim().toLowerCase())) && <div className="history-empty">No matching sessions</div>}
        </div>
        <div className="sidebar-bottom">
          <button className={page === 'Settings' ? 'nav-item active' : 'nav-item'} onClick={() => { setPage('Settings'); setMobileNavOpen(false) }} aria-label="Settings" aria-current={page === 'Settings' ? 'page' : undefined} title={collapsed ? 'Settings' : undefined}><Settings size={17} /><span>Settings</span></button>
          <button className="profile" onClick={() => { setAuthNotice(''); setAuthOpen(true) }} aria-label="Sign in or create an account">
            <div className="avatar"><UserRound size={17} /></div>
            <div><strong>Sign in / Create account</strong><span>GitHub connection later</span></div>
            <ArrowRight size={14} />
          </button>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <div className="topbar-context">
            <button className="icon-button nav-toggle" onClick={toggleNavigation} aria-label={mobileNavOpen || (!window.matchMedia('(max-width: 700px)').matches && !collapsed) ? 'Collapse navigation' : 'Expand navigation'} title={mobileNavOpen || (!window.matchMedia('(max-width: 700px)').matches && !collapsed) ? 'Collapse navigation' : 'Expand navigation'}>
              {mobileNavOpen || (!window.matchMedia('(max-width: 700px)').matches && !collapsed) ? <ChevronLeft size={20}/> : <ChevronRight size={20}/>}
            </button>
            <div className="session-header">
              <strong>{sessions[0]?.title || 'Night Shift Workspace'}</strong>
              <div>
                <span className="repo-state"><GitBranch size={12}/>{sessions[0]?.repository || 'No repository connected'}</span>
                <span className={`monitor-state ${sessions[0]?.status || 'idle'}`}>{sessions[0]?.status === 'running' ? 'Monitoring active' : 'Ready when you are'}</span>
              </div>
            </div>
          </div>
          <div className="top-actions"><button className="icon-button" onClick={() => { setAuthNotice(''); setAuthOpen(true) }} aria-label="Account"><UserRound size={17} /></button><button className="start-button" onClick={startSession} aria-label="Start session"><Play size={15} fill="currentColor" /><span>Start session</span></button></div>
        </header>

        <div className="content">
          {workspaceInfo && <div className="workspace-info" role="status"><span>{workspaceInfo}</span><button onClick={() => setWorkspaceInfo('')} aria-label="Dismiss message"><X size={15}/></button></div>}
          {workspaceError && <div className="workspace-notice" role="status"><span>{loading ? 'Connecting to the workspace API…' : `Workspace API: ${workspaceError}. You can still explore the interface.`}</span><button onClick={() => setWorkspaceError('')} aria-label="Dismiss message"><X size={15}/></button></div>}
          {loading ? <div className="loading-state">Loading workspace…</div> : (
            <>
              {page === 'Overview' && <Overview onStart={startSession} />}
              {page === 'Agent Control' && <AgentControl agents={agents} />}
              {page === 'Issue Queue' && <IssueQueue issues={issues} />}
              {page === 'Repositories' && <Repositories repositories={repositories} />}
              {page === 'Recovery' && <Recovery events={events} sessions={sessions} onDelete={(session) => setConfirmAction({ type: 'delete-session', session })} />}
              {page === 'Morning Report' && <MorningReport sessions={sessions} issues={issues} />}
              {page === 'Settings' && <SettingsPage />}
            </>
          )}

          {page === 'Overview' && (
            <section className="chat-panel">
              <div className="chat-head"><div><span className="status-dot" />Nightly maintenance</div><span>Session workspace</span></div>
              <div className="messages">
                {messages.map((message, index) => (
                  <div className={`message ${message.role}`} key={index}>
                    {message.role === 'assistant' && <div className="assistant-avatar"><ShieldCheck size={15} /></div>}
                    <div><div className="message-meta">{message.role === 'assistant' ? 'Nirikshan' : 'You'}</div><p>{message.text}</p></div>
                  </div>
                ))}
              </div>
              <div className="composer">
                <button aria-label="Attach file"><Upload size={16} /></button>
                <input value={composer} onChange={(event) => setComposer(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && sendMessage()} placeholder="Ask Nirikshan about this repository…" />
                <button className="send" onClick={sendMessage} aria-label="Send"><ChevronRight size={17} /></button>
              </div>
            </section>
          )}
        </div>
      </main>
      {authOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthOpen(false) }}>
          <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <button className="modal-close" onClick={() => setAuthOpen(false)} aria-label="Close"><X size={18}/></button>
            <div className="auth-mark"><UserRound size={20}/></div>
            <span className="eyebrow">YOUR WORKSPACE, YOURS</span>
            <h2 id="auth-title">{accountMode === 'signin' ? 'Welcome back.' : 'Make room to build.'}</h2>
            <p>Save your repositories, sessions, and maintenance history in one place.</p>
            <div className="auth-tabs" role="tablist">
              <button role="tab" aria-selected={accountMode === 'signin'} className={accountMode === 'signin' ? 'selected' : ''} onClick={() => { setAccountMode('signin'); setAuthNotice('') }}>Sign in</button>
              <button role="tab" aria-selected={accountMode === 'create'} className={accountMode === 'create' ? 'selected' : ''} onClick={() => { setAccountMode('create'); setAuthNotice('') }}>Create account</button>
            </div>
            <form onSubmit={(event) => { event.preventDefault(); setAuthNotice('Account services are not connected yet. This sign-in screen is ready for backend integration.') }}>
              {accountMode === 'create' && <label>Your name<input autoComplete="name" placeholder="How should we address you?" required /></label>}
              <label>Email address<input type="email" autoComplete="email" placeholder="you@company.com" required /></label>
              <label>Password<input type="password" autoComplete={accountMode === 'signin' ? 'current-password' : 'new-password'} placeholder="At least 8 characters" minLength={8} required /></label>
              <button className="auth-submit" type="submit">{accountMode === 'signin' ? 'Sign in' : 'Create account'}<ArrowRight size={16}/></button>
            </form>
            <div className="auth-divider"><span>OR</span></div>
            <button className="github-auth" type="button" disabled><GitBranch size={17}/>Continue with GitHub <span>Coming later</span></button>
            {authNotice && <div className="auth-notice" role="status">{authNotice}</div>}
            <small className="auth-footnote"><Check size={13}/>No account is created until authentication is connected.</small>
            <button className="auth-signout" onClick={() => setConfirmAction({ type: 'sign-out' })}>Sign out <span>Preview only</span></button>
          </section>
        </div>
      )}
      {confirmAction && (
        <div className="modal-backdrop confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmAction(null) }}>
          <section className="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description">
            <div className="confirm-icon"><AlertTriangle size={20}/></div>
            <h2 id="confirm-title">{confirmAction.type === 'delete-session' ? 'Delete this session?' : 'Sign out?'}</h2>
            <p id="confirm-description">
              {confirmAction.type === 'delete-session'
                ? `“${confirmAction.session.title}” and its saved tasks and events will be permanently removed.`
                : 'Are you sure you want to sign out of this workspace?'}
            </p>
            {confirmAction.type === 'sign-out' && <p className="confirm-note">Authentication is not connected. This preview will not sign out a real account.</p>}
            <div className="confirm-actions">
              <button ref={confirmCancelButton} className="secondary-button" onClick={() => setConfirmAction(null)}>Cancel</button>
              <button className="danger-button" onClick={confirmDestructiveAction}>{confirmAction.type === 'delete-session' ? 'Delete session' : 'Sign out'}</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

function Landing({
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
            <div className="art-note note-top"><i/> SCOUT <span>Observing</span></div>
            <div className="art-note note-bottom"><i/> REPORT <span>Ready by morning</span></div>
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
          <p className="project-boundary"><ShieldCheck size={16}/>Human review stays in control: this interface does not automatically merge changes. Account and GitHub sign-in remain frontend prototypes until authentication is connected.</p>
        </section>

        <section className="manifesto-section reveal-on-scroll" id="how-it-works">
          <div className="section-label"><span>THE IDEA</span><span>01 — HOW IT WORKS</span></div>
          <div className="manifesto-layout"><h2>Maintenance<br/>should feel <em>lighter.</em></h2><p>Software needs care long after the first commit. Nirikshan helps teams understand repository signals, organize agent-assisted tasks, and return to a concise history of what happened. It keeps the details visible without asking people to give up the final decision.</p></div>
          <div className="steps-row agent-flow">
            <article><span>01 / SCOUT</span><div className="step-icon"><Search size={19}/></div><h3>Find what matters</h3><p>Scout gathers repository context and makes findings easier to inspect.</p></article>
            <article><span>02 / GUARDIAN</span><div className="step-icon"><ShieldCheck size={19}/></div><h3>Check the evidence</h3><p>Guardian reviews quality signals and keeps the next step grounded in context.</p></article>
            <article><span>03 / REPAIR</span><div className="step-icon"><Code2 size={19}/></div><h3>Keep changes reviewable</h3><p>Repair work is presented for review; this frontend does not execute or merge fixes.</p></article>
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
              <details><summary>Can I sign in with GitHub now?<ChevronRight size={18}/></summary><p>The account and GitHub sign-in screens are frontend prototypes. Real OAuth requires the authentication backend; repository discovery can use an authorized server-side GitHub token.</p></details>
              <details><summary>What does the workspace show?<ChevronRight size={18}/></summary><p>It brings together repository records, issues, agent status, recovery events, and reports available from the configured backend.</p></details>
              <details><summary>How do I get started?<ChevronRight size={18}/></summary><p>Choose Get started to enter the workspace. Connect an authorized repository through the configured backend, then create a maintenance session to begin recording activity.</p></details>
              <details><summary>Which tools can Nirikshan connect to?<ChevronRight size={18}/></summary><p>The project has integration surfaces for GitHub, SonarQube Cloud, Future AGI Omega, and Tirion. Availability depends on server-side setup and valid credentials.</p></details>
              <details><summary>What do the agents do?<ChevronRight size={18}/></summary><p>Scout gathers repository context, Guardian checks quality evidence, Repair prepares work for review, and Analyst summarizes recorded activity.</p></details>
              <details><summary>Where is my session history stored?<ChevronRight size={18}/></summary><p>Session records are stored by the configured Nirikshan backend. In this frontend preview, accounts and authentication are not connected.</p></details>
              <details><summary>Can I remove a session from history?<ChevronRight size={18}/></summary><p>Yes. Use the delete control beside a recent session and confirm the prompt. Active tasks cannot be deleted until they have stopped.</p></details>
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
        <div><h2>Keep the whole story<br/><em>in view.</em></h2><p className="preview-note">Illustrative interface preview. Live repository data appears after connecting the backend.</p></div>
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

function PageHeading({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function Metric({ label, value, detail, icon: Icon, tone }: { label: string; value: number | string; detail: string; icon: React.ElementType; tone: string }) {
  return <div className="metric"><div className={`metric-icon ${tone}`}><Icon size={18} /></div><div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div></div>
}

function Overview({
  onStart,
}: {
  onStart: () => void
}) {
  return (
    <div className="welcome">
      <img className="welcome-logo" src="/nirikshan-logo.webp" alt="" />
      <h1>What should we monitor tonight?</h1>
      <p>Connect your GitHub repository and let Nirikshan handle repetitive maintenance while you focus on building.</p>
      <div className="suggestion-grid">
        {[
          ['Monitor my GitHub repository', 'Connect and scan a repository securely', GitBranch],
          ['Identify critical code-quality issues', 'Prioritize findings with real evidence', AlertTriangle],
          ['Schedule overnight maintenance', 'Configure an unattended execution', Clock3],
          ['Generate a repository health report', 'Summarize actual session data', Activity],
        ].map(([title, detail, Icon]) => (
          <button className="suggestion-card" key={String(title)} onClick={onStart}>
            <div><Icon size={17}/></div>
            <span><strong>{String(title)}</strong><small>{String(detail)}</small></span>
            <ChevronRight size={15}/>
          </button>
        ))}
      </div>
    </div>
  )
}

function AgentControl({ agents }: { agents: Agent[] }) {
  return (
    <>
      <PageHeading title="Agent Control Center" subtitle="Real execution status and persisted agent events" />
      <div className="agent-grid">
        {agents.map((agent) => (
          <div className="agent-card" key={agent.id}>
            <div className="agent-card-head"><div className="agent-symbol"><Bot size={19}/></div><div><h3>{agent.name}</h3><span className={`agent-status ${agent.status}`}><i/> {agent.status}</span></div></div>
            <div className="agent-task"><span>Current task</span><strong>{agent.currentTask}</strong></div>
            <div className="agent-stats"><div><Clock3 size={14}/><span>{agent.duration}</span></div><div><ShieldCheck size={14}/><span>{agent.completedTasks} completed</span></div></div>
            <div className="agent-log">{agent.recentLogs.length ? agent.recentLogs.slice(0,3).map((log, i) => <p key={i}><Terminal size={12}/>{log}</p>) : <p><Terminal size={12}/>Waiting for task</p>}</div>
            {agent.errors.length > 0 && <div className="agent-error"><AlertTriangle size={14}/>{agent.errors[0]}</div>}
          </div>
        ))}
      </div>
    </>
  )
}

function IssueQueue({ issues }: { issues: Issue[] }) {
  return (
    <>
      <PageHeading title="Issue Queue" subtitle={`${issues.length} recorded findings`} />
      <div className="table-panel">
        <table><thead><tr><th>Issue</th><th>Severity</th><th>File</th><th>Risk</th><th>Status</th></tr></thead><tbody>
          {issues.length ? issues.map((issue) => <tr key={issue.id}><td><Code2 size={14}/><div><strong>{issue.description}</strong><span>{issue.id}</span></div></td><td><b className={`severity ${issue.severity}`}>{issue.severity}</b></td><td>{issue.file_path || '—'}{issue.line_number ? `:${issue.line_number}` : ''}</td><td>{issue.risk}</td><td><b className="badge open">{issue.status}</b></td></tr>) : <tr><td colSpan={5}><Empty title="Issue queue is empty" text="Run the Scout agent to populate actual findings." /></td></tr>}
        </tbody></table>
      </div>
    </>
  )
}

function Repositories({ repositories }: { repositories: any[] }) {
  return (
    <>
      <PageHeading title="Repositories" subtitle="Authorized GitHub repositories" action={<button className="secondary-button"><GitBranch size={14}/>Connect repository</button>} />
      {repositories.length ? <div className="repo-grid">{repositories.map((repo) => <div className="repo-card" key={repo.id}><div className="repo-icon"><GitBranch size={18}/></div><div><h3>{repo.fullName}</h3><p>{repo.defaultBranch} · {repo.private ? 'Private' : 'Public'}</p></div><b className="badge open">Authorized</b></div>)}</div> : <div className="panel"><Empty title="No repositories connected" text="Set GITHUB_TOKEN in the server environment, then restart Nirikshan." /></div>}
    </>
  )
}

function Recovery({ events, sessions, onDelete }: { events: any[]; sessions: any[]; onDelete: (session: any) => void }) {
  return (
    <>
      <PageHeading title="Recovery Timeline" subtitle="Persistent checkpoints and execution events" />
      <div className="recovery-layout"><div className="panel timeline"><div className="panel-head"><h2>Execution history</h2></div>{events.length ? events.map((event) => <div className="timeline-row" key={event.id}><div className="timeline-dot"/><div><strong>{event.message}</strong><span>{event.agent_id || 'system'} · {new Date(event.created_at).toLocaleString()}</span></div></div>) : <Empty title="No recovery events" text="Events appear when maintenance sessions run." />}</div><div className="panel"><div className="panel-head"><h2>Sessions</h2></div>{sessions.map((session) => <div className="execution-row" key={session.id}><div className="execution-icon"><GitBranch size={16}/></div><div><strong>{session.title}</strong><span>{session.id.slice(0,8)}</span></div><b className="badge open">{session.status}</b><button className="session-delete" onClick={() => onDelete(session)} aria-label={`Delete session ${session.title}`} title="Delete session"><Trash2 size={15}/></button></div>)}</div></div>
    </>
  )
}

function MorningReport({ sessions, issues }: { sessions: any[]; issues: Issue[] }) {
  return (
    <>
      <PageHeading title="Morning Report" subtitle="A report based on real execution records" action={<button className="secondary-button" onClick={() => window.print()}><Upload size={14}/>Export PDF</button>} />
      {sessions[0] ? <div className="report panel"><div className="report-head"><ShieldCheck size={22}/><div><h2>{sessions[0].title}</h2><p>{sessions[0].repository}</p></div></div><div className="report-grid"><Metric label="Sessions" value={sessions.length} detail="Recorded" icon={Activity} tone="blue"/><Metric label="Issues" value={issues.length} detail="Discovered" icon={AlertTriangle} tone="amber"/><Metric label="Successful repairs" value={0} detail="No unverified claim" icon={ShieldCheck} tone="cyan"/><Metric label="Failures" value={0} detail="Recorded in events" icon={X} tone="violet"/></div></div> : <div className="panel"><Empty title="No report available" text="A report is generated after an execution session is persisted." /></div>}
    </>
  )
}

function SettingsPage() {
  return (
    <>
      <PageHeading title="Settings" subtitle="Integration and execution configuration" />
      <div className="settings-grid">
        {[
          ['GitHub', 'GITHUB_TOKEN', 'Repository discovery and pull requests'],
          ['SonarQube Cloud', 'SONAR_TOKEN · SONAR_HOST_URL', 'Quality findings and quality gates'],
          ['Future AGI Omega', 'OMEGA_API_URL · OMEGA_SERVER_TOKEN', 'Agent orchestration and recovery'],
          ['Tirion', 'TIRION_BIN', 'Primary code repair execution'],
        ].map(([name, env, text]) => <div className="setting-card" key={name}><div className="setting-icon"><Settings size={18}/></div><div><h3>{name}</h3><p>{text}</p><code>{env}</code></div><span className="not-configured">Configure</span></div>)}
      </div>
    </>
  )
}

function Empty({ title, text }: { title: string; text: string }) {
  return <div className="empty"><div><Search size={18}/></div><strong>{title}</strong><span>{text}</span></div>
}

export default App
