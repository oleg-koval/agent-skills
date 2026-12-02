import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  validateFindings,
  carryErrors,
  isOpen,
  openCounts,
  isDone,
  checkResult,
  statusOf,
  summaryMarkdown,
} from '../plugins/olko-reflection/skills/self-critique/scripts/claim-ledger.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, '..', 'plugins', 'olko-reflection', 'skills', 'self-critique', 'scripts', 'claim-ledger.mjs')

const finding = (id, loadBearing, status, foundBy = 'both') => ({
  id,
  text: `finding ${id}`,
  load_bearing: loadBearing,
  status,
  found_by: foundBy,
  receipt: 'file:1',
})
const doc = (...findings) => ({ version: 2, findings })
const run = (...args) => spawnSync('node', [script, ...args], { encoding: 'utf8' })
const tmpFile = (name, value) => {
  const path = join(mkdtempSync(join(tmpdir(), 'findings-')), name)
  writeFileSync(path, JSON.stringify(value))
  return path
}

test('a finding is open when refuted, unverifiable, inferred or missed', () => {
  for (const status of ['refuted', 'unverifiable', 'inferred', 'missed']) assert.equal(isOpen(finding('f1', true, status)), true, status)
  for (const status of ['verified', 'fixed']) assert.equal(isOpen(finding('f1', true, status)), false, status)
})

test('openCounts splits load-bearing from other open findings', () => {
  const d = doc(
    finding('f1', true, 'refuted'),
    finding('f2', true, 'missed'),
    finding('f3', false, 'unverifiable'),
    finding('f4', false, 'inferred'),
    finding('f5', true, 'verified'),
    finding('f6', true, 'fixed'),
  )
  assert.deepEqual(openCounts(d), { load_bearing: 2, other: 2 })
  assert.equal(isDone(d), false)
  assert.deepEqual(checkResult(doc(finding('f1', false, 'missed'), finding('f2', true, 'fixed'))), {
    open: { load_bearing: 0, other: 1 },
    done: true,
  })
})

test('validateFindings accepts a well-formed file', () => {
  assert.deepEqual(validateFindings(doc(finding('f1', true, 'verified'), finding('f2', false, 'missed', 'critic'))), [])
})

test('validateFindings names every bad field', () => {
  assert.deepEqual(validateFindings(doc({ id: 'f1', status: 'maybe' })), [
    'findings[0].text missing',
    'findings[0].load_bearing missing',
    'findings[0].status invalid: maybe',
    'findings[0].found_by missing',
  ])
})

test('validateFindings rejects a wrong version, a non-object and a missing list', () => {
  assert.deepEqual(validateFindings({ version: 1, claims: [], missed: [] }), ['version invalid: expected 2, got 1'])
  assert.deepEqual(validateFindings([]), ['findings file invalid: not an object'])
  assert.deepEqual(validateFindings({ version: 2 }), ['findings missing'])
  assert.deepEqual(validateFindings(doc('nope')), ['findings[0] invalid: not an object'])
})

test('validateFindings rejects duplicate ids', () => {
  assert.deepEqual(validateFindings(doc(finding('f1', true, 'verified'), finding('f1', false, 'missed'))), ['duplicate id: f1'])
})

test('verified, refuted and fixed need a non-empty receipt; the others do not', () => {
  for (const status of ['verified', 'refuted', 'fixed']) {
    for (const receipt of [undefined, null, '', ' \n ', 42]) {
      assert.deepEqual(validateFindings(doc({ ...finding('f1', true, status), receipt })), [
        `findings[0].receipt: ${status} findings require a non-empty receipt`,
      ])
    }
  }
  for (const status of ['unverifiable', 'inferred', 'missed']) {
    assert.deepEqual(validateFindings(doc({ ...finding('f1', true, status), receipt: undefined })), [])
  }
})

test('carryErrors requires every earlier id to survive, and allows a status change', () => {
  const prev = doc(finding('f1', true, 'missed'), finding('f2', false, 'verified'))
  const kept = doc(finding('f1', true, 'fixed'), finding('f2', false, 'verified'), finding('f3', true, 'missed'))
  assert.deepEqual(carryErrors(kept, prev), [])
  assert.deepEqual(carryErrors(doc(finding('f2', false, 'verified')), prev), ['finding f1 from the previous round is missing'])
})

