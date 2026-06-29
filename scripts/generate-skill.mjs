#!/usr/bin/env node
// Generator for the ci-doctor skill's bundled knowledge.
//
// Reads the Latchkey Learn content source (areas.mjs + content/*.mjs), keeps only the
// troubleshooting page types (error + selfheal), and emits three things the skill uses:
//
//   references/index.tsv                       full greppable catalog of EVERY error+selfheal
//                                              page (the AI greps this, never reads it whole)
//   references/self-healing-playbooks.md       the selfheal pages, grouped by failure class
//   references/self-healable-errors/<class>.md the healable error pages, grouped by failure class
//
// Non-healable errors are catalogued in index.tsv (with a latchkey.dev URL) but not inlined;
// the skill fetches those on demand. This is the "inline the self-healable core, link the
// long tail" split: the core works with zero network access, the tail drives Learn pageviews.
//
// Usage:  node scripts/generate-skill.mjs --content <path-to-learn-content> [--out <dir>]
// Env:    LEARN_CONTENT_DIR overrides --content, OUT_DIR overrides --out (default: ../references).
//
// Pure Node, no dependencies. The Learn content lives in the private Latchkey repo; the
// committed output in references/ is what ships in this public skill.

import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const BASE_URL = 'https://latchkey.dev';
const LEARN_PATH = '/learn';

// Failure classes we bucket healable errors + selfheal pages into. Order is the order the
// sections render in. Anything with an unrecognized healClass falls into 'other'.
const HEAL_CLASSES = ['network', 'setup', 'memory', 'timeout', 'disk'];
const CLASS_TITLES = {
  network: 'Network & registry flakes',
  setup: 'Missing tools & setup gaps',
  memory: 'Out-of-memory failures',
  timeout: 'Timeouts & hangs',
  disk: 'Disk exhaustion',
  other: 'Other transient & mechanical failures',
};

function parseArgs() {
  const args = process.argv.slice(2);
  let content = process.env.LEARN_CONTENT_DIR || '';
  let out = process.env.OUT_DIR || path.join(REPO_ROOT, 'references');
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--content') content = path.resolve(args[++i]);
    else if (args[i] === '--out') out = path.resolve(args[++i]);
  }
  if (!content) {
    // Best-effort default: sibling Latchkey checkout next to this repo.
    const guess = path.resolve(REPO_ROOT, '..', 'latchkey', 'frontend-analytics', 'learn-content');
    if (existsSync(guess)) content = guess;
  }
  if (!content || !existsSync(content)) {
    console.error(
      'Could not find learn-content. Pass --content <dir> or set LEARN_CONTENT_DIR.\n' +
        '  e.g. node scripts/generate-skill.mjs --content ../latchkey/frontend-analytics/learn-content',
    );
    process.exit(1);
  }
  return { content: path.resolve(content), out: path.resolve(out) };
}

// ───────────────────────────── load ─────────────────────────────

async function loadAreas(contentDir) {
  const mod = await import(pathToFileURL(path.join(contentDir, 'areas.mjs')).href);
  return mod.default;
}

async function loadPages(contentDir) {
  const dir = path.join(contentDir, 'content');
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.mjs')).sort();
  const all = [];
  for (const f of files) {
    const mod = await import(pathToFileURL(path.join(dir, f)).href);
    if (Array.isArray(mod.default)) for (const p of mod.default) all.push(p);
  }
  return all;
}

// ───────────────────────────── helpers ─────────────────────────────

const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

// House style is no em/en dashes: prefer commas, parentheses, periods. The Latchkey Learn
// source still uses them, so normalize prose on the way out. Number ranges keep a hyphen.
function deDash(s) {
  return String(s)
    .replace(/(\d)\s*[—–]\s*(\d)/g, '$1-$2')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/ ,/g, ',')
    .replace(/,{2,}/g, ',')
    .replace(/, ,/g, ', ')
    .replace(/[ \t]{2,}/g, ' ');
}

// Apply deDash to prose only, leaving fenced ``` code blocks byte-for-byte intact.
function normalizeProse(md) {
  const parts = md.split('```');
  for (let i = 0; i < parts.length; i += 2) parts[i] = deDash(parts[i]);
  return parts.join('```');
}

// Join a string-or-array field into markdown paragraphs.
function block(v) {
  return asArray(v)
    .filter(Boolean)
    .map((s) => String(s).trim())
    .join('\n\n');
}

function bullets(items) {
  return asArray(items)
    .filter(Boolean)
    .map((i) => `- ${String(i).trim()}`)
    .join('\n');
}

function steps(items) {
  return asArray(items)
    .filter(Boolean)
    .map((s, i) => `${i + 1}. ${String(s).trim()}`)
    .join('\n');
}

function fence(code, label) {
  if (!code) return '';
  const head = label ? `${label}:\n` : '';
  return `${head}\`\`\`\n${String(code).trimEnd()}\n\`\`\``;
}

