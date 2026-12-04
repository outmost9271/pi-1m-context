/**
 * pi-1m-context
 *
 * Toggle the extended context window for ChatGPT subscription models.
 *
 * On:  use the official Codex CLI catalog's configurable ceiling (872,000).
 * Off: restore the previous overrides or the per-model Codex defaults.
 *
 * The switch is persisted in <agent-dir>/extensions/pi-1m-context/config.json.
 * `models.json` overrides are kept in sync so new sessions, `pi --list-models`,
 * and other processes see the same value. The active session is updated in
 * memory immediately.
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { Model } from "@earendil-works/pi-ai";

const PROVIDER = "openai-codex";
const CODEX_MAX_WINDOW = 872_000;
const PLUGIN_ID = "pi-1m-context";

// Defaults from the official Codex CLI 0.174.0 catalog. Exclude retired
// subscription models and internal slugs, even if present in the catalog.
const TARGETS = {
	"gpt-6.2-sol": 500_000,
	"gpt-6.2-astra": 272_000,
	"gpt-6.1-terra": 500_000,
	"gpt-6.1-sol": 500_000,
	"gpt-6-astra": 272_000,
	"gpt-6-sol": 272_000,
	"gpt-6-luna": 272_000,
	"gpt-5.6-luna": 272_000,
} as const;

type TargetId = keyof typeof TARGETS;
type Previous = Partial<Record<TargetId, number | null>>;

interface State {
	enabled: boolean;
	previous?: Previous;
}

interface ModelsDoc {
	providers?: Record<string, { modelOverrides?: Record<string, Record<string, unknown>> }>;
}

function agentDir(): string {
	return process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), ".pi", "agent");
}

function configFile(): string {
	return path.join(agentDir(), "extensions", PLUGIN_ID, "config.json");
}

function modelsFile(): string {
	return path.join(agentDir(), "models.json");
}

function readJson<T>(file: string): T | undefined {
	try {
		return JSON.parse(fs.readFileSync(file, "utf8")) as T;
	} catch {
		return undefined;
	}
}

function writeJson(file: string, value: unknown): void {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.tmp`;
	fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
	fs.renameSync(tmp, file);
}

function readState(): State {
	const state = readJson<State>(configFile());
	return { enabled: state?.enabled === true, previous: state?.previous };
}

function writeState(state: State): void {
	writeJson(configFile(), state);
}

function isTarget(id: string | undefined): id is TargetId {
	return !!id && Object.prototype.hasOwnProperty.call(TARGETS, id);
}

function targetIds(): TargetId[] {
	return Object.keys(TARGETS) as TargetId[];
}

function readModels(): ModelsDoc {
	try {
		return JSON.parse(fs.readFileSync(modelsFile(), "utf8")) as ModelsDoc;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
		throw error;
	}
}

function codexOverrides(doc: ModelsDoc) {
	return doc.providers?.[PROVIDER]?.modelOverrides;
}

function contextOverride(doc: ModelsDoc, id: TargetId): number | undefined {
	const value = codexOverrides(doc)?.[id]?.contextWindow;
	return typeof value === "number" ? value : undefined;
}

/** Save missing restore values before writing an override, including on upgrades. */
function enable(): boolean {
	const state = readState();
	const doc = readModels();
	const previous = state.enabled ? { ...state.previous } : {};
	let saveState = !state.enabled;
	for (const id of targetIds()) {
		if (Object.hasOwn(previous, id)) continue;
		previous[id] = contextOverride(doc, id) ?? null;
		saveState = true;
	}
	if (saveState) writeState({ enabled: true, previous });

	const provider = ((doc.providers ??= {})[PROVIDER] ??= {});
	const overrides = (provider.modelOverrides ??= {});
	let changed = false;
	for (const id of targetIds()) {
		const entry = (overrides[id] ??= {});
		if (entry.contextWindow === CODEX_MAX_WINDOW) continue;
		entry.contextWindow = CODEX_MAX_WINDOW;
		changed = true;
	}
	if (changed) writeJson(modelsFile(), doc);
	return changed;
}

function disable(previous: Previous = {}): ModelsDoc {
	const doc = readModels();
	const overrides = codexOverrides(doc);
	let changed = false;
	if (overrides) {
		for (const id of targetIds()) {
			if (!Object.hasOwn(previous, id)) continue;
			const value = previous[id];
			if (typeof value === "number") {
				const entry = (overrides[id] ??= {});
				if (entry.contextWindow === value) continue;
				entry.contextWindow = value;
			} else {
				const entry = overrides[id];
				if (!entry || !("contextWindow" in entry)) continue;
				delete entry.contextWindow;
				if (Object.keys(entry).length === 0) delete overrides[id];
			}
			changed = true;
		}
	}
	if (changed) writeJson(modelsFile(), doc);
	writeState({ enabled: false });
	return doc;
}

/** Update the live model; off must also fix models cached during an enabled session. */
function applyToModel(model: Model | undefined, enabled: boolean, doc?: ModelsDoc): boolean {
	if (!model || model.provider !== PROVIDER || !isTarget(model.id)) return false;
	(model as { contextWindow: number }).contextWindow = enabled
		? CODEX_MAX_WINDOW
		: contextOverride(doc ?? readModels(), model.id) ?? TARGETS[model.id];
	return true;
}

function describe(enabled: boolean): string {
	return enabled
		? `Codex extended context ON: ${CODEX_MAX_WINDOW.toLocaleString("en-US")} tokens for ${targetIds().length} models`
		: "Codex extended context OFF: using previous overrides or Codex defaults";
}

export default function (pi: ExtensionAPI) {
	pi.on("session_start", async (_event, ctx) => {
		if (readState().enabled) {
			enable();
			applyToModel(ctx.model, true);
		}
	});

	pi.on("model_select", async (event) => {
		applyToModel(event.model, readState().enabled);
	});

	const command = {
		description: "Toggle extended context for supported Codex subscription models (872,000 tokens)",
		getArgumentCompletions: (prefix) =>
			["on", "off", "status"]
				.filter((value) => value.startsWith(prefix))
				.map((value) => ({ value, label: value })),
		handler: async (args, ctx) => {
			const arg = args.trim().toLowerCase();
			const state = readState();

			if (arg === "status") {
				ctx.ui.notify(describe(state.enabled), "info");
				return;
			}

			if (arg && arg !== "on" && arg !== "off" && arg !== "toggle") {
				ctx.ui.notify("Usage: /longctx [on|off|status]", "error");
				return;
			}

			const next = arg === "on" ? true : arg === "off" ? false : !state.enabled;

			if (next === state.enabled) {
				ctx.ui.notify(`${describe(next)} (already ${next ? "on" : "off"})`, "info");
				return;
			}

			if (next) {
				const wroteModels = enable();
				const applied = applyToModel(ctx.model, true);
				ctx.ui.notify(
					`${describe(true)}.${wroteModels ? " models.json updated." : ""}` +
						`${applied ? " Current session updated." : " Switch to a supported openai-codex model to use it."}`,
					"info",
				);
			} else {
				const doc = disable(state.previous);
				const applied = applyToModel(ctx.model, false, doc);
				ctx.ui.notify(`${describe(false)}.${applied ? " Current session updated." : ""}`, "info");
			}
		},
	} satisfies Parameters<ExtensionAPI["registerCommand"]>[1];

	pi.registerCommand("longctx", command);
	pi.registerCommand("1m", { ...command, description: "Compatibility alias for /longctx" });
}
