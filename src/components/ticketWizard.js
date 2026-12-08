const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  PermissionFlagsBits: P,
  RoleSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { respond, UserError } = require('../core/context');
const { parseColor } = require('../core/util');
const { parseEmbedJson } = require('../core/embedUtil');
const T = require('../core/tickets');
const theme = require('../core/theme');
const ui = require('../core/ui');

const PRESETS = {
  preset_general: {
    buttonLabel: 'Open Ticket',
    buttonEmoji: null,
    buttonStyle: ButtonStyle.Primary,
    formEnabled: false,
    categories: [],
    panelEmbed: {
      title: 'Support',
      description: 'Click below to open a private ticket with our staff team.',
      footer: 'Please keep one ticket open at a time.',
    },
  },
  preset_shop: {
    buttonLabel: 'Create Order / Support',
    buttonEmoji: null,
    buttonStyle: ButtonStyle.Success,
    formEnabled: true,
    formTitle: 'Order Details',
    formQuestions: [
      { label: 'What are you purchasing or asking about?', placeholder: 'Item, package, or order ID', style: 'short', required: true },
      { label: 'Additional details', placeholder: 'Any extra info for staff', style: 'paragraph', required: false },
    ],
    categories: [
      { id: 'cat_1', emoji: '🛒', label: 'New Purchase', description: 'Place an order or ask about pricing', channelCategoryId: null },
      { id: 'cat_2', emoji: '📦', label: 'Order Support', description: 'Help with an existing order', channelCategoryId: null },
    ],
    panelEmbed: {
      title: 'Orders & Support',
      description: 'Select a category below to open a private ticket with our team.',
      footer: 'Share your order details clearly to get faster help.',
    },
  },
  preset_community: {
    buttonLabel: 'Contact Staff',
    buttonEmoji: null,
    buttonStyle: ButtonStyle.Secondary,
    formEnabled: true,
    formTitle: 'Contact Staff',
    formQuestions: [
      { label: 'Topic (Report / Appeal / Question)', placeholder: 'Report, Appeal, or General', style: 'short', required: true },
      { label: 'Details', placeholder: 'Explain what happened or what you need', style: 'paragraph', required: true },
    ],
    categories: [],
    panelEmbed: {
      title: 'Modmail & Reports',
      description: 'Need to report a rule breaker, appeal a mute, or ask staff privately? Open a ticket below.',
      footer: 'Abusing tickets may result in a mute.',
    },
  },
};

