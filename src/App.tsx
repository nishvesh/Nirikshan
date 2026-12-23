import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowRight, Bot, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Code2,
  Download, FileCode2, FileText, GitBranch, LayoutDashboard, ListFilter, Play, Printer, Search, Square,
  Settings, ShieldCheck, Terminal, TimerReset, UserRound, X,
} from 'lucide-react'
import Landing from './Landing'
import MorningRoast from './MorningRoast'
import './App.css'

type Page = 'Overview' | 'Agent Control' | 'Issue Queue' | 'Repositories' | 'Recovery' | 'Morning Report' | 'Settings'
type Agent = { id: string; name: string; status: string; currentTask: string; duration: string; lastActivity: string | null; recentLogs: string[]; errors: string[]; completedTasks: number }
type Issue = { id: string; repository: string; file_path: string; line_number: number; description: string; severity: string; risk: string; repairable: number; status: string }

type Readiness = { targetConfigured: boolean; githubCredentialPresent: boolean; sonarReadConfigured: boolean; monitorConfigured: boolean; blockers: string[] }

const nav = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Agent Control', icon: Bot },
  { name: 'Issue Queue', icon: ListFilter, badge: true },
  { name: 'Repositories', icon: GitBranch },
  { name: 'Recovery', icon: TimerReset },
  { name: 'Morning Report', icon: Activity },
] as const

class ApiError extends Error {
  status: number
  constructor(status: number) {
    super(`Request failed (${status})`)
    this.status = status
  }
}

async function api(url: string, signal: AbortSignal, body?: object) {
  const response = await fetch(`/api/${url}`, {
    signal, method: body ? 'POST' : 'GET', credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json', 'X-Nirikshan': 'dashboard' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new ApiError(response.status)
  return response.status === 204 ? null : response.json()
}

function App() {
  const [screen, setScreen] = useState<'landing' | 'entering' | 'workspace'>('landing')
  function enter() {
    window.scrollTo({ top: 0, behavior: 'instant' })
    setScreen('workspace')
  }
  if (screen === 'workspace') return <Workspace onExit={() => setScreen('landing')} />
  return <Landing transitioning={screen === 'entering'} onTransitionEnd={enter} onGetStarted={() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) enter()
    else setScreen('entering')
  }} />
}

type Session = { id: string; title: string; repository: string | null; status: string }
type Repository = { id: number; fullName: string; defaultBranch: string; private: boolean }
type WorkspaceEvent = { id: number; agent_id: string | null; message: string; created_at: string }

