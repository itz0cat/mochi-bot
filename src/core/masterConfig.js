const { kv } = require('./db');
const { UserError } = require('./context');
const { mergeDeep } = require('./util');
const { defaultPrefix } = require('../config');
const { validateConfig } = require('./configSchema');
const T = require('./tickets');
const G = require('./giveaways');
const V = require('./verification');
const A = require('./automod');
const I = require('./invites');
const logger = require('./logger');
const subverify = require('./subverify');
const theme = require('./theme');

const SECTIONS = [
  'prefix', 'prefixes', 'timezone', 'dateFormat', 'footerText', 'theme', 'staff',
  'welcome', 'ticket', 'events', 'verification', 'automod', 'invites', 'moderation',
  'subverify', 'logs', 'modlog', 'stickyRoles', 'stickies', 'autoresponders',
  'customcmds', 'hlblocks', 'disabled', 'commandSettings', 'build',
];

function exportConfig(guildId) {
  return {
    version: 1,
    prefix: kv.get(guildId, 'prefix', defaultPrefix),
    prefixes: kv.get(guildId, 'prefixes', [defaultPrefix]),
    timezone: kv.get(guildId, 'timezone', 'UTC'),
    dateFormat: kv.get(guildId, 'dateFormat', 'YYYY-MM-DD HH:mm'),
    footerText: kv.get(guildId, 'footerText', ''),
    theme: theme.getRaw(guildId),
    staff: kv.get(guildId, 'staff', { modRole: null, adminRole: null }),
    welcome: kv.get(guildId, 'welcome', {}),
    ticket: T.cfg(guildId),
    events: G.cfg(guildId),
    verification: V.cfg(guildId),
    automod: A.cfg(guildId),
    invites: I.cfg(guildId),
    moderation: kv.get(guildId, 'moderation', { defaultReason: 'No reason provided', dmOnPunish: true, warnExpiryDays: 0, maxPurge: 100 }),
    subverify: subverify.cfg(guildId),
    logs: logger.config(guildId),
    modlog: kv.get(guildId, 'modlog', null),
    stickyRoles: kv.get(guildId, 'sticky', []),
    stickies: kv.get(guildId, 'stickies', {}),
    autoresponders: kv.get(guildId, 'autoresponders', []),
    customcmds: kv.get(guildId, 'customcmds', {}),
    hlblocks: kv.get(guildId, 'hlblocks', {}),
    disabled: kv.get(guildId, 'disabled', []),
    commandSettings: kv.get(guildId, 'commandSettings', {}),
    build: kv.get(guildId, 'build', { enabled: true, cooldownMinutes: 5, dailyCap: 10, defaultStyle: 'clean', maxRoles: 25, maxCategories: 8, maxChannels: 40, allowElevatedPermissions: false }),
  };
}

function migrateInput(raw) {
  const data = { ...raw };
  if (data.giveaway && !data.events) {
    data.events = data.giveaway;
    delete data.giveaway;
  }
  if (data.logging && !data.logs) {
    data.logs = data.logging;
    delete data.logging;
  }
  if (data.logs && typeof data.logs === 'object') {
    const l = { ...data.logs };
    if (l.default && !l.channel) { l.channel = l.default; delete l.default; }
    if (Array.isArray(l.ignored) && !l.ignore) { l.ignore = l.ignored; delete l.ignored; }
    if (Array.isArray(l.ignoredChannels) && !l.ignore) { l.ignore = l.ignoredChannels; delete l.ignoredChannels; }
    data.logs = l;
  }
  return data;
}

function computeDiff(current, next) {
  const changes = [];
  for (const key of SECTIONS) {
    if (!(key in next)) continue;
    const a = JSON.stringify(current[key]);
    const b = JSON.stringify(next[key]);
    if (a !== b) changes.push(key);
  }
  return changes;
}

