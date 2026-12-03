# Changelog

## [0.1.1] - 2026-12-03

- Removed the `1M ctx: on` footer status. The switch now only reports through
  `/1m` notifications.

## [0.1.0] - 2026-12-03

- Initial release.
- `/1m` command with `on`, `off`, `status`, and toggle.
- Sets GPT-6.2 Astra and Sol to 1,050,000 tokens and restores 272,000 / 500,000.
- Persists state in the agent extensions directory and syncs `models.json`.
- Applies changes to the active session immediately.
