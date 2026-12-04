# pi-1m-context

A [Pi](https://pi.dev) extension for extended context on the ChatGPT subscription channel (`openai-codex`). The `/longctx` command uses the **872,000-token configurable ceiling** from the [official Codex CLI 0.174.0 catalog](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/models-manager/models.json), not the 1,050,000-token OpenAI API specification.

| Model | Codex default | `/longctx on` |
|---|---:|---:|
| `gpt-6.2-sol` | 500,000 | 872,000 |
| `gpt-6.2-astra` | 272,000 | 872,000 |
| `gpt-6.1-terra` | 500,000 | 872,000 |
| `gpt-6.1-sol` | 500,000 | 872,000 |
| `gpt-6-astra` | 272,000 | 872,000 |
| `gpt-6-sol` | 272,000 | 872,000 |
| `gpt-6-luna` | 272,000 | 872,000 |
| `gpt-5.6-luna` | 272,000 | 872,000 |

The extension does not change model availability, server limits, or other providers. It does not include GPT-5.6 Sol and Terra, [removed from most subscribers' model pickers](https://developers.openai.com/codex/models#gpt-56-sol-and-terra-retirement).

## Install or update

```bash
pi install git:github.com/outmost9271/pi-1m-context
pi update git:github.com/outmost9271/pi-1m-context
```

Restart Pi or run `/reload` after updating. Existing enabled installs migrate automatically and retain their original restore points.

## Usage

```text
/longctx            toggle
/longctx on         enable the extended window
/longctx off        restore previous overrides or Codex defaults
/longctx status     show the current state
```

`/1m` remains a compatibility alias.

Off is the default. The extension saves the switch and previous values in `<agent-dir>/extensions/pi-1m-context/config.json`, synchronizes `providers.openai-codex.modelOverrides` in `<agent-dir>/models.json`, and updates the active model immediately. `<agent-dir>` is `$PI_CODING_AGENT_DIR` when set, otherwise `~/.pi/agent`. Run `/longctx off` before uninstalling to restore the previous values.

872,000 is Pi's configured model window, not a guarantee that a request of that size will succeed. The official Codex client also reserves headroom when computing its own usable budget; this extension does not make Pi use Codex's budgeting algorithm. Larger requests can use more of your subscription allowance.

## Tests

Run `npm test` with Node.js 22 or newer. Tests use temporary settings and do not send model requests.

## License

MIT
