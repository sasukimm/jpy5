import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = (await readFile(new URL("../assets/firebase-sync.mjs", import.meta.url), "utf8"))
  .replace(/^import .*firebase-config.*;\r?\n/, "")
  .replace(/export /g, "");
const program = new vm.Script(source, { filename: "firebase-sync.mjs" });
const ownerKey = "jpy5-sync-local-owner";
const progressKey = "jpy5.chapter15.reading";
const otherKey = "jpy5.chapter20.reading";
const draftKey = "jpy5.chapter15.hiyori.activeRun";

function storageFrom(data) {
  const entries = new Map(Object.entries(data));
  return {
    get length() { return entries.size; },
    key: index => [...entries.keys()][index] ?? null,
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
  };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function mockDevice({ online = true, location = "/index.html", initial = {}, persisted, create, read } = {}) {
  const status = new Map();
  const events = new Map();
  const localStorage = storageFrom(initial);
  const navigator = { onLine: online };
  const calls = { bootstrap: 0, auth: 0, reads: [], writes: [], subscriptions: [], reload: 0, signOut: 0 };
  const cloud = new Map();
  const snapshot = uid => ({ exists: () => cloud.has(uid), data: () => structuredClone(cloud.get(uid)) });
  let changeUser;
  const service = {
    db: {},
    auth: {},
    authSdk: {
      onAuthStateChanged(_auth, callback) {
        calls.auth++;
        changeUser = callback;
        if (persisted !== undefined) callback(persisted ? { uid: persisted } : null);
      },
      signOut() { calls.signOut++; return changeUser(null); },
    },
    firestoreSdk: {
      doc(_db, collection, uid) {
        assert.equal(collection, "jpy5Users");
        return uid;
      },
      getDoc(uid) {
        calls.reads.push(uid);
        return read ? read(uid, () => snapshot(uid)) : Promise.resolve(snapshot(uid));
      },
      serverTimestamp: () => 1,
      runTransaction: async (_db, work) => work({
        get: async uid => snapshot(uid),
        set: (uid, data) => { calls.writes.push(uid); cloud.set(uid, structuredClone(data)); },
      }),
      onSnapshot(uid, receive, error) {
        const subscription = { uid, receive, error, active: true };
        calls.subscriptions.push(subscription);
        return () => { subscription.active = false; };
      },
    },
  };
  const window = {
    addEventListener(event, listener) {
      if (!events.has(event)) events.set(event, []);
      events.get(event).push(listener);
    },
    location: { pathname: location, reload() { calls.reload++; } },
  };
  const document = {
    querySelector(selector) {
      if (!status.has(selector)) status.set(selector, { dataset: {}, addEventListener() {} });
      return status.get(selector);
    },
  };
  const context = vm.createContext({
    window, document, navigator, localStorage, Event,
    console: { warn() {} },
    clearTimeout() {}, setTimeout() { return 1; },
  });
  program.runInContext(context);
  const initialise = () => context.initialiseFirebaseSync(() => {
    calls.bootstrap++;
    return create ? create(service) : Promise.resolve(service);
  });
  const sync = initialise();
  const message = () => status.get(sync.user ? "[data-sync-status]" : "[data-sync-guest-status]");
  return {
    calls, sync, initialise, events, navigator, cloud, localStorage, message,
    emit(event) { return Promise.all((events.get(event) ?? []).map(listener => listener())); },
    user: uid => changeUser(uid ? { uid } : null),
  };
}

const local = { [ownerKey]: "account:learner", [progressKey]: '{"answers":{"local":1}}', [draftKey]: '{"quick":"keep"}' };

{
  const handshake = deferred();
  const device = mockDevice({
    online: false, location: "/chapter-15.html", initial: local, persisted: "learner",
    create: service => handshake.promise.then(() => service),
  });
  device.cloud.set("learner", { schemaVersion: 1, progress: { [otherKey]: '{"answers":{"cloud":1}}' } });
  assert.equal(device.initialise(), device.sync);
  assert.equal(device.calls.bootstrap, 0, "a disconnected cold start never calls the SDK loader");
  assert.equal(await device.sync.flush(), false);
  assert.equal(device.calls.bootstrap, 0);
  assert.equal(device.sync.ready, false);
  assert.equal(device.message().dataset.state, "offline");
  assert.match(device.message().textContent, /進度保存在此裝置/);
  for (const [key, value] of Object.entries(local)) assert.equal(device.localStorage.getItem(key), value);

  device.navigator.onLine = true;
  const online = device.emit("online");
  const anotherOnline = device.emit("online");
  assert.equal(device.calls.bootstrap, 1, "duplicate online events share bootstrap");
  assert.equal(device.events.get("online").length, 1);
  handshake.resolve();
  await Promise.all([online, anotherOnline]);
  assert.equal(device.sync.ready, true);
  assert.equal(device.sync.user.uid, "learner");
  assert.equal(device.calls.auth, 1);
  assert.deepEqual(device.calls.reads, ["learner"]);
  assert.equal(device.calls.subscriptions.length, 1);
  assert.equal(device.calls.reload, 0);
  assert.equal(device.localStorage.getItem(draftKey), local[draftKey]);
  assert.equal(device.localStorage.getItem(otherKey), device.cloud.get("learner").progress[otherKey]);
  assert.equal(device.cloud.get("learner").progress[progressKey], local[progressKey]);
  console.log("PASS offline cold start preserves owner/progress, defers SDK imports, reconnects once and keeps local drafts");
}

{
  const interrupted = deferred();
  let attempts = 0;
  const device = mockDevice({
    persisted: null,
    create: service => ++attempts === 1 ? interrupted.promise : Promise.resolve(service),
  });
  device.navigator.onLine = false;
  await device.emit("offline");
  device.navigator.onLine = true;
  const recovery = device.emit("online");
  interrupted.reject(new Error("Interrupted loader"));
  await recovery;
  assert.equal(device.calls.bootstrap, 2, "one retry after reconnect during a pending failed bootstrap");
  assert.equal(device.calls.auth, 1);
  assert.equal(device.sync.ready, true);
  assert.equal(device.message().dataset.state, "guest");
  assert.equal(device.calls.reload, 0);
  device.navigator.onLine = false;
  await device.emit("offline");
  assert.equal(device.message().dataset.state, "offline");
  device.navigator.onLine = true;
  await device.emit("online");
  assert.equal(device.message().dataset.state, "guest");
  assert.equal(device.calls.bootstrap, 2, "later reconnect does not load an initialized client again");
  console.log("PASS online during a failed bootstrap retries once and later connection changes refresh the guest status");
}

{
  const interrupted = deferred();
  let reads = 0;
  const device = mockDevice({
    initial: local,
    read: (_uid, snapshot) => ++reads === 1 ? interrupted.promise : Promise.resolve(snapshot()),
  });
  await device.emit("online");
  const firstAuth = device.user("learner");
  assert.deepEqual(device.calls.reads, ["learner"]);
  device.navigator.onLine = false;
  await device.emit("offline");
  device.localStorage.setItem(progressKey, '{"answers":{"local":2,"offline":1}}');
  device.sync.localChanged();
  device.navigator.onLine = true;
  const recovery = device.emit("online");
  const duplicate = device.emit("online");
  interrupted.reject(new Error("getDoc unavailable"));
  assert.equal(await firstAuth, false);
  await Promise.all([recovery, duplicate]);
  assert.deepEqual(device.calls.reads, ["learner", "learner"]);
  assert.deepEqual(device.calls.writes, ["learner"]);
  assert.deepEqual(device.calls.subscriptions.filter(item => item.active).map(item => item.uid), ["learner"]);
  assert.equal(device.cloud.get("learner").progress[progressKey], '{"answers":{"local":2,"offline":1}}');
  assert.equal(device.calls.reload, 0);
  console.log("PASS reconnect retries a failed initial read and merges edits made while inactive");
}

{
  let failed = false;
  const device = mockDevice({
    initial: local,
    read: (_uid, snapshot) => {
      if (!failed) {
        failed = true;
        return Promise.reject(new Error("Initial getDoc unavailable"));
      }
      return Promise.resolve(snapshot());
    },
  });
  await device.emit("online");
  assert.equal(await device.user("learner"), false);
  assert.equal(device.message().dataset.state, "error");
  assert.equal(device.calls.subscriptions.length, 0);
  device.navigator.onLine = false;
  await device.emit("offline");
  assert.equal(await device.sync.flush(), false);
  device.navigator.onLine = true;
  await device.emit("online");
  assert.deepEqual(device.calls.reads, ["learner", "learner"]);
  assert.equal(device.message().dataset.state, "synced");
  assert.equal(device.calls.subscriptions.length, 1);
  assert.equal(device.calls.reload, 0);
  console.log("PASS a settled initial-read failure is retried on a later online event");
}

{
  const oldRead = deferred();
  const device = mockDevice({
    initial: { ...local, "jpy5-sync-guest-progress": JSON.stringify({ [otherKey]: '{"guest":1}' }) },
    read: (uid, snapshot) => uid === "learner" ? oldRead.promise : Promise.resolve(snapshot()),
  });
  await device.emit("online");
  const pendingAuth = device.user("learner");
  const pendingReconnect = device.emit("online");
  await device.sync.logout();
  assert.equal(device.calls.signOut, 1);
  assert.equal(device.localStorage.getItem(ownerKey), "guest");
  await device.user("another");
  oldRead.resolve({ exists: () => true, data: () => ({ schemaVersion: 1, progress: { [progressKey]: '{"private":1}' } }) });
  await Promise.all([pendingAuth, pendingReconnect]);
  assert.equal(device.sync.user.uid, "another");
  assert.deepEqual(device.calls.writes, ["another"]);
  assert.deepEqual(device.calls.subscriptions.filter(item => item.active).map(item => item.uid), ["another"]);
  assert.equal(device.localStorage.getItem(progressKey), null);
  assert.equal(device.localStorage.getItem(otherKey), '{"guest":1}');
  assert.equal(device.message().dataset.state, "synced");
  console.log("PASS stale account reads cannot write, subscribe, or replace another account after logout");
}

{
  const device = mockDevice({ initial: local });
  await device.emit("online");
  await device.user("learner");
  const oldLogout = device.sync.logout();
  const accountChange = device.user("another");
  await Promise.all([oldLogout, accountChange]);
  assert.equal(device.calls.signOut, 0);
  assert.equal(device.sync.user.uid, "another");
  assert.deepEqual(device.calls.subscriptions.filter(item => item.active).map(item => item.uid), ["another"]);
  console.log("PASS a stale logout request does not sign out a newer account");
}
