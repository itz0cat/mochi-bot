# Mochi Bot — Master Configuration Preset Guide (`MASTER_CONFIG_GUIDE.md`)

Give this document to an AI (or use it yourself) to generate a single `.json` file that configures **every single setting** in Mochi — including advanced/internal options not exposed in standard commands.

Once generated, upload the `.json` file in Discord using:
- Slash command: `/masterconfig import file:<your-config.json>`
- Prefix command: `.mc import` (with the `.json` file attached)

You can also export your server's current config at any time with `/masterconfig export` (`.mc export`).

---

## Full JSON Schema & Options

Every top-level key is **optional**. Only include the sections you want to configure or overwrite.

```json
{
  "version": 1,
  "prefix": ".",
  "staff": {
    "modRole": "ROLE_ID_OR_NULL",
    "adminRole": "ROLE_ID_OR_NULL"
  },
  "welcome": {
    "on": true,
    "channel": "CHANNEL_ID",
    "message": "Welcome {user} to **{server}**! You are member **#{count}**.",
    "goodbyeOn": false,
    "goodbyeChannel": "CHANNEL_ID_OR_NULL",
    "goodbye": "**{username}** has left {server}.",
    "dmOn": false,
    "dm": "Welcome to **{server}**!",
    "autorole": "ROLE_ID_OR_NULL"
  },
  "ticket": {
    "staffRole": "ROLE_ID",
    "category": "CATEGORY_ID",
    "logChannel": "CHANNEL_ID",
    "panelChannel": "CHANNEL_ID",
    "max": 1,
    "blacklist": ["USER_ID"],
    "channelPrefix": "support-",
    "buttonLabel": "Open Support Ticket",
    "buttonEmoji": "🎫",
    "buttonStyle": 1,
    "formEnabled": true,
    "formTitle": "Support Request Form",
    "formQuestions": [
      { "label": "What do you need help with?", "placeholder": "Explain clearly...", "style": "paragraph", "required": true },
      { "label": "Order / User ID (optional)", "placeholder": "12345...", "style": "short", "required": false }
    ],
    "panelEmbed": {
      "title": "🎫 Need Support?",
      "description": "Click the button below to open a private ticket with our staff.",
      "color": "#aed9f7",
      "footer": "Please do not ping staff unnecessarily",
      "image": "https://example.com/banner.png",
      "thumbnail": "https://example.com/icon.png",
      "fields": [
        { "name": "Response Time", "value": "Usually under 15 minutes", "inline": true }
      ]
    },
    "openEmbed": {
      "title": "🎫 Ticket #{num}",
      "description": "Hello {user}! Staff will be with you shortly.{note}",
      "color": "#aed9f7",
      "footer": "Click Close when resolved."
    }
  },
  "events": {
    "channel": "CHANNEL_ID",
    "manager": "ROLE_ID_OR_NULL",
    "ping": "ROLE_ID_OR_everyone_OR_here_OR_NULL",
    "partner": "PARTNER_GUILD_ID_OR_NULL",
    "role": "DEFAULT_REQ_ROLE_ID_OR_NULL",
    "invites": 0,
    "messages": 0,
    "voiceMinutes": 0,
    "bonus": [
      { "role": "BOOSTER_ROLE_ID", "entries": 2 }
    ],
    "blacklist": ["USER_ID"],
    "templates": {
      "nitro": { "prize": "Nitro Monthly", "duration": "24h", "winners": 1 }
    }
  },
  "verification": {
    "enabled": true,
    "channelId": "CHANNEL_ID",
    "roleId": "VERIFIED_ROLE_ID",
    "unverifiedRoleId": "UNVERIFIED_ROLE_ID_OR_NULL",
    "logChannelId": "LOG_CHANNEL_ID",
    "mode": "role",
    "buttonLabel": "Verify Account",
    "buttonEmoji": "🛡️",
    "embed": {
      "title": "🛡️ Verify to Unlock Server",
      "description": "Click below to verify via Discord OAuth2 and gain instant access.",
      "color": "#a8e6cf",
      "footer": "Safe & Automated Verification",
      "image": "https://example.com/verify.png"
    }
  },
  "automod": {
    "action": "timeout",
    "timeoutMins": 10,
    "raidmode": false,
    "panic": false,
    "words": ["badword1", "badword2"],
    "whitelist": {
      "channels": ["CHANNEL_ID"],
      "roles": ["ROLE_ID"],
      "invites": ["myinvitecode"]
    },
    "filters": {
      "spam": { "on": true, "limit": 5, "window": 5 },
      "flood": { "on": true, "repeats": 3 },
      "caps": { "on": true, "pct": 70, "min": 10 },
      "invite": { "on": true },
      "link": { "on": false },
      "massmention": { "on": true, "limit": 5 },
      "zalgo": { "on": true },
      "ghostping": { "on": true },
      "nsfw": { "on": false },
      "alt": { "on": false, "days": 3 },
      "raid": { "on": true, "joins": 5, "window": 10 },
      "words": { "on": true }
    },
    "antinuke": {
      "on": true,
      "limit": 3,
      "window": 30,
      "punishment": "quarantine",
      "antiBot": true,
      "trusted": ["TRUSTED_ADMIN_USER_ID"]
    }
  },
  "invites": {
    "channel": "INVITE_LOG_CHANNEL_ID_OR_NULL",
    "log": true,
    "minAge": 3,
    "ranks": [
      { "role": "ROLE_ID", "count": 5 }
    ],
    "blacklist": ["USER_ID"]
  },
  "subverify": {
    "enabled": true,
    "channelId": "CHANNEL_ID",
    "roleId": "SUBSCRIBER_ROLE_ID",
    "ytChannel": "Itz0Cat",
    "sticky": true
  },
  "logs": {
    "channel": "DEFAULT_LOG_CHANNEL_ID",
    "categories": {
      "message": "CHANNEL_ID",
      "member": "CHANNEL_ID",
      "mod": "CHANNEL_ID",
      "server": "CHANNEL_ID",
      "voice": "CHANNEL_ID"
    },
    "ignored": ["CHANNEL_ID"]
  },
  "modlog": "MODLOG_CHANNEL_ID_OR_NULL",
  "stickyRoles": ["ROLE_ID"],
  "stickies": {
    "CHANNEL_ID": { "text": "Sticky message text" }
  },
  "autoresponders": [
    { "trigger": "ip", "response": "Server IP: play.example.com", "mode": "exact" }
  ],
  "customcmds": {
    "rules": "Be respectful to everyone in {server}!"
  },
  "disabled": []
}
```

---

## Notes on Special / Advanced Fields
- `ticket.buttonStyle`: `1` = Primary (Blurple), `2` = Secondary (Grey), `3` = Success (Green), `4` = Danger (Red).
- `ticket.formQuestions`: Up to **5** questions per modal (`style`: `"short"` or `"paragraph"`).
- `ticket.openEmbed`: Supports placeholders `{user}`, `{username}`, `{num}`, `{note}`.
- `verification.mode`: `"role"` (grants `roleId`) or `"default"` (removes `unverifiedRoleId` / grants default `Verified` role).
- `automod.antinuke.punishment`: `"quarantine"` (strips all roles), `"ban"`, or `"kick"`.
- `automod.action`: `"delete"`, `"warn"`, `"timeout"`, `"kick"`, or `"ban"`.
- `colors`: Accepts hex strings (`"#ffb7d5"`) or decimal integers.
