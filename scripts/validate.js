/** Checks the slash command payload against Discord's limits, docs freshness, and presets. Run: npm run validate */
const fs = require('fs');
const path = require('path');

const NAME_RE = /^[-_\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u;

function size(node) {
  let n = (node.name?.length || 0) + (node.description?.length || 0);
  for (const c of node.choices || []) n += String(c.name).length + String(c.value).length;
  for (const o of node.options || []) n += size(o);
  return n;
}

function walk(node, where, out) {
  const here = `${where}/${node.name}`;
  if (!NAME_RE.test(node.name) || node.name !== node.name.toLowerCase()) out.push(`${here}: invalid name`);
  if (!node.description || node.description.length > 100) out.push(`${here}: description must be 1-100 characters (${node.description?.length})`);
  const opts = node.options || [];
  if (opts.length > 25) out.push(`${here}: ${opts.length} options (max 25)`);
  const seen = new Set();
  let optional = false;
  for (const o of opts) {
    if (seen.has(o.name)) out.push(`${here}: duplicate name "${o.name}"`);
    seen.add(o.name);
    if (o.type === 1 || o.type === 2) { walk(o, here, out); continue; }
    if (o.required && optional) out.push(`${here}: required option "${o.name}" comes after an optional one`);
    if (!o.required) optional = true;
    if (!NAME_RE.test(o.name) || o.name !== o.name.toLowerCase()) out.push(`${here}: invalid option name "${o.name}"`);
    if (!o.description || o.description.length > 100) out.push(`${here}/${o.name}: option description must be 1-100 characters (${o.description?.length})`);
    if (o.choices && o.choices.length > 25) out.push(`${here}/${o.name}: too many choices`);
  }
}

function validatePayload(body) {
  const out = [];
  if (body.length > 100) out.push(`${body.length} top-level commands (max 100)`);
  const names = new Set();
  for (const cmd of body) {
    if (names.has(cmd.name)) out.push(`duplicate command "${cmd.name}"`);
    names.add(cmd.name);
    walk(cmd, '', out);
    const total = size(cmd);
    if (total > 8000) out.push(`/${cmd.name}: ${total} characters of names and descriptions (Discord max 8000)`);
  }
  return out;
}

function checkDocsAndPresets() {
  const problems = [];
  const root = path.join(__dirname, '..');
  const gen = require('./generate-config-docs');
  const expected = {
    'MASTER_CONFIG_GUIDE.md': gen.buildMarkdown(),
    'master-config.schema.json': JSON.stringify(gen.buildJsonSchema(), null, 2) + '\n',
    'master-config.example.json': JSON.stringify(gen.buildExample(), null, 2) + '\n',
    'master-config.minimal.json': JSON.stringify(gen.buildMinimal(), null, 2) + '\n',
  };
  for (const [name, content] of Object.entries(expected)) {
    const p = path.join(root, name);
    if (!fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== content) {
      problems.push(`${name} is out of date with src/core/configSchema.js. Run: node scripts/generate-config-docs.js`);
    }
  }

  const { validateConfig } = require('../src/core/configSchema');
  const presetsDir = path.join(root, 'presets');
  if (fs.existsSync(presetsDir)) {
    for (const f of fs.readdirSync(presetsDir).filter((x) => x.endsWith('.json'))) {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(presetsDir, f), 'utf8'));
        const errs = validateConfig(data);
        for (const e of errs) problems.push(`presets/${f}: ${e}`);
      } catch (err) {
        problems.push(`presets/${f}: invalid JSON (${err.message})`);
      }
    }
  }
  const { validateBuildLayout } = require('../src/core/ai/buildSchema');
  const buildsDir = path.join(presetsDir, 'builds');
  if (fs.existsSync(buildsDir)) {
    for (const f of fs.readdirSync(buildsDir).filter((x) => x.endsWith('.json'))) {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(buildsDir, f), 'utf8'));
        const res = validateBuildLayout(data);
        for (const e of res.errors) problems.push(`presets/builds/${f}: ${e}`);
      } catch (err) {
        problems.push(`presets/builds/${f}: invalid JSON (${err.message})`);
      }
    }
  }
  return problems;
}

module.exports = { validatePayload, size, checkDocsAndPresets };

if (require.main === module) {
  const registry = require('../src/core/registry');
  registry.loadAll();
  const body = registry.slashPayload();
  const problems = [...validatePayload(body), ...checkDocsAndPresets()];
  const subs = [...registry.commands.values()].filter((d) => !d.hidden).reduce((n, d) => n + (d.subs ? d.subs.length : 1), 0);
  console.log(`Top-level slash commands: ${body.length} / 100   (${subs} commands in total)`);
  for (const cmd of body) if (cmd.options?.some((o) => o.type === 1 || o.type === 2)) console.log(`  /${cmd.name}: ${size(cmd)} / 8000`);
  if (problems.length) { console.error('PROBLEMS:\n - ' + problems.join('\n - ')); process.exit(1); }
  console.log('OK: everything is within Discord limits, docs are up to date, and presets are valid.');
}
