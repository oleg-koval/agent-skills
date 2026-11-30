import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { buildContext, cloneSteps, materializePlan, parseChangedPaths } from '../plugins/olko-github-pr/skills/lekker-review/scripts/bench-materialize.mjs'

const bench = 'plugins/olko-github-pr/skills/lekker-review/evals/bench'
const cli = 'plugins/olko-github-pr/skills/lekker-review/scripts/bench-materialize.mjs'
const corpus = JSON.parse(readFileSync(join(bench, 'corpus.json'), 'utf8'))

function run(caseId) {
  const out = mkdtempSync(join(tmpdir(), 'bench-mat-'))
  const stdout = execFileSync('node', [cli, '--corpus', join(bench, 'corpus.json'), '--case', caseId, '--out', out], { encoding: 'utf8' })
  return { out, printed: JSON.parse(stdout) }
}

test('parseChangedPaths handles edits, deletions and renames', () => {
  const diff = [
    'diff --git a/x.js b/x.js', '--- a/x.js', '+++ b/x.js', '@@ -1 +1 @@',
    '+++ b/phantom.js',
    'diff --git a/gone.js b/gone.js', '--- a/gone.js', '+++ /dev/null',
    'diff --git a/o.js b/n.js', 'rename from o.js', 'rename to n.js',
  ].join('\n')
  assert.deepEqual(parseChangedPaths(diff), ['x.js', 'gone.js', 'n.js'])
  assert.deepEqual(parseChangedPaths(''), [])
})

test('buildContext nulls optional keys and keeps the changed paths', () => {
  const ctx = buildContext(['a.js'], 'bench case x')
  assert.deepEqual(ctx.changedPaths, ['a.js'])
  assert.equal(ctx.projectRules, null)
  assert.equal(ctx.ciStatus, null)
  assert.equal(ctx.reviewTarget, 'bench case x')
})

test('cloneSteps detaches before removing the remote and applies last', () => {
  const steps = cloneSteps('/src', '/dst', 'abc', '/p.patch')
  assert.deepEqual(steps, [
    ['clone', '--no-hardlinks', '--no-checkout', '/src', '/dst'],
    ['-C', '/dst', '-c', 'filter.lfs.smudge=', '-c', 'filter.lfs.process=', '-c', 'filter.lfs.required=false', 'checkout', '--detach', 'abc'],
    ['-C', '/dst', 'remote', 'remove', 'origin'],
    ['-C', '/dst', 'apply', '--binary', '--index', '-'],
  ])
})

