// Links this School Box to its school on GradePath and uploads submitted results when there is internet.
// Exams never wait for this: results are saved locally first (outbox) and only marked sent when GradePath answers.
// A failed or revoked connection never deletes anything on the box.
import { ulid } from "ulid";

export const DEFAULT_CLOUD_URL = "https://gradepath-theta.vercel.app";
const BATCH = 100;
const MAX_BATCHES_PER_RUN = 20;
const TICK_MS = 30_000;
const IDLE_MS = 5 * 60_000;
const HISTORY = 20;
const ROSTER_EVERY_MS = 30 * 60_000;

/* 30 s, 1 min, 2 min ... capped at 30 min, with a little jitter so many boxes don't retry together. */
export function backoffMs(failures, random = Math.random) {
  const base = Math.min(30 * 60_000, 30_000 * 2 ** Math.max(0, failures - 1));
  return Math.round(base * (0.9 + random() * 0.2));
}

export function checkCloudUrl(value) {
  let url;
  try { url = new URL(String(value || "").trim()); } catch { throw new Error("Enter the GradePath address, for example " + DEFAULT_CLOUD_URL + "."); }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new Error("The GradePath address must start with https://.");
  if (url.username || url.password) throw new Error("Enter the address without a user name or password.");
  return url.origin;
}

