import test from 'node:test';
import assert from 'node:assert/strict';
import { excludeWorkspace, initialState, softwareRegistrations, isExcludedWorkspace } from '../coordinator.mjs';

test('operator scope exclusion is persisted, idempotent and leaves independent registrations intact', () => {
  let state = initialState();
  const store = { read: () => structuredClone(state), write: next => { state = structuredClone(next); } };
  const rows = [{path:'/home/github'}, {path:'/home/github/management'}, {path:'/home/github/software'}];
  assert.equal(excludeWorkspace(store, 'MANAGEMENT').busy, undefined);
  excludeWorkspace(store, 'github');
  excludeWorkspace(store, 'management');
  assert.deepEqual(state.excludedWorkspaces, ['github','management']);
  assert.deepEqual(softwareRegistrations(rows, state), [rows[2]]);
  assert.equal(rows.length, 3);
  assert.equal(isExcludedWorkspace('/home/github/software', state), false);
  assert.throws(() => excludeWorkspace(store, '/home/github/management'), /basename/);
  state.campaign = {};
  assert.throws(() => excludeWorkspace(store, 'another'), /campaign/);
});

import { softwareObservation } from '../observation.mjs';
import { softwareFleetObservation } from '../fleet-observation.mjs';

test('management rows and replay facts never enter current observations or fleet issues', () => {
  const state = { excludedWorkspaces: ['management'] };
  const excluded = { key: '/root/management', name: 'management', projects: [], availability: 'unavailable' };
  const included = { key: '/root/app', name: 'app', projects: [], availability: 'observed', git: {state:'clean'} };
  const snapshot = { rows: [excluded,included], changes: [excluded,included], lastChanges:[excluded], feed:{epoch:'abc',sequence:1,batches:[{sequence:1,changes:[excluded,included]}]} };
  const clean = softwareObservation(snapshot,state);
  assert.deepEqual(clean.rows,[included]);
  assert.deepEqual(clean.changes,[included]);
  assert.deepEqual(clean.lastChanges,[]);
  assert.deepEqual(clean.feed.batches[0].changes,[included]);
  assert.equal(clean.feed.sequence,1);
  const fleet = softwareFleetObservation({nodes:[{node:'host',status:'observed',snapshot,staleSnapshot:snapshot}]}, s=>softwareObservation(s,state));
  assert.deepEqual(fleet.nodes[0].snapshot.rows,[included]);
  assert.deepEqual(fleet.nodes[0].staleSnapshot.rows,[included]);
  assert.deepEqual(fleet.issues,[]);
  assert.equal(snapshot.rows.length,2);
});
