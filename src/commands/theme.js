const { UserError } = require('../core/context');
const theme = require('../core/theme');
const ui = require('../core/ui');

function assertServerOwner(ctx) {
  if (!ctx.guild) throw new UserError('Server only', 'Themes can only be changed inside a server.');
  if (ctx.guild.ownerId !== ctx.author.id) {
    throw new UserError('Server owner only', "Only the server owner can change Kat's theme.");
  }
}

function validateForegroundHex(name, raw) {
  const hex = theme.parseHex(raw);
  if (hex === null) {
    throw new UserError('Invalid hex color', `**${name}** (\`${raw}\`) is not a valid hex color.`, 'Use #RGB or #RRGGBB, like #1FB5A0.');
  }
  if (name !== 'background' && theme.contrastRatio(hex, 0x2b2d31) < 2.2) {
    throw new UserError(
      'Color too dark / unreadable',
      `**${name}** (\`${theme.fmtHex(hex)}\`) has too little contrast against Discord's dark background (\`#2B2D31\`).`,
      'Pick a brighter color so embeds stay readable.'
    );
  }
  return hex;
}

function previewEmbeds(t, guild) {
  return [
    ui.ok('Success sample', 'This is how success messages look with this theme.', { guild, color: t.soft, icon: t.emoji.ok }),
    ui.err('Error sample', 'This is how error messages look with this theme.', { guild, color: t.error, icon: t.emoji.err }),
    ui.warn('Warning sample', 'This is how warning messages look with this theme.', { guild, color: t.highlight, icon: t.emoji.warn }),
    ui.info('Info sample', 'This is how info & default messages look with this theme.', { guild, color: t.primary, icon: t.emoji.info }),
  ];
}

