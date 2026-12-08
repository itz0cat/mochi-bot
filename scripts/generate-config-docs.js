const fs = require('fs');
const path = require('path');
const { SCHEMA } = require('../src/core/configSchema');

const ROOT = path.join(__dirname, '..');

function setAtPath(obj, pathStr, val) {
  const parts = pathStr.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = val;
}

function buildExample() {
  const out = {};
  for (const d of SCHEMA) {
    setAtPath(out, d.path, d.example !== undefined ? d.example : d.default);
  }
  return out;
}

function buildMinimal() {
  return {
    version: 1,
    prefix: '.',
    theme: { preset: 'teal-night' },
    automod: {
      action: 'timeout',
      timeoutMins: 10,
      filters: { spam: { on: true, limit: 5, window: 5 }, invite: { on: true } },
    },
  };
}

function buildJsonSchema() {
  const props = {};
  const mapType = (d) => {
    if (d.type === 'bool') return { type: 'boolean' };
    if (d.type === 'int') return { type: 'integer', ...(d.min != null ? { minimum: d.min } : {}), ...(d.max != null ? { maximum: d.max } : {}) };
    if (d.type === 'enum') return { type: 'string', enum: d.enum };
    if (d.type === 'array') return { type: 'array' };
    if (d.type === 'object') return { type: 'object' };
    if (d.type === 'id_or_null' || d.type === 'string_or_null' || d.type === 'embed_or_null') return { type: ['string', 'object', 'null'] };
    return { type: 'string' };
  };
  for (const d of SCHEMA) {
    const top = d.path.split('.')[0];
    if (!props[top]) props[top] = { type: 'object', properties: {} };
    if (d.path === top) {
      props[top] = { ...mapType(d), description: d.description };
    } else {
      props[top].properties[d.path.slice(top.length + 1)] = { ...mapType(d), description: d.description };
    }
  }
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: 'Kat Bot Master Configuration',
    type: 'object',
    properties: props,
  };
}