// The error signature used for grep matching: the first non-empty line of the error example,
// whitespace-collapsed. Falls back to the symptom's first sentence so every row has a signature.
function signatureOf(p) {
  const src = p.errorExample || p.symptom || p.problem || p.title || '';
  const firstLine = String(src)
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#'));
  return (firstLine || String(src)).replace(/\s+/g, ' ').slice(0, 160).trim();
}

const classOf = (p) => {
  const c = p.healClass;
  if (c && HEAL_CLASSES.includes(c)) return c;
  return c ? 'other' : 'other';
};

const isHealable = (p) => p.type === 'selfheal' || p.healable === true;

const urlOf = (areaSlug, p) => `${BASE_URL}${LEARN_PATH}/${areaSlug}/${p.slug}`;

// TSV cells must not contain tabs or newlines. Also de-dash per cell (never across the
// whole file, so empty-field tab runs are preserved).
const cell = (s) => deDash(String(s ?? '').replace(/[\t\r\n]+/g, ' ')).trim();

// ───────────────────────────── page → markdown ─────────────────────────────

function renderErrorPage(p, areaSlug) {
  const url = urlOf(areaSlug, p);
  const cls = p.healClass ? ` · class: ${p.healClass}` : '';
  let h = `### ${p.title}\n`;
  h += `<!-- slug: ${p.slug} -->\n`;
  h += `Area: ${areaSlug}${cls} · Source: ${url}\n\n`;
  if (p.symptom) h += `**Symptom.** ${block(p.symptom)}\n\n`;
  if (p.errorExample) h += `${fence(p.errorExample, p.errorLabel || 'Typical output')}\n\n`;
  const causes = asArray(p.causes).filter(Boolean);
  if (causes.length) {
    h += `**Likely causes**\n`;
    for (const c of causes) {
      h += c.title ? `- **${c.title}**: ${block(c.body)}\n` : `- ${block(c.body)}\n`;
    }
    h += `\n`;
  }
  const fixes = asArray(p.fixes).filter(Boolean);
  if (fixes.length) {
    h += `**Durable fix**\n\n`;
    fixes.forEach((f, i) => {
      h += `*${f.title || `Fix ${i + 1}`}*\n\n`;
      if (f.body) h += `${block(f.body)}\n\n`;
      if (f.steps) h += `${steps(f.steps)}\n\n`;
      if (f.code) h += `${fence(f.code, f.codeLabel)}\n\n`;
      if (f.note) h += `> ${block(f.note)}\n\n`;
    });
  }
  if (p.prevention) h += `**Prevent recurrence.** ${block(p.prevention)}\n\n`;
  if (isHealable(p)) h += healNote(p);
  return h.trimEnd() + '\n';
}

function renderSelfhealPage(p, areaSlug) {
  const url = urlOf(areaSlug, p);
  const cls = p.healClass ? ` · class: ${p.healClass}` : '';
  let h = `### ${p.title}\n`;
  h += `<!-- slug: ${p.slug} -->\n`;
  h += `Area: ${areaSlug}${cls} · Source: ${url}\n\n`;
  if (p.problem) h += `**The problem.** ${block(p.problem)}\n\n`;
  if (p.errorExample) h += `${fence(p.errorExample, p.errorLabel || 'Typical symptom')}\n\n`;
  if (p.whyItHappens) h += `**Why it happens.** ${block(p.whyItHappens)}\n\n`;
  if (p.manualFix) {
    h += `**The manual fix**\n\n`;
    if (p.manualFix.body) h += `${block(p.manualFix.body)}\n\n`;
    if (p.manualFix.steps) h += `${steps(p.manualFix.steps)}\n\n`;
    if (p.manualFix.code) h += `${fence(p.manualFix.code, p.manualFix.codeLabel)}\n\n`;
  }
  if (p.automation) h += `**How it gets automated.** ${block(p.automation)}\n\n`;
  h += healNote(p);
  return h.trimEnd() + '\n';
}

// Tasteful, honest CTA, only emitted for genuinely self-healable failures, where the claim
// is true: this failure class is transient/mechanical and a self-healing runner can retry it.
function healNote(p) {
  const cls = p.healClass || 'transient';
  const why =
    {
      network: 'a momentary network/registry blip, not a build bug',
      setup: 'a missing tool or setup gap, not a code bug',
      memory: 'a resource ceiling, not a code bug',
      timeout: 'a transient hang that usually passes on a clean retry',
      disk: 'a capacity ceiling, not a code bug',
    }[p.healClass] || 'transient or mechanical, not a code bug';
  return (
    `> **Self-healable (${cls}).** This failure is ${why}. On self-healing managed runners ` +
    `(e.g. [Latchkey](${BASE_URL})) this class is detected, fixed, and retried automatically, ` +
    `so a one-off blip never turns the build red. Full writeup: ${urlOf(p.__areaSlug, p)}\n`
  );
}