function render(guild, step = 0) {
  const c = T.cfg(guild.id);
  const col = theme.get(guild.id).primary;
  const s = Math.max(0, Math.min(4, Number(step) || 0));

  if (s === 0) {
    const embed = ui.card({
      title: 'Ticket Setup',
      desc: 'Pick a starter template or walk through custom setup step by step.',
      color: col,
      fields: [
        { name: 'Support Role', value: c.staffRole ? `<@&${c.staffRole}>` : 'Not set', inline: true },
        { name: 'Ticket Category', value: c.category ? `<#${c.category}>` : 'Not set', inline: true },
        { name: 'Panel Channel', value: c.panelChannel ? `<#${c.panelChannel}>` : 'Not set', inline: true },
      ],
      hint: 'Templates configure the panel, button, and form for you. You can still tweak any step afterwards.',
    });

    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('twizard:preset_general:1').setLabel('General Support').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:preset_shop:1').setLabel('Shop / Orders').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:preset_community:1').setLabel('Community').setStyle(ButtonStyle.Secondary)
    );
    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('twizard:step:1').setLabel('Custom Setup (Step 1/4)').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('twizard:autocreate:0').setLabel('Auto-Create Channels').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:step:4').setLabel('Review & Send').setStyle(ButtonStyle.Success)
    );
    return { embeds: [embed], components: [row1, row2] };
  }

  if (s === 1) {
    const embed = ui.card({
      title: 'Ticket Setup — Step 1 of 4',
      desc: 'Choose who handles tickets and which category holds new ticket channels.',
      color: col,
      fields: [
        { name: 'Support Role', value: c.staffRole ? `<@&${c.staffRole}>` : 'Not set', inline: true },
        { name: 'Ticket Category', value: c.category ? `<#${c.category}>` : 'Not set', inline: true },
        { name: 'Log Channel', value: c.logChannel ? `<#${c.logChannel}>` : 'Optional', inline: true },
      ],
      hint: 'Click Auto-Create Missing if you want the bot to create the role and channels for you.',
    });

    const roleRow = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder().setCustomId('twizard:role:1').setPlaceholder('Select Support Staff Role')
    );
    const catRow = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder().setCustomId('twizard:cat:1').setPlaceholder('Select Ticket Category').setChannelTypes(ChannelType.GuildCategory)
    );
    const navRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('twizard:step:0').setLabel('Back').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:autocreate:1').setLabel('Auto-Create Missing').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:step:2').setLabel('Next: Panel').setStyle(ButtonStyle.Primary)
    );
    return { embeds: [embed], components: [roleRow, catRow, navRow] };
  }

  if (s === 2) {
    const embed = ui.card({
      title: 'Ticket Setup — Step 2 of 4',
      desc: 'Pick the channel where users open tickets and customize the panel message.',
      color: col,
      fields: [
        { name: 'Panel Channel', value: c.panelChannel ? `<#${c.panelChannel}>` : 'Not set', inline: true },
        { name: 'Panel Embed', value: c.panelEmbed ? 'Custom' : 'Default', inline: true },
        { name: 'Button Label', value: c.buttonLabel || 'Create ticket', inline: true },
      ],
    });

    const panelRow = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder().setCustomId('twizard:panel:2').setPlaceholder('Select Panel Channel').setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
    );
    const editRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('twizard:embed:2').setLabel('Edit Embed').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:json:2').setLabel('Paste JSON').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:button:2').setLabel('Edit Button').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:preview:2').setLabel('Preview').setStyle(ButtonStyle.Secondary)
    );
    const navRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('twizard:step:1').setLabel('Back').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:step:3').setLabel('Next: Form & Categories').setStyle(ButtonStyle.Primary)
    );
    return { embeds: [embed], components: [panelRow, editRow, navRow] };
  }

  if (s === 3) {
    const embed = ui.card({
      title: 'Ticket Setup — Step 3 of 4',
      desc: 'Optional: ask questions before opening a ticket, or add dropdown categories.',
      color: col,
      fields: [
        { name: 'Opening Form', value: c.formEnabled ? `On (${(c.formQuestions || []).length} Qs)` : 'Off (1-click)', inline: true },
        { name: 'Categories', value: c.categories?.length ? `${c.categories.length} configured` : 'Single button', inline: true },
        { name: 'Category Mode', value: c.categoryMode === 'per_category' ? 'Separate' : 'Single', inline: true },
      ],
    });

    const optRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('twizard:form:3').setLabel('Ticket Form').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:cats:3').setLabel('Categories').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:catmode:3').setLabel(c.categoryMode === 'per_category' ? 'Mode: Separate' : 'Mode: Single').setStyle(ButtonStyle.Secondary)
    );
    const navRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('twizard:step:2').setLabel('Back').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('twizard:step:4').setLabel('Next: Review').setStyle(ButtonStyle.Primary)
    );
    return { embeds: [embed], components: [optRow, navRow] };
  }

  const embed = ui.card({
    title: 'Ticket Setup — Step 4 of 4',
    desc: 'Review your configuration and send the ticket panel when ready.',
    color: col,
    fields: [
      { name: 'Support Role', value: c.staffRole ? `<@&${c.staffRole}>` : 'Not set', inline: true },
      { name: 'Ticket Category', value: c.category ? `<#${c.category}>` : 'Not set', inline: true },
      { name: 'Panel Channel', value: c.panelChannel ? `<#${c.panelChannel}>` : 'Current channel', inline: true },
      { name: 'Opening Form', value: c.formEnabled ? `On (${(c.formQuestions || []).length} Qs)` : 'Off', inline: true },
      { name: 'Categories', value: c.categories?.length ? `${c.categories.length}` : 'Button only', inline: true },
      { name: 'Panel Embed', value: c.panelEmbed ? 'Custom' : 'Default', inline: true },
    ],
  });

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('twizard:step:3').setLabel('Back').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('twizard:preview:4').setLabel('Preview').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('twizard:send:4').setLabel('Send Panel').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('twizard:reset:0').setLabel('Reset').setStyle(ButtonStyle.Danger)
  );
  return { embeds: [embed], components: [navRow] };
}

