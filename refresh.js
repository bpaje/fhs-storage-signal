"use strict";

// Refresh button and status in the header (2026-10-30), private host only. The page can only ask for a refresh and read
// the status at /api/refresh; the owner's PC does the work (CCStorage, Meta, Google, deploy) when it next checks, every
// 30 minutes from 8am to 11pm Philippine time, and reports progress back. Hidden on the public GitHub Pages copy and
// wherever /api/refresh does not answer (a local preview without the sign-in gate).
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.dashboardRefresh = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const API_URL = "api/refresh";
  const POLL_MS = 60 * 1000;
  const CHECK_HOURS = { from: 8, until: 23, zone: "Asia/Manila" }; // matches the scheduled task's */30 8-22

  function dayLabel(iso) {
    if (!iso) return "";
    return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  }

  function timeLabel(stamp, now) {
    if (!stamp) return "";
    const when = new Date(stamp);
    const sameDay = when.toDateString() === now.toDateString();
    return sameDay ? when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
      : when.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function checksRunNow(now) {
    const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: CHECK_HOURS.zone }).format(now));
    return hour >= CHECK_HOURS.from && hour < CHECK_HOURS.until;
  }

  function cut(text, max) {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  }

  /** What the header shows for a status from /api/refresh. Pure, so it can be tested. */
  function describe(status, now = new Date(), sawRunning = false) {
    const s = status || {};
    const warnings = Array.isArray(s.warnings) ? s.warnings : [];
    if (s.state === "requested") {
      return { tone: "waiting", text: "Refresh requested", busy: true, button: "Requested",
        detail: checksRunNow(now) ? "Starts within 30 minutes" : "Starts after 8am Philippine time",
        title: `Requested ${timeLabel(s.requestedAt, now)}. The refresh PC checks every 30 minutes from 8am to 11pm Philippine time.` };
    }
    if (s.state === "running") {
      return { tone: "running", text: "Refreshing…", busy: true, button: "Refreshing",
        detail: cut(s.message || "Working", 60), title: `${s.message || "Working"} (started ${timeLabel(s.startedAt, now)})` };
    }
    if (s.state === "failed") {
      return { tone: "failed", text: "Refresh failed", busy: false, button: "Try again",
        detail: cut(s.message || "No details", 60), title: `Failed ${timeLabel(s.finishedAt, now)}: ${s.message || "no details"}${warnings.length ? `\nWarnings: ${warnings.join("; ")}` : ""}` };
    }
    if (s.state === "done") {
      const through = `Data through ${dayLabel(s.through)}`;
      return { tone: warnings.length ? "warn" : "done", text: sawRunning ? "Refresh finished" : `Updated ${timeLabel(s.finishedAt, now)}`,
        busy: false, button: sawRunning ? "Reload" : "Refresh now", reload: sawRunning,
        detail: warnings.length ? `${through} · ${warnings.length} warning${warnings.length > 1 ? "s" : ""}` : through,
        title: `${through}, refreshed ${timeLabel(s.finishedAt, now)}${warnings.length ? `\nWarnings: ${warnings.join("; ")}` : ""}` };
    }
    return { tone: "idle", text: "Refresh", busy: false, button: "Refresh now", detail: "Pulls CCStorage, Meta and Google",
      title: "Runs the full refresh on the refresh PC: move-ins and payments from CCStorage, Meta, Google Ads and Analytics." };
  }

  function csrfToken() {
    try { return document.querySelector('meta[name="fhs-csrf"]')?.getAttribute("content") || ""; } catch (error) { return ""; }
  }

  function start(doc = globalThis.document, fetcher = globalThis.fetch) {
    const control = doc?.getElementById("refresh-control");
    if (!control || !fetcher) return;
    if (globalThis.publicHost?.isPublicHost(globalThis.location?.hostname) !== false) return; // public or unknown guard: stay hidden
    const text = doc.getElementById("refresh-text");
    const detail = doc.getElementById("refresh-detail");
    const button = doc.getElementById("refresh-button");
    let status = null, sawRunning = false, timer = null, note = "";

    function render() {
      const view = describe(status, new Date(), sawRunning);
      control.dataset.tone = view.tone;
      text.textContent = view.text;
      detail.textContent = note || view.detail;
      control.title = view.title;
      button.textContent = `↻ ${view.button}`;
      button.setAttribute("aria-label", `${view.button}. ${view.text}. ${note || view.detail}`);
      button.disabled = view.busy;
      button.dataset.reload = view.reload ? "1" : "";
      clearTimeout(timer);
      if (view.busy) timer = setTimeout(load, POLL_MS);
    }

    function accept(next) {
      if (next?.state === "requested" || next?.state === "running") sawRunning = true;
      status = next;
      note = "";
      render();
    }

    async function load() {
      try {
        const response = await fetcher(API_URL, { cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        accept(await response.json());
        control.hidden = false;
      } catch (error) {
        if (status) { note = "Status unavailable; retrying"; render(); clearTimeout(timer); timer = setTimeout(load, POLL_MS); }
      }
    }

    button.addEventListener("click", async () => {
      if (button.dataset.reload) { globalThis.location.reload(); return; }
      button.disabled = true;
      try {
        const response = await fetcher(API_URL, { method: "POST", cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json", "X-CSRF-Token": csrfToken() } });
        if (response.status === 401) { note = "Signed out: sign in again to refresh"; render(); return; }
        if (response.status === 403) { note = "Reload the page, then try again"; render(); return; } // stale page token
        if (!response.ok && response.status !== 409) throw new Error(`HTTP ${response.status}`);
        accept(await response.json()); // 409: already requested or running; show that status
      } catch (error) {
        note = "Could not send the request";
        render();
      }
    });
    doc.addEventListener("visibilitychange", () => { if (doc.visibilityState === "visible" && status) load(); });
    load();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => start());
    else start();
  }

  return { describe, checksRunNow, dayLabel, API_URL };
});
