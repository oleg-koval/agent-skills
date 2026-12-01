import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test, { after } from 'node:test'

import { buildRows, mulberry32, parseArgs, sanitizeRef, shuffle } from '../plugins/olko-github-pr/skills/lekker-review/scripts/bench-plan.mjs'

const skill = 'plugins/olko-github-pr/skills/lekker-review'
const cli = `${skill}/scripts/bench-plan.mjs`
const corpusFile = `${skill}/evals/bench/corpus.json`
const arms = [{ ref: 'v1.63.0', sha: 'a', scriptPath: '/a/workflow.js', promptDir: '/a/agents' }, { ref: 'feat/x', sha: 'b', scriptPath: '/b/workflow.js', promptDir: '/b/agents' }]
const cases = [{ id: 'one' }, { id: 'two', depths: ['scan'] }, { id: 'three', depths: ['scan', 'medium'] }]

test('parseArgs reads flags, applies defaults and rejects bad input', () => {
  const parsed = parseArgs(['--arms', 'a, b', '--corpus', 'c.json', '--out', 'o', '--repeats', '3', '--seed', '7'])
  assert.deepEqual(parsed, { arms: ['a', 'b'], corpus: 'c.json', out: 'o', depth: 'medium', seed: 7, repeats: 3 })
  assert.throws(() => parseArgs(['--arms', 'a']), /required/)
  assert.throws(() => parseArgs(['--arms', 'a', '--corpus', 'c', '--out', 'o', '--repeats', '0']), /positive/)
  assert.throws(() => parseArgs(['--arms', 'a', '--corpus', 'c', '--out', 'o', '--depth', 'huge']), /depth/)
})

test('mulberry32 is deterministic and in [0, 1)', () => {
  assert.equal(mulberry32(5).at(3), mulberry32(5).at(3))
  assert.notEqual(mulberry32(5).at(3), mulberry32(6).at(3))
  assert.ok([1, 2, 3, 4].every((n) => mulberry32(9).at(n) >= 0 && mulberry32(9).at(n) < 1))
})

test('shuffle is seeded, differs across seeds and never mutates its input', () => {
  const input = Array.from({ length: 20 }, (_, i) => i)
  const copy = [...input]
  assert.deepEqual(shuffle(input, 1), shuffle(input, 1))
  assert.notDeepEqual(shuffle(input, 1), shuffle(input, 2))
  assert.deepEqual(input, copy)
  assert.deepEqual([...shuffle(input, 1)].sort((a, b) => a - b), input)
})

test('buildRows makes arm x case x repeat rows and honours the depth filter', () => {
  const rows = buildRows(arms, cases, 3, 'medium', 1, '/out')
  assert.equal(rows.length, 2 * 2 * 3)
  assert.ok(rows.every((r) => r.caseId !== 'two'))
  const scan = buildRows(arms, cases, 2, 'scan', 1, '/out')
  assert.equal(scan.length, 2 * 2 * 2)
  assert.ok(scan.every((r) => r.args.worktreePath === null))
  assert.deepEqual(rows, buildRows(arms, cases, 3, 'medium', 1, '/out'))
  const row = rows.find((r) => r.arm === 'feat_x' && r.caseId === 'one' && r.repeat === 2)
  assert.equal(row.resultPath, '/out/results/feat_x/one/2.json')
  assert.equal(row.sha, 'b')
  assert.equal(row.scriptPath, '/b/workflow.js')
  assert.deepEqual(row.args, {
    diffFile: '/out/runs/feat_x/one/2/pr.diff', contextFile: '/out/runs/feat_x/one/2/context.json', promptDir: '/b/agents',
    worktreePath: '/out/runs/feat_x/one/2/repo', depth: 'medium', repoSlug: 'bench/bench', targetLabel: 'bench case one',
  })
})

test('sanitizeRef and colliding arm names', () => {
  assert.equal(sanitizeRef('origin/feat x'), 'origin_feat_x')
  assert.throws(() => buildRows([{ ref: 'a/b' }, { ref: 'a_b' }], cases, 1, 'medium', 1, '/o'), /collide/)
  assert.throws(() => buildRows([{ ref: 'V1' }, { ref: 'v1' }], cases, 1, 'medium', 1, '/o'), /collide/)
  assert.throws(() => buildRows(arms, [{ id: 'A' }, { id: 'a' }], 1, 'medium', 1, '/o'), /collide/)
})

const tmp = mkdtempSync(join(tmpdir(), 'bench-plan-'))
const repo = join(tmp, 'repo')
after(() => rmSync(tmp, { recursive: true, force: true }))

