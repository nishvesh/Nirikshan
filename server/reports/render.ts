import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { Brief } from './brief.ts'

const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
const escapeMd = (text: string) => escapeHtml(text.replace(/[\r\n]/g, ' ')).replace(/([\\`*_{}[\]()#+.!|~-])/g, '\\$1')

function sections(data: Brief): [string, string[]][] {
  return [
    ['Next actions', data.actions],
    ['Activity', [`${data.scans} completed scans · ${data.attempts} repair attempts · ${data.verified} verified candidates · ${data.rejected} rejected`,
      `${data.blocked} unverified · ${data.failures} failures · ${data.recoveries} recovery events`, data.activitySummary,
      data.elapsedSeconds === null ? 'Runtime unavailable' : `First to last recorded activity: ${data.elapsedSeconds}s (not continuous work time)`]],
    ['Code quality', [data.comparison]],
    ['Candidate evidence', data.changes.length ? data.changes.map(c => c.text) : ['No candidate evidence recorded.']],
    ['Latest open findings', data.findings.length ? data.findings : [data.scans ? 'None in latest scan.' : 'Not measured.']],
    ['Failures and recovery', data.incidents.length ? data.incidents : ['No incidents recorded.']],
    ['Timeline (UTC)', data.timeline],
  ]
}
export function markdown(data: Brief) {
  const lines = ['# Nirikshan · Morning brief', '', escapeMd(`${data.session.title} · ${data.session.repository}`), '', escapeMd(data.narrative)]
  for (const [title, rows] of sections(data)) {
    lines.push('', `## ${title}`, '')
    rows.forEach((row, i) => {
      const url = title === 'Candidate evidence' && data.changes[i]?.url
      lines.push(`- ${escapeMd(row)}${url ? ` [Draft PR](${url})` : ''}`)
    })
  }
  return lines.join('\n') + '\n'
}
export function html(data: Brief) {
  const content = sections(data).map(([title, rows]) => `<section><h2>${title}</h2><ul>${rows.map((row, i) => {
    const url = title === 'Candidate evidence' && data.changes[i]?.url
    return `<li>${escapeHtml(row)}${url ? ` <a href="${escapeHtml(url)}">Draft PR</a>` : ''}</li>`
  }).join('')}</ul></section>`).join('')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
<title>Nirikshan · Morning brief</title><style>body{font:16px/1.65 system-ui;margin:3rem auto;padding:0 5%;max-width:54rem;color:#18243a;overflow-wrap:anywhere}h1{line-height:1.15}h2{font-size:1.15rem;color:#205a76}section{border-top:1px solid #dae2eb}li{margin-bottom:.55rem}small{letter-spacing:.12em}strong{display:block;margin:2rem 0}a{color:#145671}</style>
<main><small>NIRIKSHAN · MORNING BRIEF</small><h1>${escapeHtml(data.session.title)}</h1>${escapeHtml(data.session.repository)}<strong>${escapeHtml(data.narrative)}</strong>${content}</main></html>`
}
export function saveBrief(runsDir: string, data: Brief, run: { mode: string; startedAt: string; project: string; cycles: unknown[] }) {
  const dir = join(runsDir, z.uuid().parse(data.session.id))
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const manifest = { schema: 1, ...run, session: data.session.id, repository: data.session.repository,
    status: data.session.status, scans: data.scans, attempts: data.attempts, verifiedAtScan: data.verified,
    observedSeconds: data.elapsedSeconds, exportedAt: new Date().toISOString() }
  for (const [name, contents] of [['report.md', markdown(data)], ['report.html', html(data)],
    ['manifest.json', JSON.stringify(manifest, null, 2) + '\n']]) {
    writeFileSync(join(dir, `${name}.tmp`), contents, { mode: 0o600, flush: true })
    renameSync(join(dir, `${name}.tmp`), join(dir, name))
  }
}
