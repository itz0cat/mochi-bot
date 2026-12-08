const fs = require('fs');
const path = require('path');
const { UserError } = require('../core/context');
const { db } = require('../core/db');
const { ts, truncate } = require('../core/util');
const { createClient } = require('../core/ai/client');
const { buildSystemPrompt, wrapUserPrompt } = require('../core/ai/systemPrompt');
const { generateAndValidate } = require('../core/ai/extract');
const { validateBuildLayout } = require('../core/ai/buildSchema');
const builder = require('../core/builder');
const buildComp = require('../components/build');
const theme = require('../core/theme');
const ui = require('../core/ui');

const PRESETS_DIR = path.join(__dirname, '..', '..', 'presets', 'builds');

function loadTemplate(name) {
  const file = path.join(PRESETS_DIR, `${name}.json`);
  if (!fs.existsSync(file)) throw new UserError('Template not found', `No build template named \`${name}\`.`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

module.exports = {
  category: { key: 'config', label: 'Config', emoji: '⚙️', desc: 'Server setup, theme, master config and AI builder' },
  commands: [{
    name: 'build',
    aliases: ['serverbuild', 'aibuild', 'architect', 'layout'],
    description: 'AI & template server builder (roles, categories, channels, Kat config)',
    perms: ['Administrator'],
    botPerms: ['ManageRoles', 'ManageChannels'],
    subs: [
      {
        name: 'prompt',
        description: 'Design a server layout using AI and preview before building',
        options: [
          { name: 'prompt', type: 'string', required: true, max: 500, description: 'Describe the server you want to build' },
          { name: 'style', type: 'string', description: 'Channel naming style', choices: [['Clean (emoji┃name)', 'clean'], ['Plain (hyphen-case)', 'plain'], ['Minimal (short)', 'minimal']] },
          { name: 'mode', type: 'string', description: 'How to handle existing channels', choices: [['Add & reuse existing', 'add'], ['Fresh sections', 'fresh-sections'], ['Overwrite whole server (Owner)', 'overwrite']] },
        ],
        async run(ctx) {
          const prompt = ctx.str('prompt');
          const cfg = builder.getBuildCfg(ctx.guild.id);
          const style = ctx.str('style') || cfg.defaultStyle || 'clean';
          const mode = ctx.str('mode') || 'add';

          const isOwner = ctx.author.id === ctx.guild.ownerId || (process.env.OWNER_ID && ctx.author.id === process.env.OWNER_ID);
          const rl = builder.checkRateLimit(ctx.guild.id, ctx.author.id, true, { isOwner });
          if (rl) throw new UserError('Rate limited', rl);

          await ctx.defer({ ephemeral: true });
          await ctx.edit(ui.info('Designing server layout...', `Generating a **${style}** layout for your prompt.`, { guild: ctx.guild }));

          const release = builder.trackAiCall(ctx.guild.id, ctx.author.id);
          let layout;
          let usedFallback = false;
          try {
            const aiClient = createClient();
            const res = await generateAndValidate({
              client: aiClient,
              systemPrompt: buildSystemPrompt({ style, guildId: ctx.guild.id, caps: cfg }),
              userPrompt: wrapUserPrompt(prompt),
              caps: cfg,
            });
            if (res.ok) layout = res.layout;
            else usedFallback = true;
          } catch {
            usedFallback = true;
          } finally {
            release();
          }

          if (usedFallback) {
            layout = loadTemplate('community');
          }

          const pid = buildComp.createPreview({
            guildId: ctx.guild.id,
            userId: ctx.author.id,
            prompt,
            style,
            mode,
            layout,
          });
          const payload = buildComp.renderPreview(pid, ctx.guild);
          if (usedFallback) {
            payload.content = 'AI provider was unavailable or returned invalid output, so a **Community** fallback template was loaded for preview.';
          }
          await ctx.edit(payload);
        },
      },
      {
        name: 'template',
        description: 'Preview and build from a built-in server template (no AI call)',
        options: [
          {
            name: 'name', type: 'string', required: true, description: 'Template name',
            choices: [['Gaming', 'gaming'], ['Study', 'study'], ['Shop', 'shop'], ['Community', 'community'], ['Support', 'support']],
          },
          { name: 'mode', type: 'string', description: 'How to handle existing channels', choices: [['Add & reuse existing', 'add'], ['Fresh sections', 'fresh-sections'], ['Overwrite whole server (Owner)', 'overwrite']] },
        ],
        async run(ctx) {
          const layout = loadTemplate(ctx.str('name'));
          const pid = buildComp.createPreview({
            guildId: ctx.guild.id,
            userId: ctx.author.id,
            prompt: '[template]',
            style: 'clean',
            mode: ctx.str('mode') || 'add',
            layout,
          });
          await ctx.reply(buildComp.renderPreview(pid, ctx.guild), { ephemeral: true });
        },
      },
      {
        name: 'import',
        description: 'Validate and preview a build layout JSON file (no AI)',
        options: [
          { name: 'file', type: 'file', required: true, description: 'Build layout .json file' },
          { name: 'mode', type: 'string', description: 'How to handle existing channels', choices: [['Add & reuse existing', 'add'], ['Fresh sections', 'fresh-sections'], ['Overwrite whole server (Owner)', 'overwrite']] },
        ],
        async run(ctx) {
          const file = ctx.interaction?.options?.getAttachment?.('file') || ctx.message?.attachments?.first();
          if (!file) throw new UserError('Missing file', 'Attach a `.json` build layout file.');
          if (file.size > 1_048_576) throw new UserError('File too large', 'Layout JSON must be under 1 MB.');
          const res = await fetch(file.url).catch(() => null);
          if (!res || !res.ok) throw new UserError('Download failed', 'Could not download the file.');
          let layout;
          try { layout = JSON.parse(await res.text()); } catch { throw new UserError('Invalid JSON', 'The uploaded file is not valid JSON.'); }
          const cfg = builder.getBuildCfg(ctx.guild.id);
          const check = validateBuildLayout(layout, cfg);
          if (!check.ok) throw new UserError('Layout validation failed', check.errors.slice(0, 8).join('\n'));
          const pid = buildComp.createPreview({
            guildId: ctx.guild.id,
            userId: ctx.author.id,
            prompt: '[import]',
            style: 'custom',
            mode: ctx.str('mode') || 'add',
            layout,
          });
          await ctx.reply(buildComp.renderPreview(pid, ctx.guild), { ephemeral: true });
        },
      },
      {
        name: 'undo',
        description: 'Delete only the roles, categories, and channels created by the last build',
        async run(ctx) {
          await ctx.defer({ ephemeral: true });
          const res = await builder.undoLastBuild(ctx.guild);
          if (!res) throw new UserError('Nothing to undo', 'No completed or failed builds found for this server.');
          await ctx.edit(ui.ok('Build Undone', `Removed from build **#${res.runId}**:\n• Channels: **${res.stats.channels}**\n• Categories: **${res.stats.categories}**\n• Roles: **${res.stats.roles}**\n• Already gone (skipped): **${res.stats.skipped}**`, { guild: ctx.guild }));
        },
      },
      {
        name: 'history',
        description: 'Show the last 10 server build runs',
        async run(ctx) {
          const rows = db.prepare('SELECT id, user_id, prompt, style, status, created_at FROM build_runs WHERE guild_id = ? ORDER BY id DESC LIMIT 10').all(ctx.guild.id);
          const lines = rows.length
            ? rows.map((r) => `**#${r.id}** [${r.status}] by <@${r.user_id}> — ${truncate(r.prompt || 'template', 45)} (${ts(r.created_at)})`)
            : ['No builds run in this server yet.'];
          await ctx.reply(ui.card({ icon: '📜', title: 'Server Build History', desc: lines.join('\n'), color: theme.get(ctx.guild.id).primary }), { ephemeral: true });
        },
      },
    ],
  }],
};
