# Changelog

## 2.0.0 — Kat Rebrand, Teal Night Theme, Wizards & Master Config
### Added
- **Teal Night Theme & `/theme` Command**: Default Teal Night palette (`#1FB5A0`, `#A8E6CF`, `#F2C14E`, `#E4572E`, `#1E2A2F`), plus `dark-lime` and `sunset-dark` presets, custom hex colors with contrast validation, custom status icons, and strict server-owner-only permissions.
- **Rebuilt `/help` Menu**: Short home card, permission-aware command filtering, 7-per-page paginated category view, `/help command:<name>` with autocomplete, Get Started setup checklist, and fuzzy prefix typo suggestions (`Did you mean .xyz?`).
- **Multi-Category Ticket Dropdowns & Forms**: Configure multiple ticket categories (single or per-category channels), customizable opening modal forms (up to 5 questions), and JSON/modal embed customization in `/ticket wizard`.
- **Events & Activity Tracking**: Renamed Giveaways category to **Events**, added message & voice time tracking, `/leaderboard`, `/resetstats`, `/giveaway wizard`, and JSON file embed uploads.
- **OAuth2 Verification & Wizards**: Added `/verification` OAuth2 server & wizard, `/automod wizard`, `/antinuke` wizard, `/wizard` hub, and `.subverify` OCR verification.
- **Master Config Single Source of Truth**: Added `src/core/configSchema.js`, atomic validation with path-level error reporting, `merge`/`replace` modes, `dry_run`, `/masterconfig diff`, `/masterconfig reset`, automatic backups with `/masterconfig restore`, `scripts/generate-config-docs.js`, JSON Schema, and 5 validated server presets in `presets/`.

### Fixed
- See [`BUGS.md`](BUGS.md) for the full list of 12 logic, security, race-condition, and memory-leak fixes discovered during the codebase audit.
