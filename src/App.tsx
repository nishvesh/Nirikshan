import { useEffect, useState } from 'react'
import {
  Activity, AlertTriangle, Bot, ChevronRight, Clock3, Code2,
  GitBranch, LayoutDashboard, ListFilter, Moon, Play, Search,
  Settings, ShieldCheck, Terminal, TimerReset, Upload, X,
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

function App() {
  const [page, setPage] = useState<Page>('Overview')
  const [collapsed, setCollapsed] = useState(false)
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

  useEffect(() => {
    Promise.all([
      fetch('/api/dashboard').then((r) => r.json()),
      fetch('/api/agents').then((r) => r.json()),
      fetch('/api/issues').then((r) => r.json()),
      fetch('/api/recovery').then((r) => r.json()),
    ]).then(([dashboard, agentData, issueData, recovery]) => {
      setSessions(dashboard.sessions || [])
      setRepositories(dashboard.repositories || [])
      setAgents(agentData)
      setIssues(issueData.items || [])
      setEvents(recovery.timeline || [])
    }).finally(() => setLoading(false))
  }, [])

  async function startSession() {
    const repository = repositories[0]?.fullName || 'owner/repository'
    const response = await fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Nightly maintenance', repository }),
    })
    if (!response.ok) return
    const session = await response.json()
    setMessages((items) => [...items, { role: 'user', text: `Start maintenance for ${repository}` }, {
      role: 'assistant', text: `Session ${session.id.slice(0, 8)} created. Scout is ready to inspect the repository.`,
    }])
  }

  function sendMessage() {
    const text = composer.trim()
    if (!text) return
    setMessages((items) => [...items, { role: 'user', text }, {
      role: 'assistant', text: `I’ll process “${text}” against the selected repository. Start a session to persist and execute this work.`,
    }])
    setComposer('')
  }

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <img src="/nirikshan-logo.png" alt="Nirikshan" />
          <div><strong>Nirikshan</strong><span>Night Shift</span></div>
          <button className="collapse-button" onClick={() => setCollapsed((value) => !value)} aria-label="Collapse sidebar"><ChevronRight size={14} /></button>
        </div>
        <button className="new-session" onClick={startSession}><span>＋</span><b>New session</b></button>
        <button className="session-search"><Search size={14}/><span>Search sessions</span><kbd>⌘ K</kbd></button>
        <nav>
          <span className="nav-label">Workspace</span>
          {nav.map(({ name, icon: Icon }) => (
            <button key={name} className={page === name ? 'nav-item active' : 'nav-item'} onClick={() => setPage(name)}>
              <Icon size={17} /><span>{name}</span>
              {name === 'Issue Queue' && issues.length > 0 && <b>{issues.length}</b>}
            </button>
          ))}
        </nav>
        <div className="session-history">
          <span className="nav-label">Today</span>
          {sessions.slice(0, 3).map((session) => (
            <button className="history-item" key={session.id} onClick={() => setPage('Overview')}>
              <span className={`history-status ${session.status}`} />
              <div><strong>{session.title}</strong><small>{session.repository}</small></div>
            </button>
          ))}
          {sessions.length === 0 && <div className="history-empty">No previous sessions</div>}
        </div>
        <div className="sidebar-bottom">
          <button className={page === 'Settings' ? 'nav-item active' : 'nav-item'} onClick={() => setPage('Settings')}><Settings size={17} /><span>Settings</span></button>
          <div className="profile"><div className="avatar">NT</div><div><strong>Local Workspace</strong><span>GitHub not connected</span></div><Moon size={15} /></div>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <div className="session-header">
            <strong>{sessions[0]?.title || 'Night Shift Workspace'}</strong>
            <div>
              <span className="repo-state"><GitBranch size={12}/>{sessions[0]?.repository || 'No repository connected'}</span>
              <span className={`monitor-state ${sessions[0]?.status || 'idle'}`}>{sessions[0]?.status === 'running' ? 'Monitoring active' : 'Not monitoring'}</span>
            </div>
          </div>
          <div className="top-actions"><button className="icon-button" aria-label="Search"><Search size={17} /></button><button className="start-button" onClick={startSession}><Play size={15} fill="currentColor" />Start session</button></div>
        </header>

        <div className="content">
          {loading ? <div className="loading-state">Loading workspace…</div> : (
            <>
              {page === 'Overview' && <Overview onStart={startSession} />}
              {page === 'Agent Control' && <AgentControl agents={agents} />}
              {page === 'Issue Queue' && <IssueQueue issues={issues} />}
              {page === 'Repositories' && <Repositories repositories={repositories} />}
              {page === 'Recovery' && <Recovery events={events} sessions={sessions} />}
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
    </div>
  )
}

function PageHeading({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function Metric({ label, value, detail, icon: Icon, tone }: { label: string; value: number | string; detail: string; icon: React.ElementType; tone: string }) {
  return <div className="metric"><div className={`metric-icon ${tone}`}><Icon size={18} /></div><div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div></div>
}

function Overview({ onStart }: { onStart: () => void }) {
  return (
    <>
      <div className="welcome">
        <img className="welcome-logo" src="/nirikshan-logo.png" alt="" />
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
    </>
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
      <PageHeading title="Issue Queue" subtitle={`${issues.length} recorded findings`} action={<button className="secondary-button"><ListFilter size={14}/>Filter</button>} />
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

function Recovery({ events, sessions }: { events: any[]; sessions: any[] }) {
  return (
    <>
      <PageHeading title="Recovery Timeline" subtitle="Persistent checkpoints and execution events" />
      <div className="recovery-layout"><div className="panel timeline"><div className="panel-head"><h2>Execution history</h2></div>{events.length ? events.map((event) => <div className="timeline-row" key={event.id}><div className="timeline-dot"/><div><strong>{event.message}</strong><span>{event.agent_id || 'system'} · {new Date(event.created_at).toLocaleString()}</span></div></div>) : <Empty title="No recovery events" text="Events appear when maintenance sessions run." />}</div><div className="panel"><div className="panel-head"><h2>Sessions</h2></div>{sessions.map((session) => <div className="execution-row" key={session.id}><div className="execution-icon"><GitBranch size={16}/></div><div><strong>{session.title}</strong><span>{session.id.slice(0,8)}</span></div><b className="badge open">{session.status}</b></div>)}</div></div>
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
