const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  PermissionFlagsBits: P,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { respond, UserError } = require('../core/context');
const { truncate } = require('../core/util');
const { createClient } = require('../core/ai/client');
const { buildSystemPrompt, wrapUserPrompt } = require('../core/ai/systemPrompt');
const { generateAndValidate } = require('../core/ai/extract');
const builder = require('../core/builder');
const theme = require('../core/theme');
const ui = require('../core/ui');

const PREVIEW_TTL = 10 * 60_000;
const previews = new Map(); // id -> { guildId, userId, prompt, style, mode, layout, stripped, allowElevated, createdAt }

setInterval(() => {
  const cut = Date.now() - PREVIEW_TTL;
  for (const [k, v] of previews) if (v.createdAt < cut) previews.delete(k);
}, 120_000).unref();

function createPreview(data) {
  const id = Math.random().toString(36).slice(2, 9);
  previews.set(id, { ...data, allowElevated: false, createdAt: Date.now() });
  return id;
}

function buildTreeLines(layout) {
  const lines = [];
  const roles = layout.roles || [];
  if (roles.length) {
    lines.push(`**Roles (${roles.length}):** ${roles.map((r) => r.name).slice(0, 12).join(', ')}${roles.length > 12 ? ', ...' : ''}`);
  }
  let chCount = 0;
  for (const cat of layout.categories || []) {
    lines.push(`📁 **${cat.name}**`);
    for (const ch of cat.channels || []) {
      chCount++;
      if (lines.length < 28) {
        const prefix = ch.type === 'voice' ? '🔊' : ch.type === 'forum' ? '💬' : ch.type === 'announcement' ? '📢' : '#️⃣';
        lines.push(`  ${prefix} ${ch.name}`);
      }
    }
  }
  return { tree: lines.join('\n').slice(0, 3400), roleCount: roles.length, catCount: (layout.categories || []).length, chCount };
}

function renderPreview(id, guild) {
  const p = previews.get(id);
  const { stripped } = builder.stripDangerousPerms(p.layout, p.allowElevated);
  const { tree, roleCount, catCount, chCount } = buildTreeLines(p.layout);

  const fields = [
    { name: 'Summary', value: `${roleCount} roles • ${catCount} categories • ${chCount} channels`, inline: true },
    { name: 'Style / Mode', value: `\`${p.style}\` / \`${p.mode}\``, inline: true },
  ];
  if (stripped.length) {
    fields.push({ name: 'Stripped Dangerous Permissions', value: stripped.slice(0, 8).map((s) => `• ${s}`).join('\n'), inline: false });
  }

  const embed = ui.card({
    icon: '🏗️',
    title: 'Server Build Preview',
    desc: tree || 'Empty layout',
    color: theme.get(guild?.id).primary,
    fields,
    footer: 'Preview expires in 10 minutes • Review carefully before approving',
  });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`build:approve:${id}`).setLabel('Approve & Build').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`build:regen:${id}`).setLabel('Regenerate').setStyle(ButtonStyle.Primary).setDisabled(p.prompt === '[template]'),
    new ButtonBuilder().setCustomId(`build:edit:${id}`).setLabel('Edit').setStyle(ButtonStyle.Secondary).setDisabled(p.prompt === '[template]'),
    new ButtonBuilder().setCustomId(`build:download:${id}`).setLabel('Download JSON').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`build:cancel:${id}`).setLabel('Cancel').setStyle(ButtonStyle.Danger)
  );

  const components = [row1];
  const extraBtns = [];
  if (guild?.ownerId === p.userId || (process.env.OWNER_ID && process.env.OWNER_ID === p.userId)) {
    extraBtns.push(
      new ButtonBuilder()
        .setCustomId(`build:mode:${id}`)
        .setLabel(p.mode === 'overwrite' ? 'Mode: Overwrite Server' : 'Mode: Keep Existing')
        .setStyle(p.mode === 'overwrite' ? ButtonStyle.Danger : ButtonStyle.Secondary)
    );
  }
  if (stripped.length && guild?.ownerId === p.userId && !p.allowElevated) {
    extraBtns.push(new ButtonBuilder().setCustomId(`build:elevate:${id}`).setLabel('Allow elevated permissions (Owner)').setStyle(ButtonStyle.Danger));
  }
  if (extraBtns.length) components.push(new ActionRowBuilder().addComponents(...extraBtns));

  return { embeds: [embed], components };
}

