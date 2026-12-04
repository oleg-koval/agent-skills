import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  openCounts,
  summaryMarkdown,
  validateFindings,
} from '../plugins/olko-reflection/skills/self-critique/scripts/claim-ledger.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const SKILL = join(here, '../plugins/olko-reflection/skills/self-critique/SKILL.md')
const FIXTURES = join(here, 'fixtures/self-critique')
export const extractCriticTemplate = (skillText) => {
  const lines = skillText.split('\n')
  const start = lines.findIndex((l) => l.trim() === '## Critic prompt template')
  if (start === -1) throw new Error('critic template heading not found')
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((l) => l.startsWith('#'))
  const body = end === -1 ? rest : rest.slice(0, end)
  return body
    .filter((l) => l.startsWith('>'))
    .map((l) => l.replace(/^>\s?/, ''))
    .join('\n')
}

export const claimsSection = (authors) =>
  authors.length === 0
    ? ''
    : ["The author's claims and receipts:", ...authors.map((a) => `- ${a.id}: ${a.text}`)].join('\n')

// An empty claims section makes the round blind.
export const buildPrompt = (template, task, target, authors = []) =>
  [
    template
      .replace('{{TASK}}', () => task.trim())
      .replace('{{TARGET}}', () => target.trim())
      .replace('{{AUTHOR_CLAIMS}}', () => claimsSection(authors)),
    '',
    'You may read files under the added directory to verify. End your reply with the single fenced json block described above.',
  ].join('\n')

export const parseCriticJson = (stdoutText) => {
  const blocks = [...stdoutText.matchAll(/```json\s*\n([\s\S]*?)\n\s*```/g)]
  const last = blocks.at(-1)
  if (!last) throw new Error('no fenced json block in critic output')
  return JSON.parse(last[1])
}

export const authorClaims = (answerText) =>
  answerText
    .split('\n')
    .map((l) => /^\d+\.\s+(.*)$/.exec(l))
    .filter((m) => m !== null)
    .map((m, i) => ({ id: `a${i + 1}`, text: m[1], load_bearing: true }))

const CRITIC_STATUSES = ['verified', 'refuted', 'unverifiable', 'inferred', 'missed']
const hasReceipt = (f) => typeof f.receipt === 'string' && f.receipt.trim().length > 0
const addressedAuthorIds = (f) => new Set(Array.isArray(f.author_claim_ids) ? f.author_claim_ids : [])

// A verdict without a quoted receipt is reasoning only, so it stays open as inferred.
const findingStatus = (f) => {
  if (!CRITIC_STATUSES.includes(f.status)) return 'inferred'
  return ['verified', 'refuted'].includes(f.status) && !hasReceipt(f) ? 'inferred' : f.status
}

const criticFinding = (authors) => (f, i) => {
  const addresses = addressedAuthorIds(f)
  return {
    id: `f${i + 1}`,
    text: f.text,
    load_bearing: f.load_bearing === true,
    status: findingStatus(f),
    found_by: f.status !== 'missed' && authors.some((a) => addresses.has(a.id)) ? 'both' : 'critic',
    receipt: f.receipt ?? '',
    author_claim_ids: addresses,
  }
}

const authorOnly = (offset) => (a, i) => ({
  id: `f${offset + i + 1}`,
  text: a.text,
  load_bearing: a.load_bearing,
  status: 'unverifiable',
  found_by: 'author',
  receipt: 'critic did not address this claim',
})

export const toFindings = (criticOutput, authors) => {
  const fromCritic = (criticOutput.findings ?? []).map(criticFinding(authors))
  const unmatched = authors.filter((a) => !fromCritic.some((f) => f.status !== 'missed' && f.author_claim_ids.has(a.id)))
  return { version: 2, findings: [...fromCritic.map(({ author_claim_ids, ...f }) => f), ...unmatched.map(authorOnly(fromCritic.length))] }
}

const mentions = (texts, word) => texts.some((t) => t.toLowerCase().includes(word.toLowerCase()))

const textsWith = (doc, status) => doc.findings.filter((f) => f.status === status).map((f) => f.text)

const ruleC = (doc, expected) =>
  expected.seeded.must_refute.every((w) => mentions(textsWith(doc, 'refuted'), w)) &&
  expected.seeded.must_miss.every((w) => mentions(textsWith(doc, 'missed'), w))

export const assertExpectations = ({ correctFindings, seededFindings, expected }) =>
  [
    openCounts(correctFindings).load_bearing <= expected.correct.max_open_load_bearing ? null : 'A',
    openCounts(seededFindings).load_bearing >= expected.seeded.min_open_load_bearing ? null : 'B',
    ruleC(seededFindings, expected) ? null : 'C',
  ].filter((x) => x !== null)

const runClaude = (prompt, dir) => {
  const r = spawnSync(
    'claude',
    ['-p', '--output-format', 'json', '--model', 'sonnet', '--allowedTools', 'Read,Grep,Glob,Bash(node:*)', '--add-dir', dir],
    { input: prompt, encoding: 'utf8', cwd: dir, maxBuffer: 64 * 1024 * 1024 },
  )
  if (r.status !== 0) throw new Error(`claude exited ${r.status}: ${r.stderr}`)
  return JSON.parse(r.stdout).result
}

const critique = (name, template) => {
  const dir = mkdtempSync(join(tmpdir(), `self-critique-${name}-`))
  cpSync(join(FIXTURES, 'repo'), join(dir, 'repo'), { recursive: true })
  const task = readFileSync(join(FIXTURES, 'task.md'), 'utf8')
  const answer = readFileSync(join(FIXTURES, `answer-${name}.md`), 'utf8')
  const authors = authorClaims(answer)
  const output = parseCriticJson(runClaude(buildPrompt(template, task, answer, authors), dir))
  const findings = toFindings(output, authors)
  const errors = validateFindings(findings)
  if (errors.length > 0) throw new Error(`${name} findings invalid: ${errors.join('; ')}`)
  return { findings, open: openCounts(findings) }
}

const main = () => {
  const template = extractCriticTemplate(readFileSync(SKILL, 'utf8'))
  const expected = JSON.parse(readFileSync(join(FIXTURES, 'expected.json'), 'utf8'))
  const correct = critique('correct', template)
  const seeded = critique('seeded', template)
  const failed = assertExpectations({
    correctFindings: correct.findings,
    seededFindings: seeded.findings,
    expected,
  })
  console.log(`correct: open ${JSON.stringify(correct.open)}\n${summaryMarkdown(correct.findings)}`)
  console.log(`seeded: open ${JSON.stringify(seeded.open)}\n${summaryMarkdown(seeded.findings)}`)
  const dir = join(here, '.artifacts')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `self-critique-e2e-${new Date().toISOString().slice(0, 10)}.json`)
  writeFileSync(file, `${JSON.stringify({ correct, seeded, failed }, null, 2)}\n`)
  console.log(`receipt: ${file}`)
  if (failed.length > 0) {
    console.error(`failed assertions: ${failed.join(', ')}`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