test('CLI records each arm workflow.js hash from local fixture tags', () => {
  mkdirSync(join(repo, skill), { recursive: true })
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
  git('init', '-q')
  for (const ref of ['v1', 'v2']) {
    writeFileSync(join(repo, skill, 'workflow.js'), `// ${ref}\n`)
    git('add', '--', skill)
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', ref)
    git('tag', '--no-sign', ref)
  }
  const out = join(tmp, 'out')
  const corpus = join(tmp, 'corpus', 'corpus.json')
  cpSync(resolve(corpusFile, '..'), join(tmp, 'corpus'), { recursive: true })
  writeFileSync(join(tmp, 'corpus', 'project', 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }))
  const run = (refs) => execFileSync(process.execPath, [
    resolve(cli), '--arms', refs, '--corpus', corpus, '--repeats', '2', '--seed', '3', '--out', out,
  ], { cwd: join(repo, skill), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  writeFileSync(join(repo, skill, 'workflow.js'), '// dirty checkout\n')
  const stdout = run('v1,v2')
  const plan = JSON.parse(readFileSync(join(out, 'plan.json'), 'utf8'))
  assert.match(stdout, /^plan\.json: \d+ runs \(2 arms x \d+ cases x 2 repeats\)\n$/)
  assert.equal(plan.rows.length, plan.arms.length * plan.cases.length * 2)
  assert.ok(plan.cases.every((c) => c.materialize.includes(c.id)))
  plan.arms.forEach((arm) => {
    const bytes = execFileSync('git', ['-C', repo, 'show', `${arm.ref}:${skill}/workflow.js`])
    assert.equal(arm.workflowSha256, createHash('sha256').update(bytes).digest('hex'))
    assert.equal(arm.sha, git('rev-parse', `${arm.ref}^{commit}`))
  })
  assert.ok(plan.rows.every((r) => r.scriptPath.startsWith(join(plan.cwd, 'arms'))))
  assert.equal(new Set(plan.rows.map((r) => r.args.worktreePath)).size, plan.rows.length)
  assert.ok(plan.rows.every((r) => existsSync(r.args.diffFile) && 'runner' in r.args.testRunner))
  assert.ok(plan.rows.some((r) => r.args.testRunner.runner === 'node-test'))

  assert.throws(() => run('missing-tag'), /bench-plan/)
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'plan.json'), 'utf8')), plan)
  run('v1,v2')
  const second = JSON.parse(readFileSync(join(out, 'plan.json'), 'utf8'))
  assert.notEqual(second.rows[0].resultPath, plan.rows[0].resultPath)

  rmSync(join(tmp, 'corpus'), { recursive: true })
  const [node, ...argv] = plan.cases[0].materialize
  assert.ok(argv[0].startsWith(join(plan.cwd, '..', 'scripts')))
  for (const repeat of [1, 2]) {
    const result = JSON.parse(execFileSync(node, argv, { encoding: 'utf8' }))
    assert.equal(result.case, plan.cases[0].id, `snapshot materialization attempt ${repeat}`)
  }
})

test('lean Medium flags select only candidate Medium rows', () => {
  const argv = ['--arms', 'base,candidate', '--corpus', 'c', '--out', 'o']
  assert.equal(parseArgs([...argv, '--lean-medium-arm', 'candidate']).leanMediumArm, 'candidate')
  assert.throws(() => parseArgs([...argv, '--lean-medium-arm', 'base']), /candidate arm/)
  assert.throws(() => parseArgs([...argv, '--depth', 'deep', '--lean-medium-arm', 'candidate']), /medium depth/)
  const variants = [{ ref: 'base' }, { ref: 'candidate', leanMedium: true }]
  for (const row of buildRows(variants, cases, 1, 'medium', 1, '/out')) {
    assert.equal(row.args.leanMedium, row.arm === 'candidate' ? true : undefined)
  }
})

test('file verifier experiment is isolated to the selected non-Scan arm', () => {
  const argv = ['--arms', 'base,candidate', '--corpus', 'c', '--out', 'o']
  assert.equal(parseArgs([...argv, '--file-verifier-arm', 'candidate']).fileVerifierArm, 'candidate')
  assert.throws(() => parseArgs([...argv, '--depth', 'scan', '--file-verifier-arm', 'candidate']), /candidate at medium or deep/)
  assert.throws(() => parseArgs([...argv, '--lean-medium-arm', 'candidate', '--file-verifier-arm', 'candidate']), /separately/)
  const variants = [{ ref: 'base' }, { ref: 'candidate', fileVerifiers: true }]
  for (const row of buildRows(variants, cases, 1, 'deep', 1, '/out')) {
    assert.equal(row.args.fileVerifiers, row.arm === 'candidate' ? true : undefined)
  }
})

test('ranked critic experiment is isolated to the selected Deep arm', () => {
  const argv = ['--arms', 'base,candidate', '--corpus', 'c', '--out', 'o', '--ranked-critic-arm', 'candidate']
  assert.throws(() => parseArgs(argv), /Deep candidate/)
  assert.equal(parseArgs([...argv, '--depth', 'deep']).rankedCriticArm, 'candidate')
  assert.throws(() => parseArgs([...argv, '--depth', 'deep', '--file-verifier-arm', 'candidate']), /separately/)
  const variants = [{ ref: 'base' }, { ref: 'candidate', rankedCritic: true }]
  for (const row of buildRows(variants, cases, 1, 'deep', 1, '/out')) {
    assert.equal(row.args.rankedCritic, row.arm === 'candidate' ? true : undefined)
  }
})