module.exports = {
  id: 'build',
  createPreview,
  renderPreview,
  async run(client, i) {
    try {
      const [, action, id] = i.customId.split(':');
      const p = previews.get(id);
      if (!p || Date.now() - p.createdAt > PREVIEW_TTL) {
        return respond(i, ui.warn('This preview expired', 'Run `/build` again to generate a fresh preview.', { guild: i.guild }));
      }
      if (i.user.id !== p.userId) {
        return respond(i, ui.warn('Not your build preview', 'Only the admin who ran `/build` can use these buttons.', { guild: i.guild }));
      }

      if (action === 'cancel') {
        previews.delete(id);
        return i.update({ embeds: [ui.info('Build cancelled', 'Nothing was changed in your server.', { guild: i.guild })], components: [] });
      }
      if (action === 'download') {
        const att = new AttachmentBuilder(Buffer.from(JSON.stringify(p.layout, null, 2), 'utf8'), { name: `kat-build-${id}.json` });
        return i.reply({ content: 'Layout JSON:', files: [att], ephemeral: true });
      }
      if (action === 'elevate') {
        if (i.guild.ownerId !== i.user.id) throw new UserError('Server owner only', 'Only the server owner can allow elevated permissions.');
        p.allowElevated = true;
        return i.update(renderPreview(id, i.guild));
      }
      if (action === 'mode') {
        if (i.guild.ownerId !== i.user.id && !(process.env.OWNER_ID && i.user.id === process.env.OWNER_ID)) {
          throw new UserError('Server owner only', 'Only the server owner can overwrite the whole server.');
        }
        p.mode = p.mode === 'overwrite' ? 'add' : 'overwrite';
        return i.update(renderPreview(id, i.guild));
      }
      if (action === 'edit') {
        const modal = new ModalBuilder().setCustomId(`build:edit_m:${id}`).setTitle('Refine Server Layout').addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('extra').setLabel('What should be changed?').setStyle(TextInputStyle.Paragraph).setPlaceholder('e.g. Add a VIP voice category and a clips forum channel').setRequired(true).setMaxLength(500)
          )
        );
        return i.showModal(modal);
      }
      if (action === 'regen' || action === 'edit_m') {
        const isOwner = i.user.id === i.guild.ownerId || (process.env.OWNER_ID && i.user.id === process.env.OWNER_ID);
        const rl = builder.checkRateLimit(i.guild.id, i.user.id, true, { isOwner });
        if (rl) throw new UserError('Rate limited', rl);
        await i.deferUpdate();
        const extra = action === 'edit_m' ? i.fields.getTextInputValue('extra').trim() : 'Regenerate with a fresh structure.';
        const release = builder.trackAiCall(i.guild.id, i.user.id);
        try {
          const cfg = builder.getBuildCfg(i.guild.id);
          const aiClient = createClient();
          const res = await generateAndValidate({
            client: aiClient,
            systemPrompt: buildSystemPrompt({ style: p.style, guildId: i.guild.id, caps: cfg }),
            userPrompt: wrapUserPrompt(p.prompt, extra, p.layout),
            caps: cfg,
          });
          if (!res.ok) throw new UserError('AI could not generate a valid layout', res.errors.slice(0, 5).join('\n'));
          p.layout = res.layout;
          p.createdAt = Date.now();
          return i.editReply(renderPreview(id, i.guild));
        } finally {
          release();
        }
      }
      if (action === 'approve') {
        if (!i.memberPermissions?.has(P.Administrator)) {
          throw new UserError('Administrator required', 'Only server administrators can execute a build.');
        }
        const isOwner = i.user.id === i.guild.ownerId || (process.env.OWNER_ID && i.user.id === process.env.OWNER_ID);
        if (p.mode === 'overwrite' && !isOwner) {
          throw new UserError('Server owner only', 'Only the server owner can overwrite the whole server.');
        }
        previews.delete(id);
        await i.update({ embeds: [ui.info('Building server...', p.mode === 'overwrite' ? 'Wiping old channels/roles and building fresh layout...' : 'Creating roles and channels sequentially.', { guild: i.guild })], components: [] });
        const result = await builder.executeBuild({
          client,
          guild: i.guild,
          userId: i.user.id,
          prompt: p.prompt,
          style: p.style,
          mode: p.mode,
          layout: p.layout,
          allowElevated: p.allowElevated,
          originChannelId: i.channelId,
          onProgress: async (msg) => {
            await i.editReply({ embeds: [ui.info('Building server...', msg, { guild: i.guild })] }).catch(() => {});
          },
        });
        const summary = [
          `Build **#${result.runId}** completed!`,
          result.wiped ? `• Removed old: **${result.wiped.channels}** channels/categories, **${result.wiped.roles}** roles` : null,
          `• Created: **${result.createdIds.roles.length}** roles, **${result.createdIds.categories.length}** categories, **${result.createdIds.channels.length}** channels`,
          result.reused.length ? `• Reused existing: ${result.reused.slice(0, 8).join(', ')}` : null,
          result.katError ? `• Kat config warning: ${result.katError}` : null,
          `• Undo anytime with \`/build undo\`.`,
        ].filter(Boolean).join('\n');
        const doneEmbed = ui.ok('Server Build Complete', summary, { guild: i.guild });
        await i.editReply({ embeds: [doneEmbed] }).catch(() => {});
        if (p.mode === 'overwrite' && result.firstTextChannelId && result.firstTextChannelId !== i.channelId) {
          const target = i.guild.channels.cache.get(result.firstTextChannelId);
          await target?.send({ embeds: [doneEmbed] }).catch(() => {});
          const oldOrigin = i.guild.channels.cache.get(i.channelId);
          if (oldOrigin) await oldOrigin.delete(`Kat server overwrite #${result.runId}`).catch(() => {});
        }
        return;
      }
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint, { guild: i.guild }));
      console.error('[build component]', err);
      return respond(i, ui.err('Build failed', err.message || 'Could not complete server build.', undefined, { guild: i.guild }));
    }
  },
};
