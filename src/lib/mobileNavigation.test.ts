import test from "node:test";
import assert from "node:assert/strict";
import {
  WORKSPACE_TAB_ITEMS,
  buildMobileNavLayout,
  isTabInMoreSheet,
  resolveInitialTabFromSearch,
} from "./mobileNavigation.ts";

test("resolveInitialTabFromSearch honors valid PWA shortcut ?tab= query parameters", () => {
  assert.equal(resolveInitialTabFromSearch("?tab=inventory"), "inventory");
  assert.equal(resolveInitialTabFromSearch("?tab=lot&foo=1"), "lot");
  assert.equal(resolveInitialTabFromSearch("?tab=kpi"), "kpi");
  assert.equal(resolveInitialTabFromSearch("?tab=aiPredictive"), "aiPredictive");
});

test("resolveInitialTabFromSearch falls back safely on missing or unknown tab values", () => {
  assert.equal(resolveInitialTabFromSearch(""), "technolabs");
  assert.equal(resolveInitialTabFromSearch("?tab=nonexistent"), "technolabs");
  assert.equal(resolveInitialTabFromSearch("?tab=adminDrive", ["technolabs", "inventory"]), "technolabs");
});

test("buildMobileNavLayout puts core lab tabs in bottom bar and admin/secondary tabs in More sheet", () => {
  const nonAdminTabs = WORKSPACE_TAB_ITEMS.filter((t) => !t.jamalOnly);
  const layout = buildMobileNavLayout(nonAdminTabs);

  assert.deepEqual(
    layout.primaryBeforeAction.map((t) => t.id),
    ["technolabs", "inventory"]
  );
  assert.deepEqual(
    layout.primaryAfterAction.map((t) => t.id),
    ["kpi"]
  );
  assert.ok(layout.moreTabs.some((t) => t.id === "lot"));
  assert.ok(layout.moreTabs.some((t) => t.id === "reports"));
  assert.ok(layout.moreTabs.some((t) => t.id === "settings"));
  assert.equal(
    layout.moreTabs.some((t) => t.jamalOnly),
    false
  );
});

test("buildMobileNavLayout adapts gracefully when admin governance hides core workspaces", () => {
  const restricted = WORKSPACE_TAB_ITEMS.filter(
    (t) => !t.jamalOnly && t.id !== "inventory" && t.id !== "kpi"
  );
  const layout = buildMobileNavLayout(restricted);

  assert.equal(layout.primaryBeforeAction.length, 2);
  assert.equal(layout.primaryAfterAction.length, 1);
  assert.equal(layout.primaryBeforeAction[0].id, "technolabs");
  assert.equal(
    layout.moreTabs.some((t) => t.id === layout.primaryBeforeAction[1].id),
    false
  );
});

test("isTabInMoreSheet detects when active workspace belongs to More sheet", () => {
  const layout = buildMobileNavLayout(WORKSPACE_TAB_ITEMS);
  assert.equal(isTabInMoreSheet("technolabs", layout), false);
  assert.equal(isTabInMoreSheet("inventory", layout), false);
  assert.equal(isTabInMoreSheet("kpi", layout), false);
  assert.equal(isTabInMoreSheet("lot", layout), true);
  assert.equal(isTabInMoreSheet("settings", layout), true);
  assert.equal(isTabInMoreSheet("adminDrive", layout), true);
});