function buildMarkdown() {
  const groups = new Map();
  for (const d of SCHEMA) {
    const mod = d.path.includes('.') ? d.path.split('.')[0] : 'core';
    if (!groups.has(mod)) groups.set(mod, []);
    groups.get(mod).push(d);
  }

  const lines = [
    '# Kat Bot — Master Configuration Guide',
    '',
    '> Auto-generated from `src/core/configSchema.js` via `node scripts/generate-config-docs.js`. Do not edit by hand.',
    '',
    '## Overview',
    'The Master Configuration system lets you export, validate, diff, import, backup, and restore **every per-guild setting** in Kat using a single `.json` file.',
    '',
    '## How Import & Export Work',
    '- **Export current config:** `/masterconfig export` (or `.mc export`) downloads `kat-master-<guildId>.json`.',
    '- **Dry run / Diff:** `/masterconfig import file:<json> dry_run:true` or `/masterconfig diff file:<json>` previews changed sections without saving.',
    '- **Apply atomically:** `/masterconfig import file:<json>` validates **all** keys before writing anything. If any key fails, nothing is applied.',
    '- **Automatic backup & restore:** Every import automatically saves the previous config. Run `/masterconfig restore` to roll back.',
    '- **Theme protection:** The `theme` section is applied **only** if the importer is the server owner (`guild.ownerId`). Otherwise it is skipped with `theme skipped: server owner only`.',
    '',
    '## Merge vs Replace (`mode`)',
    '- `mode: "merge"` (default): Objects are deep-merged over existing settings; arrays (`words`, `blacklist`, `formQuestions`, `categories`, etc.) replace the target array.',
    '- `mode: "replace"`: Each section present in the JSON completely replaces the server\'s stored section.',
    '- Legacy aliases `giveaway` → `events` and `logging` → `logs` (plus `logs.ignored` / `logs.ignoredChannels` → `logs.ignore`) are migrated automatically.',
    '',
    '## Validation Rules',
    '- Discord IDs (`id_or_null`, `id`): 15–22 digit numeric strings (or `null` where allowed). Placeholder strings like `"ROLE_ID_OR_NULL"` or `"CHANNEL_ID"` are rejected.',
    '- Colors: `#RGB`, `#RRGGBB` (case-insensitive), or 24-bit integer.',
    '- URLs (`image`, `thumbnail`): must start with `http://` or `https://`.',
    '- Length limits: embed `title` ≤ 256, `description` ≤ 4000, `footer` ≤ 2048, `fields` ≤ 25, `buttonLabel` ≤ 80, `formQuestions` ≤ 5.',
    '',
    '## Placeholder Reference',
    '| Placeholder | Replaced With | Where It Works |',
    '|---|---|---|',
    '| `{user}` / `{mention}` | Member mention (`<@id>`) | Welcome, Goodbye, DM, `ticket.openEmbed` |',
    '| `{username}` / `{tag}` | Username | Welcome, Goodbye, DM, `ticket.openEmbed` |',
    '| `{server}` | Server name | Welcome, Goodbye, DM, `customcmds`, `autoresponders` |',
    '| `{count}` | Server member count | Welcome, Goodbye |',
    '| `{num}` / `{note}` | Ticket number / form answers | `ticket.openEmbed` |',
    '| `{prize}` / `{winners}` / `{ends}` / `{host}` / `{entries}` / `{requirements}` | Giveaway values | Custom giveaway embeds |',
    '',
    '## Duration & Color Formats',
    '- **Durations:** `10s`, `30m`, `6h`, `2d`, `1w`.',
    '- **Colors:** `#1FB5A0`, `#F2C14E`, `#E4572E` (or `#RGB` shorthand).',
    '',
    '## Module Reference Tables',
    '',
  ];

  const allowed = (d) => {
    if (d.enum) return d.enum.join(', ');
    if (d.min != null || d.max != null) return `${d.min ?? '-∞'} .. ${d.max ?? '∞'}`;
    if (d.type === 'bool') return '`true` / `false`';
    if (d.type === 'id_or_null') return 'Discord ID or `null`';
    if (d.type === 'color') return '`#RGB`, `#RRGGBB`, or int';
    return d.type;
  };

  for (const [mod, defs] of groups) {
    lines.push(`### \`${mod}\``);
    lines.push('| Key | Type | Default | Allowed values | What it does | Example |');
    lines.push('|---|---|---|---|---|---|');
    for (const d of defs) {
      const defStr = `\`${JSON.stringify(d.default)}\``;
      const exStr = `\`${JSON.stringify(d.example !== undefined ? d.example : d.default)}\``;
      lines.push(`| \`${d.path}\` | \`${d.type}\` | ${defStr} | ${allowed(d)} | ${d.description} (${d.usedBy}) | ${exStr} |`);
    }
    lines.push('');
  }

  lines.push('## Common Mistakes');
  lines.push('- Leaving placeholder text like `"ROLE_ID_OR_NULL"` instead of `null` or a real 17–19 digit Discord ID.');
  lines.push('- Putting more than 5 items in `ticket.formQuestions` (Discord modals allow max 5 inputs).');
  lines.push('- Including a `theme` block when someone other than the server owner runs `/masterconfig import` (Kat skips `theme` and applies the rest).');
  lines.push('- Trailing commas or comments inside `.json` files.');
  lines.push('');

  return lines.join('\n');
}

function generate() {
  const files = {
    'MASTER_CONFIG_GUIDE.md': buildMarkdown(),
    'master-config.schema.json': JSON.stringify(buildJsonSchema(), null, 2) + '\n',
    'master-config.example.json': JSON.stringify(buildExample(), null, 2) + '\n',
    'master-config.minimal.json': JSON.stringify(buildMinimal(), null, 2) + '\n',
  };
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(ROOT, name), content, 'utf8');
  }
  return files;
}

if (require.main === module) {
  generate();
  console.log('Generated MASTER_CONFIG_GUIDE.md, master-config.schema.json, master-config.example.json, master-config.minimal.json');
}

module.exports = { generate, buildMarkdown, buildJsonSchema, buildExample, buildMinimal };
