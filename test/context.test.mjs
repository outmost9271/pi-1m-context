import assert from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import extension from "../index.ts";

const defaults = {
  "gpt-6.2-sol": 500_000,
  "gpt-6.2-astra": 272_000,
  "gpt-6.1-terra": 500_000,
  "gpt-6.1-sol": 500_000,
  "gpt-6-astra": 272_000,
  "gpt-6-sol": 272_000,
  "gpt-6-luna": 272_000,
  "gpt-5.6-luna": 272_000,
};
const expectedOverrides = Object.fromEntries(
  Object.keys(defaults).map((id) => [id, { contextWindow: 872_000 }]),
);

function setup(t, model = { id: "gpt-6.2-sol", provider: "openai-codex", contextWindow: 500_000 }) {
  const dir = fs.mkdtempSync(join(tmpdir(), "pi-1m-test-"));
  const oldDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = dir;
  t.after(() => {
    if (oldDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = oldDir;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const files = { models: join(dir, "models.json"), state: join(dir, "extensions/pi-1m-context/config.json") };
  const read = (key) => JSON.parse(fs.readFileSync(files[key], "utf8"));
  const write = (key, doc) => {
    fs.mkdirSync(dirname(files[key]), { recursive: true });
    fs.writeFileSync(files[key], JSON.stringify(doc));
  };
  const events = new Map();
  const commands = new Map();
  const notices = [];
  const ctx = { model, ui: { notify: (message) => notices.push(message) } };
  extension({
    on: (name, fn) => events.set(name, fn),
    registerCommand: (name, cmd) => commands.set(name, cmd),
  });
  return {
    model, read, write, notices,
    start: () => events.get("session_start")({}, ctx),
    select: (selected) => events.get("model_select")({ model: selected }, ctx),
    run: (args, name = "longctx") => commands.get(name).handler(args, ctx),
    overrides: () => read("models").providers["openai-codex"].modelOverrides,
  };
}

test("sets only the eight subscription models and restores defaults after toggling", async (t) => {
  const app = setup(t);
  await app.start();
  await app.run("status");
  assert.match(app.notices.at(-1), /OFF/);
  await app.run("on");
  assert.deepEqual(app.overrides(), expectedOverrides);
  assert.equal(app.model.contextWindow, 872_000);
  assert.match(app.notices.at(-1), /872,000 tokens for 8 models/);
  const cached = Object.keys(defaults).map((id) => ({ id, provider: "openai-codex", contextWindow: defaults[id] }));
  for (const model of cached) {
    await app.select(model);
    assert.equal(model.contextWindow, 872_000);
  }
  for (const [provider, id] of [["openai", "gpt-6.2-sol"], ["openai-codex", "gpt-5.6-sol"], ["openai-codex", "gpt-5.6-terra"]]) {
    const model = { provider, id, contextWindow: 123_000 };
    await app.select(model);
    assert.equal(model.contextWindow, 123_000);
  }
  await app.run("");
  assert.deepEqual(app.overrides(), {});
  assert.equal(app.model.contextWindow, 500_000);
  for (const model of cached) {
    await app.select(model);
    assert.equal(model.contextWindow, defaults[model.id]);
  }
});

test("shares state between /longctx and its /1m compatibility alias", async (t) => {
  const app = setup(t);
  await app.run("on", "1m");
  await app.run("status");
  assert.match(app.notices.at(-1), /ON/);
  await app.run("off");
  await app.run("status", "1m");
  assert.match(app.notices.at(-1), /OFF/);
  await app.run("invalid");
  assert.match(app.notices.at(-1), /Usage: \/longctx/);
});

test("migrates a v0.1.1 enabled config without losing existing restore points", async (t) => {
  const app = setup(t);
  const old = {
    "gpt-6.2-astra": { contextWindow: 1_050_000 },
    "gpt-6.2-sol": { contextWindow: 1_050_000, maxTokens: 99_000 },
    "gpt-6.1-terra": { contextWindow: 600_000 },
    "gpt-5.6-terra": { contextWindow: 300_000 },
  };
  const otherProvider = { modelOverrides: { "gpt-6.2-sol": { contextWindow: 800_000 } } };
  app.write("models", { providers: { "openai-codex": { modelOverrides: old }, openai: otherProvider } });
  app.write("state", { enabled: true, previous: { "gpt-6.2-astra": 350_000, "gpt-6.2-sol": null } });
  await app.start();
  assert.deepEqual(app.overrides(), {
    ...expectedOverrides,
    "gpt-6.2-sol": { ...expectedOverrides["gpt-6.2-sol"], maxTokens: 99_000 },
    "gpt-5.6-terra": old["gpt-5.6-terra"],
  });
  assert.equal(app.model.contextWindow, 872_000);
  const migrated = app.read("state");
  assert.equal(Object.keys(migrated.previous).length, 8);
  assert.equal(migrated.previous["gpt-6.2-astra"], 350_000);
  assert.equal(migrated.previous["gpt-6.2-sol"], null);
  assert.equal(migrated.previous["gpt-6.1-terra"], 600_000);
  await app.start();
  assert.deepEqual(app.read("state"), migrated);
  await app.run("off");
  assert.deepEqual(app.overrides(), {
    ...old,
    "gpt-6.2-astra": { contextWindow: 350_000 },
    "gpt-6.2-sol": { maxTokens: 99_000 },
  });
  assert.deepEqual(app.read("models").providers.openai, otherProvider);
  assert.deepEqual(app.read("state"), { enabled: false });
  const model = { id: "gpt-6.1-terra", provider: "openai-codex", contextWindow: 872_000 };
  await app.select(model);
  assert.equal(model.contextWindow, 600_000);
});