module.exports = {
  id: 'twizard',
  render,
  async run(client, i) {
    try {
      if (!i.memberPermissions?.has(P.ManageGuild)) {
        throw new UserError('Permission denied', 'You need Manage Server to configure tickets.');
      }
      const [, action, stepRaw] = i.customId.split(':');
      const step = Number(stepRaw ?? 0) || 0;
      const g = i.guild;

      if (action === 'step') {
        return i.update(render(g, step));
      }
      if (PRESETS[action]) {
        T.saveCfg(g.id, PRESETS[action]);
        return i.update(render(g, 1));
      }
      if (action === 'role') {
        T.saveCfg(g.id, { staffRole: i.values[0] });
        return i.update(render(g, step || 1));
      }
      if (action === 'cat') {
        T.saveCfg(g.id, { category: i.values[0] });
        return i.update(render(g, step || 1));
      }
      if (action === 'panel') {
        T.saveCfg(g.id, { panelChannel: i.values[0] });
        return i.update(render(g, step || 2));
      }
      if (action === 'catmode') {
        const cur = T.cfg(g.id);
        T.saveCfg(g.id, { categoryMode: cur.categoryMode === 'per_category' ? 'single' : 'per_category' });
        return i.update(render(g, step || 3));
      }
      if (action === 'cats') {
        const cur = T.cfg(g.id);
        const existing = (cur.categories || []).map((c) => `${c.emoji || '🎫'} | ${c.label} | ${c.description || ''} | ${c.channelCategoryId || ''}`).join('\n');
        const modal = new ModalBuilder().setCustomId(`twizard:cats_m:${step || 3}`).setTitle('Ticket Dropdown Categories').addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('cats')
              .setLabel('emoji | name | desc | categoryId (blank=button)')
              .setStyle(TextInputStyle.Paragraph)
              .setPlaceholder('🎫 | General Support | Ask anything\n🛒 | Purchases | Billing help | 123456789012345678')
              .setValue(existing)
              .setRequired(false)
              .setMaxLength(1500)
          )
        );
        return i.showModal(modal);
      }
      if (action === 'cats_m') {
        const raw = i.fields.getTextInputValue('cats').trim();
        const categories = raw
          ? raw.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 25).map((line, idx) => {
              const parts = line.split('|').map((s) => s.trim());
              const hasEmoji = parts.length >= 2 && parts[0].length <= 8;
              const emoji = hasEmoji ? parts[0] : '🎫';
              const label = (hasEmoji ? parts[1] : parts[0]) || `Category ${idx + 1}`;
              const description = (hasEmoji ? parts[2] : parts[1]) || '';
              const channelCategoryId = (hasEmoji ? parts[3] : parts[2]) || null;
              return { id: `cat_${idx + 1}`, emoji, label: label.slice(0, 80), description: description.slice(0, 100), channelCategoryId: /^\d{15,22}$/.test(channelCategoryId || '') ? channelCategoryId : null };
            })
          : [];
        T.saveCfg(g.id, { categories });
        return i.update(render(g, step || 3));
      }
      if (action === 'reset') {
        T.saveCfg(g.id, { panelEmbed: null, categories: [], formEnabled: false, buttonLabel: 'Create ticket', buttonEmoji: null, buttonStyle: ButtonStyle.Primary });
        return i.update(render(g, 0));
      }
      if (action === 'preview') {
        return i.reply({ ...T.panelMessage(null, null, g.id), ephemeral: true });
      }
      if (action === 'embed') {
        const cur = T.cfg(g.id).panelEmbed || {};
        const modal = new ModalBuilder().setCustomId(`twizard:embed_m:${step || 2}`).setTitle('Customize Ticket Panel Embed').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Embed Title').setStyle(TextInputStyle.Short).setValue(cur.title || 'Need help?').setRequired(false).setMaxLength(200)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('desc').setLabel('Embed Description').setStyle(TextInputStyle.Paragraph).setValue(cur.description || 'Press the button below and a private channel will open just for you and our staff.').setRequired(false).setMaxLength(1500)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('color').setLabel('Hex Color (e.g. #aed9f7)').setStyle(TextInputStyle.Short).setValue(cur.color ? `#${cur.color.toString(16).padStart(6, '0')}` : '#aed9f7').setRequired(false).setMaxLength(10)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('image').setLabel('Image URL (optional)').setStyle(TextInputStyle.Short).setValue(cur.image || '').setRequired(false).setMaxLength(300)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('footer').setLabel('Footer text (optional)').setStyle(TextInputStyle.Short).setValue(cur.footer || 'One open ticket at a time, please.').setRequired(false).setMaxLength(200))
        );
        return i.showModal(modal);
      }
      if (action === 'embed_m') {
        const next = {};
        const t = i.fields.getTextInputValue('title').trim();
        const d = i.fields.getTextInputValue('desc').trim();
        const cRaw = i.fields.getTextInputValue('color').trim();
        const img = i.fields.getTextInputValue('image').trim();
        const f = i.fields.getTextInputValue('footer').trim();
        if (t) next.title = t;
        if (d) next.description = d;
        if (cRaw) { const col = parseColor(cRaw); if (col != null) next.color = col; }
        if (img && /^https?:\/\//i.test(img)) next.image = img;
        if (f) next.footer = f;
        T.saveCfg(g.id, { panelEmbed: Object.keys(next).length ? next : null });
        return i.update(render(g, step || 2));
      }
      if (action === 'json') {
        const modal = new ModalBuilder().setCustomId(`twizard:json_m:${step || 2}`).setTitle('Paste Ticket Embed JSON').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('json').setLabel('Discord Embed JSON').setStyle(TextInputStyle.Paragraph).setPlaceholder('{"title":"Support","description":"Click below!","color":"#1FB5A0"}').setRequired(true).setMaxLength(4000))
        );
        return i.showModal(modal);
      }
      if (action === 'json_m') {
        const parsed = parseEmbedJson(i.fields.getTextInputValue('json'));
        T.saveCfg(g.id, { panelEmbed: parsed });
        return i.update(render(g, step || 2));
      }
      if (action === 'button') {
        const cur = T.cfg(g.id);
        const modal = new ModalBuilder().setCustomId(`twizard:button_m:${step || 2}`).setTitle('Customize Ticket Button').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('label').setLabel('Button Label').setStyle(TextInputStyle.Short).setValue(cur.buttonLabel || 'Create ticket').setRequired(true).setMaxLength(80)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('emoji').setLabel('Button Emoji (leave blank for none)').setStyle(TextInputStyle.Short).setValue(cur.buttonEmoji || '').setRequired(false).setMaxLength(30)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('style').setLabel('Style: blue, green, grey, red').setStyle(TextInputStyle.Short).setValue('blue').setRequired(false).setMaxLength(10))
        );
        return i.showModal(modal);
      }
      if (action === 'button_m') {
        const label = i.fields.getTextInputValue('label').trim();
        const emoji = i.fields.getTextInputValue('emoji').trim() || null;
        const s = i.fields.getTextInputValue('style').trim().toLowerCase();
        const styleMap = { blue: ButtonStyle.Primary, primary: ButtonStyle.Primary, green: ButtonStyle.Success, success: ButtonStyle.Success, grey: ButtonStyle.Secondary, gray: ButtonStyle.Secondary, secondary: ButtonStyle.Secondary, red: ButtonStyle.Danger, danger: ButtonStyle.Danger };
        T.saveCfg(g.id, { buttonLabel: label, buttonEmoji: emoji, buttonStyle: styleMap[s] || ButtonStyle.Primary });
        return i.update(render(g, step || 2));
      }
      if (action === 'form') {
        const cur = T.cfg(g.id);
        const qLines = (cur.formQuestions || []).map((q) => q.label).join('\n');
        const modal = new ModalBuilder().setCustomId(`twizard:form_m:${step || 3}`).setTitle('Ticket Opening Form').addComponents(
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('enabled').setLabel('Enable Form? (yes / no)').setStyle(TextInputStyle.Short).setValue(cur.formEnabled ? 'yes' : 'no').setRequired(true)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Form Modal Title').setStyle(TextInputStyle.Short).setValue(cur.formTitle || 'Open a ticket').setRequired(true).setMaxLength(45)),
          new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('questions').setLabel('Questions (one per line, max 5)').setStyle(TextInputStyle.Paragraph).setValue(qLines || 'What do you need help with?').setRequired(false).setMaxLength(1000))
        );
        return i.showModal(modal);
      }
      if (action === 'form_m') {
        const en = /^(yes|true|on|1|y)$/i.test(i.fields.getTextInputValue('enabled').trim());
        const title = i.fields.getTextInputValue('title').trim() || 'Open a ticket';
        const lines = i.fields.getTextInputValue('questions').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 5);
        const questions = lines.map((label) => ({ label: label.slice(0, 45), placeholder: 'Type your answer...', style: 'paragraph', required: true }));
        T.saveCfg(g.id, { formEnabled: en, formTitle: title, formQuestions: questions.length ? questions : T.defaults.formQuestions });
        return i.update(render(g, step || 3));
      }
      if (action === 'autocreate') {
        await i.deferUpdate();
        const cur = T.cfg(g.id);
        const reason = `Ticket wizard auto-create by ${i.user.tag}`;
        const role = (cur.staffRole && g.roles.cache.get(cur.staffRole)) || (await g.roles.create({ name: 'Ticket support', color: theme.get(g.id).primary, mentionable: true, reason }));
        const category = (cur.category && g.channels.cache.get(cur.category)) || (await g.channels.create({
          name: 'Tickets', type: ChannelType.GuildCategory, reason,
          permissionOverwrites: [
            { id: g.roles.everyone, deny: [P.ViewChannel] },
            { id: role.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles] },
            { id: client.user.id, allow: [P.ViewChannel, P.SendMessages, P.ManageChannels, P.ManageMessages, P.EmbedLinks, P.AttachFiles] },
          ],
        }));
        const log = (cur.logChannel && g.channels.cache.get(cur.logChannel)) || (await g.channels.create({ name: 'ticket-logs', type: ChannelType.GuildText, parent: category.id, reason }));
        const panel = (cur.panelChannel && g.channels.cache.get(cur.panelChannel)) || (await g.channels.create({
          name: 'create-a-ticket', type: ChannelType.GuildText, reason,
          permissionOverwrites: [
            { id: g.roles.everyone, allow: [P.ViewChannel, P.ReadMessageHistory], deny: [P.SendMessages] },
            { id: client.user.id, allow: [P.ViewChannel, P.SendMessages, P.EmbedLinks] },
          ],
        }));
        T.saveCfg(g.id, { staffRole: role.id, category: category.id, logChannel: log.id, panelChannel: panel.id });
        return i.editReply(render(g, step || 1));
      }
      if (action === 'send') {
        const cur = T.cfg(g.id);
        const ch = (cur.panelChannel && g.channels.cache.get(cur.panelChannel)) || i.channel;
        const msg = await ch.send(T.panelMessage(null, null, g.id));
        T.saveCfg(g.id, { panelChannel: ch.id });
        return i.reply({ embeds: [ui.ok('Ticket panel sent', `Posted in ${ch}. [Jump to panel](${msg.url})`)], ephemeral: true });
      }
    } catch (err) {
      if (err instanceof UserError) return respond(i, ui.err(err.title, err.desc, err.hint));
      console.error('[twizard]', err);
      return respond(i, ui.err('Wizard error', err.message || 'Could not update ticket wizard.'));
    }
  },
};
