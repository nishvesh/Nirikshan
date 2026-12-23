// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import Landing from '../src/Landing'

const repository = { id: 7, fullName: 'example/safe-repo', defaultBranch: 'main', private: true }
const session = { id: 'session-12345678', title: 'Nightly maintenance', repository: repository.fullName, status: 'monitoring' }
const dashboard = {
  sessions: [session], repositories: [repository], issues: [],
  readiness: { targetConfigured: true, githubCredentialPresent: true, sonarReadConfigured: true, monitorConfigured: false, blockers: [] },
}
const report = { evidence: {
  session: { title: session.title, repository: repository.fullName, status: session.status }, scans: 1, discovered: 0, open: 0,
  attempts: 1, verified: 0, rejected: 1, failures: 1, recoveries: 1, elapsedSeconds: 2, blocked: 1,
  incidents: ['Fixture timeout was recorded'], activitySummary: 'One recorded test cycle', narrative: 'Recorded test report', comparison: 'No comparison',
  actions: ['Review the captured finding'], changes: [{ text: 'Draft review item' }], findings: ['src/window.js:2 fixture finding'], timeline: ['Scout completed'],
} }

function reply(data: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data }
}

function apiMock(overrides: (url: string, init?: RequestInit) => unknown = () => undefined) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^\/api\//, '')
    const custom = overrides(path, init)
    if (custom !== undefined) return custom
    if (path.startsWith('dashboard')) return reply(dashboard)
    if (path.startsWith('agents')) return reply([])
    if (path === 'recovery') return reply({ timeline: [] })
    if (path.startsWith('report/')) return reply(report)
    if (path === 'login' || path === 'logout' || path.endsWith('/stop') || path.endsWith('/run-scout')) return reply(null, 204)
    if (path === 'sessions') return reply({ id: 'created-session-87654321' })
    return reply({}, 200)
  })
}

