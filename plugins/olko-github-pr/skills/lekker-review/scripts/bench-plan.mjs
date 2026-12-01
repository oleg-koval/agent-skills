#!/usr/bin/env node
// Plan a benchmark run: one row per arm x case x repeat, in seeded shuffled order.
//
// Usage: node bench-plan.mjs --arms v1.63.0,v1.67.0 --corpus <corpus.json> --repeats 3
//          --depth medium --seed 1 --out <dir>
//
// Each plan has its own inputs, workflow copies and result paths.

import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { caseDepths, validateCorpus } from './bench-corpus.mjs'
import { materializeCase } from './bench-materialize.mjs'

const SKILL = 'plugins/olko-github-pr/skills/lekker-review'
const flag = (argv, name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined)
const posInt = (v, name) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a positive integer`)
  return n
}

export function parseArgs(argv) {
  const arms = (flag(argv, '--arms') || '').split(',').map((s) => s.trim()).filter(Boolean)
  const [corpus, out] = [flag(argv, '--corpus'), flag(argv, '--out')]
  if (arms.length === 0 || !corpus || !out) throw new Error('--arms, --corpus and --out are required')
  const depth = flag(argv, '--depth') || 'medium'
  if (!['scan', 'medium', 'deep'].includes(depth)) throw new Error('--depth must be scan, medium or deep')
  const seed = Number(flag(argv, '--seed') ?? 1)
  if (!Number.isInteger(seed)) throw new Error('--seed must be an integer')
  const leanMediumArm = flag(argv, '--lean-medium-arm')
  if (argv.includes('--lean-medium-arm') && (depth !== 'medium' || arms.length < 2 || !arms.slice(1).includes(leanMediumArm))) {
    throw new Error('--lean-medium-arm must name a candidate arm at medium depth')
  }
  const fileVerifierArm = flag(argv, '--file-verifier-arm')
  if (argv.includes('--file-verifier-arm') && (depth === 'scan' || !arms.slice(1).includes(fileVerifierArm) || leanMediumArm)) {
    throw new Error('--file-verifier-arm must name a candidate at medium or deep depth and run separately from --lean-medium-arm')
  }
  const rankedCriticArm = flag(argv, '--ranked-critic-arm')
  if (argv.includes('--ranked-critic-arm') && (depth !== 'deep' || !arms.slice(1).includes(rankedCriticArm) || fileVerifierArm)) {
    throw new Error('--ranked-critic-arm must name a Deep candidate and run separately from --file-verifier-arm')
  }
  return { arms, corpus, out, depth, seed, ...(rankedCriticArm ? { rankedCriticArm } : {}), ...(fileVerifierArm ? { fileVerifierArm } : {}), ...(leanMediumArm ? { leanMediumArm } : {}), repeats: posInt(flag(argv, '--repeats') ?? 1, '--repeats') }
}

export function mulberry32(seed) {
  const step = (state) => (state + 0x6d2b79f5) | 0
  const mix = (s) => {
    const a = Math.imul(s ^ (s >>> 15), s | 1)
    const b = a ^ (a + Math.imul(a ^ (a >>> 7), a | 61))
    return ((b ^ (b >>> 14)) >>> 0) / 4294967296
  }
  return { at: (n) => mix(step(seed + (n - 1) * 0x6d2b79f5)) }
}

export function shuffle(items, seed) {
  const rng = mulberry32(seed)
  const keyed = items.map((item, i) => ({ item, key: rng.at(i + 1) }))
  return keyed.toSorted((a, b) => a.key - b.key).map((k) => k.item)
}

export const sanitizeRef = (ref) => ref.replace(/[^A-Za-z0-9._-]+/g, '_')

function rowsFor(arm, c, repeats, depth, outDir) {
  const name = sanitizeRef(arm.ref)
  return Array.from({ length: repeats }, (_, i) => {
    const caseDir = join(outDir, 'runs', name, c.id, String(i + 1))
    return {
      arm: name,
      sha: arm.sha,
      caseId: c.id,
      repeat: i + 1,
      depth,
      scriptPath: arm.scriptPath,
      // repoSlug and targetLabel are required by the workflow's own arg check
      args: {
        diffFile: join(caseDir, 'pr.diff'),
        contextFile: join(caseDir, 'context.json'),
        promptDir: arm.promptDir,
        worktreePath: depth === 'scan' ? null : join(caseDir, 'repo'),
        depth,
        ...(depth === 'deep' && arm.rankedCritic === true ? { rankedCritic: true } : {}),
        ...(depth !== 'scan' && arm.fileVerifiers === true ? { fileVerifiers: true } : {}),
        ...(depth === 'medium' && arm.leanMedium === true ? { leanMedium: true } : {}),
        repoSlug: 'bench/bench',
        targetLabel: `bench case ${c.id}`,
      },
      resultPath: join(outDir, 'results', name, c.id, `${i + 1}.json`),
    }
  })
}

export function buildRows(arms, cases, repeats, depth, seed, outDir) {
  const eligible = cases.filter((c) => caseDepths(c).includes(depth))
  rejectCollisions(arms.map((a) => sanitizeRef(a.ref)), 'arm names')
  rejectCollisions(eligible.map((c) => c.id), 'case IDs')
  const rows = arms.flatMap((arm) => eligible.flatMap((c) => rowsFor(arm, c, repeats, depth, outDir)))
  return shuffle(rows, seed)
}

function rejectCollisions(names, label) {
  const keys = names.map((name) => name.toLowerCase().replace(/\.+$/, ''))
  if (keys.includes('') || new Set(keys).size !== names.length) {
    throw new Error(`${label} collide or produce an invalid path`)
  }
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { maxBuffer: 64 * 1024 * 1024 })

function stageArm(ref, repoRoot, runDir) {
  const sha = git(repoRoot, 'rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`).toString().trim()
  const dir = join(runDir, 'arms', sanitizeRef(ref))
  mkdirSync(dir, { recursive: true })
  // Archive the commit itself so a dirty checkout or another planner cannot change the inputs.
  execFileSync('tar', ['-xf', '-', '-C', dir], { input: git(repoRoot, 'archive', sha, SKILL) })
  const scriptPath = join(dir, SKILL, 'workflow.js')
  return {
    ref, sha, scriptPath,
    workflowSha256: sha256(readFileSync(scriptPath)),
    promptDir: join(dir, SKILL, 'references', 'agents'),
  }
}

