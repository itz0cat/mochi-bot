# Kat Bot — Master Configuration Guide

> Auto-generated from `src/core/configSchema.js` via `node scripts/generate-config-docs.js`. Do not edit by hand.

## Overview
The Master Configuration system lets you export, validate, diff, import, backup, and restore **every per-guild setting** in Kat using a single `.json` file.

## How Import & Export Work
- **Export current config:** `/masterconfig export` (or `.mc export`) downloads `kat-master-<guildId>.json`.
- **Dry run / Diff:** `/masterconfig import file:<json> dry_run:true` or `/masterconfig diff file:<json>` previews changed sections without saving.
- **Apply atomically:** `/masterconfig import file:<json>` validates **all** keys before writing anything. If any key fails, nothing is applied.
- **Automatic backup & restore:** Every import automatically saves the previous config. Run `/masterconfig restore` to roll back.
- **Theme protection:** The `theme` section is applied **only** if the importer is the server owner (`guild.ownerId`). Otherwise it is skipped with `theme skipped: server owner only`.

## Merge vs Replace (`mode`)
- `mode: "merge"` (default): Objects are deep-merged over existing settings; arrays (`words`, `blacklist`, `formQuestions`, `categories`, etc.) replace the target array.
- `mode: "replace"`: Each section present in the JSON completely replaces the server's stored section.
- Legacy aliases `giveaway` → `events` and `logging` → `logs` (plus `logs.ignored` / `logs.ignoredChannels` → `logs.ignore`) are migrated automatically.

## Validation Rules
- Discord IDs (`id_or_null`, `id`): 15–22 digit numeric strings (or `null` where allowed). Placeholder strings like `"ROLE_ID_OR_NULL"` or `"CHANNEL_ID"` are rejected.
- Colors: `#RGB`, `#RRGGBB` (case-insensitive), or 24-bit integer.
- URLs (`image`, `thumbnail`): must start with `http://` or `https://`.
- Length limits: embed `title` ≤ 256, `description` ≤ 4000, `footer` ≤ 2048, `fields` ≤ 25, `buttonLabel` ≤ 80, `formQuestions` ≤ 5.

## Placeholder Reference
| Placeholder | Replaced With | Where It Works |
|---|---|---|
| `{user}` / `{mention}` | Member mention (`<@id>`) | Welcome, Goodbye, DM, `ticket.openEmbed` |
| `{username}` / `{tag}` | Username | Welcome, Goodbye, DM, `ticket.openEmbed` |
| `{server}` | Server name | Welcome, Goodbye, DM, `customcmds`, `autoresponders` |
| `{count}` | Server member count | Welcome, Goodbye |
| `{num}` / `{note}` | Ticket number / form answers | `ticket.openEmbed` |
| `{prize}` / `{winners}` / `{ends}` / `{host}` / `{entries}` / `{requirements}` | Giveaway values | Custom giveaway embeds |

## Duration & Color Formats
- **Durations:** `10s`, `30m`, `6h`, `2d`, `1w`.
- **Colors:** `#1FB5A0`, `#F2C14E`, `#E4572E` (or `#RGB` shorthand).

## Module Reference Tables

### `core`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `version` | `int` | `1` | 1 .. 10 | Configuration schema version. (masterConfig) | `1` |
| `prefix` | `string` | `"."` | 1 .. 5 | Primary text command prefix. (/config prefix, messageCreate) | `"."` |
| `prefixes` | `array` | `["."]` | array | Additional allowed text prefixes. (messageCreate) | `[".","!"]` |
| `timezone` | `string` | `"UTC"` | -∞ .. 64 | Server timezone name (IANA, e.g. UTC, America/New_York). (util, logs) | `"UTC"` |
| `dateFormat` | `string` | `"YYYY-MM-DD HH:mm"` | -∞ .. 40 | Preferred date/time display format. (util) | `"YYYY-MM-DD HH:mm"` |
| `footerText` | `string` | `""` | -∞ .. 200 | Optional default footer text on bot embeds. (ui) | `"Kat Security"` |
| `modlog` | `id_or_null` | `null` | Discord ID or `null` | Channel ID for moderation cases. (core/cases) | `null` |
| `stickyRoles` | `array` | `[]` | array | Role IDs re-applied when a member rejoins. (guildMemberAdd, guildMemberRemove) | `[]` |
| `stickies` | `object` | `{}` | object | Channel sticky messages keyed by channel ID. (messageCreate) | `{}` |
| `autoresponders` | `array` | `[]` | array | Autoresponder triggers [{ trigger, response, mode }]. (messageCreate) | `[]` |
| `customcmds` | `object` | `{}` | object | Prefix custom commands { name: response }. (messageCreate) | `{}` |
| `hlblocks` | `object` | `{}` | object | Highlight-blocked channels keyed by user ID. (messageCreate) | `{}` |
| `disabled` | `array` | `[]` | array | Disabled command names. (core/dispatch) | `[]` |
| `commandSettings` | `object` | `{}` | object | Per-command overrides { enabled, allowedRoles, deniedRoles, cooldown, ephemeral }. (core/dispatch) | `{}` |

