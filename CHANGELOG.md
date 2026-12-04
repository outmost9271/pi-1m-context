# Changelog

## [0.2.1] - 2026-12-04

- Use `/longctx` as the primary command and keep `/1m` as a compatibility alias.

## [0.2.0] - 2026-12-04

- Align extended context with the official Codex CLI 0.174.0 catalog ceiling of
  872,000 tokens instead of the OpenAI API's 1,050,000-token specification.
- Add GPT-6.1 Terra/Sol, GPT-6 Astra/Sol/Luna, and GPT-5.6 Luna.
- Migrate existing enabled settings while preserving the previous override for
  every supported model. Create missing model override entries when needed.

## [0.1.1] - 2026-12-03

- Removed the `1M ctx: on` footer status. The switch now only reports through
  `/1m` notifications.

## [0.1.0] - 2026-12-03

- Initial release.
- `/1m` command with `on`, `off`, `status`, and toggle.
- Sets GPT-6.2 Astra and Sol to 1,050,000 tokens and restores 272,000 / 500,000.
- Persists state in the agent extensions directory and syncs `models.json`.
- Applies changes to the active session immediately.