for (const [caseId, expectedPaths] of [
  ['cart-loop-control', ['src/cart.js']],
  ['discount-cap-units', ['src/checkout.js', 'src/discount.js']],
  ['page-offset', ['src/paginate.js']],
]) {
  test(`the CLI materializes ${caseId}`, () => {
    const c = corpus.cases.find((x) => x.id === caseId)
    const { out, printed } = run(caseId)
    try {
      const patchBytes = readFileSync(join(bench, c.patch))
      assert.ok(patchBytes.equals(readFileSync(join(out, 'pr.diff'))))
      assert.equal(execFileSync('git', ['-C', join(out, 'repo'), 'remote'], { encoding: 'utf8' }), '')
      assert.deepEqual(JSON.parse(readFileSync(join(out, 'context.json'), 'utf8')).changedPaths, expectedPaths)
      assert.equal(JSON.parse(readFileSync(join(out, 'context.json'), 'utf8')).houseRulesFile.endsWith('/references/house-rules.md'), true)
      const worktree = JSON.parse(readFileSync(join(out, 'worktree.json'), 'utf8'))
      assert.match(worktree.headSha, /^[0-9a-f]{40}$/)
      assert.equal(worktree.worktreePath, realpathSync(join(out, 'repo')))
      assert.match(worktree.mergeBase, /^[0-9a-f]{40}$/)
      assert.deepEqual(readdirSync(out).sort(), ['context.json', 'pr.diff', 'repo', 'worktree.json'])
      assert.equal(printed.out, realpathSync(out))
      const status = execFileSync('git', ['-C', join(out, 'repo'), 'status', '--porcelain'], { encoding: 'utf8' })
      assert.equal(status, '')
      const evidence = JSON.parse(execFileSync('node', ['plugins/olko-github-pr/skills/lekker-review/scripts/evidence-bundle.mjs', '--worktree', join(out, 'worktree.json')], { encoding: 'utf8' }))
      assert.equal(evidence.git.status, 'available')
      assert.deepEqual(evidence.git.changedPaths, expectedPaths)
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  })
}

test('an unknown case id fails with a message and exit code 1', () => {
  const out = mkdtempSync(join(tmpdir(), 'bench-mat-'))
  try {
    assert.throws(() => execFileSync('node', [cli, '--corpus', join(bench, 'corpus.json'), '--case', 'nope', '--out', out], { stdio: 'pipe' }), (e) => e.status === 1 && /no case nope/.test(String(e.stderr)))
    assert.deepEqual(readdirSync(out), [])
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
})

test('a missing option operand is rejected before creating output', () => {
  const out = mkdtempSync(join(tmpdir(), 'bench-mat-args-'))
  try {
    assert.throws(() => execFileSync('node', [cli, '--corpus', '--out', out, '--case', 'page-offset'], { stdio: 'pipe' }), (e) => e.status === 2 && /usage:/.test(String(e.stderr)))
    assert.deepEqual(readdirSync(out), [])
  } finally { rmSync(out, { recursive: true, force: true }) }
})

test('materialization snapshots the patch, reuses output and records a deterministic content SHA', () => {
  const out = mkdtempSync(join(tmpdir(), 'bench-mat-retry-'))
  try {
    const runOnce = () => JSON.parse(execFileSync('node', [cli, '--corpus', join(bench, 'corpus.json'), '--case', 'page-offset', '--out', out], { encoding: 'utf8' }))
    const first = runOnce()
    const firstDiff = readFileSync(join(out, 'pr.diff'))
    const second = runOnce()
    assert.equal(second.headSha, first.headSha)
    assert.deepEqual(readFileSync(join(out, 'pr.diff')), firstDiff)
  } finally { rmSync(out, { recursive: true, force: true }) }
})

test('corpus repo and patch paths cannot escape the corpus directory, including through symlinks', () => {
  const root = mkdtempSync(join(tmpdir(), 'bench-corpus-root-'))
  const outside = mkdtempSync(join(tmpdir(), 'bench-corpus-outside-'))
  try {
    writeFileSync(join(outside, 'secret'), 'secret')
    symlinkSync(outside, join(root, 'escape'))
    assert.throws(() => materializePlan({ repo: '../outside', patch: 'patch.diff' }, root, join(root, 'out')), /repo must resolve within the corpus directory/)
    assert.throws(() => materializePlan({ repo: 'escape', patch: 'patch.diff' }, root, join(root, 'out')), /repo must resolve within the corpus directory/)
  } finally { rmSync(root, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }) }
})

test('canonical output paths cannot overlap a Git source, and ignored patch additions are staged', () => {
  const root = mkdtempSync(join(tmpdir(), 'bench-corpus-git-'))
  const repo = join(root, 'repo')
  mkdirSync(repo)
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { stdio: 'ignore', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } })
  try {
    writeFileSync(join(repo, '.gitignore'), '*.log\n')
    writeFileSync(join(repo, 'base.txt'), 'base\n')
    git('init', '-q')
    git('add', '-A')
    git('-c', 'user.name=test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base')
    writeFileSync(join(root, 'add.patch'), [
      'diff --git a/fixture.log b/fixture.log', 'new file mode 100644',
      '--- /dev/null', '+++ b/fixture.log', '@@ -0,0 +1 @@', '+fixture', '',
    ].join('\n'))
    writeFileSync(join(root, 'corpus.json'), JSON.stringify({ cases: [{ id: 'add-file', expect: 'clean', repo: 'repo', baseRef: 'HEAD', patch: 'add.patch' }] }))
    const out = join(root, 'output')
    const foreign = join(root, 'foreign')
    mkdirSync(foreign)
    execFileSync('git', ['-C', foreign, 'init', '-q'])
    execFileSync('node', [cli, '--corpus', join(root, 'corpus.json'), '--case', 'add-file', '--out', out], {
      encoding: 'utf8', env: { ...process.env, GIT_DIR: join(foreign, '.git'), GIT_WORK_TREE: foreign,
        GIT_COMMON_DIR: join(foreign, '.git'), GIT_INDEX_FILE: join(foreign, '.git/index'),
        GIT_OBJECT_DIRECTORY: join(foreign, '.git/objects'), GIT_ALTERNATE_OBJECT_DIRECTORIES: join(foreign, '.git/objects'), GIT_PREFIX: 'wrong/' },
    })
    assert.equal(execFileSync('git', ['-C', join(out, 'repo'), 'show', 'HEAD:fixture.log'], { encoding: 'utf8' }), 'fixture\n')
    assert.deepEqual(JSON.parse(readFileSync(join(out, 'context.json'), 'utf8')).changedPaths, ['fixture.log'])
    symlinkSync(root, join(root, 'alias'))
    assert.throws(() => execFileSync('node', [cli, '--corpus', join(root, 'corpus.json'), '--case', 'add-file', '--out', join(root, 'alias')], { stdio: 'pipe' }), (e) => e.status === 1 && /overlap/.test(String(e.stderr)))
    assert.equal(readFileSync(join(repo, 'base.txt'), 'utf8'), 'base\n')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
