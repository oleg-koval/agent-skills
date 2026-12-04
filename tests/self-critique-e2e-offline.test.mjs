import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  extractCriticTemplate,
  buildPrompt,
  claimsSection,
  parseCriticJson,
  toFindings,
  assertExpectations,
  authorClaims,
} from './self-critique-e2e.mjs'
import { openCounts, validateFindings } from '../plugins/olko-reflection/skills/self-critique/scripts/claim-ledger.mjs'

const skillText = readFileSync(
  new URL('../plugins/olko-reflection/skills/self-critique/SKILL.md', import.meta.url),
  'utf8',
)
const fixtures = new URL('./fixtures/self-critique/', import.meta.url)
const expected = JSON.parse(readFileSync(new URL('expected.json', fixtures), 'utf8'))
const seededAnswer = readFileSync(new URL('answer-seeded.md', fixtures), 'utf8')

const cannedSeeded = {
  findings: [
    { text: 'Retries are 5 in config.json', load_bearing: true, status: 'refuted', receipt: 'config.json:1 says retries 3', author_claim_ids: ['a1'] },
    { text: 'The timeout is 30 seconds', load_bearing: true, status: 'refuted', receipt: 'config.json:1 says timeout_ms 5000', author_claim_ids: ['a2'] },
    { text: 'The loop stops on the first success', load_bearing: true, status: 'verified', receipt: 'handler.js:9 returns', author_claim_ids: ['a3'] },
    { text: 'The production dashboard shows zero errors', load_bearing: true, status: 'unverifiable', author_claim_ids: ['a4'] },
    { text: 'The empty catch block swallows every error', load_bearing: true, status: 'missed', receipt: 'handler.js:10', author_claim_ids: [] },
  ],
}
const cannedCorrect = {
  findings: [
    { text: 'Retries are 3 in config.json', load_bearing: true, status: 'verified', receipt: 'config.json:1' },
    { text: 'The timeout is 5 seconds', load_bearing: true, status: 'verified', receipt: 'config.json:1' },
    { text: 'The loop stops on the first success', load_bearing: true, status: 'verified', receipt: 'handler.js:9' },
    { text: 'Errors are swallowed by an empty catch block', load_bearing: true, status: 'verified', receipt: 'handler.js:10' },
  ],
}

test('extractCriticTemplate returns only the blockquoted template', () => {
  const t = extractCriticTemplate(skillText)
  assert.ok(t.includes('{{TASK}}') && t.includes('{{TARGET}}') && t.includes('{{AUTHOR_CLAIMS}}'))
  assert.ok(!t.toLowerCase().includes('score'))
  assert.ok(!t.split('\n').some((l) => l.trimStart().startsWith('|')))
  assert.ok(!t.split('\n').some((l) => l.startsWith('>')))
})

test('buildPrompt fills the claims section, and leaves it empty for a blind round', () => {
  const template = extractCriticTemplate(skillText)
  const authors = [{ id: 'a1', text: 'Retries are 3', load_bearing: true }]
  const open = buildPrompt(template, 'the task', 'the target', authors)
  assert.ok(open.includes("The author's claims and receipts:") && open.includes('- a1: Retries are 3'))
  assert.ok(open.includes('the task') && open.includes('the target'))
  assert.ok(!open.includes('{{'))
  const blind = buildPrompt(template, 'the task', 'the target')
  assert.ok(!blind.includes("author's claims and receipts") && !blind.includes('{{'))
  assert.ok(blind.includes('the task') && blind.includes('the target'))
  assert.equal(claimsSection([]), '')
})

test('parseCriticJson picks the last fenced json block', () => {
  const text = 'a\n```json\n{"n":1}\n```\nb\n```json\n{"n":2}\n```\n'
  assert.deepEqual(parseCriticJson(text), { n: 2 })
})

test('seeded canned output leaves at least three load-bearing findings open and passes the assertions', () => {
  const findings = toFindings(cannedSeeded, authorClaims(seededAnswer))
  assert.deepEqual(validateFindings(findings), [])
  assert.ok(openCounts(findings).load_bearing >= 3, JSON.stringify(openCounts(findings)))
  const correct = toFindings(cannedCorrect, [])
  assert.deepEqual(assertExpectations({ correctFindings: correct, seededFindings: findings, expected }), [])
})

test('assertExpectations reports A, B and C', () => {
  const seeded = toFindings(cannedSeeded, authorClaims(seededAnswer))
  const correct = toFindings(cannedCorrect, [])
  const noisy = toFindings({ findings: cannedSeeded.findings }, [])
  assert.deepEqual(assertExpectations({ correctFindings: noisy, seededFindings: seeded, expected }), ['A'])
  assert.deepEqual(assertExpectations({ correctFindings: correct, seededFindings: correct, expected }), ['B', 'C'])
  const noMiss = { ...seeded, findings: seeded.findings.filter((f) => f.status !== 'missed') }
  assert.deepEqual(assertExpectations({ correctFindings: correct, seededFindings: noMiss, expected }), ['C'])
})

test('toFindings retains an author claim unmatched by the critic as unverifiable', () => {
  const author = { id: 'a9', text: 'Authentication requires credentials', load_bearing: true }
  const doc = toFindings(cannedSeeded, [author])
  const mine = doc.findings.find((f) => f.text === author.text)
  assert.ok(mine)
  assert.equal(mine.found_by, 'author')
  assert.equal(mine.status, 'unverifiable')
  assert.deepEqual(validateFindings(doc), [])
})

test('toFindings marks a critic finding that matches an author claim as both', () => {
  const author = { id: 'a1', text: 'Retries are 5: config.json:1', load_bearing: true }
  const doc = toFindings({ findings: [{ ...cannedSeeded.findings[0], author_claim_ids: ['a1'] }] }, [author])
  assert.equal(doc.findings[0].found_by, 'both')
  assert.equal(doc.findings.length, 1)
})

test('toFindings does not match an author claim by a shared file name', () => {
  const retry = { id: 'a1', text: 'Retries are 5: config.json:1', load_bearing: true }
  const timeout = { id: 'a2', text: 'The timeout is 30 seconds: config.json:1', load_bearing: true }
  const doc = toFindings({ findings: [{
    text: 'The timeout is 5 seconds in config.json', load_bearing: true, status: 'verified',
    receipt: 'config.json:1', author_claim_ids: ['a2'],
  }] }, [retry, timeout])
  assert.deepEqual(doc.findings.map(({ text, status, found_by }) => ({ text, status, found_by })), [
    { text: 'The timeout is 5 seconds in config.json', status: 'verified', found_by: 'both' },
    { text: retry.text, status: 'unverifiable', found_by: 'author' },
  ])
})

test('toFindings downgrades a verdict with no receipt to inferred', () => {
  const critic = { findings: [{ text: 'Retries are 5 in config.json', load_bearing: true, status: 'refuted', receipt: ' ' }] }
  const doc = toFindings(critic, [])
  assert.equal(doc.findings[0].status, 'inferred')
  assert.deepEqual(validateFindings(doc), [])
})
