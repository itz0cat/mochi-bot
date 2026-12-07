const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const { UserError } = require('../core/context');
const mc = require('../core/masterConfig');
const ui = require('../core/ui');

async function fetchJsonFile(ctx) {
  const file = ctx.interaction?.options?.getAttachment?.('file') || ctx.message?.attachments?.first();
  if (!file) throw new UserError('Missing file', 'Attach a `.json` Master Configuration file.');
  if (file.size > 5_242_880) throw new UserError('File too large', 'Config JSON must be under 5 MB.');
  const res = await fetch(file.url).catch(() => null);
  if (!res || !res.ok) throw new UserError('Download failed', 'Could not download the uploaded JSON file.');
  return res.text();
}

module.exports = {
  category: { key: 'config', label: 'Config', emoji: '⚙️', desc: 'Prefix, welcome messages, staff roles, theme and command toggles' },
  commands: [{
    name: 'masterconfig',
    aliases: ['mc', 'preset', 'configpreset', 'mconfig'],
    defaultSub: 'guide',
    description: 'Import, diff, reset, restore, or export a complete Master Configuration JSON preset',
    perms: ['Administrator'],
    subs: [
      {
        name: 'import',
        description: 'Upload a Master Configuration .json file to configure the bot atomically',
        options: [
          { name: 'file', type: 'file', required: true, description: 'Master configuration .json file' },
          { name: 'mode', type: 'string', description: 'merge (default) or replace', choices: [['Merge (deep-merge objects)', 'merge'], ['Replace sections', 'replace']] },
          { name: 'dry_run', type: 'bool', description: 'Validate and preview changes without saving' },
        ],
        async run(ctx) {
          const raw = await fetchJsonFile(ctx);
          const mode = ctx.str('mode') || 'merge';
          const dryRun = Boolean(ctx.bool('dry_run'));
          const { applied, changedSections, notes } = mc.importConfig(ctx.guild.id, raw, {
            actorId: ctx.author.id,
            guildOwnerId: ctx.guild.ownerId,
            mode,
            dryRun,
          });
          if (dryRun) {
            const diffText = changedSections.length ? changedSections.map((s) => `• \`${s}\``).join('\n') : 'No differences detected.';
            const noteText = notes.length ? `\n\n**Notes:**\n${notes.map((n) => `• ${n}`).join('\n')}` : '';
            return ctx.reply(ui.info('Dry Run Passed (Nothing Saved)', `Sections that would change:\n${diffText}${noteText}`, { guild: ctx.guild }), { ephemeral: true });
          }
          const summary = [
            applied.length ? `Updated **${applied.length}** modules (${mode}):\n${applied.map((s) => `• \`${s}\``).join('\n')}` : 'No modules updated.',
            notes.length ? `\n**Notes:**\n${notes.map((n) => `• ${n}`).join('\n')}` : '',
          ].join('\n');
          await ctx.reply(ui.ok('Master Configuration Applied!', `${summary}\n-# Previous config backed up. Use /masterconfig restore to undo.`, { guild: ctx.guild }), { ephemeral: true });
        },
      },
      {
        name: 'diff',
        description: 'Compare an uploaded JSON preset against your current server config without saving',
        options: [{ name: 'file', type: 'file', required: true, description: 'Master configuration .json file' }],
        async run(ctx) {
          const raw = await fetchJsonFile(ctx);
          const { changedSections, notes } = mc.importConfig(ctx.guild.id, raw, {
            actorId: ctx.author.id,
            guildOwnerId: ctx.guild.ownerId,
            dryRun: true,
          });
          const diffText = changedSections.length ? changedSections.map((s) => `• \`${s}\``).join('\n') : 'Identical to current server config.';
          const noteText = notes.length ? `\n\n**Notes:**\n${notes.map((n) => `• ${n}`).join('\n')}` : '';
          await ctx.reply(ui.info('Configuration Diff', `Changed sections:\n${diffText}${noteText}`, { guild: ctx.guild }), { ephemeral: true });
        },
      },
      {
        name: 'restore',
        description: 'Restore the automatic backup saved before the last /masterconfig import',
        async run(ctx) {
          const { applied, notes } = mc.restoreBackup(ctx.guild.id, { actorId: ctx.author.id, guildOwnerId: ctx.guild.ownerId });
          await ctx.reply(ui.ok('Backup Restored', `Restored **${applied.length}** modules.${notes.length ? `\n${notes.join('\n')}` : ''}`, { guild: ctx.guild }), { ephemeral: true });
        },
      },
      {
        name: 'reset',
        description: 'Reset a specific configuration section (or all) to defaults',
        options: [
          {
            name: 'section', type: 'string', required: true, description: 'Section name or "all"',
            choices: [
              ['All sections', 'all'], ['ticket', 'ticket'], ['events', 'events'], ['verification', 'verification'],
              ['automod', 'automod'], ['welcome', 'welcome'], ['invites', 'invites'], ['logs', 'logs'], ['subverify', 'subverify'],
            ],
          },
        ],
        async run(ctx) {
          const section = ctx.str('section');
          const cleared = mc.resetSection(ctx.guild.id, section);
          await ctx.reply(ui.ok('Configuration Reset', `Reset: ${cleared.map((s) => `\`${s}\``).join(', ')}`, { guild: ctx.guild }), { ephemeral: true });
        },
      },
      {
        name: 'export',
        description: "Download your server's complete current configuration as a Master JSON file",
        async run(ctx) {
          const data = mc.exportConfig(ctx.guild.id);
          const buf = Buffer.from(JSON.stringify(data, null, 2), 'utf8');
          const att = new AttachmentBuilder(buf, { name: `kat-master-${ctx.guild.id}.json` });
          await ctx.reply({
            embeds: [ui.ok('Master Configuration Exported', 'Edit any field in this JSON and re-upload it with `/masterconfig import`.', { guild: ctx.guild })],
            files: [att],
          }, { ephemeral: true });
        },
      },
      {
        name: 'guide',
        description: 'Download the Master Configuration Guide, JSON Schema, and example presets',
        async run(ctx) {
          const root = path.join(__dirname, '..', '..');
          const candidates = ['MASTER_CONFIG_GUIDE.md', 'master-config.schema.json', 'master-config.example.json', 'master-config.minimal.json'];
          const files = candidates
            .map((f) => ({ name: f, full: path.join(root, f) }))
            .filter((x) => fs.existsSync(x.full))
            .map((x) => new AttachmentBuilder(x.full, { name: x.name }));
          await ctx.reply({
            embeds: [ui.card({
              icon: '📘',
              title: 'Master Configuration Guide & Schema',
              desc: [
                'Attached are the generated **Master Config Guide**, **JSON Schema**, **Full Example**, and **Minimal Example**.',
                'Upload any `.json` preset with `/masterconfig import` (supports `dry_run:true` and automatic `/masterconfig restore`).',
              ].join('\n'),
              token: 'primary',
              guild: ctx.guild,
            })],
            files,
          }, { ephemeral: true });
        },
      },
    ],
  }],
};
