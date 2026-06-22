// Stub extension globals so modules that import the browser/storage layer
// (browser.ts binds a few chrome.* APIs at module load) can be unit-tested
// under Node. Only the load-time accesses need to exist here.
const noop = () => {};
(globalThis as unknown as { chrome: unknown }).chrome ??= {
  runtime: { onMessage: { addListener: noop, removeListener: noop } },
  storage: { local: {} },
  tabs: {},
  notifications: {},
  alarms: { create: noop, clear: noop, onAlarm: { addListener: noop } },
};