### `theme`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `theme.preset` | `enum` | `"teal-night"` | teal-night, dark-lime, sunset-dark, custom | Active server color preset. (/theme, ui) | `"teal-night"` |
| `theme.colors.background` | `color` | `"#1E2A2F"` | `#RGB`, `#RRGGBB`, or int | Theme background surface hex. (/theme) | `"#1E2A2F"` |
| `theme.colors.primary` | `color` | `"#1FB5A0"` | `#RGB`, `#RRGGBB`, or int | Primary / info embed color. (/theme, ui) | `"#1FB5A0"` |
| `theme.colors.soft` | `color` | `"#A8E6CF"` | `#RGB`, `#RRGGBB`, or int | Success / soft embed color. (/theme, ui) | `"#A8E6CF"` |
| `theme.colors.highlight` | `color` | `"#F2C14E"` | `#RGB`, `#RRGGBB`, or int | Warning / highlight embed color. (/theme, ui) | `"#F2C14E"` |
| `theme.colors.error` | `color` | `"#E4572E"` | `#RGB`, `#RRGGBB`, or int | Error / destructive embed color. (/theme, ui) | `"#E4572E"` |
| `theme.emoji.ok` | `string` | `"✅"` | -∞ .. 40 | Success status icon. (/theme emoji, ui.ok) | `"✅"` |
| `theme.emoji.err` | `string` | `"❌"` | -∞ .. 40 | Error status icon. (/theme emoji, ui.err) | `"❌"` |
| `theme.emoji.warn` | `string` | `"⚠️"` | -∞ .. 40 | Warning status icon. (/theme emoji, ui.warn) | `"⚠️"` |
| `theme.emoji.info` | `string` | `"ℹ️"` | -∞ .. 40 | Info status icon. (/theme emoji, ui.info) | `"ℹ️"` |

### `staff`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `staff.modRole` | `id_or_null` | `null` | Discord ID or `null` | Moderator role ID granted mod permissions. (/config modrole, perms.can) | `"123456789012345678"` |
| `staff.adminRole` | `id_or_null` | `null` | Discord ID or `null` | Admin role ID granted admin permissions. (/config adminrole, perms.can) | `"123456789012345678"` |

### `welcome`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `welcome.on` | `bool` | `false` | `true` / `false` | Enable welcome messages in a channel. (guildMemberAdd) | `true` |
| `welcome.channel` | `id_or_null` | `null` | Discord ID or `null` | Channel ID for welcome messages. (guildMemberAdd) | `"123456789012345678"` |
| `welcome.message` | `string` | `"Welcome {user} to **{server}**! You are member **#{count}**."` | -∞ .. 2000 | Welcome message template. (guildMemberAdd) | `"Welcome {user} to {server}!"` |
| `welcome.goodbyeOn` | `bool` | `false` | `true` / `false` | Enable goodbye messages. (guildMemberRemove) | `false` |
| `welcome.goodbyeChannel` | `id_or_null` | `null` | Discord ID or `null` | Channel ID for goodbye messages. (guildMemberRemove) | `null` |
| `welcome.goodbye` | `string` | `"**{username}** has left {server}."` | -∞ .. 2000 | Goodbye message template. (guildMemberRemove) | `"{username} left {server}."` |
| `welcome.dmOn` | `bool` | `false` | `true` / `false` | Send a welcome DM on join. (guildMemberAdd) | `false` |
| `welcome.dm` | `string` | `"Welcome to **{server}**! Have a look around and say hi."` | -∞ .. 2000 | Welcome DM template. (guildMemberAdd) | `"Welcome to {server}!"` |
| `welcome.autorole` | `id_or_null` | `null` | Discord ID or `null` | Role ID automatically given on join. (guildMemberAdd) | `null` |

