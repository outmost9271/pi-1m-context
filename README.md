# pi-1m-context

A small [pi](https://pi.dev) extension that toggles the 1M context window for **GPT-6.2 Astra** and **GPT-6.2 Sol** on the ChatGPT/Codex subscription channel.

| Model | Off (Codex default) | On (API maximum) |
|---|---|---|
| `gpt-6.2-astra` | 272,000 | 1,050,000 |
| `gpt-6.2-sol` | 500,000 | 1,050,000 |

Off is the default. The extension never touches other models or providers.

## Install

```bash
pi install git:github.com/outmost9271/pi-1m-context
```

Or try it for one run:

```bash
pi -e git:github.com/outmost9271/pi-1m-context
```

## Usage

```text
/1m            toggle
/1m on         enable 1M
/1m off        restore Codex defaults
/1m status     show the current state
```

While enabled, the footer shows `1M ctx: on`.

## What it changes

1. **`<agent-dir>/extensions/pi-1m-context/config.json`** — switch state and the values that were present before enabling.
2. **`<agent-dir>/models.json`** — adds or removes `contextWindow` under
   `providers.openai-codex.modelOverrides` for the two models, so new sessions,
   `pi --list-models`, and other processes see the same window.
3. **The active session** — the live model object is updated immediately; no
   restart is needed.

`<agent-dir>` is `$PI_CODING_AGENT_DIR` when set, otherwise `~/.pi/agent`.

Disabling restores the exact `contextWindow` values that were in `models.json`
before enabling. If neither model had an override, the keys are removed.

## Notes

- The 1M window is the API maximum (`1,050,000` total, `922,000` max input,
  `128,000` max output). Codex defaults are lower on purpose.
- A larger window does not add a surcharge on the subscription channel, but
  every request re-sends more context, so the included allowance drains faster.
  Enable it for large repositories or long documents, not as a permanent default.
- Settings written by this extension are plain JSON. If you uninstall while 1M
  is enabled, remove `contextWindow` from the two overrides in `models.json` to
  return to the Codex defaults.
- Only models that advertise 1M are touched; other providers and models are
  left alone.

## License

MIT
