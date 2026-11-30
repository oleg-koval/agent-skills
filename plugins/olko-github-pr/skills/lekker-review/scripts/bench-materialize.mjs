#!/usr/bin/env node
// Materialize one benchmark case into a throwaway review input.
//
// Usage: node bench-materialize.mjs --corpus <corpus.json> --case <id> --out <dir>
//
// Writes into <dir>: repo/ (a clone with no remote, detached at baseRef, patch applied),
// pr.diff (the patch bytes), context.json and worktree.json. Prints { out, ... } as JSON.

import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateCorpus } from './bench-corpus.mjs'

export function parseChangedPaths(diffText) {
  const lines = String(diffText).split('\n')
  let inFile = false
  let inHunk = false
  const paths = []
  for (const [i, line] of lines.entries()) {
    if (line.startsWith('diff --git ')) { inFile = true; inHunk = false; continue }
    if (!inFile) continue
    if (line.startsWith('@@')) { inHunk = true; continue }
    if (inHunk) continue
    if (line.startsWith('+++ b/')) paths.push(line.slice(6))
    if (line.startsWith('--- a/') && lines[i + 1] === '+++ /dev/null') paths.push(line.slice(6))
    if (line.startsWith('rename to ')) paths.push(line.slice(10))
  }
  return [...new Set(paths)]
}

// Optional keys are null so the workflow reads "absent" instead of a made-up value.
export function buildContext(changedPaths, reviewTarget) {
  return {
    acList: '', projectRules: null, baseProjectRules: null, changedPaths,
    houseRulesFile: join(dirname(fileURLToPath(import.meta.url)), '../references/house-rules.md'),
    sentrySignals: null, ciStatus: null, existingReviews: null, deltaFile: null,
    reviewTarget, prePush: false, preflightFile: null, botPatternsFile: null,
    evidenceBundleFile: null, staticEvidenceFile: null, depsReport: null, depsInstall: null,
    prBody: '',
  }
}

export function materializePlan(c, corpusDir, outDir) {
  const corpusRoot = realpathSync(corpusDir)
  const corpusPath = (value, label) => {
    const candidate = resolve(isAbsolute(value) ? value : join(corpusRoot, value))
    const checkWithinRoot = (actual) => {
      const fromRoot = relative(corpusRoot, actual)
      if (fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) {
        throw new Error(`${label} must resolve within the corpus directory`)
      }
    }
    checkWithinRoot(candidate)
    const actual = realpathSync(candidate)
    checkWithinRoot(actual)
    return actual
  }
  return {
    source: corpusPath(c.repo, 'repo'),
    patch: corpusPath(c.patch, 'patch'),
    clone: join(outDir, 'repo'),
    prDiff: join(outDir, 'pr.diff'),
    contextFile: join(outDir, 'context.json'),
    worktreeFile: join(outDir, 'worktree.json'),
  }
}

export function cloneSteps(source, clone, baseSha) {
  return [
    ['clone', '--no-hardlinks', '--no-checkout', source, clone],
    ['-C', clone, '-c', 'filter.lfs.smudge=', '-c', 'filter.lfs.process=', '-c', 'filter.lfs.required=false', 'checkout', '--detach', baseSha],
    ['-C', clone, 'remote', 'remove', 'origin'],
    ['-C', clone, 'apply', '--binary', '--index', '-'],
  ]
}

const repositoryEnvironment = new Set([
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_PREFIX',
])
const gitEnv = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_CONFIG_') && !repositoryEnvironment.has(name))),
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_LFS_SKIP_SMUDGE: '1', GIT_TERMINAL_PROMPT: '0',
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: gitEnv }).trim()

function isGitRoot(dir) {
  try {
    return realpathSync(git('-C', dir, 'rev-parse', '--show-toplevel')) === realpathSync(dir)
  } catch {
    return false
  }
}

// A bench project is plain files inside this repo, not a repo of its own, and a clone of the
// enclosing repo would carry unrelated history. So a source that is not a git root is copied
// into a fresh one-commit repo; baseRef then has to be HEAD.
export function ensureGitSource(source, scratchDir) {
  if (isGitRoot(source)) return { source, temporarySource: null }
  const copy = mkdtempSync(join(scratchDir, 'source-'))
  cpSync(source, copy, { recursive: true })
  const quiet = ['-c', 'user.name=bench', '-c', 'user.email=bench@example.invalid', '-c', 'commit.gpgsign=false']
  git('-C', copy, 'init', '-q')
  git('-C', copy, 'add', '-A')
  execFileSync('git', ['-C', copy, ...quiet, 'commit', '-q', '-m', 'bench base', '--date=2000-01-01T00:00:00Z'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...gitEnv, GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z' },
  })
  return { source: copy, temporarySource: copy }
}