function importConfig(guildId, raw, { actorId = null, guildOwnerId = null, mode = 'merge', dryRun = false } = {}) {
  let parsed;
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    throw new UserError('Invalid JSON', 'The uploaded master configuration file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new UserError('Invalid config', 'Expected a JSON object at the root.');
  }

  const data = migrateInput(parsed);
  const errors = validateConfig(data);
  if (errors.length) {
    const preview = errors.slice(0, 12).map((e) => `• \`${e}\``).join('\n');
    const extra = errors.length > 12 ? `\n...and **${errors.length - 12}** more.` : '';
    throw new UserError('Validation failed (nothing applied)', `${preview}${extra}`, 'Fix the listed paths in your JSON and re-upload.');
  }

  const current = exportConfig(guildId);
  const changedSections = computeDiff(current, data);
  const notes = [];

  if (data.theme && (!actorId || !guildOwnerId || actorId !== guildOwnerId)) {
    notes.push('theme skipped: server owner only');
  }

  if (dryRun) {
    return { applied: [], changedSections, notes, dryRun: true };
  }

  // Save automatic backup before applying
  kv.set(guildId, 'master_backup', current);

  const applySection = (curVal, patchVal) => (mode === 'replace' ? patchVal : mergeDeep(curVal, patchVal));
  const applied = [];

  if (typeof data.prefix === 'string') { kv.set(guildId, 'prefix', data.prefix.trim()); applied.push('prefix'); }
  if (Array.isArray(data.prefixes)) { kv.set(guildId, 'prefixes', data.prefixes); applied.push('prefixes'); }
  if (typeof data.timezone === 'string') { kv.set(guildId, 'timezone', data.timezone); applied.push('timezone'); }
  if (typeof data.dateFormat === 'string') { kv.set(guildId, 'dateFormat', data.dateFormat); applied.push('dateFormat'); }
  if (typeof data.footerText === 'string') { kv.set(guildId, 'footerText', data.footerText); applied.push('footerText'); }

  if (data.theme && actorId && guildOwnerId && actorId === guildOwnerId) {
    if (mode === 'replace') theme.reset(guildId);
    theme.set(guildId, data.theme);
    applied.push('theme');
  }

  if (data.staff) { kv.set(guildId, 'staff', applySection(current.staff, data.staff)); applied.push('staff'); }
  if (data.welcome) { kv.set(guildId, 'welcome', applySection(current.welcome, data.welcome)); applied.push('welcome'); }
  if (data.ticket) { kv.set(guildId, 'ticket', applySection(T.cfg(guildId), data.ticket)); applied.push('ticket'); }
  if (data.events) { kv.set(guildId, 'giveaway', applySection(G.cfg(guildId), data.events)); applied.push('events'); }
  if (data.verification) { kv.set(guildId, 'verification', applySection(V.cfg(guildId), data.verification)); applied.push('verification'); }
  if (data.automod) { A.save(guildId, applySection(A.cfg(guildId), data.automod)); applied.push('automod'); }
  if (data.invites) { kv.set(guildId, 'invites', applySection(I.cfg(guildId), data.invites)); applied.push('invites'); }
  if (data.moderation) { kv.set(guildId, 'moderation', applySection(current.moderation, data.moderation)); applied.push('moderation'); }
  if (data.subverify) { subverify.setCfg(guildId, applySection(subverify.cfg(guildId), data.subverify)); applied.push('subverify'); }
  if (data.logs) { kv.set(guildId, 'logs', applySection(logger.config(guildId), data.logs)); applied.push('logs'); }
  if (data.modlog !== undefined) {
    if (data.modlog) kv.set(guildId, 'modlog', data.modlog); else kv.del(guildId, 'modlog');
    applied.push('modlog');
  }
  if (Array.isArray(data.stickyRoles)) { kv.set(guildId, 'sticky', data.stickyRoles); applied.push('stickyRoles'); }
  if (data.stickies) { kv.set(guildId, 'stickies', applySection(current.stickies, data.stickies)); applied.push('stickies'); }
  if (Array.isArray(data.autoresponders)) { kv.set(guildId, 'autoresponders', data.autoresponders); applied.push('autoresponders'); }
  if (data.customcmds) { kv.set(guildId, 'customcmds', applySection(current.customcmds, data.customcmds)); applied.push('customcmds'); }
  if (data.hlblocks) { kv.set(guildId, 'hlblocks', applySection(current.hlblocks, data.hlblocks)); applied.push('hlblocks'); }
  if (Array.isArray(data.disabled)) { kv.set(guildId, 'disabled', data.disabled); applied.push('disabled'); }
  if (data.commandSettings) { kv.set(guildId, 'commandSettings', applySection(current.commandSettings, data.commandSettings)); applied.push('commandSettings'); }
  if (data.build) { kv.set(guildId, 'build', applySection(current.build, data.build)); applied.push('build'); }

  if (!applied.length && !notes.length) {
    throw new UserError('Nothing to apply', 'The JSON file did not contain any recognized Kat configuration sections.');
  }
  return { applied, changedSections, notes, dryRun: false };
}

function restoreBackup(guildId, opts) {
  const backup = kv.get(guildId, 'master_backup', null);
  if (!backup) throw new UserError('No backup found', 'A backup is created automatically each time you run /masterconfig import.');
  return importConfig(guildId, backup, { ...opts, mode: 'replace' });
}

function resetSection(guildId, section) {
  const map = {
    prefix: 'prefix', prefixes: 'prefixes', timezone: 'timezone', dateFormat: 'dateFormat', footerText: 'footerText',
    staff: 'staff', welcome: 'welcome', ticket: 'ticket', events: 'giveaway', verification: 'verification',
    automod: 'automod', invites: 'invites', moderation: 'moderation', subverify: 'subverify', logs: 'logs',
    modlog: 'modlog', stickyRoles: 'sticky', stickies: 'stickies', autoresponders: 'autoresponders',
    customcmds: 'customcmds', hlblocks: 'hlblocks', disabled: 'disabled', commandSettings: 'commandSettings', build: 'build',
  };
  if (section === 'all') {
    for (const k of Object.values(map)) kv.del(guildId, k);
    return Object.keys(map);
  }
  if (!map[section]) throw new UserError('Unknown section', `No config section named \`${section}\`.`);
  kv.del(guildId, map[section]);
  return [section];
}

module.exports = { SECTIONS, exportConfig, importConfig, restoreBackup, resetSection, computeDiff };
