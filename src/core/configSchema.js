const { defaultPrefix } = require('../config');
const theme = require('./theme');

const PLACEHOLDER_RE = /(ROLE_ID|CHANNEL_ID|CATEGORY_ID|GUILD_ID|USER_ID|PARTNER_GUILD|YOUR_|REPLACE_ME|_OR_NULL)/i;
const ID_RE = /^\d{15,22}$/;
const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Single source of truth for every per-guild setting in Kat.
 * Used by modules for defaults, by masterConfig.js for atomic validation,
 * and by scripts/generate-config-docs.js to generate MASTER_CONFIG_GUIDE.md & JSON Schema.
 */
const SCHEMA = [
  // Core & Appearance
  { path: 'version', type: 'int', default: 1, min: 1, max: 10, description: 'Configuration schema version.', example: 1, usedBy: 'masterConfig' },
  { path: 'prefix', type: 'string', default: defaultPrefix, min: 1, max: 5, description: 'Primary text command prefix.', example: '.', usedBy: '/config prefix, messageCreate' },
  { path: 'prefixes', type: 'array', itemType: 'string', default: [defaultPrefix], description: 'Additional allowed text prefixes.', example: ['.', '!'], usedBy: 'messageCreate' },
  { path: 'timezone', type: 'string', default: 'UTC', max: 64, description: 'Server timezone name (IANA, e.g. UTC, America/New_York).', example: 'UTC', usedBy: 'util, logs' },
  { path: 'dateFormat', type: 'string', default: 'YYYY-MM-DD HH:mm', max: 40, description: 'Preferred date/time display format.', example: 'YYYY-MM-DD HH:mm', usedBy: 'util' },
  { path: 'footerText', type: 'string', default: '', max: 200, description: 'Optional default footer text on bot embeds.', example: 'Kat Security', usedBy: 'ui' },

  // Theme (server owner only)
  { path: 'theme.preset', type: 'enum', enum: ['teal-night', 'dark-lime', 'sunset-dark', 'custom'], default: 'teal-night', description: 'Active server color preset.', example: 'teal-night', usedBy: '/theme, ui' },
  { path: 'theme.colors.background', type: 'color', default: '#1E2A2F', description: 'Theme background surface hex.', example: '#1E2A2F', usedBy: '/theme' },
  { path: 'theme.colors.primary', type: 'color', default: '#1FB5A0', description: 'Primary / info embed color.', example: '#1FB5A0', usedBy: '/theme, ui' },
  { path: 'theme.colors.soft', type: 'color', default: '#A8E6CF', description: 'Success / soft embed color.', example: '#A8E6CF', usedBy: '/theme, ui' },
  { path: 'theme.colors.highlight', type: 'color', default: '#F2C14E', description: 'Warning / highlight embed color.', example: '#F2C14E', usedBy: '/theme, ui' },
  { path: 'theme.colors.error', type: 'color', default: '#E4572E', description: 'Error / destructive embed color.', example: '#E4572E', usedBy: '/theme, ui' },
  { path: 'theme.emoji.ok', type: 'string', default: '✅', max: 40, description: 'Success status icon.', example: '✅', usedBy: '/theme emoji, ui.ok' },
  { path: 'theme.emoji.err', type: 'string', default: '❌', max: 40, description: 'Error status icon.', example: '❌', usedBy: '/theme emoji, ui.err' },
  { path: 'theme.emoji.warn', type: 'string', default: '⚠️', max: 40, description: 'Warning status icon.', example: '⚠️', usedBy: '/theme emoji, ui.warn' },
  { path: 'theme.emoji.info', type: 'string', default: 'ℹ️', max: 40, description: 'Info status icon.', example: 'ℹ️', usedBy: '/theme emoji, ui.info' },

  // Staff
  { path: 'staff.modRole', type: 'id_or_null', default: null, description: 'Moderator role ID granted mod permissions.', example: '123456789012345678', usedBy: '/config modrole, perms.can' },
  { path: 'staff.adminRole', type: 'id_or_null', default: null, description: 'Admin role ID granted admin permissions.', example: '123456789012345678', usedBy: '/config adminrole, perms.can' },

  // Welcome
  { path: 'welcome.on', type: 'bool', default: false, description: 'Enable welcome messages in a channel.', example: true, usedBy: 'guildMemberAdd' },
  { path: 'welcome.channel', type: 'id_or_null', default: null, description: 'Channel ID for welcome messages.', example: '123456789012345678', usedBy: 'guildMemberAdd' },
  { path: 'welcome.message', type: 'string', default: 'Welcome {user} to **{server}**! You are member **#{count}**.', max: 2000, description: 'Welcome message template.', example: 'Welcome {user} to {server}!', usedBy: 'guildMemberAdd' },
  { path: 'welcome.goodbyeOn', type: 'bool', default: false, description: 'Enable goodbye messages.', example: false, usedBy: 'guildMemberRemove' },
  { path: 'welcome.goodbyeChannel', type: 'id_or_null', default: null, description: 'Channel ID for goodbye messages.', example: null, usedBy: 'guildMemberRemove' },
  { path: 'welcome.goodbye', type: 'string', default: '**{username}** has left {server}.', max: 2000, description: 'Goodbye message template.', example: '{username} left {server}.', usedBy: 'guildMemberRemove' },
  { path: 'welcome.dmOn', type: 'bool', default: false, description: 'Send a welcome DM on join.', example: false, usedBy: 'guildMemberAdd' },
  { path: 'welcome.dm', type: 'string', default: 'Welcome to **{server}**! Have a look around and say hi.', max: 2000, description: 'Welcome DM template.', example: 'Welcome to {server}!', usedBy: 'guildMemberAdd' },
  { path: 'welcome.autorole', type: 'id_or_null', default: null, description: 'Role ID automatically given on join.', example: null, usedBy: 'guildMemberAdd' },

  // Tickets
  { path: 'ticket.staffRole', type: 'id_or_null', default: null, description: 'Default support staff role ID.', example: '123456789012345678', usedBy: '/ticket setup, tickets' },
  { path: 'ticket.category', type: 'id_or_null', default: null, description: 'Default Discord category ID for ticket channels.', example: '123456789012345678', usedBy: '/ticket setup, tickets' },
  { path: 'ticket.logChannel', type: 'id_or_null', default: null, description: 'Ticket transcript & log channel ID.', example: '123456789012345678', usedBy: '/ticket setup, tickets' },
  { path: 'ticket.panelChannel', type: 'id_or_null', default: null, description: 'Channel ID where the ticket panel is posted.', example: '123456789012345678', usedBy: '/ticket panel, tickets' },
  { path: 'ticket.max', type: 'int', default: 1, min: 1, max: 10, description: 'Maximum simultaneous open tickets per member.', example: 1, usedBy: 'tickets.openTicket' },
  { path: 'ticket.cooldownSeconds', type: 'int', default: 15, min: 0, max: 3600, description: 'Cooldown between opening tickets in seconds.', example: 15, usedBy: 'tickets' },
  { path: 'ticket.autoCloseHours', type: 'int', default: 0, min: 0, max: 720, description: 'Auto-close inactive tickets after N hours (0 = off).', example: 0, usedBy: 'tickets' },
  { path: 'ticket.blacklist', type: 'array', itemType: 'id', default: [], description: 'User IDs blocked from opening tickets.', example: [], usedBy: 'tickets.openTicket' },
  { path: 'ticket.channelPrefix', type: 'string', default: 'ticket-', min: 1, max: 20, description: 'Channel name prefix for new tickets.', example: 'support-', usedBy: 'tickets.openTicket' },
  { path: 'ticket.buttonLabel', type: 'string', default: 'Create ticket', min: 1, max: 80, description: 'Ticket panel button label.', example: 'Open Ticket', usedBy: 'tickets.panelMessage' },
  { path: 'ticket.buttonEmoji', type: 'string_or_null', default: '🎫', max: 40, description: 'Ticket panel button emoji.', example: '🎫', usedBy: 'tickets.panelMessage' },
  { path: 'ticket.buttonStyle', type: 'int', default: 1, min: 1, max: 4, description: 'Discord button style (1=Primary, 2=Secondary, 3=Success, 4=Danger).', example: 1, usedBy: 'tickets.panelMessage' },
  { path: 'ticket.formEnabled', type: 'bool', default: true, description: 'Prompt users with a modal form before opening a ticket.', example: true, usedBy: 'components/ticket' },
  { path: 'ticket.formTitle', type: 'string', default: 'Open a ticket', min: 1, max: 45, description: 'Modal title for the ticket form.', example: 'Support Form', usedBy: 'components/ticket' },
  { path: 'ticket.formQuestions', type: 'formQuestions', default: [{ label: 'What do you need help with?', placeholder: 'Describe your issue...', style: 'paragraph', required: false }], description: 'Up to 5 modal questions shown before creating a ticket.', example: [{ label: 'What do you need help with?', style: 'paragraph', required: true }], usedBy: 'components/ticket' },
  { path: 'ticket.categories', type: 'array', default: [], description: 'Dropdown ticket categories (up to 25).', example: [], usedBy: 'tickets.panelMessage, ticketWizard' },
  { path: 'ticket.categoryMode', type: 'enum', enum: ['single', 'per_category'], default: 'single', description: 'Open all category tickets in one category or separate categories.', example: 'single', usedBy: 'tickets.openTicket' },
  { path: 'ticket.panelEmbed', type: 'embed_or_null', default: null, description: 'Custom embed object for the ticket panel.', example: null, usedBy: 'tickets.panelMessage' },
  { path: 'ticket.openEmbed', type: 'embed_or_null', default: null, description: 'Custom embed object sent inside newly opened tickets.', example: null, usedBy: 'tickets.openTicket' },

  // Events & Giveaways
  { path: 'events.channel', type: 'id_or_null', default: null, description: 'Default channel ID for giveaways.', example: null, usedBy: '/giveaway start' },
  { path: 'events.manager', type: 'id_or_null', default: null, description: 'Role ID allowed to manage giveaways without Manage Server.', example: null, usedBy: '/giveaway' },
  { path: 'events.ping', type: 'string_or_null', default: null, max: 32, description: 'Ping target on giveaway start ("everyone", "here", role ID, or null).', example: null, usedBy: 'giveaways.start' },
  { path: 'events.partner', type: 'id_or_null', default: null, description: 'Default partner server ID required to enter giveaways.', example: null, usedBy: 'giveaways.eligibility' },
  { path: 'events.role', type: 'id_or_null', default: null, description: 'Default required role ID for giveaways.', example: null, usedBy: 'giveaways.eligibility' },
  { path: 'events.invites', type: 'int', default: 0, min: 0, max: 10000, description: 'Default minimum invites required for giveaways.', example: 0, usedBy: 'giveaways.eligibility' },
  { path: 'events.messages', type: 'int', default: 0, min: 0, max: 1000000, description: 'Default minimum messages required for giveaways.', example: 0, usedBy: 'giveaways.eligibility' },
  { path: 'events.voiceMinutes', type: 'int', default: 0, min: 0, max: 1000000, description: 'Default minimum voice minutes required for giveaways.', example: 0, usedBy: 'giveaways.eligibility' },
  { path: 'events.bonus', type: 'array', default: [], description: 'Bonus entry roles [{ role, entries }].', example: [], usedBy: 'giveaways.eligibility' },
  { path: 'events.blacklist', type: 'array', itemType: 'id', default: [], description: 'User IDs blocked from entering giveaways.', example: [], usedBy: 'giveaways.eligibility' },
  { path: 'events.templates', type: 'object', default: {}, description: 'Saved giveaway presets by name.', example: {}, usedBy: '/giveaway template' },

  // OAuth2 Verification
  { path: 'verification.enabled', type: 'bool', default: true, description: 'Enable OAuth2 verification.', example: true, usedBy: '/verification' },
  { path: 'verification.channelId', type: 'id_or_null', default: null, description: 'Channel ID for the OAuth2 verification panel.', example: null, usedBy: '/verification post' },
  { path: 'verification.roleId', type: 'id_or_null', default: null, description: 'Role ID granted upon OAuth2 verification.', example: null, usedBy: 'verification.grantAccess' },
  { path: 'verification.unverifiedRoleId', type: 'id_or_null', default: null, description: 'Role ID removed upon OAuth2 verification.', example: null, usedBy: 'verification.grantAccess' },
  { path: 'verification.logChannelId', type: 'id_or_null', default: null, description: 'Channel ID where OAuth2 verifications are logged.', example: null, usedBy: 'verification.grantAccess' },
  { path: 'verification.mode', type: 'enum', enum: ['role', 'default'], default: 'role', description: 'Access mode when OAuth2 verification completes.', example: 'role', usedBy: 'verification.grantAccess' },
  { path: 'verification.buttonLabel', type: 'string', default: 'Verify Account', min: 1, max: 80, description: 'OAuth2 Verify button label.', example: 'Verify Account', usedBy: 'verification.panelMessage' },
  { path: 'verification.buttonEmoji', type: 'string_or_null', default: '🛡️', max: 40, description: 'OAuth2 Verify button emoji.', example: '🛡️', usedBy: 'verification.panelMessage' },
  { path: 'verification.embed', type: 'embed_or_null', default: null, description: 'Custom embed object for the OAuth2 verification panel.', example: null, usedBy: 'verification.panelMessage' },

  // AutoMod & Anti-Nuke
  { path: 'automod.action', type: 'enum', enum: ['delete', 'warn', 'timeout', 'kick', 'ban'], default: 'delete', description: 'Default AutoMod punishment.', example: 'timeout', usedBy: 'automod.punish' },
  { path: 'automod.timeoutMins', type: 'int', default: 10, min: 1, max: 40320, description: 'Timeout duration in minutes when automod.action is timeout.', example: 10, usedBy: 'automod.punish' },
  { path: 'automod.raidmode', type: 'bool', default: false, description: 'Kick new joins while raid mode is active.', example: false, usedBy: 'automod.handleJoin' },
  { path: 'automod.panic', type: 'bool', default: false, description: 'Emergency server lockdown flag.', example: false, usedBy: 'automod.setPanic' },
  { path: 'automod.words', type: 'array', itemType: 'string', default: [], description: 'Blocked words list.', example: ['badword'], usedBy: 'automod.detect' },
  { path: 'automod.whitelist.channels', type: 'array', itemType: 'id', default: [], description: 'Channel IDs exempt from AutoMod.', example: [], usedBy: 'automod.handleMessage' },
  { path: 'automod.whitelist.roles', type: 'array', itemType: 'id', default: [], description: 'Role IDs exempt from AutoMod.', example: [], usedBy: 'automod.handleMessage' },
  { path: 'automod.whitelist.invites', type: 'array', itemType: 'string', default: [], description: 'Allowed Discord invite codes.', example: [], usedBy: 'automod.detect' },
  { path: 'automod.filters.spam.on', type: 'bool', default: false, description: 'Enable spam filter.', example: true, usedBy: 'automod.detect' },
  { path: 'automod.filters.spam.limit', type: 'int', default: 5, min: 2, max: 30, description: 'Messages allowed per window.', example: 5, usedBy: 'automod.detect' },
  { path: 'automod.filters.spam.window', type: 'int', default: 5, min: 2, max: 60, description: 'Spam time window in seconds.', example: 5, usedBy: 'automod.detect' },
  { path: 'automod.filters.flood.on', type: 'bool', default: false, description: 'Enable repeated message filter.', example: true, usedBy: 'automod.detect' },
  { path: 'automod.filters.flood.repeats', type: 'int', default: 3, min: 2, max: 20, description: 'Repeated identical messages threshold.', example: 3, usedBy: 'automod.detect' },
  { path: 'automod.filters.caps.on', type: 'bool', default: false, description: 'Enable uppercase caps filter.', example: true, usedBy: 'automod.detect' },
  { path: 'automod.filters.caps.pct', type: 'int', default: 70, min: 30, max: 100, description: 'Uppercase percentage threshold.', example: 70, usedBy: 'automod.detect' },
  { path: 'automod.filters.caps.min', type: 'int', default: 10, min: 5, max: 200, description: 'Minimum letter count before checking caps.', example: 10, usedBy: 'automod.detect' },
  { path: 'automod.filters.invite.on', type: 'bool', default: false, description: 'Block external Discord invites.', example: true, usedBy: 'automod.detect' },
  { path: 'automod.filters.link.on', type: 'bool', default: false, description: 'Block external links.', example: false, usedBy: 'automod.detect' },
  { path: 'automod.filters.massmention.on', type: 'bool', default: false, description: 'Enable mass mention filter.', example: true, usedBy: 'automod.detect' },
  { path: 'automod.filters.massmention.limit', type: 'int', default: 5, min: 2, max: 50, description: 'Maximum mentions per message.', example: 5, usedBy: 'automod.detect' },
  { path: 'automod.filters.zalgo.on', type: 'bool', default: false, description: 'Block zalgo/combining mark spam.', example: true, usedBy: 'automod.detect' },
  { path: 'automod.filters.ghostping.on', type: 'bool', default: false, description: 'Alert when a pinged message is deleted.', example: true, usedBy: 'messageDelete' },
  { path: 'automod.filters.nsfw.on', type: 'bool', default: false, description: 'Enable Discord explicit media filter.', example: false, usedBy: '/automod filter nsfw' },
  { path: 'automod.filters.alt.on', type: 'bool', default: false, description: 'Kick newly created accounts.', example: false, usedBy: 'automod.handleJoin' },
  { path: 'automod.filters.alt.days', type: 'int', default: 3, min: 1, max: 365, description: 'Minimum account age in days.', example: 3, usedBy: 'automod.handleJoin' },
  { path: 'automod.filters.raid.on', type: 'bool', default: false, description: 'Enable automatic join-raid detection.', example: true, usedBy: 'automod.handleJoin' },
  { path: 'automod.filters.raid.joins', type: 'int', default: 5, min: 3, max: 100, description: 'Joins threshold to trigger raid mode.', example: 5, usedBy: 'automod.handleJoin' },
  { path: 'automod.filters.raid.window', type: 'int', default: 10, min: 3, max: 120, description: 'Raid join window in seconds.', example: 10, usedBy: 'automod.handleJoin' },
  { path: 'automod.filters.words.on', type: 'bool', default: false, description: 'Enable blocked words filter.', example: true, usedBy: 'automod.detect' },
  { path: 'automod.antinuke.on', type: 'bool', default: false, description: 'Enable Anti-Nuke protection.', example: true, usedBy: 'automod.nukeCheck' },
  { path: 'automod.antinuke.limit', type: 'int', default: 3, min: 1, max: 25, description: 'Destructive actions threshold.', example: 3, usedBy: 'automod.nukeCheck' },
  { path: 'automod.antinuke.window', type: 'int', default: 30, min: 5, max: 300, description: 'Anti-Nuke window in seconds.', example: 30, usedBy: 'automod.nukeCheck' },
  { path: 'automod.antinuke.punishment', type: 'enum', enum: ['ban', 'quarantine', 'kick'], default: 'ban', description: 'Anti-Nuke punishment.', example: 'quarantine', usedBy: 'automod.nukeCheck' },
  { path: 'automod.antinuke.antiBot', type: 'bool', default: true, description: 'Block unauthorized bot additions.', example: true, usedBy: 'automod.handleJoin' },
  { path: 'automod.antinuke.trusted', type: 'array', itemType: 'id', default: [], description: 'Trusted admin user IDs exempt from Anti-Nuke.', example: [], usedBy: 'automod.nukeCheck' },
  { path: 'automod.verify.role', type: 'id_or_null', default: null, description: 'Role ID given by the button verify command (/automod verify).', example: null, usedBy: 'components/verify' },

  // Invites
  { path: 'invites.channel', type: 'id_or_null', default: null, description: 'Invite log channel ID.', example: null, usedBy: 'invites.postLog' },
  { path: 'invites.log', type: 'bool', default: true, description: 'Post join/leave invite logs.', example: true, usedBy: 'invites.onJoin' },
  { path: 'invites.minAge', type: 'int', default: 0, min: 0, max: 365, description: 'Accounts younger than N days count as fake invites (0 = off).', example: 3, usedBy: 'invites.onJoin' },
  { path: 'invites.blacklist', type: 'array', itemType: 'id', default: [], description: 'Inviter IDs ignored.', example: [], usedBy: 'invites.onJoin' },
  { path: 'invites.ranks', type: 'array', default: [], description: 'Reward roles [{ role, count }].', example: [], usedBy: 'invites.applyRanks' },
  { path: 'invites.countBots', type: 'bool', default: false, description: 'Count bot accounts toward invites.', example: false, usedBy: 'invites.recordJoinInDb' },
  { path: 'invites.countRejoins', type: 'bool', default: false, description: 'Count returning members as fresh invites.', example: false, usedBy: 'invites.recordJoinInDb' },
  { path: 'invites.countFake', type: 'bool', default: false, description: 'Count young accounts as valid invites instead of fake.', example: false, usedBy: 'invites.recordJoinInDb' },

  // Moderation defaults
  { path: 'moderation.defaultReason', type: 'string', default: 'No reason provided', max: 300, description: 'Default reason when none is given.', example: 'Rule violation', usedBy: '/ban, /kick, /warn' },
  { path: 'moderation.dmOnPunish', type: 'bool', default: true, description: 'DM members when warned, kicked, banned, or timed out.', example: true, usedBy: 'commands/moderation' },
  { path: 'moderation.warnExpiryDays', type: 'int', default: 0, min: 0, max: 3650, description: 'Days after which warnings expire (0 = never).', example: 30, usedBy: 'cases' },
  { path: 'moderation.maxPurge', type: 'int', default: 100, min: 1, max: 500, description: 'Maximum messages purgeable at once.', example: 100, usedBy: '/purge' },

  // SubVerify (YouTube OCR)
  { path: 'subverify.enabled', type: 'bool', default: true, description: 'Enable YouTube screenshot verification.', example: true, usedBy: 'core/subverify' },
  { path: 'subverify.channelId', type: 'id_or_null', default: null, description: 'Channel ID monitored for screenshots.', example: null, usedBy: 'core/subverify' },
  { path: 'subverify.roleId', type: 'id_or_null', default: null, description: 'Role ID granted on verified subscription.', example: null, usedBy: 'core/subverify' },
  { path: 'subverify.ytChannel', type: 'string', default: 'Itz0Cat', max: 80, description: 'Target YouTube channel name or handle.', example: 'Itz0Cat', usedBy: 'core/subverify' },
  { path: 'subverify.sticky', type: 'bool', default: true, description: 'Keep sticky guide message at bottom of channel.', example: true, usedBy: 'core/subverify' },

  // Logs & Modlog
  { path: 'logs.channel', type: 'id_or_null', default: null, description: 'Default server log channel ID.', example: null, usedBy: 'core/logger' },
  { path: 'logs.events', type: 'object', default: {}, description: 'Per-event boolean toggles (messageDelete, memberJoin, ban, etc.).', example: { messageDelete: true }, usedBy: 'core/logger' },
  { path: 'logs.ignore', type: 'array', itemType: 'id', default: [], description: 'Channel IDs ignored by logging.', example: [], usedBy: 'core/logger' },
  { path: 'modlog', type: 'id_or_null', default: null, description: 'Channel ID for moderation cases.', example: null, usedBy: 'core/cases' },

  // Misc per-guild maps
  { path: 'stickyRoles', type: 'array', itemType: 'id', default: [], description: 'Role IDs re-applied when a member rejoins.', example: [], usedBy: 'guildMemberAdd, guildMemberRemove' },
  { path: 'stickies', type: 'object', default: {}, description: 'Channel sticky messages keyed by channel ID.', example: {}, usedBy: 'messageCreate' },
  { path: 'autoresponders', type: 'array', default: [], description: 'Autoresponder triggers [{ trigger, response, mode }].', example: [], usedBy: 'messageCreate' },
  { path: 'customcmds', type: 'object', default: {}, description: 'Prefix custom commands { name: response }.', example: {}, usedBy: 'messageCreate' },
  { path: 'hlblocks', type: 'object', default: {}, description: 'Highlight-blocked channels keyed by user ID.', example: {}, usedBy: 'messageCreate' },
  { path: 'disabled', type: 'array', itemType: 'string', default: [], description: 'Disabled command names.', example: [], usedBy: 'core/dispatch' },
  { path: 'commandSettings', type: 'object', default: {}, description: 'Per-command overrides { enabled, allowedRoles, deniedRoles, cooldown, ephemeral }.', example: {}, usedBy: 'core/dispatch' },

  // AI Server Builder (/build)
  { path: 'build.enabled', type: 'bool', default: true, description: 'Enable /build AI server builder.', example: true, usedBy: '/build' },
  { path: 'build.cooldownMinutes', type: 'int', default: 5, min: 0, max: 1440, description: 'Cooldown between AI builds per server in minutes.', example: 5, usedBy: '/build prompt' },
  { path: 'build.dailyCap', type: 'int', default: 10, min: 1, max: 100, description: 'Maximum AI builds per server per 24 hours.', example: 10, usedBy: '/build prompt' },
  { path: 'build.defaultStyle', type: 'enum', enum: ['clean', 'plain', 'minimal'], default: 'clean', description: 'Default channel naming style.', example: 'clean', usedBy: '/build prompt' },
  { path: 'build.maxRoles', type: 'int', default: 25, min: 1, max: 25, description: 'Maximum roles allowed per build.', example: 25, usedBy: 'builder.executeBuild' },
  { path: 'build.maxCategories', type: 'int', default: 8, min: 1, max: 8, description: 'Maximum categories allowed per build.', example: 8, usedBy: 'builder.executeBuild' },
  { path: 'build.maxChannels', type: 'int', default: 40, min: 1, max: 40, description: 'Maximum channels allowed per build.', example: 40, usedBy: 'builder.executeBuild' },
  { path: 'build.allowElevatedPermissions', type: 'bool', default: false, description: 'Allow server owner to confirm elevated role permissions during /build.', example: false, usedBy: 'builder.executeBuild' },
];

