import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const code = await readFile(new URL("../sw.js", import.meta.url), "utf8");

function pause() {
  let open, notify;
  const opened = new Promise(resolve => { notify = resolve; });
  const blocked = new Promise(resolve => { open = resolve; });
  return { entered: opened, open, async hold() { notify(); await blocked; } };
}

function worker(delays = {}) {
  const scope = "https://lesson.test/jpy5/";
  const prefix = "jpy5-offline-" + encodeURIComponent(scope) + "-";
  const url = scope + "index.html";
  const state = { urls: [url], version: "test", cache: prefix + "package-test", teacherProtection: 2 };
  const listeners = new Map();
  const entries = new Map([
    [prefix + "metadata", { match: async () => ({ json: async () => state }) }],
    [state.cache, { async keys() {
      await delays.cacheEntries?.();
      return [{ url }];
    }}]
  ]);
  const messages = [];
  const source = { url, postMessage: message => messages.push(message) };
  const context = vm.createContext({
    URL, importScripts() {},
    self: { JPY5_OFFLINE_MANIFEST: { version: state.version, assets: ["index.html"] },
      registration: {scope}, location: new URL(scope), addEventListener: (type, fn) => listeners.set(type, fn) },
    caches: {
      has: async key => entries.has(key),
      async keys() {
        const result = [...entries.keys()];
        await delays.cacheNames?.();
        return result;
      },
      async open(key) {
        if (!entries.has(key)) entries.set(key, { keys: async () => [] });
        return entries.get(key);
      },
      async delete(key) {
        await delays.delete?.();
        return entries.delete(key);
      }
    },
    clients: { async matchAll() { await delays.clients?.(); return [source]; } }
  });
  vm.runInContext(code, context);
  function send(type) {
    let pending;
    listeners.get("message")({ source, data: {type}, waitUntil: promise => { pending = promise; } });
    return pending;
  }
  return { send, entries, messages, broadcast: () => vm.runInContext("tellClients()", context) };
}

function assertRemoved({entries, messages}, count) {
  assert.equal(entries.size, 0);
  assert.equal(messages.length, count);
  for (const message of messages) {
    assert.equal(message.type, "JPY5_OFFLINE_STATUS");
    assert.equal(message.ready, false);
    assert.equal(message.version, null);
    assert.equal(message.error, null);
  }
}

test("a pending package readiness read cannot reply ready after removal", async () => {
  const gate = pause();
  const fixture = worker({cacheEntries: gate.hold});
  const request = fixture.send("JPY5_CACHE_STATUS");
  await gate.entered;
  await fixture.send("JPY5_REMOVE");
  assertRemoved(fixture, 1);
  gate.open();
  await request;
  assertRemoved(fixture, 2);
});

test("a delayed cache-name read cannot re-create the old cache after removal", async () => {
  const gate = pause();
  let first = true;
  const fixture = worker({ cacheNames: () => {
    if (!first) return;
    first = false;
    return gate.hold();
  }});
  const request = fixture.send("JPY5_CACHE_STATUS");
  await gate.entered;
  await fixture.send("JPY5_REMOVE");
  gate.open();
  await request;
  assertRemoved(fixture, 2);
});

test("status during removal cannot report the old package as ready", async () => {
  const gate = pause();
  const fixture = worker({ delete: gate.hold });
  const removal = fixture.send("JPY5_REMOVE");
  await gate.entered;
  await fixture.send("JPY5_CACHE_STATUS");
  assert.equal(fixture.messages[0].ready, false);
  assert.equal(fixture.messages[0].error, null);
  gate.open();
  await removal;
  assertRemoved(fixture, 2);
});

test("delayed client enumeration cannot broadcast an earlier ready status", async () => {
  const gate = pause();
  let first = true;
  const fixture = worker({ clients: () => {
    if (!first) return;
    first = false;
    return gate.hold();
  }});
  const broadcast = fixture.broadcast();
  await gate.entered;
  await fixture.send("JPY5_REMOVE");
  assertRemoved(fixture, 1);
  gate.open();
  await broadcast;
  assertRemoved(fixture, 2);
});
