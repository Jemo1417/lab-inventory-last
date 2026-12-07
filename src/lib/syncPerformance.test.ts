import test from "node:test";
import assert from "node:assert/strict";
import {
  applyRemoteDeltaPatch,
  buildConditionalPullHeaders,
  computeStateDelta,
  fnv1aHash,
  mapChangedKeysToRenderTabs,
  shouldTriggerSsePull,
  snapshotStateKeyHashes,
} from "./syncPerformance.ts";

test("computeStateDelta produces tiny delta patch when 1-2 keys change", () => {
  const baseState = {
    staff: [{ emp_id: "32726", name: "Jamal" }],
    inventory: [{ id: 1, name: "Alinity c Glucose", lab_boxes: 4 }],
    devices: [{ id: 1, name: "Alinity ci" }],
    fridges: [{ id: 1, temp: 4.1 }],
    policies: [{ code: "POL-1" }],
    kpis: [{ id: "k1", actual: 95 }],
    auditLogs: [{ action: "init" }],
    activeUser: { emp_id: "32726" },
  };
  const prevHashes = snapshotStateKeyHashes(baseState);

  const nextState = {
    ...baseState,
    inventory: [{ id: 1, name: "Alinity c Glucose", lab_boxes: 3 }],
    auditLogs: [{ action: "dispense" }, ...baseState.auditLogs],
    activeUser: { emp_id: "30001" },
  };

  const plan = computeStateDelta(prevHashes, nextState);
  assert.equal(plan.mode, "delta");
  assert.deepEqual(plan.changedKeys.sort(), ["auditLogs", "inventory"]);
  assert.deepEqual(Object.keys(plan.patch).sort(), ["auditLogs", "inventory"]);
  assert.equal("staff" in plan.patch, false);
  assert.equal("activeUser" in plan.patch, false);
});

test("computeStateDelta returns noop when only volatile fields change", () => {
  const state = {
    staff: [{ emp_id: "32726" }],
    inventory: [{ id: 1 }],
    activeUser: { emp_id: "32726" },
    _cloudHash: "abc",
  };
  const prevHashes = snapshotStateKeyHashes(state);
  const plan = computeStateDelta(prevHashes, {
    ...state,
    activeUser: { emp_id: "99999" },
    _cloudHash: "xyz",
  });
  assert.equal(plan.mode, "noop");
  assert.equal(plan.changedKeys.length, 0);
});

test("computeStateDelta falls back to full sync when explicit reset flag is set or many keys change", () => {
  const state = {
    staff: [{ emp_id: "32726" }],
    inventory: [{ id: 1 }],
    devices: [{ id: 1 }],
  };
  const prevHashes = snapshotStateKeyHashes(state);

  const resetPlan = computeStateDelta(prevHashes, {
    ...state,
    _explicitPasswordResetEmpId: "30129",
  });
  assert.equal(resetPlan.mode, "full");

  const broadPlan = computeStateDelta(prevHashes, {
    staff: [{ emp_id: "32726" }, { emp_id: "30129" }],
    inventory: [{ id: 2 }],
    devices: [{ id: 2 }],
  });
  assert.equal(broadPlan.mode, "full");
});

test("shouldTriggerSsePull suppresses self-pushed echoes and in-flight pushes", () => {
  assert.equal(
    shouldTriggerSsePull({
      incomingHash: "hash_123",
      lastSelfPushedHash: "hash_123",
      lastCloudVersionHash: "hash_old",
      pushInFlight: false,
    }),
    false
  );
  assert.equal(
    shouldTriggerSsePull({
      incomingHash: "hash_456",
      lastSelfPushedHash: "hash_123",
      lastCloudVersionHash: "hash_123",
      pushInFlight: true,
    }),
    false
  );
  assert.equal(
    shouldTriggerSsePull({
      incomingHash: "hash_456",
      lastSelfPushedHash: "hash_123",
      lastCloudVersionHash: "hash_456",
      pushInFlight: false,
    }),
    false
  );
  assert.equal(
    shouldTriggerSsePull({
      incomingHash: "hash_remote_789",
      lastSelfPushedHash: "hash_123",
      lastCloudVersionHash: "hash_123",
      lastSsePulledHash: "hash_123",
      pushInFlight: false,
    }),
    true
  );
});

test("buildConditionalPullHeaders formats quoted ETag cleanly and fnv1aHash is deterministic", () => {
  assert.deepEqual(buildConditionalPullHeaders("a1b2c3d4"), {
    "If-None-Match": '"a1b2c3d4"',
  });
  assert.deepEqual(buildConditionalPullHeaders('"a1b2c3d4"'), {
    "If-None-Match": '"a1b2c3d4"',
  });
  assert.deepEqual(buildConditionalPullHeaders(""), {});
  assert.equal(fnv1aHash("technolabs"), fnv1aHash("technolabs"));
  assert.notEqual(fnv1aHash("technolabs-1"), fnv1aHash("technolabs-2"));
});

test("applyRemoteDeltaPatch applies inline SSE delta without clobbering activeUser or existing staffPasswords", () => {
  const current = {
    activeUser: { emp_id: "32726", name: "Jamal" },
    inventory: [{ id: 1, name: "Old" }],
    staffPasswords: { "32726": "hashA" },
    barcodeCatalog: { "001": { name: "Item1" } },
  };
  const { nextState, appliedKeys } = applyRemoteDeltaPatch(current, {
    activeUser: { emp_id: "99999", name: "Hijack" },
    inventory: [{ id: 1, name: "Old" }, { id: 2, name: "Spinreact Glucose-LQ" }],
    staffPasswords: { "30129": "hashB" },
    barcodeCatalog: { "002": { name: "Item2" } },
  });

  assert.deepEqual(nextState.activeUser, { emp_id: "32726", name: "Jamal" });
  assert.equal(nextState.inventory.length, 2);
  assert.deepEqual(nextState.staffPasswords, { "32726": "hashA", "30129": "hashB" });
  assert.deepEqual(nextState.barcodeCatalog, {
    "001": { name: "Item1" },
    "002": { name: "Item2" },
  });
  assert.deepEqual(appliedKeys.sort(), ["barcodeCatalog", "inventory", "staffPasswords"]);
});

test("mapChangedKeysToRenderTabs targets only affected tabs", () => {
  const tabs = mapChangedKeysToRenderTabs(["inventory"]);
  assert.ok(tabs.includes("inventory"));
  assert.ok(!tabs.includes("fridges"));
  assert.ok(!tabs.includes("bloodBank"));
});