beforeEach(() => {
  vi.stubGlobal('fetch', apiMock())
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  vi.stubGlobal('scrollTo', vi.fn())
  // jsdom versions without native dialog methods still exercise the component's event handlers.
  if (!HTMLDialogElement.prototype.showModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value(this: HTMLDialogElement) { this.open = true },
  })
  if (!HTMLDialogElement.prototype.close) Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true, value(this: HTMLDialogElement) { this.open = false },
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('frontend workspace', () => {
  it('logs in with the local operator secret and reports rejected credentials', async () => {
    let dashboardCalls = 0
    const fetchMock = apiMock((path, init) => {
      if (path.startsWith('dashboard')) return reply(dashboard, ++dashboardCalls === 1 ? 401 : 200)
      if (path === 'login') return reply(null, JSON.parse(String(init?.body)).secret === 'correct-local-secret' ? 204 : 401)
      return undefined
    })
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    const password = await screen.findByLabelText('Operator secret')
    await user.type(password, 'wrong-local-secret')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Operator secret not accepted.')
    await user.clear(password)
    await user.type(password, 'correct-local-secret')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('What should we monitor tonight?')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/login', expect.objectContaining({ credentials: 'same-origin', method: 'POST' }))
  })

  it('navigates, selects an authorized repository, and starts a read-only session', async () => {
    const fetchMock = apiMock()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    expect(await screen.findByText('What should we monitor tonight?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Repositories' }))
    expect(await screen.findByRole('heading', { name: 'Repositories' })).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Select' })[0])
    expect(screen.getByRole('button', { name: 'Selected' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Start session' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/sessions', expect.objectContaining({ method: 'POST' })))
    expect(fetchMock).toHaveBeenCalledWith('/api/sessions/created-session-87654321/run-scout', expect.objectContaining({ method: 'POST' }))
    expect(await screen.findByText(/created\. Starting the read-only Scout scan/)).toBeInTheDocument()
  })

  it('opens a saved session report, stops monitoring, and handles API failures', async () => {
    const fetchMock = apiMock((path) => path === 'sessions/session-12345678/stop' ? reply(null, 503) : undefined)
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    await screen.findByText('What should we monitor tonight?')
    await user.click(screen.getByRole('button', { name: 'Morning Report' }))
    expect(await screen.findByText('Recorded test report')).toBeInTheDocument()
    expect(screen.getByText('Review the captured finding')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Download Report' }))
    expect(screen.getByRole('menuitem', { name: /PDF/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /Markdown/ })).toHaveAttribute('href', `/api/report/${session.id}/markdown`)
    expect(screen.getByRole('menuitem', { name: /HTML/ })).toHaveAttribute('href', `/api/report/${session.id}/html`)
    await user.click(screen.getByRole('button', { name: 'Download Report' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Morning Roast/ }))
    expect(screen.getByRole('img', { name: 'Score unavailable' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close Morning Roast' }))
    expect(screen.getByText('Failures and recovery')).toBeInTheDocument()
    await user.click(screen.getByText(/Open findings/, { selector: 'summary' }))
    expect(screen.getByText('src/window.js:2 fixture finding')).toBeInTheDocument()
    await user.click(screen.getByText(/Activity · 2s/))
    expect(screen.getByText('Scout completed')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Stop monitoring' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Set NIRIKSHAN_AUTH_SECRET')
  })

  it('opens the optional roast using only selected report severity evidence, then restores the professional report', async () => {
    const fetchMock = apiMock(path => path.startsWith('report/') ? reply({ evidence: {
      ...report.evidence, open: 7, latestSeverities: ['CRITICAL', 'HIGH', 'MAJOR', 'MEDIUM', 'MINOR', 'LOW', 'INFO'],
    } }) : undefined)
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    await screen.findByText('What should we monitor tonight?')
    await user.click(screen.getByRole('button', { name: 'Morning Report' }))
    const trigger = await screen.findByRole('button', { name: /Morning Roast/ })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(trigger)
    const modal = screen.getByRole('dialog')
    expect(within(modal).getByRole('img', { name: 'Roast score 89 out of 100' })).toBeInTheDocument()
    expect(within(modal).getByText(/Attempts are not merged fixes/)).toBeInTheDocument()
    await user.click(within(modal).getByRole('button', { name: 'Back to Professional Report' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Recorded test report')).toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(fetchMock.mock.calls.every(([, init]) => init?.method !== 'POST')).toBe(true)
    await user.click(trigger)
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders the empty operational views without inventing agent or issue evidence', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    await screen.findByText('What should we monitor tonight?')
    await user.click(screen.getByRole('button', { name: 'Agent Control' }))
    expect(screen.getByRole('heading', { name: 'Agent Control Center' })).toBeInTheDocument()
    expect(screen.queryByText('Scout Agent')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Issue Queue' }))
    expect(screen.getByText('0 recorded findings')).toBeInTheDocument()
    expect(screen.getByText('Issue queue is empty')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Recovery' }))
    expect(screen.getByRole('heading', { name: 'Recovery Timeline' })).toBeInTheDocument()
    expect(screen.getByText('No recovery events')).toBeInTheDocument()
  })

  it('requires repository selection before starting and shows settings readiness', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    await screen.findByText('What should we monitor tonight?')
    await user.click(screen.getByRole('button', { name: 'New session' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Select an authorized repository')
    expect(screen.getByRole('heading', { name: 'Repositories' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByText('GITHUB_TOKEN')).toBeInTheDocument()
  })

  it('opens keyboard session search and closes it with Escape', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    await screen.findByText('What should we monitor tonight?')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.getByRole('textbox', { name: 'Search sessions' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: 'Search sessions' })).not.toBeInTheDocument()
  })

  it('shows an unavailable report message when the report API rejects', async () => {
    vi.stubGlobal('fetch', apiMock(path => path.startsWith('report/') ? reply({}, 500) : undefined))
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    await screen.findByText('What should we monitor tonight?')
    await user.click(screen.getByRole('button', { name: 'Morning Report' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Report unavailable. Refresh or sign in again.')
    expect(screen.queryByRole('button', { name: /Morning Roast/ })).not.toBeInTheDocument()
  })

  it('searches saved sessions, keeps dashboard notes local, and confirms sign-out separately', async () => {
    const fetchMock = apiMock()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    await screen.findByText('What should we monitor tonight?')
    const note = screen.getByPlaceholderText('Add a note about this repository…')
    await user.type(note, 'Review the weekly dependency update')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(screen.getByText('Review the weekly dependency update')).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('chat'))).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Search sessions' }))
    const search = screen.getByRole('textbox', { name: 'Search sessions' })
    await user.type(search, 'Nightly')
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('heading', { name: 'Morning Report' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Account' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('does not stop monitoring or delete session history')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Account' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Sign out' }))
    expect((await screen.findAllByRole('button', { name: 'Get started' })).length).toBeGreaterThan(1)
  })

  it('renders recorded issues, agent failures, and recovery events from fixture data', async () => {
    const fixtureDashboard = { ...dashboard, issues: [{ id: 'issue-1', repository: repository.fullName,
      file_path: 'src/window.js', line_number: 2, description: 'Fixture issue', severity: 'MAJOR', risk: 'medium',
      repairable: 0, status: 'open' }] }
    vi.stubGlobal('fetch', apiMock((path) => {
      if (path.startsWith('dashboard')) return reply(fixtureDashboard)
      if (path.startsWith('agents')) return reply([{ id: 'scout', name: 'Scout Agent', status: 'attention',
        currentTask: 'Fixture task', duration: 'Not measured', lastActivity: '2025-01-01T00:00:00Z',
        recentLogs: ['Fixture log'], errors: ['Fixture error'], completedTasks: 1 }])
      if (path === 'recovery') return reply({ timeline: [{ id: 1, agent_id: 'scout', message: 'Fixture event', created_at: '2025-01-01T00:00:00Z' }] })
      return undefined
    }))
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    await screen.findByText('What should we monitor tonight?')
    await user.click(screen.getByRole('button', { name: 'Issue Queue' }))
    expect(screen.getByText('Fixture issue')).toBeInTheDocument()
    expect(screen.getByText('src/window.js:2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'critical' }))
    expect(screen.getByText('No matching issues')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'medium' }))
    expect(screen.getByText('Fixture issue')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Agent Control' }))
    expect(screen.getByText('Fixture error')).toBeInTheDocument()
    expect(screen.getByText('Fixture log')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Recovery' }))
    expect(screen.getByText('Fixture event')).toBeInTheDocument()
  })

  it('records a failed Scout outcome without losing the created session message', async () => {
    vi.stubGlobal('fetch', apiMock((path) => path.endsWith('/run-scout') ? reply({}, 502) : undefined))
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    await screen.findByText('What should we monitor tonight?')
    await user.click(screen.getByRole('button', { name: 'Repositories' }))
    await user.click(screen.getAllByRole('button', { name: 'Select' })[0])
    await user.click(screen.getByRole('button', { name: 'Start session' }))
    expect(await screen.findByText('Scout did not return a result. Check Recovery for the recorded outcome.')).toBeInTheDocument()
  })

  it('shows a recoverable sign-in error when the initial workspace API request fails', async () => {
    vi.stubGlobal('fetch', apiMock((path) => path === 'dashboard?sessionId=' ? reply({}, 500) : undefined))
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('Request failed. Check server and integration settings, then retry.')
    expect(screen.getByLabelText('Operator secret')).toBeInTheDocument()
  })
})

describe('landing page', () => {
  it('links to sections, switches preview tabs, and signals the requested transition', async () => {
    const user = userEvent.setup()
    const onGetStarted = vi.fn()
    const onTransitionEnd = vi.fn()
    render(<Landing transitioning onGetStarted={onGetStarted} onTransitionEnd={onTransitionEnd} />)
    expect(document.querySelector('.workspace-wipe')).toHaveClass('active')
    expect(within(screen.getByLabelText('Main navigation')).getByRole('link', { name: 'The project' })).toHaveAttribute('href', '#project')
    expect(within(screen.getByLabelText('Main navigation')).getByRole('link', { name: 'Safety' })).toHaveAttribute('href', '#safety')
    await user.click(screen.getByRole('tab', { name: 'Repair' }))
    expect(screen.getByRole('tab', { name: 'Repair' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('heading', { name: 'Keep every next step reviewable.' })).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Get started' })[0])
    expect(onGetStarted).toHaveBeenCalledOnce()
    expect(onTransitionEnd).not.toHaveBeenCalled()
  })

  it('updates the scroll navigation state and reveals static counters without intersection support', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    const { container } = render(<Landing transitioning={false} onGetStarted={vi.fn()} onTransitionEnd={vi.fn()} />)
    expect(container.querySelector('.integrations-strip')).toHaveClass('is-visible')
    expect(screen.getByLabelText('4')).toHaveTextContent('4')
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2000 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 500 })
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 200 })
    fireEvent.scroll(window)
    expect(container.querySelector('.landing-nav')).toHaveClass('landing-nav-scrolled')
    expect(document.documentElement.style.getPropertyValue('--scroll-progress')).toBe('13.33%')
  })

  it('advances the illustrative preview after its scheduled interval', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    try {
      render(<Landing transitioning={false} onGetStarted={vi.fn()} onTransitionEnd={vi.fn()} />)
      expect(screen.getByRole('tab', { name: 'Scout' })).toHaveAttribute('aria-selected', 'true')
      await act(async () => { await vi.advanceTimersByTimeAsync(6500) })
      expect(screen.getByRole('tab', { name: 'Repair' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.getByRole('heading', { name: 'Keep every next step reviewable.' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('resets pointer parallax offsets when the preview pointer leaves', () => {
    render(<Landing transitioning={false} onGetStarted={vi.fn()} onTransitionEnd={vi.fn()} />)
    const art = screen.getByLabelText('Nirikshan repository maintenance preview')
    vi.spyOn(art, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 200, bottom: 100,
      width: 200, height: 100, x: 0, y: 0, toJSON: () => ({}) })
    fireEvent.pointerMove(art, { clientX: 150, clientY: 25 })
    expect(art).toHaveStyle('--pointer-x: 3.5px')
    fireEvent.pointerLeave(art)
    expect(art).toHaveStyle('--pointer-x: 0px')
    expect(art).toHaveStyle('--pointer-y: 0px')
  })

  it('runs scroll-reveal and count-up callbacks when intersection observers are available', () => {
    const callbacks: IntersectionObserverCallback[] = []
    const animations: FrameRequestCallback[] = []
    class ObserverFixture {
      constructor(callback: IntersectionObserverCallback) { callbacks.push(callback) }
      observe() { /* callback is triggered explicitly below */ }
      disconnect() { /* isolated observer */ }
      unobserve() { /* unused in this component */ }
    }
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    vi.stubGlobal('IntersectionObserver', ObserverFixture)
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => { animations.push(callback); return animations.length }))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    const { container } = render(<Landing transitioning={false} onGetStarted={vi.fn()} onTransitionEnd={vi.fn()} />)
    const reveal = container.querySelector('.reveal-on-scroll')!
    for (const callback of callbacks) callback([{ target: reveal, isIntersecting: true,
      boundingClientRect: { top: 5 } } as IntersectionObserverEntry], {} as IntersectionObserver)
    expect(reveal).toHaveClass('is-visible')
    expect(animations.length).toBeGreaterThan(0)
    const now = performance.now()
    for (const animate of animations) animate(now + 900)
    expect(screen.getByLabelText('4')).toBeInTheDocument()
  })

  it('renders safety assurances and FAQs about access and retained session history', () => {
    render(<Landing transitioning={false} onGetStarted={vi.fn()} onTransitionEnd={vi.fn()} />)
    expect(screen.getByText('No automatic merges')).toBeInTheDocument()
    expect(screen.getAllByText(/local operator secret/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/preserves session history/).length).toBeGreaterThan(0)
    expect(within(screen.getByLabelText('Main navigation')).getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '#faq')
  })
})