const script = (name) => fileURLToPath(new URL(name, import.meta.url))

function stageMaterializer(runDir) {
  const scripts = join(runDir, 'scripts')
  mkdirSync(scripts)
  for (const file of ['bench-materialize.mjs', 'bench-corpus.mjs', 'eval-runner.mjs', 'defect-scoring.mjs', 'defect-policy.mjs']) {
    cpSync(script(file), join(scripts, file))
  }
  mkdirSync(join(runDir, 'references'))
  cpSync(script('../references/house-rules.md'), join(runDir, 'references', 'house-rules.md'))
  return join(scripts, 'bench-materialize.mjs')
}

function snapshotCases(cases, corpus, runDir) {
  return cases.map((c) => {
    const dir = join(runDir, 'inputs', c.id)
    const { mergeBase } = materializeCase(c, dirname(corpus), dir)
    return { ...c, repo: relative(runDir, join(dir, 'repo')), patch: relative(runDir, join(dir, 'pr.diff')), baseRef: mergeBase }
  })
}

function prepareRow(row, runDir) {
  const source = join(runDir, 'inputs', row.caseId)
  const dir = dirname(row.args.diffFile)
  mkdirSync(dir, { recursive: true })
  cpSync(join(source, 'pr.diff'), row.args.diffFile)
  const context = JSON.parse(readFileSync(join(source, 'context.json'), 'utf8'))
  writeFileSync(row.args.contextFile, JSON.stringify({ ...context, houseRulesFile: join(runDir, 'references', 'house-rules.md') }))
  const { worktreePath } = row.args
  if (!worktreePath) return row
  cpSync(join(source, 'repo'), worktreePath, { recursive: true, verbatimSymlinks: true })
  const testRunner = JSON.parse(execFileSync(process.execPath, [script('test-runner.mjs'), worktreePath], { encoding: 'utf8' }))
  return { ...row, args: { ...row.args, testRunner } }
}

function writePlan(opts, repoRoot, corpus, cases, out, runDir) {
  const refs = opts.arms.map((ref) => ({ ref }))
  const planned = cases.filter((c) => caseDepths(c).includes(opts.depth))
  rejectCollisions(refs.map(({ ref }) => sanitizeRef(ref)), 'arm names')
  rejectCollisions(planned.map(({ id }) => id), 'case IDs')
  const cwd = join(runDir, 'executor')
  const arms = refs.map(({ ref }) => ({ ...stageArm(ref, repoRoot, cwd), leanMedium: ref === opts.leanMediumArm, fileVerifiers: ref === opts.fileVerifierArm, rankedCritic: ref === opts.rankedCriticArm }))
  const materializer = stageMaterializer(runDir)
  const snapshots = snapshotCases(planned, corpus, runDir)
  const manifest = join(runDir, 'corpus.json')
  const bytes = JSON.stringify({ cases: snapshots }, null, 2) + '\n'
  writeFileSync(manifest, bytes)
  const rows = buildRows(arms, cases, opts.repeats, opts.depth, opts.seed, cwd)
    .map((row) => prepareRow(row, runDir))
  const plan = {
    schema: 1,
    createdAt: new Date().toISOString(),
    seed: opts.seed,
    repeats: opts.repeats,
    depth: opts.depth,
    cwd,
    corpus: manifest,
    corpusSha256: sha256(bytes),
    arms: arms.map(({ ref, sha, workflowSha256 }) => ({ ref, sha, workflowSha256 })),
    cases: snapshots.map(({ id }) => ({
      id,
      materialize: ['node', materializer, '--corpus', manifest, '--case', id, '--out', join(runDir, 'cases', id)],
    })),
    rows,
  }
  const pending = join(runDir, 'plan.json.tmp')
  writeFileSync(pending, `${JSON.stringify(plan, null, 2)}\n`)
  renameSync(pending, join(out, 'plan.json'))
  return `plan.json: ${rows.length} runs (${arms.length} arms x ${planned.length} cases x ${opts.repeats} repeats)\n`
}

function main(argv) {
  const opts = parseArgs(argv)
  const corpus = resolve(opts.corpus)
  const cases = validateCorpus(JSON.parse(readFileSync(corpus, 'utf8')))
  const repoRoot = git(process.cwd(), 'rev-parse', '--show-toplevel').toString().trim()
  mkdirSync(resolve(opts.out), { recursive: true })
  const out = realpathSync(resolve(opts.out))
  const runDir = mkdtempSync(join(out, 'plan-'))
  let message
  try {
    message = writePlan(opts, repoRoot, corpus, cases, out, runDir)
  } catch (error) {
    rmSync(runDir, { recursive: true, force: true })
    throw error
  }
  process.stdout.write(message)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`bench-plan: ${error.message}\n`)
    process.exit(1)
  }
}