/* service: the box's exam service. protect/unprotect: encrypt the device secret at rest (Electron safeStorage). */
export function createCloudSync({ service, fetch = globalThis.fetch, clock = () => Date.now(), protect = null, unprotect = null, appVersion = "", random = Math.random }) {
  let running = null, timer = null;
  /* New students' login cards from the last roster download. Memory only: PINs are never written to disk. */
  let newCards = [];
  const read = () => service.setting("cloud") || {};
  const save = patch => { const next = { ...read(), ...patch }; service.saveSetting("cloud", next); return next; };

  const secretOf = state => {
    if (!state.secret) return "";
    return state.secretProtected ? unprotect(state.secret) : state.secret;
  };

  async function request(url, { method = "GET", body, secret, wait = 30_000 } = {}) {
    let response, data;
    try {
      response = await fetch(url, {
        method, signal: AbortSignal.timeout(wait),
        headers: { ...(body ? { "content-type": "application/json" } : {}), ...(secret ? { authorization: "Device " + secret } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      data = await response.json().catch(() => ({}));
    } catch {
      const error = new Error("Can't reach GradePath. Check the internet connection; results stay safe on this box.");
      error.offline = true;
      throw error;
    }
    if (!response.ok) {
      const error = new Error(data.error || "GradePath answered with an error (" + response.status + ").");
      Object.assign(error, { status: response.status, reason: data.reason || "" });
      throw error;
    }
    return data;
  }

  function status() {
    const state = read();
    return {
      linked: Boolean(state.secret), url: state.url || DEFAULT_CLOUD_URL, device: state.deviceId ? { id: state.deviceId, name: state.deviceName } : null,
      school: state.school || null, revoked: Boolean(state.revoked), suspended: Boolean(state.suspended), secretProtected: Boolean(state.secretProtected),
      linkedAt: state.linkedAt || null, lastSuccessAt: state.lastSuccessAt || null, lastAttemptAt: state.lastAttemptAt || null,
      lastError: state.lastError || "", nextAttemptAt: state.nextAttemptAt || null, connected: Boolean(state.connected), syncing: Boolean(running),
      counts: service.cloudCounts(), failed: service.failedUploads(10), history: state.history || [],
      roster: state.roster || null, newCards: newCards.length
    };
  }

  /* The admin types the one-time code shown on GradePath. The box never sends a school id: the code decides it. */
  async function link({ url, code }) {
    const origin = checkCloudUrl(url || DEFAULT_CLOUD_URL);
    if (!String(code || "").replace(/[^A-Za-z0-9]/g, "")) throw new Error("Enter the link code from GradePath.");
    const current = read();
    if (current.secret && !current.revoked) throw new Error("This box is already linked to " + (current.school?.name || "a school") + ". Unlink it first.");
    const data = await request(origin + "/api/device/register", { method: "POST", body: { code: String(code), appVersion } });
    const canProtect = typeof protect === "function" && typeof unprotect === "function";
    save({
      url: origin, deviceId: data.deviceId, deviceName: data.deviceName, school: data.school, linkedAt: clock(),
      secret: canProtect ? protect(data.secret) : data.secret, secretProtected: canProtect,
      revoked: false, suspended: false, connected: true, lastError: "", failures: 0, nextAttemptAt: clock()
    });
    return status();
  }

  /* Forget the link on this box only (for example after the school revoked it). Results and the queue stay. */
  function unlink() {
    const { url, history } = read();
    service.saveSetting("cloud", { url, history });
    return status();
  }

  function remember(entry) {
    const state = read();
    return save({ history: [{ at: clock(), ...entry }, ...(state.history || [])].slice(0, HISTORY) });
  }

  /* Class lists from GradePath (Phase 2). Skipped while the school has no current term. */
  async function pullRoster(state, secret, force) {
    if (!force && state.roster?.at && clock() - state.roster.at < ROSTER_EVERY_MS) return null;
    const data = await request(state.url + "/api/device/roster", { secret });
    const applied = data.term ? service.applyRoster(data.students) : { added: 0, updated: 0, linked: 0, cards: [] };
    newCards = [...newCards, ...applied.cards];
    save({ roster: { at: clock(), term: data.term, students: data.students.length, classes: data.classes.length } });
    return applied;
  }

  async function run(force = false) {
    const state = read();
    const secret = secretOf(state);
    if (!secret) throw new Error("Link this box to GradePath first.");
    if (state.revoked) throw new Error("Your school removed this box from GradePath. Unlink it, then link it again with a new code.");
    const started = clock();
    save({ lastAttemptAt: started });
    const totals = { sent: 0, accepted: 0, duplicates: 0, conflicts: 0, rejected: 0 };
    try {
      let batches = 0;
      for (;;) {
        const queue = service.cloudQueue(BATCH);
        if (!queue.length) {
          if (!batches) { const info = await request(state.url + "/api/device/status", { secret }); save({ school: info.school }); }
          break;
        }
        try {
          const data = await request(state.url + "/api/device/sync", { method: "POST", secret, body: { batchId: ulid(), results: queue.map(entry => entry.item) } });
          const byId = new Map(data.results.map(item => [item.id, item]));
          service.markCloud(queue.map(entry => {
            const outcome = byId.get(entry.item.id);
            return outcome ? { outboxId: entry.outboxId, status: outcome.status, reason: outcome.reason } : { outboxId: entry.outboxId, status: "rejected", reason: "GradePath did not confirm this result." };
          }));
          totals.sent += queue.length;
          for (const key of ["accepted", "duplicates", "conflicts", "rejected"]) totals[key] += data.counts[key];
          save({ school: data.school });
        } catch (error) {
          service.noteCloudAttempt(queue.map(entry => entry.outboxId), error.message);
          throw error;
        }
        if (++batches >= MAX_BATCHES_PER_RUN) break;
      }
      const roster = await pullRoster(read(), secret, force);
      save({ connected: true, suspended: false, lastSuccessAt: clock(), lastError: "", failures: 0, nextAttemptAt: clock() + IDLE_MS });
      if (totals.sent || roster?.added || roster?.updated || roster?.linked) {
        remember({ ok: true, ...totals, ...(roster ? { studentsAdded: roster.added, studentsUpdated: roster.updated + roster.linked } : {}) });
      }
      return status();
    } catch (error) {
      const failures = (read().failures || 0) + 1;
      const patch = { connected: !error.offline && error.status < 500, lastError: error.message, failures, nextAttemptAt: clock() + backoffMs(failures, random) };
      if (error.reason === "revoked") Object.assign(patch, { revoked: true, nextAttemptAt: null });
      if (error.reason === "suspended") patch.suspended = true;
      save(patch);
      remember({ ok: false, error: error.message, ...totals });
      throw error;
    }
  }

  /* One run at a time; a second call waits for the first. force: also download class lists now. */
  function syncNow({ force = false } = {}) {
    running ??= run(force).finally(() => { running = null; });
    return running;
  }

  /* One study question for GradePath's AI. The box's secret proves the school; no student is named. */
  async function tutor(prepared) {
    const state = read(), secret = secretOf(state);
    if (!secret || state.revoked) throw new Error("Link this box to GradePath first.");
    return request(state.url + "/api/device/tutor", { method: "POST", secret, body: prepared, wait: 70_000 }); // a full worked solution can take a minute
  }

  /* Hands over the new students' login cards once (for printing) and forgets them. */
  function takeCards() {
    const cards = newCards;
    newCards = [];
    return cards;
  }

  function retryFailed() {
    service.retryFailedUploads();
    save({ nextAttemptAt: clock() });
    return status();
  }

  function startAuto() {
    clearInterval(timer);
    timer = setInterval(() => {
      const state = read();
      if (!state.secret || state.revoked || running) return;
      const due = state.nextAttemptAt ?? 0;
      if (clock() >= due || (service.cloudCounts().pending && clock() - (state.lastAttemptAt || 0) > 60_000 && !state.failures)) syncNow().catch(() => {});
    }, TICK_MS);
    timer.unref?.();
  }

  function stopAuto() { clearInterval(timer); timer = null; }

  return { status, link, unlink, tutor, syncNow, retryFailed, startAuto, stopAuto, takeCards };
}