### `ticket`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `ticket.staffRole` | `id_or_null` | `null` | Discord ID or `null` | Default support staff role ID. (/ticket setup, tickets) | `"123456789012345678"` |
| `ticket.category` | `id_or_null` | `null` | Discord ID or `null` | Default Discord category ID for ticket channels. (/ticket setup, tickets) | `"123456789012345678"` |
| `ticket.logChannel` | `id_or_null` | `null` | Discord ID or `null` | Ticket transcript & log channel ID. (/ticket setup, tickets) | `"123456789012345678"` |
| `ticket.panelChannel` | `id_or_null` | `null` | Discord ID or `null` | Channel ID where the ticket panel is posted. (/ticket panel, tickets) | `"123456789012345678"` |
| `ticket.max` | `int` | `1` | 1 .. 10 | Maximum simultaneous open tickets per member. (tickets.openTicket) | `1` |
| `ticket.cooldownSeconds` | `int` | `15` | 0 .. 3600 | Cooldown between opening tickets in seconds. (tickets) | `15` |
| `ticket.autoCloseHours` | `int` | `0` | 0 .. 720 | Auto-close inactive tickets after N hours (0 = off). (tickets) | `0` |
| `ticket.blacklist` | `array` | `[]` | array | User IDs blocked from opening tickets. (tickets.openTicket) | `[]` |
| `ticket.channelPrefix` | `string` | `"ticket-"` | 1 .. 20 | Channel name prefix for new tickets. (tickets.openTicket) | `"support-"` |
| `ticket.buttonLabel` | `string` | `"Create ticket"` | 1 .. 80 | Ticket panel button label. (tickets.panelMessage) | `"Open Ticket"` |
| `ticket.buttonEmoji` | `string_or_null` | `"🎫"` | -∞ .. 40 | Ticket panel button emoji. (tickets.panelMessage) | `"🎫"` |
| `ticket.buttonStyle` | `int` | `1` | 1 .. 4 | Discord button style (1=Primary, 2=Secondary, 3=Success, 4=Danger). (tickets.panelMessage) | `1` |
| `ticket.formEnabled` | `bool` | `true` | `true` / `false` | Prompt users with a modal form before opening a ticket. (components/ticket) | `true` |
| `ticket.formTitle` | `string` | `"Open a ticket"` | 1 .. 45 | Modal title for the ticket form. (components/ticket) | `"Support Form"` |
| `ticket.formQuestions` | `formQuestions` | `[{"label":"What do you need help with?","placeholder":"Describe your issue...","style":"paragraph","required":false}]` | formQuestions | Up to 5 modal questions shown before creating a ticket. (components/ticket) | `[{"label":"What do you need help with?","style":"paragraph","required":true}]` |
| `ticket.categories` | `array` | `[]` | array | Dropdown ticket categories (up to 25). (tickets.panelMessage, ticketWizard) | `[]` |
| `ticket.categoryMode` | `enum` | `"single"` | single, per_category | Open all category tickets in one category or separate categories. (tickets.openTicket) | `"single"` |
| `ticket.panelEmbed` | `embed_or_null` | `null` | embed_or_null | Custom embed object for the ticket panel. (tickets.panelMessage) | `null` |
| `ticket.openEmbed` | `embed_or_null` | `null` | embed_or_null | Custom embed object sent inside newly opened tickets. (tickets.openTicket) | `null` |

