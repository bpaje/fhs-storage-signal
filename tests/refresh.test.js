"use strict";

// Refresh button: what the header says for each status from /api/refresh, and that the control ships hidden and loads
// after the public-host guard (it stays hidden on GitHub Pages and wherever the API does not answer).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, checksRunNow, dayLabel, API_URL } = require("../refresh.js");

const ROOT = path.join(__dirname, "..");
const DAYTIME_PH = new Date("2026-10-30T06:00:00Z");  // 2pm in Manila
const NIGHT_PH = new Date("2026-10-30T17:00:00Z");    // 1am in Manila

function run() {
  assert.equal(API_URL, "api/refresh");
  assert.equal(dayLabel("2026-10-29"), "Oct 29");
  assert.equal(checksRunNow(DAYTIME_PH), true);
  assert.equal(checksRunNow(NIGHT_PH), false);
  assert.equal(checksRunNow(new Date("2026-10-30T00:00:00Z")), true, "8am Manila is the first check");
  assert.equal(checksRunNow(new Date("2026-10-30T15:00:00Z")), false, "11pm Manila is after the last check");

  let view = describe({ state: "idle" }, DAYTIME_PH);
  assert.equal(view.busy, false);
  assert.equal(view.button, "Refresh now");

  view = describe({ state: "requested", requestedAt: "2026-10-30T05:50:00Z" }, DAYTIME_PH);
  assert.equal(view.busy, true, "a waiting request disables the button");
  assert.equal(view.detail, "Starts within 30 minutes");
  assert.equal(describe({ state: "requested" }, NIGHT_PH).detail, "Starts after 8am Philippine time");

  view = describe({ state: "running", message: "Fetching Meta, Google Ads and Analytics and rebuilding the dashboard", startedAt: "2026-10-30T05:55:00Z" }, DAYTIME_PH);
  assert.equal(view.busy, true);
  assert.equal(view.tone, "running");
  assert.ok(view.detail.length <= 60 && view.detail.endsWith("…"), "long progress messages are cut in the header");
  assert.match(view.title, /rebuilding the dashboard \(started/);

  view = describe({ state: "failed", message: "Meta fetch failed", finishedAt: "2026-10-30T06:10:00Z", warnings: [] }, DAYTIME_PH);
  assert.equal(view.busy, false, "after a failure the button works again");
  assert.equal(view.button, "Try again");
  assert.equal(view.tone, "failed");
  assert.equal(view.detail, "Meta fetch failed");

  view = describe({ state: "done", through: "2026-10-29", finishedAt: "2026-10-30T06:20:00Z", warnings: [] }, DAYTIME_PH);
  assert.equal(view.detail, "Data through Oct 29");
  assert.equal(view.button, "Refresh now");
  assert.equal(view.reload, false, "a finished run seen on page load does not ask for a reload");
  view = describe({ state: "done", through: "2026-10-29", finishedAt: "2026-10-30T06:20:00Z", warnings: ["restricted journeys not rebuilt: x"] }, DAYTIME_PH, true);
  assert.equal(view.reload, true, "a run that finished while the page was open offers a reload");
  assert.equal(view.button, "Reload");
  assert.equal(view.tone, "warn");
  assert.equal(view.detail, "Data through Oct 29 · 1 warning");
  assert.match(view.title, /Warnings: restricted journeys not rebuilt/);

  const index = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(index, /<div class="refresh-control" id="refresh-control" hidden>/, "the control ships hidden");
  assert.ok(index.indexOf('src="public-host.js"') < index.indexOf('src="refresh.js"'), "the public-host guard loads first");
  const source = fs.readFileSync(path.join(ROOT, "refresh.js"), "utf8");
  assert.match(source, /isPublicHost\(globalThis\.location\?\.hostname\) !== false\) return;/, "public or unknown guard keeps it hidden");
  console.log("refresh button: statuses described, hidden by default, public host guarded");
}

run();