function Workspace({ onExit }: { onExit: () => void }) {
  const [page, setPage] = useState<Page>('Overview')
  const [collapsed, setCollapsed] = useState(false)
  const [agents, setAgents] = useState<Agent[]>([])
  const [issues, setIssues] = useState<Issue[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [repositories, setRepositories] = useState<Repository[]>([])
  const [events, setEvents] = useState<WorkspaceEvent[]>([])
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 700px)').matches)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [signOut, setSignOut] = useState(false)
  const expanded = mobile ? mobileNavOpen : !collapsed
  const matches = sessions.filter(s => `${s.title} ${s.repository ?? ''} ${s.id}`.toLowerCase().includes(query.trim().toLowerCase()))
  const [loading, setLoading] = useState(true)
  const [readiness, setReadiness] = useState<Readiness | null>(null)
  const [composer, setComposer] = useState('')
  const [error, setError] = useState('')
  const [login, setLogin] = useState(true)
  const [repository, selectRepository] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [selectedId, setSelectedId] = useState('')
  const current = sessions.find(item => item.id === selectedId) ?? sessions[0]
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  const [messages, setMessages] = useState<{ role: string; text: string }[]>([])

  function showError(reason: unknown) {
    const status = reason instanceof ApiError ? reason.status : 0
    if (status === 401) {
      setLogin(true)
      setSignOut(false)
      setSessions([])
      setRepositories([])
      setAgents([])
      setEvents([])
      setIssues([])
      setSelectedId('')
      selectRepository('')
      setMessages([])
      setComposer('')
      setQuery('')
    }
    setError(status === 401 ? 'Sign in with your local operator secret.' : status === 503
      ? 'Set NIRIKSHAN_AUTH_SECRET on the server (32+ characters) and restart it.'
      : 'Request failed. Check server and integration settings, then retry.')
  }

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const scope = `?sessionId=${encodeURIComponent(selectedId)}`
        const [dashboard, agentData, recovery] = await Promise.all(
          [`dashboard${scope}`, `agents${scope}`, 'recovery'].map(path => api(path, signal)),
        )
        if (signal.aborted) return
        setLogin(false)
        setSessions(dashboard.sessions)
        setRepositories(dashboard.repositories)
        setAgents(agentData)
        setIssues(dashboard.issues)
        setReadiness(dashboard.readiness)
        setEvents(recovery.timeline)
        setError('')
      } catch (reason) {
        if (!signal.aborted) showError(reason)
      } finally {
        if (!signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [refresh, selectedId])

  useEffect(() => () => active.current?.abort(), [])

  function navigate(next: Page) {
    setPage(next)
    setMobileNavOpen(false)
    setSearchOpen(false)
    setQuery('')
  }

  function openSession(id: string) {
    if (id !== selectedId) setLoading(true)
    setSelectedId(id)
    navigate('Morning Report')
  }

  const openSearch = useCallback(() => {
    if (mobile) setMobileNavOpen(true)
    else setCollapsed(false)
    setSearchOpen(true)
  }, [mobile])

  useEffect(() => {
    const media = window.matchMedia('(max-width: 700px)')
    function resize() {
      setMobile(media.matches)
      setMobileNavOpen(false)
    }
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (signOut) setSignOut(false)
        else if (login) onExit()
        else navigate(page)
      } else if (!login && !signOut && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        openSearch()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [openSearch, page, login, signOut, onExit])

  async function submit(action: 'login' | 'logout' | 'stop' | 'start', value?: string) {
    if (active.current || busy) return
    active.current = new AbortController()
    const { signal } = active.current
    setBusy(true)
    try {
      if (action === 'logout') {
        await api('logout', signal, {})
        if (!signal.aborted) onExit()
        return
      } else if (action === 'stop') {
        await api(`sessions/${encodeURIComponent(value!)}/stop`, signal, {})
      } else if (action === 'login') {
        await api('login', signal, { secret: value })
        if (!signal.aborted) setLoading(true)
      } else {
        const session = await api('sessions', signal, { title: 'Nightly maintenance', repository })
        if (signal.aborted) return
        setMessages(items => [...items, { role: 'user', text: `Start maintenance for ${repository}` }, {
          role: 'assistant', text: `Session ${session.id.slice(0, 8)} created. Starting the read-only Scout scan.`,
        }])
        try {
          await api(`sessions/${encodeURIComponent(session.id)}/run-scout`, signal, {})
        } catch (reason) {
          if (!signal.aborted) setMessages(items => [...items, { role: 'assistant', text: 'Scout did not return a result. Check Recovery for the recorded outcome.' }])
          throw reason
        } finally {
          if (!signal.aborted) setSelectedId(session.id)
        }
      }
      if (!signal.aborted) setRefresh(n => n + 1)
    } catch (reason) {
      if (!signal.aborted) {
        setSignOut(false)
        showError(reason)
        if (action === 'login' && reason instanceof ApiError && reason.status === 401) setError('Operator secret not accepted. Try again.')
      }
    } finally {
      active.current = null
      if (!signal.aborted) setBusy(false)
    }
  }

  useEffect(() => {
    if (busy || login || !sessions.some(session => ['monitoring', 'pending'].includes(session.status))) return
    const timer = window.setTimeout(() => setRefresh(value => value + 1), 30000)
    return () => window.clearTimeout(timer)
  }, [busy, login, sessions, refresh])

  function startSession() {
    if (!repository || !repositories.some(repo => repo.fullName === repository)) {
      navigate('Repositories')
      setError('Select an authorized repository before starting a session.')
      return
    }
    navigate('Overview')
    void submit('start')
  }

  function sendMessage() {
    const text = composer.trim()
    if (!text) return
    setMessages((items) => [...items, { role: 'user', text }, {
      role: 'assistant', text: 'This note stays in the dashboard. Start session runs a read-only Scout scan, not chat commands.',
    }])
    setComposer('')
  }

  if (login) return (
    <div className="app-shell">
      <div className="modal-backdrop">
        <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
          <button className="modal-close" onClick={onExit} aria-label="Back to home"><X size={18}/></button>
          <div className="auth-mark"><UserRound size={20}/></div>
          <span className="eyebrow">YOUR WORKSPACE, YOURS</span>
          <h2 id="auth-title">Welcome back.</h2>
          {loading ? <p role="status">Connecting to the workspace…</p> : <>
            <p>Sign in to view repository findings, sessions and morning reports.</p>
            <form onSubmit={event => {
              event.preventDefault()
              const form = event.currentTarget
              const secret = String(new FormData(form).get('secret') ?? '')
              form.reset()
              void submit('login', secret)
            }}>
              <label>Operator secret<input type="password" name="secret" autoComplete="current-password" autoFocus required /></label>
              <button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight size={16}/></button>
            </form>
            {error && <div className="auth-notice" role="alert">{error}</div>}
            <small className="auth-footnote"><Check size={13}/>Local operator access only. Do not enter a GitHub token.</small>
          </>}
        </section>
      </div>
    </div>
  )

  return (
    <div className={`app-shell ${collapsed && !mobile ? 'sidebar-collapsed' : ''} ${mobileNavOpen ? 'mobile-nav-open' : ''}`}>
      {mobileNavOpen && <button className="nav-backdrop" onClick={() => navigate(page)} aria-label="Close navigation" />}
      <aside className="sidebar" inert={signOut || (mobile && !mobileNavOpen)}>
        <div className="brand">
          <img src="/nirikshan-logo.webp" alt="Nirikshan" />
          <div><strong>Nirikshan</strong><span>Repository care</span></div>
        </div>
        <button className="new-session" disabled={busy} onClick={startSession} aria-label="New session" title="New session"><span>＋</span><b>New session</b></button>
        {searchOpen ? <div className="session-search-active">
          <Search size={14}/>
          <input ref={focusSearchInput} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => {
            if (event.key === 'Enter' && matches[0]) openSession(matches[0].id)
          }} aria-label="Search sessions" placeholder="Search sessions" />
          <button onClick={() => { setSearchOpen(false); setQuery('') }} aria-label="Close session search"><X size={14}/></button>
        </div> : <button className="session-search" onClick={openSearch} aria-label="Search sessions" title="Search sessions">
          <Search size={14}/><span>Search sessions</span><kbd>⌘ / Ctrl K</kbd>
        </button>}
        <nav>
          <span className="nav-label">Workspace</span>
          {nav.map(({ name, icon: Icon }) => (
            <button key={name} aria-label={name} className={page === name ? 'nav-item active' : 'nav-item'} onClick={() => navigate(name)} title={collapsed ? name : undefined} aria-current={page === name ? 'page' : undefined}>
              <Icon size={17} /><span>{name}</span>
              {name === 'Issue Queue' && issues.length > 0 && <b>{issues.length}</b>}
            </button>
          ))}
        </nav>
        <div className="session-history">
          <span className="nav-label">Recent sessions</span>
          {matches.slice(0, 3).map(session => (
            <div className="history-row" key={session.id}>
              <button className="history-item" onClick={() => openSession(session.id)} title={session.id}>
                <span className={`history-status ${session.status}`} />
                <div><strong>{session.title}</strong><small>{session.repository}</small></div>
              </button>
            </div>
          ))}
          {!matches.length && <div className="history-empty">{sessions.length ? 'No matching sessions' : 'No previous sessions'}</div>}
        </div>
        <div className="sidebar-bottom">
          <button className={page === 'Settings' ? 'nav-item active' : 'nav-item'} aria-label="Settings" onClick={() => navigate('Settings')}><Settings size={17} /><span>Settings</span></button>
          <button className="profile" disabled={busy} onClick={() => setSignOut(true)} aria-label="Sign out">
            <div className="avatar"><UserRound size={17} /></div>
            <div><strong>Local operator</strong><span>Sign out</span></div>
            <ArrowRight size={14} />
          </button>
        </div>
      </aside>

      <main inert={signOut || mobileNavOpen}>
        <header className="topbar">
          <div className="topbar-context">
            <button className="icon-button nav-toggle" aria-expanded={expanded} aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
              onClick={() => mobile ? setMobileNavOpen(!mobileNavOpen) : setCollapsed(!collapsed)}>
              {expanded ? <ChevronLeft size={20}/> : <ChevronRight size={20}/>}
            </button>
            <div className="session-header">
            <strong>{current?.title || 'Night Shift Workspace'}</strong>
            <div>
              <span className="repo-state"><GitBranch size={12}/>{current?.repository || 'No repository connected'}</span>
              <span className={`monitor-state ${current?.status || 'idle'}`}>{current?.status ?? 'Not monitoring'}</span>
            </div>
          </div>
          </div>
          <div className="top-actions">
            <button className="icon-button" disabled={busy} onClick={() => setSignOut(true)} aria-label="Account" title="Sign out"><UserRound size={17}/></button>
            {current?.status === 'monitoring' && <button className="secondary-button stop-button" aria-label="Stop monitoring" disabled={busy} onClick={() => void submit('stop', current.id)}><Square size={14}/><span>Stop monitoring</span></button>}
            <button className="start-button" disabled={busy} onClick={startSession} aria-label="Start session"><Play size={15} fill="currentColor" /><span>Start session</span></button>
          </div>
        </header>

        <div className="content">
          {error && <div className="workspace-notice" role="alert"><span>{error}</span><div className="notice-actions"><button type="button" onClick={() => setRefresh(n => n + 1)}>Retry</button><button type="button" onClick={() => setError('')} aria-label="Dismiss message"><X size={15}/></button></div></div>}
          {loading ? <div className="loading-state" role="status">Loading workspace…</div> : (
            <>
              {page === 'Overview' && <Overview navigate={navigate} />}
              {page === 'Agent Control' && <AgentControl agents={agents} />}
              {page === 'Issue Queue' && <IssueQueue issues={issues} />}
              {page === 'Repositories' && <Repositories repositories={repositories} selected={repository} select={name => { selectRepository(name); setError('') }} />}
              {page === 'Recovery' && <Recovery events={events} sessions={sessions} onOpenSession={openSession} />}
              {page === 'Morning Report' && <MorningReport key={current?.id} sessionId={current?.id} sessions={sessions} onSelect={openSession} refresh={refresh} />}
              {page === 'Settings' && <SettingsPage readiness={readiness} />}
            </>
          )}

          {!loading && page === 'Overview' && (
            <section className="chat-panel">
              <div className="chat-head"><div><span className="status-dot" />Workspace notes</div><span>Local only</span></div>
              <div className="messages">
                {!messages.length && <div className="message assistant">
                  <div className="assistant-avatar"><ShieldCheck size={15} /></div>
                  <div><div className="message-meta">Nirikshan</div><p>Select an authorized repository, then start a session to run a read-only Scout scan.</p></div>
                </div>}
                {messages.map((message, index) => (
                  <div className={`message ${message.role}`} key={index}>
                    {message.role === 'assistant' && <div className="assistant-avatar"><ShieldCheck size={15} /></div>}
                    <div><div className="message-meta">{message.role === 'assistant' ? 'Nirikshan' : 'You'}</div><p>{message.text}</p></div>
                  </div>
                ))}
              </div>
              <div className="composer">
                <button aria-label="Select repository" onClick={() => navigate('Repositories')}><GitBranch size={16} /></button>
                <input value={composer} onChange={(event) => setComposer(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && sendMessage()} placeholder="Add a note about this repository…" />
                <button className="send" onClick={sendMessage} aria-label="Send"><ChevronRight size={17} /></button>
              </div>
            </section>
          )}
        </div>
      </main>
      {signOut && <div className="modal-backdrop confirm-backdrop">
        <section className="confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-description">
          <div className="confirm-icon"><AlertTriangle size={20}/></div>
          <h2 id="confirm-title">Sign out?</h2>
          <p id="confirm-description">Signing out ends your dashboard access. It does not stop monitoring or delete session history.</p>
          <div className="confirm-actions">
            <button autoFocus className="secondary-button" disabled={busy} onClick={() => setSignOut(false)}>Cancel</button>
            <button className="danger-button" disabled={busy} onClick={() => void submit('logout')}>Sign out</button>
          </div>
        </section>
      </div>}
    </div>
  )
}

function PageHeading({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function Metric({ label, value, detail, icon: Icon, tone }: { label: string; value: number | string; detail: string; icon: React.ElementType; tone: string }) {
  return <div className="metric"><div className={`metric-icon ${tone}`}><Icon size={18} /></div><div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div></div>
}

function Overview({ navigate }: { navigate: (page: Page) => void }) {
  return (
    <>
      <div className="welcome">
        <img className="welcome-logo" src="/nirikshan-logo.webp" alt="" />
        <h1>What should we monitor tonight?</h1>
        <p>Connect your GitHub repository and let Nirikshan handle repetitive maintenance while you focus on building.</p>
        <div className="suggestion-grid">
          {([
            ['Monitor my GitHub repository', 'Choose an authorized target for a read-only scan', GitBranch, 'Repositories'],
            ['Identify critical code-quality issues', 'Prioritize findings with real evidence', AlertTriangle, 'Issue Queue'],
            ['Overnight maintenance', 'Review scheduling and access settings', Clock3, 'Settings'],
            ['View a repository health report', 'Summarize actual session data', Activity, 'Morning Report'],
          ] as const).map(([title, detail, Icon, destination]) => (
            <button className="suggestion-card" key={title} onClick={() => navigate(destination)}>
              <div><Icon size={17}/></div>
              <span><strong>{String(title)}</strong><small>{String(detail)}</small></span>
              <ChevronRight size={15}/>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function AgentControl({ agents }: { agents: Agent[] }) {
  return (
    <>
      <PageHeading title="Agent Control Center" subtitle="Real execution status and persisted agent events" />
      {agents.length ? <div className="agent-grid">
        {agents.map((agent) => (
          <div className="agent-card" key={agent.id}>
            <div className="agent-card-head"><div className="agent-symbol"><Bot size={19}/></div><div><h3>{agent.name}</h3><span className={`agent-status ${agent.status}`}><i/> {agent.status}</span></div></div>
            <div className="agent-task"><span>Current task</span><strong>{agent.currentTask}</strong></div>
            <div className="agent-stats"><div><Clock3 size={14}/><span>{agent.duration}</span></div><div><ShieldCheck size={14}/><span>{agent.completedTasks} completed</span></div></div>
            {agent.lastActivity && <div className="agent-activity">Last activity: {new Date(agent.lastActivity).toLocaleString()}</div>}
            <div className="agent-log">{agent.recentLogs.length ? agent.recentLogs.slice(0,3).map((log, i) => <p key={i}><Terminal size={12}/>{log}</p>) : <p><Terminal size={12}/>Waiting for task</p>}</div>
            {agent.errors.length > 0 && <div className="agent-error"><AlertTriangle size={14}/>{agent.errors[0]}</div>}
          </div>
        ))}
      </div> : <div className="panel"><Empty title="No agent activity recorded" text="Start a session to record Scout, Repair, Guardian, and Analyst status." /></div>}
    </>
  )
}

function normalizeIssueSeverity(severity: string) {
  const s = severity.trim().toLowerCase()
  if (s === 'blocker' || s === 'critical') return 'critical'
  if (s === 'high') return 'high'
  if (s === 'major' || s === 'medium') return 'medium'
  return 'low'
}

function IssueQueue({ issues }: { issues: Issue[] }) {
  const [filter, setFilter] = useState<'all' | 'critical' | 'high' | 'medium' | 'low'>('all')
  const visible = filter === 'all' ? issues : issues.filter(issue => normalizeIssueSeverity(issue.severity) === filter)
  return (
    <>
      <PageHeading title="Issue Queue" subtitle={`${issues.length} recorded findings`} action={
        issues.length > 0 ? <div className="severity-filters" role="group" aria-label="Filter issues by severity">
          {(['all', 'critical', 'high', 'medium', 'low'] as const).map(level => (
            <button key={level} type="button" className={filter === level ? 'filter-chip active' : 'filter-chip'} aria-pressed={filter === level} onClick={() => setFilter(level)}>
              {level === 'all' ? 'All' : level}
            </button>
          ))}
        </div> : undefined
      } />
      <div className="table-panel">
        <table><thead><tr><th>Issue</th><th>Severity</th><th>File</th><th>Risk</th><th>Status</th></tr></thead><tbody>
          {visible.length ? visible.map((issue) => (
            <tr key={issue.id}>
              <td><div className="issue-cell"><Code2 size={14}/><div><strong>{issue.description}</strong><span>{issue.id}</span></div></div></td>
              <td><b className={`severity ${issue.severity.toLowerCase()}`}>{issue.severity}</b></td>
              <td>{issue.file_path || '—'}{issue.line_number ? `:${issue.line_number}` : ''}</td>
              <td>{issue.risk} · {issue.repairable ? 'Eligible' : 'Human review'}</td>
              <td><b className="badge open">{issue.status}</b></td>
            </tr>
          )) : <tr><td colSpan={5}><Empty title={issues.length ? 'No matching issues' : 'Issue queue is empty'} text={issues.length ? 'Choose another severity filter to view recorded findings.' : 'Run the Scout agent to populate actual findings.'} /></td></tr>}
        </tbody></table>
      </div>
    </>
  )
}

function Repositories({ repositories, selected, select }: { repositories: Repository[]; selected: string; select: (name: string) => void }) {
  return (
    <>
      <PageHeading title="Repositories" subtitle="Select an authorized GitHub repository, then start a session for a read-only Scout scan." />
      {repositories.length ? <div className="repo-grid">{repositories.map((repo) => <div className={`repo-card ${selected === repo.fullName ? 'repo-card-selected' : ''}`} key={repo.id}><div className="repo-icon"><GitBranch size={18}/></div><div><h3>{repo.fullName}</h3><p>{repo.defaultBranch} · {repo.private ? 'Private' : 'Public'}</p></div><button type="button" className="secondary-button" aria-pressed={selected === repo.fullName} onClick={() => select(repo.fullName)}>{selected === repo.fullName ? 'Selected' : 'Select'}</button></div>)}</div> : <div className="panel"><Empty title="No repositories connected" text="Set GITHUB_TOKEN in the server environment, then restart Nirikshan." /></div>}
    </>
  )
}

function Recovery({ events, sessions, onOpenSession }: { events: WorkspaceEvent[]; sessions: Session[]; onOpenSession: (id: string) => void }) {
  return (
    <>
      <PageHeading title="Recovery Timeline" subtitle="Persistent checkpoints and execution events" />
      <div className="recovery-layout">
        <div className="panel timeline">
          <div className="panel-head"><h2>Execution history</h2></div>
          {events.length ? events.map((event) => <div className="timeline-row" key={event.id}><div className="timeline-dot"/><div><strong>{event.message}</strong><span>{event.agent_id || 'system'} · {new Date(event.created_at).toLocaleString()}</span></div></div>) : <Empty title="No recovery events" text="Events appear when maintenance sessions run." />}
        </div>
        <div className="panel">
          <div className="panel-head"><h2>Sessions</h2></div>
          {sessions.length ? sessions.map((session) => (
            <button type="button" className="execution-row execution-row-btn" key={session.id} onClick={() => onOpenSession(session.id)}>
              <div className="execution-icon"><GitBranch size={16}/></div>
              <div><strong>{session.title}</strong><span>{session.id.slice(0,8)}</span></div>
              <b className="badge open">{session.status}</b>
            </button>
          )) : <Empty title="No saved sessions" text="Start a session to create a durable recovery record." />}
        </div>
      </div>
    </>
  )
}

type Report = {
  session: { title: string; repository: string; status: string }; scans: number; discovered: number | null; open: number | null
  attempts: number; verified: number; rejected: number; failures: number; recoveries: number; elapsedSeconds: number | null
  blocked: number; incidents: string[]; activitySummary: string
  latestSeverities?: (string | null)[] | null
  narrative: string; comparison: string; actions: string[]; changes: {text: string; url?: string}[]; findings: string[]; timeline: string[]
}

function summarizeSeverities(severities?: (string | null)[] | null) {
  if (!severities) return null
  const counts = { critical: 0, high: 0, medium: 0, low: 0 }
  for (const raw of severities) {
    const label = (raw ?? '').trim().toLowerCase()
    if (label === 'blocker' || label === 'critical') counts.critical++
    else if (label === 'high') counts.high++
    else if (label === 'major' || label === 'medium') counts.medium++
    else if (label === 'minor' || label === 'low' || label === 'info') counts.low++
  }
  return counts
}

function isSafeGithubUrl(url: string) {
  return url.startsWith('https://github.com/')
}

function MorningReport({ sessionId, sessions, onSelect, refresh }: {
  sessionId?: string; sessions: { id: string; title: string }[]; onSelect: (id: string) => void; refresh: number
}) {
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(Boolean(sessionId))
  const [problem, setProblem] = useState('')
  const [roastOpen, setRoastOpen] = useState(false)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const downloadRef = useRef<HTMLDivElement>(null)
  const path = `report/${encodeURIComponent(sessionId ?? '')}`

  useEffect(() => {
    if (!sessionId) return
    const controller = new AbortController()
    const { signal } = controller
    api(path, signal).then(data => {
      if (!signal.aborted) { setReport(data.evidence); setProblem('') }
    }).catch(() => {
      if (!signal.aborted) { setReport(null); setRoastOpen(false); setProblem('Report unavailable. Refresh or sign in again.') }
    }).finally(() => {
      if (!signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [path, sessionId, refresh, retryCount])

  useEffect(() => {
    if (!downloadOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (downloadRef.current && !downloadRef.current.contains(event.target as Node)) setDownloadOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDownloadOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [downloadOpen])

  if (!sessionId) return <div className="panel"><Empty title="No report available" text="Start a session to collect evidence." /></div>

  const sevCounts = summarizeSeverities(report?.latestSeverities)

  return <>
    <PageHeading title="Morning Report" subtitle="Session evidence · candidate gates are not merged fixes" action={
      <select className="secondary-button" aria-label="Report session" value={sessionId} onChange={e => onSelect(e.target.value)}>
        {sessions.map(s => <option value={s.id} key={s.id}>{s.title} · {s.id.slice(0, 8)}</option>)}
      </select>} />
    {loading && <div className="loading-state" role="status">Loading session report…</div>}
    {!loading && problem && <div className="workspace-notice" role="alert"><span>{problem}</span><button type="button" onClick={() => { setLoading(true); setRetryCount(c => c + 1) }}>Retry</button></div>}
    {!loading && report && <section className="report panel brief">
      <div className="report-head">
        <div className="report-head-left">
          <ShieldCheck size={22}/>
          <div><h2>{report.session.title}</h2><p>{report.session.repository} · {report.session.status}</p></div>
        </div>
        <div className="report-download" ref={downloadRef}>
          <button
            type="button"
            className="secondary-button"
            aria-haspopup="menu"
            aria-expanded={downloadOpen}
            onClick={() => setDownloadOpen(open => !open)}
          >
            <Download size={14}/>
            <span>Download Report</span>
            <ChevronDown size={14}/>
          </button>
          {downloadOpen && (
            <div className="report-download-menu" role="menu" aria-label="Export report format">
              <button type="button" role="menuitem" onClick={() => { setDownloadOpen(false); window.print() }}>
                <Printer size={14}/><span>PDF (Print to PDF)</span>
              </button>
              <a role="menuitem" href={`/api/${path}/markdown`} download onClick={() => setDownloadOpen(false)}>
                <FileText size={14}/><span>Markdown (.md)</span>
              </a>
              <a role="menuitem" href={`/api/${path}/html`} download onClick={() => setDownloadOpen(false)}>
                <FileCode2 size={14}/><span>HTML (.html)</span>
              </a>
            </div>
          )}
        </div>
      </div>

      <div className="report-mode-actions">
        <div className="report-mode-intro">
          <span>AMMA’S MORNING ROAST</span>
          <strong>Ready for an honest morning scolding?</strong>
          <small>Same recorded evidence. English, ಕನ್ನಡ, हिन्दी &amp; తెలుగు.</small>
        </div>
        <button type="button" className="roast-launch" aria-haspopup="dialog" onClick={() => setRoastOpen(true)}>
          Open Morning Roast <ArrowRight size={16}/>
        </button>
      </div>

      <p>{report.narrative}</p>

      <div className="report-grid">
        <Metric label="Scans" value={report.scans} detail="Completed" icon={Activity} tone="blue"/>
        <Metric label="Findings" value={report.open ?? '—'} detail={report.discovered === null ? 'Distinct unavailable' : `${report.discovered} distinct`} icon={AlertTriangle} tone="amber"/>
        <Metric label="Verified candidates" value={report.verified} detail={`${report.attempts} attempts · ${report.rejected} rejected`} icon={ShieldCheck} tone="cyan"/>
        <Metric label="Failures" value={report.failures} detail={`${report.recoveries} recovery events`} icon={X} tone="violet"/>
      </div>

      {sevCounts && (
        <div className="report-section">
          <h3>Severity distribution</h3>
          <div className="report-sev-bars">
            {(['critical', 'high', 'medium', 'low'] as const).map(level => (
              <div className="report-sev-pill" key={level}><span>{level.toUpperCase()}</span><strong>{sevCounts[level]}</strong></div>
            ))}
          </div>
        </div>
      )}

      <div className="report-section">
        <h3>Session timing</h3>
        <div className="report-timing-grid">
          <div className="report-timing-card">
            <span>Elapsed monitoring window</span>
            <strong>{report.elapsedSeconds === null ? 'Unavailable' : `${report.elapsedSeconds}s between first and last events`}</strong>
          </div>
          <div className="report-timing-card">
            <span>Measured active work</span>
            <strong>{report.activitySummary}</strong>
          </div>
        </div>
      </div>

      <div className="report-section">
        <h3>Recommended next actions</h3>
        <ul className="report-list">{report.actions.map((text, i) => <li key={`${i}-${text}`}>{text}</li>)}</ul>
      </div>

      <div className="report-section">
        <h3>Code-quality comparison</h3>
        <p>{report.comparison}</p>
        <p>Unverified candidates: {report.blocked}. Candidate checks are not merged fixes.</p>
      </div>

      {report.incidents.length > 0 && (
        <div className="report-section">
          <h3>Failures and recovery</h3>
          <ul className="report-list">{report.incidents.map((text, i) => <li key={i}>{text}</li>)}</ul>
        </div>
      )}

      {report.changes.length > 0 && (
        <div className="report-section">
          <h3>Candidate evidence</h3>
          <ul className="report-list">
            {report.changes.map((change, i) => (
              <li key={i}>{change.text} {change.url && isSafeGithubUrl(change.url) && <a href={change.url} target="_blank" rel="noopener noreferrer">Draft PR</a>}</li>
            ))}
          </ul>
        </div>
      )}

      <details><summary>Open findings ({report.findings.length})</summary>{report.findings.length ? report.findings.map((text, i) => <p key={`${i}-${text}`}>{text}</p>) : <p>No open findings recorded in the latest scan.</p>}</details>
      <details><summary>Activity · {report.elapsedSeconds === null ? 'runtime unavailable' : `${report.elapsedSeconds}s between first and last events`}</summary>
        {report.timeline.length ? report.timeline.map((text, i) => <p key={i}>{text}</p>) : <p>No timeline events recorded.</p>}
      </details>
    </section>}
    {report && roastOpen && <MorningRoast repository={report.session.repository} evidence={{
      scans: report.scans, openFindings: report.open, severities: report.latestSeverities ?? null,
      repairAttempts: report.attempts, verifiedCandidates: report.verified,
      rejectedCandidates: report.rejected, blockedCandidates: report.blocked,
      failures: report.failures, recoveries: report.recoveries,
      sessionStatus: report.session.status, incidents: report.incidents,
      elapsedSeconds: report.elapsedSeconds,
    }} onClose={() => setRoastOpen(false)} />}
  </>
}

function SettingsPage({ readiness }: { readiness: Readiness | null }) {
  return (
    <>
      <PageHeading title="Settings" subtitle="Integration and execution configuration" />
      <div className="settings-grid">
        {[
          ['GitHub', 'GITHUB_TOKEN', 'Restricted discovery', readiness?.githubCredentialPresent ? 'Credential present' : 'Missing'],
          ['SonarQube Cloud', 'MAINTENANCE_SONAR_PROJECT_KEY', 'Separate lab only', readiness?.targetConfigured && readiness.sonarReadConfigured ? 'Configured' : 'Missing'],
          ['Future AGI Omega', 'MONITOR_ENABLED', 'Read-only scheduling', readiness?.monitorConfigured ? 'Configured' : 'Disabled'],
          ['Tirion', 'TIRION_BIN', 'Autonomous repair', 'Blocked'],
        ].map(([name, env, text, status]) => <div className="setting-card" key={name}><div className="setting-icon"><Settings size={18}/></div><div><h3>{name}</h3><p>{text}</p><code>{env}</code></div><span className="not-configured">{status}</span></div>)}
      </div>
      <div className="configuration-notes">
        <p>Configuration only. Live connectivity and permissions are not verified here.</p>
        {readiness?.blockers.map(text => <p key={text}>{text}</p>)}
      </div>
    </>
  )
}

function Empty({ title, text }: { title: string; text: string }) {
  return <div className="empty"><div><Search size={18}/></div><strong>{title}</strong><span>{text}</span></div>
}

export default App

function focusSearchInput(node: HTMLInputElement | null) {
  node?.focus()
}