test('statusOf keeps the round with the fewest open load-bearing findings', () => {
  const r1 = doc(finding('f1', true, 'refuted'), finding('f2', true, 'missed'), finding('f3', true, 'unverifiable'))
  const r2 = doc(finding('f1', true, 'fixed'), finding('f2', true, 'fixed'), finding('f3', true, 'unverifiable'))
  assert.deepEqual(statusOf([r1, r2]), {
    rounds: 2,
    open_trajectory: [3, 1],
    kept: 2,
    open: { load_bearing: 1, other: 0 },
    done: false,
  })
})

test('statusOf discards a revision that made things worse', () => {
  const r1 = doc(finding('f1', true, 'refuted'))
  const r2 = doc(finding('f1', true, 'refuted'), finding('f2', true, 'missed'))
  const s = statusOf([r1, r2])
  assert.equal(s.kept, 1)
  assert.deepEqual(s.open_trajectory, [1, 2])
})

test('statusOf breaks ties toward the latest round and reports done', () => {
  const r1 = doc(finding('f1', true, 'refuted'), finding('f2', false, 'missed'))
  const r2 = doc(finding('f1', true, 'refuted'), finding('f2', false, 'fixed'))
  assert.deepEqual(statusOf([r1, r2]).open, { load_bearing: 1, other: 0 })
  assert.equal(statusOf([r1, r2]).kept, 2)
  const r3 = doc(finding('f1', true, 'fixed'), finding('f2', false, 'fixed'))
  assert.deepEqual(statusOf([r1, r2, r3]), {
    rounds: 3,
    open_trajectory: [1, 1, 0],
    kept: 3,
    open: { load_bearing: 0, other: 0 },
    done: true,
  })
})

test('summaryMarkdown lists open findings first', () => {
  const lines = summaryMarkdown(doc(finding('f1', true, 'verified'), finding('f2', true, 'refuted'), finding('f3', false, 'fixed'))).split('\n')
  assert.equal(lines[0], '| id | finding | load-bearing | status | found by | receipt |')
  assert.match(lines[2], /^\| f2 \| .* \| yes \| refuted \| both \|/)
  assert.match(lines[3], /^\| f1 \|/)
  assert.match(lines[4], /^\| f3 \| .* \| no \| fixed \|/)
})

test('summaryMarkdown escapes pipes and newlines in cells', () => {
  const f = { ...finding('f1', true, 'refuted'), text: 'a | b\nc' }
  assert.match(summaryMarkdown(doc(f)), /\| f1 \| a \\\| b c \|/)
})

test('cli check prints open counts and done', () => {
  const path = tmpFile('f.json', doc(finding('f1', true, 'refuted'), finding('f2', false, 'missed')))
  const r = run('check', path)
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout), { open: { load_bearing: 1, other: 1 }, done: false })
})

test('cli check --prev fails with JSON errors when an id was dropped', () => {
  const prev = tmpFile('p.json', doc(finding('f1', true, 'missed'), finding('f2', true, 'verified')))
  const next = tmpFile('n.json', doc(finding('f2', true, 'verified')))
  const r = run('check', next, '--prev', prev)
  assert.equal(r.status, 2)
  assert.deepEqual(JSON.parse(r.stderr), { errors: ['finding f1 from the previous round is missing'] })
  assert.equal(run('check', prev, '--prev', prev).status, 0)
})

test('cli exits 2 with JSON errors on malformed input, an unknown command or an old flag', () => {
  const bad = tmpFile('bad.json', doc({ id: 'f1', status: 'maybe' }))
  const r = run('check', bad)
  assert.equal(r.status, 2)
  assert.ok(JSON.parse(r.stderr).errors.length > 0)
  assert.equal(run('check', tmpFile('v1.json', { version: 1, claims: [], missed: [] })).status, 2)
  assert.equal(run('bogus').status, 2)
  assert.equal(run('score', bad).status, 2)
  assert.equal(run('check', bad, '--author', 'x').status, 2)
  assert.equal(run('check').status, 2)
})

test('cli status and summary read several rounds', () => {
  const a = tmpFile('a.json', doc(finding('f1', true, 'refuted')))
  const b = tmpFile('b.json', doc(finding('f1', true, 'fixed')))
  const s = run('status', a, b)
  assert.equal(s.status, 0, s.stderr)
  assert.deepEqual(JSON.parse(s.stdout), { rounds: 2, open_trajectory: [1, 0], kept: 2, open: { load_bearing: 0, other: 0 }, done: true })
  assert.match(run('summary', b).stdout, /\| f1 \| .* \| fixed \|/)
  assert.equal(run('status').status, 2)
})