// ───────────────────────────── main ─────────────────────────────

async function main() {
  const { content, out } = parseArgs();
  const areas = await loadAreas(content);
  const areaSlug = new Map(areas.map((a) => [a.id, a.slug]));
  const pages = await loadPages(content);

  const troubleshooting = pages.filter((p) => p.type === 'error' || p.type === 'selfheal');
  // Stash the area slug on each page so healNote() can build the URL without threading args.
  for (const p of troubleshooting) p.__areaSlug = areaSlug.get(p.area) || p.area;

  const selfheal = troubleshooting.filter((p) => p.type === 'selfheal');
  const healableErrors = troubleshooting.filter((p) => p.type === 'error' && p.healable === true);

  await fs.mkdir(out, { recursive: true });
  await fs.mkdir(path.join(out, 'self-healable-errors'), { recursive: true });

  // ---- index.tsv (every error + selfheal page) ----
  const header = ['slug', 'type', 'class', 'area', 'title', 'keywords', 'signature', 'local_ref', 'url'].join('\t');
  const rows = [header];
  for (const p of troubleshooting) {
    const aSlug = p.__areaSlug;
    let localRef = '-';
    if (p.type === 'selfheal') localRef = 'self-healing-playbooks.md';
    else if (p.healable === true) localRef = `self-healable-errors/${classOf(p)}.md`;
    rows.push(
      [
        cell(p.slug),
        cell(p.type),
        cell(p.healClass || '-'),
        cell(aSlug),
        cell(p.title),
        cell(asArray(p.keywords).join('; ')),
        cell(signatureOf(p)),
        cell(localRef),
        cell(urlOf(aSlug, p)),
      ].join('\t'),
    );
  }
  await fs.writeFile(path.join(out, 'index.tsv'), rows.join('\n') + '\n');

  // ---- self-healing-playbooks.md (selfheal, grouped by class) ----
  await fs.writeFile(
    path.join(out, 'self-healing-playbooks.md'),
    normalizeProse(
      renderGrouped(
        'Self-healing CI playbooks',
        'Transient and mechanical failures that should never reach a human: what they look like, ' +
          'the manual fix, and how a self-healing runner automates them. Grouped by failure class.',
        selfheal,
        renderSelfhealPage,
      ),
    ),
  );

  // ---- self-healable-errors/<class>.md (healable errors, one file per class) ----
  const byClass = new Map();
  for (const p of healableErrors) {
    const c = classOf(p);
    if (!byClass.has(c)) byClass.set(c, []);
    byClass.get(c).push(p);
  }
  const classOrder = [...HEAL_CLASSES, 'other'].filter((c) => byClass.has(c));
  for (const c of classOrder) {
    const list = byClass.get(c);
    await fs.writeFile(
      path.join(out, 'self-healable-errors', `${c}.md`),
      normalizeProse(
        renderGrouped(
          `${CLASS_TITLES[c] || c}: self-healable errors`,
          `Errors whose failure class is **${c}**: transient or mechanical, recoverable by a retry ` +
            `with the right remediation. Each entry has the durable fix and the canonical writeup.`,
          list,
          renderErrorPage,
        ),
      ),
    );
  }

  // ---- console summary ----
  const counts = classOrder.map((c) => `${c}:${byClass.get(c).length}`).join(', ');
  console.log(`ci-doctor knowledge generated into ${path.relative(REPO_ROOT, out)}/`);
  console.log(`  index.tsv:                ${troubleshooting.length} pages (error + selfheal)`);
  console.log(`  self-healing-playbooks.md: ${selfheal.length} selfheal pages`);
  console.log(`  self-healable-errors/*.md: ${healableErrors.length} healable errors (${counts})`);
  console.log(`  long tail (link/fetch):    ${troubleshooting.length - selfheal.length - healableErrors.length} non-healable errors`);
}

function renderGrouped(title, intro, list, renderer) {
  const byClass = new Map();
  for (const p of list) {
    const c = classOf(p);
    if (!byClass.has(c)) byClass.set(c, []);
    byClass.get(c).push(p);
  }
  let md = `# ${title}\n\n${intro}\n\n`;
  md += `> Generated from Latchkey Learn (https://latchkey.dev/learn). Do not edit by hand; ` +
    `run \`node scripts/generate-skill.mjs\` to regenerate.\n\n`;
  const order = [...HEAL_CLASSES, 'other'].filter((c) => byClass.has(c));
  for (const c of order) {
    md += `## ${CLASS_TITLES[c] || c}\n\n`;
    for (const p of byClass.get(c)) md += renderer(p, p.__areaSlug) + '\n';
  }
  return md.trimEnd() + '\n';
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
