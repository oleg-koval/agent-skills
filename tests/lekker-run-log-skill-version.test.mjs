import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { readSkillVersion } from '../plugins/olko-github-pr/skills/lekker-review/scripts/skill-version.mjs'

const cli = 'plugins/olko-github-pr/skills/lekker-review/scripts/run-log.mjs'
test('readSkillVersion returns the version string or null', () => {
  assert.equal(readSkillVersion(() => '{"version":"1.2.3"}'), '1.2.3')
  assert.equal(readSkillVersion(() => { throw new Error('ENOENT') }), null)
  assert.equal(readSkillVersion(() => '{not json'), null)
  assert.equal(readSkillVersion(() => '{"version":12}'), null)
  assert.equal(readSkillVersion(() => '{"version":""}'), null)
  assert.equal(readSkillVersion(() => '{}'), null)
})

test('start and finish record the plugin version in run.json and runs.jsonl', () => {
  const state = mkdtempSync(join(tmpdir(), 'lekker-skill-version-'))
  try {
    const manifest = join(state, 'plugin.json')
    writeFileSync(manifest, JSON.stringify({ version: '1.2.3' }))
    const env = { ...process.env, LEKKER_STATE_DIR: state, LEKKER_PLUGIN_JSON: manifest }
    const run = args => {
      const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env })
      assert.equal(result.status, 0, result.stderr)
      return JSON.parse(result.stdout)
    }
    const { runId } = run(['start', '--repo', 'org/repo', '--target', 'pr-1'])
    const expected = '1.2.3'
    const readRun = () => JSON.parse(readFileSync(join(state, 'runs', runId, 'run.json'), 'utf8'))
    assert.equal(typeof expected, 'string')
    assert.equal(readRun().skillVersion, expected)
    writeFileSync(manifest, JSON.stringify({ version: '9.9.9' }))
    run(['finish', runId, '--status', 'ok'])
    const rows = readFileSync(join(state, 'runs.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
    assert.equal(rows.at(-1).runId, runId)
    assert.equal(rows.at(-1).skillVersion, expected)
    assert.equal(readRun().skillVersion, expected)
    assert.equal(rows.at(-1).schema, 1)
    assert.equal(readRun().reviewCost.status, 'unavailable')
    const result = session_id => ({
      type: 'result', subtype: 'success', is_error: false, session_id,
      usage: { input_tokens: 10, cache_creation_input_tokens: 20, cache_read_input_tokens: 30, output_tokens: 40 },
      total_cost_usd: 0.125,
    })
    const receipt = join(state, 'receipt.json')
    const manifestCost = { coverage: 'complete-disjoint', main: result('main'), external: [result('agent')] }
    writeFileSync(receipt, JSON.stringify(manifestCost))
    const { reviewCost } = run(['cost', runId, '--receipt', receipt])
    assert.deepEqual(reviewCost, { status: 'measured', source: 'claude-headless-result', tokens: 200, usd: 0.25, sessions: 2 })
    assert.deepEqual(readRun().reviewCost, reviewCost)
    assert.deepEqual(JSON.parse(readFileSync(join(state, 'runs.jsonl'), 'utf8').trim().split('\n').at(-1)).reviewCost, reviewCost)

    for (const external of [[result('main')], [null], [{ ...result('agent'), usage: {} }]]) {
      writeFileSync(receipt, JSON.stringify({ ...manifestCost, external }))
      const { reviewCost: incomplete } = run(['cost', runId, '--receipt', receipt])
      assert.equal(incomplete.status, 'unavailable')
      assert.equal(incomplete.tokens, null)
      assert.equal(incomplete.usd, null)
    }

  } finally {
    rmSync(state, { recursive: true, force: true })
  }
})

test('adapter run log resolves plugin.json from its root when the source manifest is absent', () => {
  const state = mkdtempSync(join(tmpdir(), 'lekker-adapter-skill-version-'))
  try {
    const adapterRoot = join(state, 'adapter')
    const scripts = join(adapterRoot, 'skills/lekker-review/scripts')
    mkdirSync(scripts, { recursive: true })
    copyFileSync('plugins/olko-github-pr/skills/lekker-review/scripts/run-log.mjs', join(scripts, 'run-log.mjs'))
    copyFileSync('plugins/olko-github-pr/skills/lekker-review/scripts/skill-version.mjs', join(scripts, 'skill-version.mjs'))
    copyFileSync('plugins/olko-github-pr/skills/lekker-review/scripts/measured-cost.mjs', join(scripts, 'measured-cost.mjs'))
    copyFileSync("plugins/olko-github-pr/skills/lekker-review/scripts/lekker-progress.mjs", join(scripts, "lekker-progress.mjs"))
    writeFileSync(join(adapterRoot, 'plugin.json'), JSON.stringify({ version: '2.3.4' }))
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'LEKKER_PLUGIN_JSON')), LEKKER_STATE_DIR: state }
    const result = spawnSync(process.execPath, [
      join(scripts, 'run-log.mjs'),
      'start', '--repo', 'org/repo', '--target', 'pr-2',
    ], { encoding: 'utf8', env })
    assert.equal(result.status, 0, result.stderr)
    const { runId } = JSON.parse(result.stdout)
    const run = JSON.parse(readFileSync(join(state, 'runs', runId, 'run.json'), 'utf8'))
    assert.equal(run.skillVersion, '2.3.4')
  } finally {
    rmSync(state, { recursive: true, force: true })
  }
})