function materialize(corpusPath, caseId, out) {
  const corpusFile = resolve(corpusPath)
  const cases = validateCorpus(JSON.parse(readFileSync(corpusFile, 'utf8')))
  const c = cases.find((x) => x.id === caseId)
  if (!c) throw new Error(`no case ${caseId} in ${corpusFile}`)
  return materializeCase(c, dirname(corpusFile), out)
}

export function materializeCase(c, corpusDir, out) {
  const requestedOutDir = resolve(out)
  mkdirSync(requestedOutDir, { recursive: true })
  const outDir = realpathSync(requestedOutDir)
  const plan = materializePlan(c, corpusDir, outDir)
  const pathsOverlap = (a, b) => {
    const fromA = relative(a, b)
    const fromB = relative(b, a)
    return (!fromA.startsWith(`..${sep}`) && fromA !== '..' && !isAbsolute(fromA))
      || (!fromB.startsWith(`..${sep}`) && fromB !== '..' && !isAbsolute(fromB))
  }
  if (pathsOverlap(plan.source, plan.clone)) throw new Error('output repo must not overlap the corpus repo source')
  const patchBytes = readFileSync(plan.patch)
  const plainSource = !isGitRoot(plan.source)
  if (plainSource && c.baseRef !== 'HEAD') throw new Error('plain-directory repo sources require baseRef "HEAD"')
  const sourcePlan = ensureGitSource(plan.source, outDir)
  try {
    const baseSha = git('-C', sourcePlan.source, 'rev-parse', '--verify', `${c.baseRef}^{commit}`)
    for (const artifact of [plan.clone, plan.prDiff, plan.contextFile, plan.worktreeFile]) rmSync(artifact, { recursive: true, force: true })
    const steps = cloneSteps(sourcePlan.source, plan.clone, baseSha)
    steps.slice(0, 3).forEach((args) => git(...args))
    execFileSync('git', steps[3], { input: patchBytes, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env: gitEnv })
    const quiet = ['-c', 'user.name=bench', '-c', 'user.email=bench@example.invalid', '-c', 'commit.gpgsign=false']
    git('-C', plan.clone, 'add', '-A')
    execFileSync('git', ['-C', plan.clone, ...quiet, 'commit', '-q', '-m', 'bench case', '--date=2000-01-01T00:00:00Z'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...gitEnv, GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z' },
    })
    writeFileSync(plan.prDiff, patchBytes)
    const changedPaths = execFileSync('git', ['-C', plan.clone, 'diff', '--name-only', '-z', baseSha, 'HEAD', '--'], { env: gitEnv })
      .toString('utf8').split('\0').filter(Boolean)
    writeFileSync(plan.contextFile, `${JSON.stringify(buildContext(changedPaths, `bench case ${c.id}`), null, 2)}\n`)
    const worktree = { worktreePath: plan.clone, mergeBase: baseSha, headSha: git('-C', plan.clone, 'rev-parse', 'HEAD') }
    writeFileSync(plan.worktreeFile, `${JSON.stringify(worktree, null, 2)}\n`)
    return { out: outDir, case: c.id, ...worktree }
  } finally {
    if (sourcePlan.temporarySource) rmSync(sourcePlan.temporarySource, { recursive: true, force: true })
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const arg = (name) => {
    const i = process.argv.indexOf(name)
    const value = i > 0 ? process.argv[i + 1] : undefined
    return value && !value.startsWith('--') ? value : undefined
  }
  const [corpus, id, out] = [arg('--corpus'), arg('--case'), arg('--out')]
  if (!corpus || !id || !out) {
    process.stderr.write('usage: bench-materialize.mjs --corpus <corpus.json> --case <id> --out <dir>\n')
    process.exit(2)
  }
  try {
    process.stdout.write(`${JSON.stringify(materialize(corpus, id, out))}\n`)
  } catch (error) {
    process.stderr.write(`bench-materialize: ${error.message}\n`)
    process.exit(1)
  }
}
