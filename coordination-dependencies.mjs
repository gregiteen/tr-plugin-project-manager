/** Cross-Repository Dependency Registry & Upstream-to-Downstream Impact Notification Engine. */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sendMessage } from './coordination-messages.mjs';
import { recordActivity } from './coordination-activity.mjs';

const VALID_RELATIONS = new Set(['plugin-host', 'package', 'schema', 'service', 'docs']);
const VALID_NOTIFY_ON = new Set(['BREAKING_CHANGE', 'RELEASED']);

export const initialDependenciesState = () => ({ schemaVersion: 1, edges: {} });

function normalizeNotifyOn(input) {
  const arr = Array.isArray(input)
    ? input
    : (typeof input === 'string' && input.trim() ? input.split(',') : ['BREAKING_CHANGE', 'RELEASED']);
  const out = [...new Set(arr.map(s => String(s).trim().toUpperCase()).filter(Boolean))];
  if (!out.length || out.some(v => !VALID_NOTIFY_ON.has(v))) {
    throw new Error(`--notify-on must contain BREAKING_CHANGE and/or RELEASED.`);
  }
  return out;
}

function mutateDeps(store, mutate) {
  for (;;) {
    const raw = store.read(initialDependenciesState());
    const state = raw && typeof raw === 'object' && raw.schemaVersion === 1 && raw.edges && typeof raw.edges === 'object'
      ? { schemaVersion: 1, edges: { ...raw.edges } }
      : initialDependenciesState();
    const result = mutate(state);
    try {
      store.write(state);
      return result;
    } catch (error) {
      if (!String(error?.message ?? '').includes('Plugin state version conflict')) throw error;
    }
  }
}

export function addDependency(store, input = {}, { now = Date.now } = {}) {
  const upstream = String(input.upstream ?? '').trim();
  const downstream = String(input.downstream ?? '').trim();
  if (!upstream || !downstream) {
    throw new Error('deps add requires --upstream <repo> and --downstream <repo>.');
  }
  if (upstream.toLowerCase() === downstream.toLowerCase()) {
    throw new Error('Upstream and downstream repositories must be different.');
  }
  const relation = String(input.relation ?? 'package').trim().toLowerCase();
  if (!VALID_RELATIONS.has(relation)) {
    throw new Error(`Invalid relation ${JSON.stringify(relation)}; expected one of ${[...VALID_RELATIONS].join(', ')}.`);
  }
  const contracts = Array.isArray(input.contracts)
    ? input.contracts.map(s => String(s).trim()).filter(Boolean)
    : (typeof input.contracts === 'string' ? input.contracts.split(',').map(s => s.trim()).filter(Boolean) : []);
  const notifyOn = normalizeNotifyOn(input.notifyOn);
  const nowMs = typeof now === 'function' ? now() : now;
  const edgeId = String(input.edgeId ?? '').trim() || randomUUID();

  const edge = mutateDeps(store, state => {
    // Deduplicate identical upstream+downstream+relation
    const existing = Object.values(state.edges).find(e =>
      e.upstream.toLowerCase() === upstream.toLowerCase() &&
      e.downstream.toLowerCase() === downstream.toLowerCase() &&
      e.relation === relation
    );
    const id = existing?.edgeId ?? edgeId;
    const next = {
      schemaVersion: 1,
      edgeId: id,
      upstream,
      downstream,
      relation,
      contracts,
      notifyOn,
      source: 'declared',
      createdAt: existing?.createdAt ?? new Date(nowMs).toISOString(),
      updatedAt: new Date(nowMs).toISOString(),
    };
    state.edges[id] = next;
    return next;
  });
  return { ok: true, edge };
}

export function removeDependency(store, edgeId) {
  const id = String(edgeId ?? '').trim();
  if (!id) throw new Error('deps remove requires --id <edgeId>.');
  const removed = mutateDeps(store, state => {
    const existing = state.edges[id];
    if (!existing) throw new Error(`Dependency edge ${id} not found.`);
    delete state.edges[id];
    return existing;
  });
  return { ok: true, removed };
}

