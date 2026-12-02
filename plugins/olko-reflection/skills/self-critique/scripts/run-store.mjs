#!/usr/bin/env node
// Per-run state for self-critique: one dated folder per run under a state dir, outside any repo.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { keptIndex, openCounts, validateFindings } from './claim-ledger.mjs'

const RUN_NAME = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(-\d+)?$/
const FINDINGS_FILE = /^findings-v(\d+)\.json$/
// v1 run folders hold claims+missed ledgers; they are read for history only.
const LEGACY_FILE = /^ledger-v(\d+)\.json$/

export const stateRoot = (env = process.env) =>
  env.SELF_CRITIQUE_STATE_DIR || join(env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'self-critique')

// The digest keeps /work/foo-bar and /work/foo/bar apart; the readable part is only for humans.
export const projectSlug = (cwd) => {
  const readable = cwd.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'root'
  return `${readable}-${createHash('sha256').update(cwd).digest('hex').slice(0, 8)}`
}

export const runId = (date) => date.toISOString().slice(0, 19).replaceAll(':', '-')

const projectDir = (root, cwd) => join(root, projectSlug(cwd))

const tryMkdir = (dir) => {
  try {
    mkdirSync(dir, { mode: 0o700 })
    return true
  } catch (e) {
    if (e.code === 'EEXIST') return false
    throw e
  }
}

export const newRun = ({ root, cwd, now = new Date() }) => {
  const project = projectDir(root, cwd)
  mkdirSync(project, { recursive: true, mode: 0o700 })
  const base = runId(now)
  const dir = [base, ...Array.from({ length: 99 }, (_, i) => `${base}-${i + 1}`)]
    .map((name) => join(project, name))
    .find(tryMkdir)
  if (!dir) throw new Error(`no free run folder for ${base}`)
  writeFileSync(join(dir, 'run.json'), `${JSON.stringify({ project: cwd, started: now.toISOString() }, null, 2)}\n`)
  return dir
}

// Timestamp first, then the collision suffix as a number, so -2 sorts before -10.
const SUFFIX = /^(.{19})(?:-(\d+))?$/
const runOrder = (a, b) => {
  const [, ta, sa = '0'] = SUFFIX.exec(a)
  const [, tb, sb = '0'] = SUFFIX.exec(b)
  return ta === tb ? Number(sa) - Number(sb) : ta < tb ? -1 : 1
}

const runNames = (project) => {
  try {
    return readdirSync(project).filter((n) => RUN_NAME.test(n)).sort(runOrder)
  } catch (e) {
    if (e.code === 'ENOENT') return []
    throw e
  }
}

export const latestRun = ({ root, cwd }) => {
  const project = projectDir(root, cwd)
  const last = runNames(project).at(-1)
  return last === undefined ? null : join(project, last)
}

const roundFiles = (dir, pattern) =>
  readdirSync(dir)
    .flatMap((f) => (pattern.test(f) ? [[Number(pattern.exec(f)[1]), f]] : []))
    .sort((a, b) => a[0] - b[0])
    .map(([, f]) => f)

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

const isRecord = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v) => typeof v === 'string' && v.length > 0
const LEGACY_ORIGINS = ['author', 'critic', 'both']
const LEGACY_STATUSES = ['verified', 'refuted', 'unverifiable', 'inferred']
const LEGACY_CHECKERS = ['command', 'read', 'inferred']
const validLegacyClaim = (c) => isRecord(c) &&
  isText(c.id) && isText(c.text) && typeof c.load_bearing === 'boolean' &&
  LEGACY_ORIGINS.includes(c.origin) && LEGACY_STATUSES.includes(c.status) && LEGACY_CHECKERS.includes(c.checked_by) &&
  !(['verified', 'refuted'].includes(c.status) && c.checked_by === 'inferred') &&
  !(['verified', 'refuted'].includes(c.status) && !(typeof c.receipt === 'string' && c.receipt.trim().length > 0))
const validLegacyMiss = (m) => isRecord(m) &&
  isText(m.id) && isText(m.text) && typeof m.load_bearing === 'boolean' && LEGACY_CHECKERS.includes(m.checked_by)
const isLegacyLedger = (l) => {
  if (!isRecord(l) || !Array.isArray(l.claims) || !l.claims.every(validLegacyClaim) ||
    !Array.isArray(l.missed) || !l.missed.every(validLegacyMiss)) return false
  const ids = [...l.claims, ...l.missed].map((entry) => entry.id)
  return new Set(ids).size === ids.length
}

// A v1 ledger has no open/closed flag: load-bearing claims not verified, plus every load-bearing miss.
const legacyOpenLoadBearing = (l) =>
  l.claims.filter((c) => c?.load_bearing === true && c.status !== 'verified').length +
  l.missed.filter((m) => m?.load_bearing === true).length

const counts = (open) => ({
  rounds: open.length,
  open_round1: open[0],
  open_final: open[open.reduce((best, n, i) => (n <= open[best] ? i : best), 0)],
})

export const summarizeRun = (dir) => {
  const findings = roundFiles(dir, FINDINGS_FILE).map((f) => readJson(join(dir, f)))
  if (findings.length > 0) {
    if (findings.some((d) => validateFindings(d).length > 0)) return { rounds: findings.length, invalid: true }
    const kept = findings[keptIndex(findings)]
    return { rounds: findings.length, open_round1: openCounts(findings[0]).load_bearing, open_final: openCounts(kept).load_bearing }
  }
  const legacy = roundFiles(dir, LEGACY_FILE).map((f) => readJson(join(dir, f)))
  if (legacy.length === 0) return { rounds: 0 }
  if (!legacy.every(isLegacyLedger)) return { rounds: legacy.length, invalid: true, legacy: true }
  return { ...counts(legacy.map(legacyOpenLoadBearing)), legacy: true }
}

export const history = ({ root, cwd, limit = 10 }) => {
  const project = projectDir(root, cwd)
  return runNames(project)
    .slice(-limit)
    .map((name) => ({ run: name, ...summarizeRun(join(project, name)) }))
}

const cellOf = (v) => (v === undefined ? '-' : String(v))

const finalCell = (r) => (r.invalid ? 'invalid' : cellOf(r.open_final))

const rowOf = (r) =>
  `| ${[r.legacy ? `${r.run} (legacy)` : r.run, r.rounds, r.invalid ? '-' : r.open_round1, finalCell(r)].map(cellOf).join(' | ')} |`

export const historyMarkdown = (rows) =>
  [
    '| run | rounds | open load-bearing (round 1) | open load-bearing (final) |',
    '| --- | --- | --- | --- |',
    ...rows.map(rowOf),
  ].join('\n')

const fail = (message) => {
  process.stderr.write(`${JSON.stringify({ error: message })}\n`)
  process.exit(2)
}

const COMMANDS = {
  new: ({ cwd }) => newRun({ root: stateRoot(), cwd }),
  latest: ({ cwd }) => latestRun({ root: stateRoot(), cwd }) ?? fail(`no runs yet for ${cwd}`),
  history: ({ cwd, limit }) => historyMarkdown(history({ root: stateRoot(), cwd, limit: Number(limit ?? 10) })),
}

const main = (argv) => {
  const [cmd, ...rest] = argv
  const run = COMMANDS[cmd]
  if (!run) return fail(`usage: run-store.mjs ${Object.keys(COMMANDS).join('|')} --cwd <dir>`)
  const { values } = parseArgs({ args: rest, options: { cwd: { type: 'string' }, limit: { type: 'string' } } })
  if (values.cwd === undefined) return fail('--cwd is required')
  process.stdout.write(`${run(values)}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2))
