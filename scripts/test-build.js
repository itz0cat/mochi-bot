const assert = require('assert');
const { ChannelType, PermissionFlagsBits: P } = require('discord.js');
const { db, kv } = require('../src/core/db');
const { extractJsonObject, generateAndValidate } = require('../src/core/ai/extract');
const { validateBuildLayout } = require('../src/core/ai/buildSchema');
const { buildSystemPrompt, wrapUserPrompt } = require('../src/core/ai/systemPrompt');
const builder = require('../src/core/builder');

const GID = '888000111222333444';

function makeMockGuild() {
  const roles = new Map();
  roles.set(GID, { id: GID, name: '@everyone' });
  const channels = new Map();
  let nextId = 100000000000000000n;

  const makeCache = (map) => ({
    get: (id) => map.get(id),
    find: (fn) => [...map.values()].find(fn),
    values: () => map.values(),
  });

  const guild = {
    id: GID,
    ownerId: '111',
    roles: {
      everyone: { id: GID },
      cache: makeCache(roles),
      fetch: async (id) => roles.get(id) || null,
      create: async (opts) => {
        const id = String(++nextId);
        const obj = { id, ...opts, delete: async () => { roles.delete(id); } };
        roles.set(id, obj);
        return obj;
      },
    },
    channels: {
      cache: makeCache(channels),
      fetch: async (id) => channels.get(id) || null,
      create: async (opts) => {
        const id = String(++nextId);
        const obj = {
          id,
          ...opts,
          parentId: opts.parent || null,
          isTextBased: () => opts.type === ChannelType.GuildText,
          send: async () => ({ id: String(++nextId) }),
          delete: async () => { channels.delete(id); },
        };
        channels.set(id, obj);
        return obj;
      },
    },
    members: {
      me: { permissions: { has: (p) => p === P.ManageRoles || p === P.ManageChannels } },
    },
  };
  return { guild, roles, channels };
}

function cleanup() {
  db.prepare('DELETE FROM build_runs WHERE guild_id = ?').run(GID);
  kv.wipe(GID);
}

(async () => {
  cleanup();

  // 1. Extraction strips <think>, markdown fences, and trailing text
  const messy = `<think>Let me design this carefully.</think>\n\`\`\`json\n{"version":1,"roles":[],"categories":[{"key":"main","name":"Main","channels":[{"key":"chat","name":"general","type":"text"}]}]}\n\`\`\`\nHope this helps!`;
  const extracted = extractJsonObject(messy);
  assert.ok(extracted && extracted.version === 1, 'Should extract valid JSON from messy output');

  // 2. Invalid JSON triggers retry with errors, then succeeds (or falls back)
  let calls = 0;
  const mockRetryClient = {
    chat: async (msgs) => {
      calls++;
      if (calls === 1) return '{"version":2,"roles":"bad"}';
      assert.ok(msgs.some((m) => m.content.includes('failed validation')), 'Retry should include validation errors');
      return JSON.stringify({ version: 1, roles: [], categories: [{ key: 'c1', name: 'Main', channels: [{ key: 'ch1', name: 'chat', type: 'text' }] }] });
    },
  };
  const retried = await generateAndValidate({
    client: mockRetryClient,
    systemPrompt: buildSystemPrompt(),
    userPrompt: wrapUserPrompt('simple server'),
  });
  assert.strictEqual(retried.ok, true, 'Retry should succeed on second attempt');
  assert.strictEqual(retried.attempts, 2);

  // 3. Dangerous permissions stripped & prompt injection cannot produce them
  const injectedLayout = {
    version: 1,
    roles: [{ key: 'r1', name: 'Hacker @everyone https://evil.com', permissions: ['ViewChannel', 'Administrator', 'ManageGuild', 'ManageRoles'] }],
    categories: [{ key: 'c1', name: 'General', channels: [{ key: 'ch1', name: 'chat', type: 'text' }] }],
  };
  const { layout: safeLayout, stripped } = builder.stripDangerousPerms(injectedLayout, false);
  assert.deepStrictEqual(safeLayout.roles[0].permissions, ['ViewChannel']);
  assert.strictEqual(stripped.length, 3, 'Should strip Administrator, ManageGuild, ManageRoles');
  assert.ok(!safeLayout.roles[0].name.includes('@everyone') && !safeLayout.roles[0].name.includes('https://'), 'Sanitize should strip mentions and URLs');

  // 4. Caps enforcement rejects oversized layout
  const tooManyRoles = Array.from({ length: 26 }, (_, i) => ({ key: `r${i}`, name: `Role ${i}` }));
  const capCheck = validateBuildLayout({ version: 1, roles: tooManyRoles, categories: [] });
  assert.strictEqual(capCheck.ok, false, 'Should reject > 25 roles');

  // 5. Executor builds in order, reuses existing names, resolves placeholders, and undo only deletes created objects
  const { guild, roles, channels } = makeMockGuild();
  // Pre-existing role that should be reused and NOT deleted on undo
  const preExisting = await guild.roles.create({ name: 'ExistingMod' });

  const layout = {
    version: 1,
    roles: [
      { key: 'ex', name: 'ExistingMod', permissions: ['ViewChannel'] },
      { key: 'newr', name: 'Member', color: '#1FB5A0', permissions: ['ViewChannel', 'SendMessages'] },
    ],
    categories: [
      {
        key: 'info',
        name: 'Info',
        channels: [
          { key: 'welcome', name: 'welcome', type: 'text' },
          { key: 'logs', name: 'server-logs', type: 'text' },
        ],
      },
    ],
    kat: {
      welcome: { on: true, channel: '{channel:welcome}' },
      logs: { channel: '{channel:logs}' },
      staff: { modRole: '{role:ex}' },
    },
  };

  const res = await builder.executeBuild({
    client: {},
    guild,
    userId: '111',
    prompt: 'test',
    layout,
    delayMs: 0,
  });
  assert.strictEqual(res.createdIds.roles.length, 1, 'Should create 1 new role and reuse ExistingMod');
  assert.strictEqual(res.reused.length, 1);
  const welcomeCfg = kv.get(GID, 'welcome', {});
  assert.ok(/^\d+$/.test(welcomeCfg.channel), 'Welcome channel placeholder should resolve to real ID');

  const undoRes = await builder.undoLastBuild(guild, 0);
  assert.strictEqual(undoRes.stats.roles, 1, 'Undo should delete only the 1 created role');
  assert.ok(roles.has(preExisting.id), 'Undo must NOT delete pre-existing role');
  assert.strictEqual(channels.size, 0, 'Undo should delete created category and channels');

  cleanup();
  console.log('ALL BUILD TESTS PASSED!');
})();