### `events`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `events.channel` | `id_or_null` | `null` | Discord ID or `null` | Default channel ID for giveaways. (/giveaway start) | `null` |
| `events.manager` | `id_or_null` | `null` | Discord ID or `null` | Role ID allowed to manage giveaways without Manage Server. (/giveaway) | `null` |
| `events.ping` | `string_or_null` | `null` | -∞ .. 32 | Ping target on giveaway start ("everyone", "here", role ID, or null). (giveaways.start) | `null` |
| `events.partner` | `id_or_null` | `null` | Discord ID or `null` | Default partner server ID required to enter giveaways. (giveaways.eligibility) | `null` |
| `events.role` | `id_or_null` | `null` | Discord ID or `null` | Default required role ID for giveaways. (giveaways.eligibility) | `null` |
| `events.invites` | `int` | `0` | 0 .. 10000 | Default minimum invites required for giveaways. (giveaways.eligibility) | `0` |
| `events.messages` | `int` | `0` | 0 .. 1000000 | Default minimum messages required for giveaways. (giveaways.eligibility) | `0` |
| `events.voiceMinutes` | `int` | `0` | 0 .. 1000000 | Default minimum voice minutes required for giveaways. (giveaways.eligibility) | `0` |
| `events.bonus` | `array` | `[]` | array | Bonus entry roles [{ role, entries }]. (giveaways.eligibility) | `[]` |
| `events.blacklist` | `array` | `[]` | array | User IDs blocked from entering giveaways. (giveaways.eligibility) | `[]` |
| `events.templates` | `object` | `{}` | object | Saved giveaway presets by name. (/giveaway template) | `{}` |

### `verification`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `verification.enabled` | `bool` | `true` | `true` / `false` | Enable OAuth2 verification. (/verification) | `true` |
| `verification.channelId` | `id_or_null` | `null` | Discord ID or `null` | Channel ID for the OAuth2 verification panel. (/verification post) | `null` |
| `verification.roleId` | `id_or_null` | `null` | Discord ID or `null` | Role ID granted upon OAuth2 verification. (verification.grantAccess) | `null` |
| `verification.unverifiedRoleId` | `id_or_null` | `null` | Discord ID or `null` | Role ID removed upon OAuth2 verification. (verification.grantAccess) | `null` |
| `verification.logChannelId` | `id_or_null` | `null` | Discord ID or `null` | Channel ID where OAuth2 verifications are logged. (verification.grantAccess) | `null` |
| `verification.mode` | `enum` | `"role"` | role, default | Access mode when OAuth2 verification completes. (verification.grantAccess) | `"role"` |
| `verification.buttonLabel` | `string` | `"Verify Account"` | 1 .. 80 | OAuth2 Verify button label. (verification.panelMessage) | `"Verify Account"` |
| `verification.buttonEmoji` | `string_or_null` | `"🛡️"` | -∞ .. 40 | OAuth2 Verify button emoji. (verification.panelMessage) | `"🛡️"` |
| `verification.embed` | `embed_or_null` | `null` | embed_or_null | Custom embed object for the OAuth2 verification panel. (verification.panelMessage) | `null` |

