import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  initialDependenciesState,
  addDependency,
  removeDependency,
  listDependencies,
  notifyDependents,
} from '../coordination-dependencies.mjs';
import { initialMessagesState, listMessages } from '../coordination-messages.mjs';
import { initialActivityState, listActivity } from '../coordination-activity.mjs';

function memoryStore(seed) {
  let value = structuredClone(seed);
  return {
    read: fallback => structuredClone(value ?? fallback),
    write: next => { value = structuredClone(next); },
  };
}

test('dependency registry adds, lists, notifies downstream repos with typed messages, and removes edges', () => {
  const depsStore = memoryStore(initialDependenciesState());
  const msgStore = memoryStore(initialMessagesState());
  const actStore = memoryStore(initialActivityState());

  const e1 = addDependency(depsStore, {
    upstream: 'total-recall',
    downstream: 'tr-plugin-project-manager',
    relation: 'plugin-host',
    contracts: ['attention-provider'],
  });
  const e2 = addDependency(depsStore, {
    upstream: 'total-recall',
    downstream: 'tr-plugin-vibebrain-remote',
    relation: 'package',
    notifyOn: ['RELEASED'],
  });
  assert.equal(e1.ok, true);
  assert.equal(e2.ok, true);
  assert.equal(listDependencies(depsStore, { upstream: 'total-recall' }).count, 2);

  // BREAKING_CHANGE notifies only edges subscribed to BREAKING_CHANGE
  const notif = notifyDependents({
    depsStore,
    messagesStore: msgStore,
    activityStore: actStore,
    upstream: 'total-recall',
    type: 'BREAKING_CHANGE',
    subject: 'Attention provider schema v2',
    body: 'Update readAttention return shape.',
    from: { harness: 'agy', node: 'macmini' },
  });
  assert.equal(notif.ok, true);
  assert.equal(notif.notifiedCount, 1);
  assert.equal(notif.notifications[0].downstream, 'tr-plugin-project-manager');

  const inbox = listMessages(msgStore, { repoName: 'tr-plugin-project-manager', unread: true });
  assert.equal(inbox.counts.unread, 1);
  assert.equal(inbox.messages[0].type, 'BREAKING_CHANGE');

  const acts = listActivity(actStore, { type: 'dependency.notified' });
  assert.equal(acts.total, 1);

  const removed = removeDependency(depsStore, e2.edge.edgeId);
  assert.equal(removed.ok, true);
  assert.equal(listDependencies(depsStore, { upstream: 'total-recall' }).count, 1);
});
