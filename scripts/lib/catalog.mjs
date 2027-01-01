// Single parse of catalog/skills.json, shared by the generator, the validator
// and the tests. The catalog is the source of truth; nothing else is authored.
import { readFileSync } from 'node:fs'

export const PLUGIN_ASSIGNMENT = {
  'olko-github-pr': {
    description: 'Drive GitHub pull requests to merge-ready: review-bot loops, CI fixes, descriptions, dependency triage.',
    skills: ['pr-finalize', 'pr-to-green', 'pr-description-writer',
             'qodoloop', 'coderabbitloop', 'codexloop', 'copilotloop', 'geminiloop', 'ci-fix-loop', 'ci-performance', 'ci-flake-triage',
             'dependabot-triage', 'lekker-review', 'nas-actions-migration', 'namespace-runner-migration'],
  },
  'olko-git-tools': {
    description: 'Everyday git and GitHub CLI operations: conventional commits, branch hygiene.',
    skills: ['git-commit', 'gh-cli', 'branch-cleanup'],
  },
  'olko-release': {
    description: 'Ship a release: semantic-release setup, changelogs, store listing copy, release-day routine.',
    skills: ['semantic-release-beta', 'open-source-publisher', 'release-day',
             'changelog-generator', 'store-listing-copy'],
  },
  'olko-product': {
    description: 'Take a product idea to a shippable build: MVP passes, full-stack scaffolds, UX/UI quality loops, launch plans.',
    skills: ['product-builder', 'mvp-oneshot', 'ux-ui-audit-loop', 'frontend-direction', 'starter-rules', 'viral-launch', 'ingest-publication-slice', 'claim-evidence-regression', 'inbound-to-product'],
  },
  'olko-skill-meta': {
    description: 'Author and maintain agent skills and the AI toolchain itself.',
    skills: ['context-repo', 'add-to-my-skills', 'skill-budget-audit', 'promptctl', 'prompt-rewrite-eval', 'veto-routing', 'ai-tools-setup', '1password-agent-access',
             'ask-experts', 'relay', 'shared-knowledge-artifact', 'agterm-team', 'shared-verification-window', 'skill-catalog-add', 'skill-content-scan', 'skill-consolidate', 'herdr-hub'],
  },
  'olko-reflection': {
    description: 'Look back and improve: self-critique, retrospectives, performance review, rapid learning.',
    skills: ['self-critique', 'review-past-performance', 'retro-analysis', 'agent-ops-retro', 'crash-course', 'wrap-up', 'team-retrospective', 'supplied-telemetry-review', 'scientific-critical-thinking'],
  },
  'olko-obsidian': {
    description: 'Keep an Obsidian vault in sync with work: PR sync, task rollover, morning routine.',
    skills: ['obsidian-pr-sync', 'obsidian-task-rollover', 'morning-routine'],
  },
  'olko-apple-kit': {
    description: 'Build and ship Apple platform apps: macOS menubar apps, App Store submissions.',
    skills: ['apple-store-submit', 'app-store-regional-pricing', 'macos-menubar-app'],
  },
  'olko-garmin-kit': {
    description: 'Build, test and publish Garmin Connect IQ watch faces.',
    skills: ['garmin-watchface'],
  },
  'olko-creative': {
    description: 'Creative and personal projects: photo galleries, music players, listings, wiki editing, product ad storyboards, and TikTok reach diagnosis.',
    skills: ['gallery', 'pdf-to-moodboard', 'editorial-moodboards', 'fill-music-player', 'music-to-plex', 'vinted-listing', 'marketplace-relist', 'product-ad-storyboard', 'tiktok-reach-diagnosis', 'wikipedia-uk-editor',
             'shorts-animator', 'carousel-maker'],
  },
  'olko-web-ops': {
    description: 'Operate a website: WAF rules, search console audits, analytics bootstrap, docs indexes.',
    skills: ['cloudflare-block-countries', 'search-console-indexing-audit',
             'docs-index-keeper', 'website-analytics-bootstrap', 'cloudflare-container-delivery', 'cloudflare-scheduled-job-migration', 'evidence-dashboards', 'grafana-live-query-check', 'isolated-restore-drill', 'legacy-architecture-guide'],
  },
  'olko-beautiful-evidence': {
    description: 'Create and review evidence displays across charts, images, diagrams, reports, and slides.',
    skills: ['beautiful-evidence'],
  },
}

/**
 * Loads and parses the skills catalog from the specified JSON file.
 */
export function loadCatalog(catalogPath = 'catalog/skills.json') {
  const raw = JSON.parse(readFileSync(catalogPath, 'utf8'))
  const plugins = raw.plugins || []
  const skills = []
  for (const plugin of plugins) {
    for (const skill of plugin.skills) {
      const entry = { ...skill }
      // Non-enumerable so spreads and JSON.stringify skip it: the plugin object
      // holds every sibling skill, which would otherwise be copied per skill.
      Object.defineProperty(entry, 'plugin', { value: plugin, enumerable: false })
      skills.push(entry)
    }
  }
  const profiles = raw.profiles
  if (!profiles || Object.keys(profiles).sort().join(',') !== 'core,lab') {
    throw new Error('Expected core and lab skill profiles')
  }
  const assigned = new Set()
  for (const [profile, names] of Object.entries(profiles)) {
    if (!Array.isArray(names) || (profile === 'core' && !names.length)) {
      throw new Error(`Invalid skill profile: ${profile}`)
    }
    for (const name of names) {
      const skill = skills.find(entry => entry.name === name)
      if (!skill || assigned.has(name) || (profile === 'core' &&
          !['claude', 'codex', 'hermes'].every(adapter => skill.adapters.includes(adapter)))) {
        throw new Error(`Invalid or duplicate ${profile} skill: ${name}`)
      }
      assigned.add(name)
    }
  }
  return { name: raw.name, plugins, skills, profiles }
}

export function installSkills(adapter, profile) {
  const { skills, profiles } = loadCatalog()
  return skills.filter(skill => skill.adapters.includes(adapter) &&
    (profile === 'all' || profiles[profile].includes(skill.name)))
}
