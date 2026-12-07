const fs = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');
const { UserError } = require('../core/context');
const mc = require('../core/masterConfig');
const ui = require('../core/ui');

module.exports = {
  category: { key: 'config', label: 'Config', emoji: '⚙️', desc: 'Prefix, welcome messages, staff roles and command toggles' },
  commands: [{
    name: 'masterconfig',
    aliases: ['mc', 'preset', 'configpreset', 'mconfig'],
    defaultSub: 'guide',
    description: 'Import or export a complete Master Configuration JSON preset for the entire bot',
    perms: ['Administrator'],
    subs: [
      {
        name: 'import',
        description: 'Upload a Master Configuration .json file to configure the entire bot at once',
        options: [{ name: 'file', type: 'file', required: true, description: 'Master configuration .json file' }],
        async run(ctx) {
          const file = ctx.interaction?.options?.getAttachment?.('file') || ctx.message?.attachments?.first();
          if (!file) throw new UserError('Missing file', 'Attach a `.json` Master Configuration file.');
          if (file.size > 512_000) throw new UserError('File too large', 'Config JSON must be under 512 KB.');
          const res = await fetch(file.url).catch(() => null);
          if (!res || !res.ok) throw new UserError('Download failed', 'Could not download the uploaded JSON file.');
          const raw = await res.text();
          const applied = mc.importConfig(ctx.guild.id, raw);
          await ctx.reply(ui.ok('Master Configuration Applied!', `Updated **${applied.length}** modules:\n${applied.map((s) => `• \`${s}\``).join('\n')}`), { ephemeral: true });
        },
      },
      {
        name: 'export',
        description: 'Download your server\'s complete current configuration as a Master JSON file',
        async run(ctx) {
          const data = mc.exportConfig(ctx.guild.id);
          const buf = Buffer.from(JSON.stringify(data, null, 2), 'utf8');
          const att = new AttachmentBuilder(buf, { name: `mochi-master-${ctx.guild.id}.json` });
          await ctx.reply({
            embeds: [ui.ok('Master Configuration Exported', 'Edit any field in this JSON and re-upload it with `/masterconfig import`.')],
            files: [att],
          }, { ephemeral: true });
        },
      },
      {
        name: 'guide',
        description: 'Download the Master Configuration AI Guide (MASTER_CONFIG_GUIDE.md)',
        async run(ctx) {
          const guidePath = path.join(__dirname, '..', '..', 'MASTER_CONFIG_GUIDE.md');
          const files = fs.existsSync(guidePath) ? [new AttachmentBuilder(guidePath, { name: 'MASTER_CONFIG_GUIDE.md' })] : [];
          await ctx.reply({
            embeds: [ui.card({
              icon: '📘',
              title: 'Master Configuration Guide',
              desc: [
                'Give the attached `MASTER_CONFIG_GUIDE.md` to any AI and ask it to generate a `.json` preset for your server.',
                'Then upload the generated `.json` with `/masterconfig import` (or `.mc import`) to configure **everything** at once — including hidden/advanced options!',
              ].join('\n'),
              color: ui.colors.strawberry,
            })],
            files,
          }, { ephemeral: true });
        },
      },
    ],
  }],
};