function getAtPath(obj, pathStr) {
  return pathStr.split('.').reduce((acc, k) => (acc && typeof acc === 'object' ? acc[k] : undefined), obj);
}

function validateEmbedObj(e, basePath, errors) {
  if (e === null) return;
  if (typeof e !== 'object' || Array.isArray(e)) {
    errors.push(`${basePath}: must be an embed object or null`);
    return;
  }
  if (e.title !== undefined && (typeof e.title !== 'string' || e.title.length > 256)) {
    errors.push(`${basePath}.title: must be a string up to 256 characters`);
  }
  if (e.description !== undefined && (typeof e.description !== 'string' || e.description.length > 4000)) {
    errors.push(`${basePath}.description: must be a string up to 4000 characters`);
  }
  if (e.footer !== undefined) {
    const f = typeof e.footer === 'string' ? e.footer : e.footer?.text;
    if (typeof f !== 'string' || f.length > 2048) {
      errors.push(`${basePath}.footer: must be a string up to 2048 characters`);
    }
  }
  if (e.color !== undefined && theme.parseHex(e.color) === null) {
    errors.push(`${basePath}.color: invalid hex/int color`);
  }
  for (const imgKey of ['image', 'thumbnail']) {
    if (e[imgKey] !== undefined && e[imgKey] !== null && e[imgKey] !== '') {
      const u = typeof e[imgKey] === 'string' ? e[imgKey] : e[imgKey]?.url;
      if (typeof u !== 'string' || !/^https?:\/\//i.test(u)) {
        errors.push(`${basePath}.${imgKey}: must be a valid http(s) URL`);
      }
    }
  }
  if (e.fields !== undefined) {
    if (!Array.isArray(e.fields) || e.fields.length > 25) {
      errors.push(`${basePath}.fields: must be an array of at most 25 fields`);
    } else {
      e.fields.forEach((f, idx) => {
        if (!f || typeof f !== 'object') errors.push(`${basePath}.fields[${idx}]: must be an object`);
        else {
          if (typeof f.name !== 'string' || f.name.length > 256) errors.push(`${basePath}.fields[${idx}].name: string max 256 chars`);
          if (typeof f.value !== 'string' || f.value.length > 1024) errors.push(`${basePath}.fields[${idx}].value: string max 1024 chars`);
        }
      });
    }
  }
}