export function discoverManifestEdges(repositories = []) {
  const byPkgName = new Map();
  const byPluginId = new Map();
  for (const repo of repositories) {
    if (!repo?.path) continue;
    try {
      const pkgPath = path.join(repo.path, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (pkg?.name) byPkgName.set(pkg.name, repo.name);
      }
    } catch { /* ignore */ }
    try {
      const pluginPath = path.join(repo.path, 'plugin.json');
      if (fs.existsSync(pluginPath)) {
        const manifest = JSON.parse(fs.readFileSync(pluginPath, 'utf8'));
        if (manifest?.id) byPluginId.set(manifest.id, repo.name);
      }
    } catch { /* ignore */ }
  }

  const edges = [];
  const seen = new Set();
  for (const repo of repositories) {
    if (!repo?.path) continue;
    try {
      const pkgPath = path.join(repo.path, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}), ...(pkg.peerDependencies ?? {}) };
        for (const depName of Object.keys(deps)) {
          const upstream = byPkgName.get(depName);
          if (upstream && upstream !== repo.name) {
            const key = `${upstream}->${repo.name}:package`;
            if (!seen.has(key)) {
              seen.add(key);
              edges.push({
                edgeId: `manifest:${key}`,
                upstream,
                downstream: repo.name,
                relation: 'package',
                contracts: [depName],
                notifyOn: ['BREAKING_CHANGE', 'RELEASED'],
                source: 'manifest',
              });
            }
          }
        }
      }
    } catch { /* ignore */ }
    try {
      const pluginPath = path.join(repo.path, 'plugin.json');
      if (fs.existsSync(pluginPath)) {
        const manifest = JSON.parse(fs.readFileSync(pluginPath, 'utf8'));
        const authPlugin = manifest?.auth?.plugin;
        if (authPlugin && byPluginId.has(authPlugin)) {
          const upstream = byPluginId.get(authPlugin);
          if (upstream !== repo.name) {
            const key = `${upstream}->${repo.name}:plugin-host`;
            if (!seen.has(key)) {
              seen.add(key);
              edges.push({
                edgeId: `manifest:${key}`,
                upstream,
                downstream: repo.name,
                relation: 'plugin-host',
                contracts: [`auth:${authPlugin}`],
                notifyOn: ['BREAKING_CHANGE', 'RELEASED'],
                source: 'manifest',
              });
            }
          }
        }
      }
    } catch { /* ignore */ }
  }
  return edges;
}

export function listDependencies(store, { upstream, downstream, repo, repositories = [] } = {}) {
  const raw = store.read(initialDependenciesState());
  const declared = Object.values(raw?.edges ?? {});
  const manifest = repositories.length ? discoverManifestEdges(repositories) : [];
  const merged = [...declared];
  for (const m of manifest) {
    const dup = declared.some(d =>
      d.upstream.toLowerCase() === m.upstream.toLowerCase() &&
      d.downstream.toLowerCase() === m.downstream.toLowerCase() &&
      d.relation === m.relation
    );
    if (!dup) merged.push(m);
  }
  const filtered = merged.filter(e => {
    if (upstream && e.upstream.toLowerCase() !== upstream.toLowerCase()) return false;
    if (downstream && e.downstream.toLowerCase() !== downstream.toLowerCase()) return false;
    if (repo && e.upstream.toLowerCase() !== repo.toLowerCase() && e.downstream.toLowerCase() !== repo.toLowerCase()) return false;
    return true;
  });
  return { ok: true, count: filtered.length, edges: filtered };
}

export function notifyDependents({
  depsStore,
  messagesStore,
  activityStore = null,
  upstream,
  type = 'BREAKING_CHANGE',
  subject,
  body = '',
  from = {},
  repositories = [],
  now = Date.now,
} = {}) {
  const eventType = String(type).trim().toUpperCase();
  if (!VALID_NOTIFY_ON.has(eventType)) {
    throw new Error('deps notify requires --type BREAKING_CHANGE or RELEASED.');
  }
  const up = String(upstream ?? '').trim();
  if (!up) throw new Error('deps notify requires --upstream <repo>.');
  if (!String(subject ?? '').trim()) throw new Error('deps notify requires --subject "<summary>".');

  const { edges } = listDependencies(depsStore, { upstream: up, repositories });
  const targets = edges.filter(e => e.notifyOn.includes(eventType));
  const notifications = [];
  const seenDownstream = new Set();

  for (const edge of targets) {
    const key = edge.downstream.toLowerCase();
    if (seenDownstream.has(key)) continue;
    seenDownstream.add(key);
    const repoMatch = repositories.find(r => r.name?.toLowerCase() === key);
    const sent = sendMessage(messagesStore, {
      type: eventType,
      urgency: eventType === 'BREAKING_CHANGE' ? 'high' : 'normal',
      from,
      to: { kind: 'repo', target: edge.downstream },
      repoName: edge.downstream,
      checkoutPath: repoMatch?.path ?? null,
      subject: `[${up} ${eventType}] ${String(subject).trim()}`.slice(0, 160),
      body: String(body || `Upstream repository ${up} emitted ${eventType} (${edge.relation}).`).trim(),
      refs: { upstream: up, relation: edge.relation, contracts: edge.contracts },
    }, { now });
    notifications.push({ downstream: edge.downstream, relation: edge.relation, messageId: sent.message.messageId });
  }

  if (activityStore) {
    recordActivity(activityStore, {
      type: 'dependency.notified',
      repoName: up,
      actor: from.actor ?? from.harness ?? 'agent',
      summary: `${up} notified ${notifications.length} downstream repo(s) of ${eventType}: ${String(subject).trim()}`,
      meta: { upstream: up, eventType, notified: notifications.map(n => n.downstream) },
    }, { now });
  }

  return { ok: true, upstream: up, type: eventType, notifiedCount: notifications.length, notifications };
}
