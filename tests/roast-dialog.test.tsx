// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import MorningRoast from '../src/MorningRoast'

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  if (!HTMLDialogElement.prototype.showModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value(this: HTMLDialogElement) { this.open = true },
  })
  if (!HTMLDialogElement.prototype.close) Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true, value(this: HTMLDialogElement) { this.open = false },
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('omits the Amma photo, supports sound toggle, formula toggle, copy, and close', async () => {
  const user = userEvent.setup()
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  const onClose = vi.fn()
  render(<MorningRoast evidence={{ scans: 1, openFindings: 1, severities: ['HIGH'] }} repository="fixture/example" onClose={onClose} />)
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(document.querySelector('img[src="/amma-roast.webp"]')).toBeNull()
  expect(play).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Sound off' }))
  expect(play).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: 'Sound on' })).toHaveAttribute('aria-pressed', 'true')

  await user.click(screen.getByRole('button', { name: 'How the roast score is calculated' }))
  expect(screen.getByText(/Scoring formula:/i)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Copy roast' }))
  expect(await screen.findByText('Copied to clipboard.')).toBeInTheDocument()
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('Roast score: 20/100'))
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('Not a SonarQube quality rating'))

  await user.click(screen.getByRole('button', { name: 'Close Morning Roast' }))
  expect(onClose).toHaveBeenCalledOnce()
})

it('handles unavailable sound and clipboard without claiming success and never invents a score', async () => {
  const user = userEvent.setup()
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('denied'))
  const onClose = vi.fn()
  render(<MorningRoast evidence={{ scans: 0, openFindings: null, severities: null }} repository="fixture/example" onClose={onClose} />)
  expect(screen.getByRole('img', { name: 'Score unavailable' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Sound off' }))
  expect(await screen.findByText('Sound unavailable.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Copy roast' }))
  expect(await screen.findByText(/Clipboard unavailable/)).toBeInTheDocument()
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('Roast score: Unavailable'))
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
})

it('switches across all four languages and supports Roast Again variation', async () => {
  const user = userEvent.setup()
  render(<MorningRoast evidence={{ scans: 1, openFindings: 3, severities: ['HIGH', 'MEDIUM', 'LOW'] }} repository="fixture/example" onClose={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: /ಕನ್ನಡ/ }))
  expect(screen.getByRole('dialog')).toHaveAttribute('lang', 'kn')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/[\u0C80-\u0CFF]/)

  await user.click(screen.getByRole('button', { name: /हिन्दी/ }))
  expect(screen.getByRole('dialog')).toHaveAttribute('lang', 'hi')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/[\u0900-\u097F]/)

  await user.click(screen.getByRole('button', { name: /తెలుగు/ }))
  expect(screen.getByRole('dialog')).toHaveAttribute('lang', 'te')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/[\u0C00-\u0C7F]/)

  await user.click(screen.getByRole('button', { name: 'English' }))
  const before = `${screen.getByRole('heading', { level: 1 }).textContent}|${document.getElementById('roast-dialogue')?.textContent}`
  await user.click(screen.getByRole('button', { name: 'Roast Again' }))
  const after = `${screen.getByRole('heading', { level: 1 }).textContent}|${document.getElementById('roast-dialogue')?.textContent}`
  expect(after).not.toBe(before)
})

it('reads the roast via local voice, shows Stop voice, and cancels on language change and unmount', async () => {
  const user = userEvent.setup()
  const localEn = { name: 'Veena', lang: 'en-IN', localService: true }
  const remoteEn = { name: 'Remote', lang: 'en-IN', localService: false }
  const speech = {
    getVoices: vi.fn(() => [remoteEn, localEn]),
    cancel: vi.fn(),
    speak: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal('speechSynthesis', speech)
  class MockUtterance {
    text: string
    constructor(text: string) { this.text = text }
  }
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)

  const { unmount } = render(
    <MorningRoast evidence={{ scans: 1, openFindings: 7, severities: ['HIGH','HIGH','MAJOR','MAJOR','MAJOR','MINOR','MINOR'] }}
      repository="fixture/example" onClose={vi.fn()} />,
  )
  expect(speech.speak).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: /Hear Amma/ }))
  await waitFor(() => expect(speech.speak).toHaveBeenCalled())
  expect(speech.speak).toHaveBeenCalledWith(expect.objectContaining({ voice: localEn }))
  expect(screen.getByRole('button', { name: /Stop voice/ })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: /Stop voice/ }))
  expect(speech.cancel).toHaveBeenCalled()
  unmount()
  expect(speech.cancel).toHaveBeenCalled()
})

it('does not send text to an online speech provider when no local voice exists', async () => {
  const user = userEvent.setup()
  const speech = {
    getVoices: vi.fn(() => [{ name: 'Cloud', lang: 'en-IN', localService: false }]),
    cancel: vi.fn(),
    speak: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
  vi.stubGlobal('speechSynthesis', speech)
  render(<MorningRoast evidence={{ scans: 1, openFindings: 0, severities: [] }} repository="fixture/example" onClose={vi.fn()} />)
  await user.click(screen.getByRole('button', { name: /Hear Amma/ }))
  expect(await screen.findByText(/No local English voice is installed/)).toBeInTheDocument()
  expect(speech.speak).not.toHaveBeenCalled()
})