function validateValue(def, val, errors) {
  if (val === undefined) return;
  const p = def.path;
  if (typeof val === 'string' && PLACEHOLDER_RE.test(val)) {
    errors.push(`${p}: placeholder string "${val}" is not allowed (replace with a real ID or null)`);
    return;
  }
  switch (def.type) {
    case 'bool':
      if (typeof val !== 'boolean') errors.push(`${p}: expected boolean`);
      break;
    case 'int':
      if (typeof val !== 'number' || !Number.isInteger(val)) errors.push(`${p}: expected integer`);
      else {
        if (def.min != null && val < def.min) errors.push(`${p}: must be >= ${def.min}`);
        if (def.max != null && val > def.max) errors.push(`${p}: must be <= ${def.max}`);
      }
      break;
    case 'string':
      if (typeof val !== 'string') errors.push(`${p}: expected string`);
      else {
        if (def.min != null && val.length < def.min) errors.push(`${p}: length must be >= ${def.min}`);
        if (def.max != null && val.length > def.max) errors.push(`${p}: length must be <= ${def.max}`);
      }
      break;
    case 'string_or_null':
      if (val !== null && typeof val !== 'string') errors.push(`${p}: expected string or null`);
      else if (typeof val === 'string' && def.max != null && val.length > def.max) errors.push(`${p}: length must be <= ${def.max}`);
      break;
    case 'id_or_null':
      if (val !== null && (typeof val !== 'string' || !ID_RE.test(val))) errors.push(`${p}: expected Discord ID string (15-22 digits) or null`);
      break;
    case 'color':
      if (typeof val !== 'number' && (typeof val !== 'string' || !HEX_RE.test(val))) errors.push(`${p}: expected #RGB/#RRGGBB hex color or integer`);
      break;
    case 'enum':
      if (!def.enum.includes(val)) errors.push(`${p}: must be one of ${def.enum.join(', ')}`);
      break;
    case 'array':
      if (!Array.isArray(val)) errors.push(`${p}: expected array`);
      else if (def.itemType === 'id') {
        val.forEach((item, idx) => {
          if (typeof item !== 'string' || !ID_RE.test(item)) errors.push(`${p}[${idx}]: expected Discord ID string`);
        });
      }
      break;
    case 'object':
      if (typeof val !== 'object' || val === null || Array.isArray(val)) errors.push(`${p}: expected object`);
      break;
    case 'embed_or_null':
      validateEmbedObj(val, p, errors);
      break;
    case 'formQuestions':
      if (!Array.isArray(val) || val.length > 5) {
        errors.push(`${p}: must be an array of at most 5 form questions`);
      } else {
        val.forEach((q, idx) => {
          if (!q || typeof q !== 'object') errors.push(`${p}[${idx}]: must be an object`);
          else if (typeof q.label !== 'string' || !q.label.trim() || q.label.length > 45) {
            errors.push(`${p}[${idx}].label: required string (1-45 chars)`);
          }
        });
      }
      break;
  }
}

function validateConfig(data) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['root: expected a JSON object'];
  }
  for (const def of SCHEMA) {
    const val = getAtPath(data, def.path);
    validateValue(def, val, errors);
  }
  return errors;
}

module.exports = { SCHEMA, validateConfig, validateEmbedObj, PLACEHOLDER_RE, ID_RE };
