import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'

const VERSION = 2
const STATUSES = ['verified', 'refuted', 'unverifiable', 'inferred', 'missed', 'fixed']
const FOUND_BY = ['author', 'critic', 'both']
// A finding is open while the answer still carries the problem it names.
const OPEN_STATUSES = ['refuted', 'unverifiable', 'inferred', 'missed']
const NEEDS_RECEIPT = ['verified', 'refuted', 'fixed']

const isRecord = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v) => typeof v === 'string' && v.trim().length > 0

const enumError = (path, field, value, allowed) => {
  if (value === undefined) return [`${path}.${field} missing`]
  return allowed.includes(value) ? [] : [`${path}.${field} invalid: ${value}`]
}

const findingErrors = (f, i) => {
  const path = `findings[${i}]`
  if (!isRecord(f)) return [`${path} invalid: not an object`]
  return [
    ...(isText(f.id) ? [] : [`${path}.id missing`]),
    ...(isText(f.text) ? [] : [`${path}.text missing`]),
    ...(typeof f.load_bearing === 'boolean' ? [] : [`${path}.load_bearing missing`]),
    ...enumError(path, 'status', f.status, STATUSES),
    ...enumError(path, 'found_by', f.found_by, FOUND_BY),
    ...(NEEDS_RECEIPT.includes(f.status) && !isText(f.receipt)
      ? [`${path}.receipt: ${f.status} findings require a non-empty receipt`]
      : []),
  ]
}

const duplicateIdErrors = (findings) => {
  const ids = findings.filter(isRecord).map((f) => f.id)
  return [...new Set(ids.filter((id, i) => id !== undefined && ids.indexOf(id) !== i))].map((id) => `duplicate id: ${id}`)
}

export const validateFindings = (doc) => {
  if (!isRecord(doc)) return ['findings file invalid: not an object']
  if (doc.version !== VERSION) return [`version invalid: expected ${VERSION}, got ${doc.version}`]
  if (!Array.isArray(doc.findings)) return ['findings missing']
  return [...doc.findings.flatMap(findingErrors), ...duplicateIdErrors(doc.findings)]
}

// A revision may change a status, never silently drop a finding.
export const carryErrors = (doc, prev) => {
  const have = new Set(doc.findings.map((f) => f.id))
  return prev.findings.filter((f) => !have.has(f.id)).map((f) => `finding ${f.id} from the previous round is missing`)
}

export const isOpen = (f) => OPEN_STATUSES.includes(f.status)

export const openFindings = (doc) => doc.findings.filter(isOpen)

export const openCounts = (doc) => {
  const open = openFindings(doc)
  return {
    load_bearing: open.filter((f) => f.load_bearing).length,
    other: open.filter((f) => !f.load_bearing).length,
  }
}

export const isDone = (doc) => openCounts(doc).load_bearing === 0

// The kept round has the fewest open load-bearing findings; a later round wins ties.
export const keptIndex = (rounds) =>
  rounds.reduce(
    (best, doc, i) => (openCounts(doc).load_bearing <= openCounts(rounds[best]).load_bearing ? i : best),
    0,
  )

// rounds are in order, round 1 first.
export const statusOf = (rounds) => {
  const kept = keptIndex(rounds)
  const open = openCounts(rounds[kept])
  return {
    rounds: rounds.length,
    open_trajectory: rounds.map((doc) => openCounts(doc).load_bearing),
    kept: kept + 1,
    open,
    done: open.load_bearing === 0,
  }
}

export const checkResult = (doc) => ({ open: openCounts(doc), done: isDone(doc) })

const cell = (s) => String(s ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ')

const findingRow = (f) =>
  `| ${[f.id, f.text, f.load_bearing ? 'yes' : 'no', f.status, f.found_by, f.receipt].map(cell).join(' | ')} |`

const openFirst = (findings) => [...findings.filter(isOpen), ...findings.filter((f) => !isOpen(f))]

export const summaryMarkdown = (doc) =>
  [
    '| id | finding | load-bearing | status | found by | receipt |',
    '| --- | --- | --- | --- | --- | --- |',
    ...openFirst(doc.findings).map(findingRow),
  ].join('\n')

const fail = (errors) => {
  process.stderr.write(`${JSON.stringify({ errors: Array.isArray(errors) ? errors : [errors] })}\n`)
  process.exit(2)
}

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    return fail(`cannot read ${path}: ${e.message}`)
  }
}

const loadFindings = (path) => {
  const doc = readJson(path)
  const errors = validateFindings(doc)
  return errors.length > 0 ? fail(errors.map((e) => `${path}: ${e}`)) : doc
}

const COMMANDS = {
  check: ([path], flags) => {
    if (path === undefined) return fail('usage: check <findings.json> [--prev <findings.json>]')
    const doc = loadFindings(path)
    const errors = flags.prev === undefined ? [] : carryErrors(doc, loadFindings(flags.prev))
    return errors.length > 0 ? fail(errors) : checkResult(doc)
  },
  status: (paths) =>
    paths.length === 0 ? fail('usage: status <findings-v1.json> [<findings-v2.json> ...]') : statusOf(paths.map(loadFindings)),
  summary: ([path]) => (path === undefined ? fail('usage: summary <findings.json>') : summaryMarkdown(loadFindings(path))),
}

const parse = (rest) => {
  try {
    return parseArgs({ args: rest, options: { prev: { type: 'string' } }, allowPositionals: true })
  } catch (e) {
    return fail(e.message)
  }
}

const main = (argv) => {
  const [cmd, ...rest] = argv
  const run = COMMANDS[cmd]
  if (!run) return fail(`unknown command: ${cmd}`)
  const { values, positionals } = parse(rest)
  const out = run(positionals, values)
  process.stdout.write(typeof out === 'string' ? `${out}\n` : `${JSON.stringify(out, null, 2)}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2))