### `automod`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `automod.action` | `enum` | `"delete"` | delete, warn, timeout, kick, ban | Default AutoMod punishment. (automod.punish) | `"timeout"` |
| `automod.timeoutMins` | `int` | `10` | 1 .. 40320 | Timeout duration in minutes when automod.action is timeout. (automod.punish) | `10` |
| `automod.raidmode` | `bool` | `false` | `true` / `false` | Kick new joins while raid mode is active. (automod.handleJoin) | `false` |
| `automod.panic` | `bool` | `false` | `true` / `false` | Emergency server lockdown flag. (automod.setPanic) | `false` |
| `automod.words` | `array` | `[]` | array | Blocked words list. (automod.detect) | `["badword"]` |
| `automod.whitelist.channels` | `array` | `[]` | array | Channel IDs exempt from AutoMod. (automod.handleMessage) | `[]` |
| `automod.whitelist.roles` | `array` | `[]` | array | Role IDs exempt from AutoMod. (automod.handleMessage) | `[]` |
| `automod.whitelist.invites` | `array` | `[]` | array | Allowed Discord invite codes. (automod.detect) | `[]` |
| `automod.filters.spam.on` | `bool` | `false` | `true` / `false` | Enable spam filter. (automod.detect) | `true` |
| `automod.filters.spam.limit` | `int` | `5` | 2 .. 30 | Messages allowed per window. (automod.detect) | `5` |
| `automod.filters.spam.window` | `int` | `5` | 2 .. 60 | Spam time window in seconds. (automod.detect) | `5` |
| `automod.filters.flood.on` | `bool` | `false` | `true` / `false` | Enable repeated message filter. (automod.detect) | `true` |
| `automod.filters.flood.repeats` | `int` | `3` | 2 .. 20 | Repeated identical messages threshold. (automod.detect) | `3` |
| `automod.filters.caps.on` | `bool` | `false` | `true` / `false` | Enable uppercase caps filter. (automod.detect) | `true` |
| `automod.filters.caps.pct` | `int` | `70` | 30 .. 100 | Uppercase percentage threshold. (automod.detect) | `70` |
| `automod.filters.caps.min` | `int` | `10` | 5 .. 200 | Minimum letter count before checking caps. (automod.detect) | `10` |
| `automod.filters.invite.on` | `bool` | `false` | `true` / `false` | Block external Discord invites. (automod.detect) | `true` |
| `automod.filters.link.on` | `bool` | `false` | `true` / `false` | Block external links. (automod.detect) | `false` |
| `automod.filters.massmention.on` | `bool` | `false` | `true` / `false` | Enable mass mention filter. (automod.detect) | `true` |
| `automod.filters.massmention.limit` | `int` | `5` | 2 .. 50 | Maximum mentions per message. (automod.detect) | `5` |
| `automod.filters.zalgo.on` | `bool` | `false` | `true` / `false` | Block zalgo/combining mark spam. (automod.detect) | `true` |
| `automod.filters.ghostping.on` | `bool` | `false` | `true` / `false` | Alert when a pinged message is deleted. (messageDelete) | `true` |
| `automod.filters.nsfw.on` | `bool` | `false` | `true` / `false` | Enable Discord explicit media filter. (/automod filter nsfw) | `false` |
| `automod.filters.alt.on` | `bool` | `false` | `true` / `false` | Kick newly created accounts. (automod.handleJoin) | `false` |
| `automod.filters.alt.days` | `int` | `3` | 1 .. 365 | Minimum account age in days. (automod.handleJoin) | `3` |
| `automod.filters.raid.on` | `bool` | `false` | `true` / `false` | Enable automatic join-raid detection. (automod.handleJoin) | `true` |
| `automod.filters.raid.joins` | `int` | `5` | 3 .. 100 | Joins threshold to trigger raid mode. (automod.handleJoin) | `5` |
| `automod.filters.raid.window` | `int` | `10` | 3 .. 120 | Raid join window in seconds. (automod.handleJoin) | `10` |
| `automod.filters.words.on` | `bool` | `false` | `true` / `false` | Enable blocked words filter. (automod.detect) | `true` |
| `automod.antinuke.on` | `bool` | `false` | `true` / `false` | Enable Anti-Nuke protection. (automod.nukeCheck) | `true` |
| `automod.antinuke.limit` | `int` | `3` | 1 .. 25 | Destructive actions threshold. (automod.nukeCheck) | `3` |
| `automod.antinuke.window` | `int` | `30` | 5 .. 300 | Anti-Nuke window in seconds. (automod.nukeCheck) | `30` |
| `automod.antinuke.punishment` | `enum` | `"ban"` | ban, quarantine, kick | Anti-Nuke punishment. (automod.nukeCheck) | `"quarantine"` |
| `automod.antinuke.antiBot` | `bool` | `true` | `true` / `false` | Block unauthorized bot additions. (automod.handleJoin) | `true` |
| `automod.antinuke.trusted` | `array` | `[]` | array | Trusted admin user IDs exempt from Anti-Nuke. (automod.nukeCheck) | `[]` |
| `automod.verify.role` | `id_or_null` | `null` | Discord ID or `null` | Role ID given by the button verify command (/automod verify). (components/verify) | `null` |