module.exports = {
  category: { key: 'config', label: 'Config', emoji: '⚙️', desc: 'Prefix, welcome messages, staff roles, theme and command toggles' },
  commands: [{
    name: 'theme',
    aliases: ['themes', 'palette', 'appearance', 'colors'],
    defaultSub: 'view',
    description: "Customize Kat's colors and icons for this server (server owner only)",
    subs: [
      {
        name: 'view',
        description: 'View the current server theme',
        async run(ctx) {
          assertServerOwner(ctx);
          const raw = theme.getRaw(ctx.guild.id);
          await ctx.reply(ui.card({
            icon: '🎨',
            title: `${ctx.guild.name} Theme (${raw.preset})`,
            token: 'primary',
            guild: ctx.guild,
            fields: [
              { name: 'Primary (info)', value: `\`${raw.colors.primary}\``, inline: true },
              { name: 'Soft (success)', value: `\`${raw.colors.soft}\``, inline: true },
              { name: 'Highlight (warn)', value: `\`${raw.colors.highlight}\``, inline: true },
              { name: 'Error', value: `\`${raw.colors.error}\``, inline: true },
              { name: 'Background', value: `\`${raw.colors.background}\``, inline: true },
              { name: 'Icons', value: `${raw.emoji.ok} ${raw.emoji.err} ${raw.emoji.warn} ${raw.emoji.info}`, inline: true },
            ],
            hint: 'Use /theme set, /theme custom, /theme emoji, or /theme preview.',
          }), { ephemeral: true });
        },
      },
      {
        name: 'set',
        description: 'Apply a built-in theme preset',
        options: [
          {
            name: 'preset',
            type: 'string',
            required: true,
            description: 'Theme preset name',
            choices: [
              ['Teal Night (default)', 'teal-night'],
              ['Dark Lime', 'dark-lime'],
              ['Sunset Dark', 'sunset-dark'],
            ],
          },
        ],
        async run(ctx) {
          assertServerOwner(ctx);
          const preset = ctx.str('preset');
          const p = theme.PRESETS[preset];
          const t = theme.set(ctx.guild.id, {
            preset,
            colors: {
              background: theme.fmtHex(p.background),
              primary: theme.fmtHex(p.primary),
              soft: theme.fmtHex(p.soft),
              highlight: theme.fmtHex(p.highlight),
              error: theme.fmtHex(p.error),
            },
          });
          await ctx.reply({ embeds: [ui.ok('Theme updated', `Applied preset **${preset}**.`, { guild: ctx.guild }), ...previewEmbeds(t, ctx.guild)] }, { ephemeral: true });
        },
      },
      {
        name: 'custom',
        description: 'Set custom hex colors (#RGB or #RRGGBB)',
        options: [
          { name: 'primary', type: 'string', description: 'Primary / info hex color' },
          { name: 'soft', type: 'string', description: 'Soft / success hex color' },
          { name: 'highlight', type: 'string', description: 'Highlight / warning hex color' },
          { name: 'error', type: 'string', description: 'Error hex color' },
          { name: 'background', type: 'string', description: 'Background surface hex color' },
        ],
        async run(ctx) {
          assertServerOwner(ctx);
          const colorsPatch = {};
          for (const key of ['primary', 'soft', 'highlight', 'error', 'background']) {
            const val = ctx.str(key);
            if (val) colorsPatch[key] = theme.fmtHex(validateForegroundHex(key, val));
          }
          if (!Object.keys(colorsPatch).length) {
            throw new UserError('No colors given', 'Provide at least one hex color like `primary:#1FB5A0`.');
          }
          const t = theme.set(ctx.guild.id, { preset: 'custom', colors: colorsPatch });
          await ctx.reply({ embeds: [ui.ok('Custom theme saved', 'Updated your server colors.', { guild: ctx.guild }), ...previewEmbeds(t, ctx.guild)] }, { ephemeral: true });
        },
      },
      {
        name: 'emoji',
        description: 'Override the status icons (ok, err, warn, info)',
        options: [
          { name: 'ok', type: 'string', max: 40, description: 'Success icon' },
          { name: 'err', type: 'string', max: 40, description: 'Error icon' },
          { name: 'warn', type: 'string', max: 40, description: 'Warning icon' },
          { name: 'info', type: 'string', max: 40, description: 'Info icon' },
        ],
        async run(ctx) {
          assertServerOwner(ctx);
          const emojiPatch = {};
          for (const k of ['ok', 'err', 'warn', 'info']) {
            const v = ctx.str(k);
            if (v) emojiPatch[k] = v.trim();
          }
          if (!Object.keys(emojiPatch).length) {
            throw new UserError('No icons given', 'Provide at least one icon (`ok`, `err`, `warn`, or `info`).');
          }
          theme.set(ctx.guild.id, { emoji: emojiPatch });
          await ctx.reply(ui.ok('Theme icons updated', 'Your custom status icons are now active.', { guild: ctx.guild }), { ephemeral: true });
        },
      },
      {
        name: 'reset',
        description: 'Reset the server theme back to Teal Night defaults',
        async run(ctx) {
          assertServerOwner(ctx);
          theme.reset(ctx.guild.id);
          await ctx.reply(ui.ok('Theme reset', 'Restored the default **Teal Night** theme.', { guild: ctx.guild }), { ephemeral: true });
        },
      },
      {
        name: 'preview',
        description: 'Preview sample ok, error, warning and info embeds without saving',
        options: [
          {
            name: 'preset',
            type: 'string',
            description: 'Optional preset to preview',
            choices: [
              ['Teal Night', 'teal-night'],
              ['Dark Lime', 'dark-lime'],
              ['Sunset Dark', 'sunset-dark'],
            ],
          },
        ],
        async run(ctx) {
          assertServerOwner(ctx);
          const preset = ctx.str('preset');
          const t = preset && theme.PRESETS[preset]
            ? { ...theme.PRESETS[preset], emoji: theme.get(ctx.guild.id).emoji }
            : theme.get(ctx.guild.id);
          await ctx.reply({ embeds: previewEmbeds(t, ctx.guild) }, { ephemeral: true });
        },
      },
    ],
  }],
};
