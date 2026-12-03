/**
 * pi-1m-context
 *
 * Toggle the 1M context window for GPT-6.2 Astra and GPT-6.2 Sol on the
 * ChatGPT/Codex subscription channel.
 *
 * On:  both models use the highest window the API spec advertises (1,050,000).
 * Off: Astra returns to 272,000 and Sol to 500,000 (the Codex defaults).
 *
 * The switch is persisted in <agent-dir>/extensions/pi-1m-context/config.json.
 * `models.json` overrides are kept in sync so new sessions, `pi --list-models`,
 * and other processes see the same value. The active session is updated in
 * memory immediately.
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { Model } from "@earendil-works/pi-ai";

const PROVIDER = "openai-codex";
const ONE_MILLION = 1_050_000;
const PLUGIN_ID = "pi-1m-context";

/** Official Codex defaults for the two 1M-capable models. */
const TARGETS = {
	"gpt-6.2-astra": 272_000,
	"gpt-6.2-sol": 500_000,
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

function codexOverrides(doc: ModelsDoc | undefined): Record<string, Record<string, unknown>> | undefined {
	return doc?.providers?.[PROVIDER]?.modelOverrides;
}

/** Read the current override values so "off" restores what was there before. */
function capturePrevious(): Previous {
	const overrides = codexOverrides(readJson<ModelsDoc>(modelsFile())) ?? {};
	const previous: Previous = {};
	for (const id of targetIds()) {
		const value = overrides[id]?.contextWindow;
		previous[id] = typeof value === "number" ? value : null;
	}
	return previous;
}

/** Persist the window into models.json. Returns true when the file changed. */
function applyOverrides(enabled: boolean, previous?: Previous): boolean {
	const doc = readJson<ModelsDoc>(modelsFile());
	const overrides = codexOverrides(doc);
	if (!doc || !overrides) return false;

	let changed = false;
	for (const id of targetIds()) {
		const entry = overrides[id];
		if (!entry) continue;

		if (enabled) {
			if (entry.contextWindow !== ONE_MILLION) {
				entry.contextWindow = ONE_MILLION;
				changed = true;
			}
			continue;
		}

		const previousValue = previous?.[id];
		if (typeof previousValue === "number") {
			if (entry.contextWindow !== previousValue) {
				entry.contextWindow = previousValue;
				changed = true;
			}
		} else if ("contextWindow" in entry) {
			delete entry.contextWindow;
			changed = true;
		}
	}

	if (changed) writeJson(modelsFile(), doc);
	return changed;
}

/** Update the live model object so the current session reacts without a restart. */
function applyToModel(model: Model | undefined, enabled: boolean, previous?: Previous): boolean {
	if (!model || model.provider !== PROVIDER || !isTarget(model.id)) return false;
	if (enabled) {
		(model as { contextWindow: number }).contextWindow = ONE_MILLION;
		return true;
	}
	const previousValue = previous?.[model.id];
	(model as { contextWindow: number }).contextWindow =
		typeof previousValue === "number" ? previousValue : TARGETS[model.id];
	return true;
}

function setStatus(ctx: ExtensionContext, enabled: boolean): void {
	try {
		ctx.ui.setStatus(PLUGIN_ID, enabled ? "1M ctx: on" : undefined);
	} catch {
		// UI is unavailable in print/JSON mode.
	}
}

function describe(enabled: boolean): string {
	return enabled
		? `1M context ON: GPT-6.2 Astra/Sol = ${ONE_MILLION.toLocaleString("en-US")} tokens`
		: `1M context OFF: Astra = ${TARGETS["gpt-6.2-astra"].toLocaleString("en-US")}, Sol = ${TARGETS["gpt-6.2-sol"].toLocaleString("en-US")}`;
}

export default function (pi: ExtensionAPI) {
	let state = readState();

	// Keep an already-enabled install consistent on startup.
	if (state.enabled) applyOverrides(true, state.previous);

	pi.on("session_start", async (_event, ctx) => {
		state = readState();
		if (state.enabled) {
			applyOverrides(true, state.previous);
			applyToModel(ctx.model, true);
		}
		setStatus(ctx, state.enabled);
	});

	pi.on("model_select", async (event, ctx) => {
		if (state.enabled) applyToModel(event.model, true);
		else applyToModel(event.model, false, state.previous);
		setStatus(ctx, state.enabled);
	});

	pi.registerCommand("1m", {
		description: "Toggle the 1M context window for GPT-6.2 Astra/Sol",
		getArgumentCompletions: (prefix) =>
			["on", "off", "status"]
				.filter((value) => value.startsWith(prefix))
				.map((value) => ({ value, label: value })),
		handler: async (args, ctx) => {
			const arg = args.trim().toLowerCase();
			state = readState();

			if (arg === "status") {
				ctx.ui.notify(describe(state.enabled), "info");
				setStatus(ctx, state.enabled);
				return;
			}

			if (arg && arg !== "on" && arg !== "off" && arg !== "toggle") {
				ctx.ui.notify("Usage: /1m [on|off|status]", "error");
				return;
			}

			const next = arg === "on" ? true : arg === "off" ? false : !state.enabled;

			if (next === state.enabled) {
				ctx.ui.notify(`${describe(next)} (already ${next ? "on" : "off"})`, "info");
				setStatus(ctx, next);
				return;
			}

			if (next) {
				const previous = capturePrevious();
				const wroteModels = applyOverrides(true);
				state = { enabled: true, previous };
				writeState(state);
				const applied = applyToModel(ctx.model, true);
				setStatus(ctx, true);
				ctx.ui.notify(
					`${describe(true)}.${wroteModels ? " models.json updated." : ""}` +
						`${applied ? " Current session updated." : " Switch to a GPT-6.2 model to use it."}`,
					"info",
				);
			} else {
				const previous = state.previous;
				const wroteModels = applyOverrides(false, previous);
				state = { enabled: false };
				writeState(state);
				const applied = applyToModel(ctx.model, false, previous);
				setStatus(ctx, false);
				ctx.ui.notify(
					`${describe(false)}.${wroteModels ? " models.json restored." : ""}` +
						`${applied ? " Current session updated." : ""}`,
					"info",
				);
			}
		},
	});
}