### `invites`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `invites.channel` | `id_or_null` | `null` | Discord ID or `null` | Invite log channel ID. (invites.postLog) | `null` |
| `invites.log` | `bool` | `true` | `true` / `false` | Post join/leave invite logs. (invites.onJoin) | `true` |
| `invites.minAge` | `int` | `0` | 0 .. 365 | Accounts younger than N days count as fake invites (0 = off). (invites.onJoin) | `3` |
| `invites.blacklist` | `array` | `[]` | array | Inviter IDs ignored. (invites.onJoin) | `[]` |
| `invites.ranks` | `array` | `[]` | array | Reward roles [{ role, count }]. (invites.applyRanks) | `[]` |
| `invites.countBots` | `bool` | `false` | `true` / `false` | Count bot accounts toward invites. (invites.recordJoinInDb) | `false` |
| `invites.countRejoins` | `bool` | `false` | `true` / `false` | Count returning members as fresh invites. (invites.recordJoinInDb) | `false` |
| `invites.countFake` | `bool` | `false` | `true` / `false` | Count young accounts as valid invites instead of fake. (invites.recordJoinInDb) | `false` |

### `moderation`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `moderation.defaultReason` | `string` | `"No reason provided"` | -∞ .. 300 | Default reason when none is given. (/ban, /kick, /warn) | `"Rule violation"` |
| `moderation.dmOnPunish` | `bool` | `true` | `true` / `false` | DM members when warned, kicked, banned, or timed out. (commands/moderation) | `true` |
| `moderation.warnExpiryDays` | `int` | `0` | 0 .. 3650 | Days after which warnings expire (0 = never). (cases) | `30` |
| `moderation.maxPurge` | `int` | `100` | 1 .. 500 | Maximum messages purgeable at once. (/purge) | `100` |

### `subverify`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `subverify.enabled` | `bool` | `true` | `true` / `false` | Enable YouTube screenshot verification. (core/subverify) | `true` |
| `subverify.channelId` | `id_or_null` | `null` | Discord ID or `null` | Channel ID monitored for screenshots. (core/subverify) | `null` |
| `subverify.roleId` | `id_or_null` | `null` | Discord ID or `null` | Role ID granted on verified subscription. (core/subverify) | `null` |
| `subverify.ytChannel` | `string` | `"Itz0Cat"` | -∞ .. 80 | Target YouTube channel name or handle. (core/subverify) | `"Itz0Cat"` |
| `subverify.sticky` | `bool` | `true` | `true` / `false` | Keep sticky guide message at bottom of channel. (core/subverify) | `true` |

### `logs`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `logs.channel` | `id_or_null` | `null` | Discord ID or `null` | Default server log channel ID. (core/logger) | `null` |
| `logs.events` | `object` | `{}` | object | Per-event boolean toggles (messageDelete, memberJoin, ban, etc.). (core/logger) | `{"messageDelete":true}` |
| `logs.ignore` | `array` | `[]` | array | Channel IDs ignored by logging. (core/logger) | `[]` |

### `build`
| Key | Type | Default | Allowed values | What it does | Example |
|---|---|---|---|---|---|
| `build.enabled` | `bool` | `true` | `true` / `false` | Enable /build AI server builder. (/build) | `true` |
| `build.cooldownMinutes` | `int` | `5` | 0 .. 1440 | Cooldown between AI builds per server in minutes. (/build prompt) | `5` |
| `build.dailyCap` | `int` | `10` | 1 .. 100 | Maximum AI builds per server per 24 hours. (/build prompt) | `10` |
| `build.defaultStyle` | `enum` | `"clean"` | clean, plain, minimal | Default channel naming style. (/build prompt) | `"clean"` |
| `build.maxRoles` | `int` | `25` | 1 .. 25 | Maximum roles allowed per build. (builder.executeBuild) | `25` |
| `build.maxCategories` | `int` | `8` | 1 .. 8 | Maximum categories allowed per build. (builder.executeBuild) | `8` |
| `build.maxChannels` | `int` | `40` | 1 .. 40 | Maximum channels allowed per build. (builder.executeBuild) | `40` |
| `build.allowElevatedPermissions` | `bool` | `false` | `true` / `false` | Allow server owner to confirm elevated role permissions during /build. (builder.executeBuild) | `false` |

## Common Mistakes
- Leaving placeholder text like `"ROLE_ID_OR_NULL"` instead of `null` or a real 17–19 digit Discord ID.
- Putting more than 5 items in `ticket.formQuestions` (Discord modals allow max 5 inputs).
- Including a `theme` block when someone other than the server owner runs `/masterconfig import` (Kat skips `theme` and applies the rest).
- Trailing commas or comments inside `.json` files.
