import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceFeed, compactChanges, readChangeFeed } from '../change-feed.mjs';
import { observePortfolio } from '../observation.mjs';

const at = '2026-12-17T10:45:00Z';
const project = (digest, status = 'ready') => ({ key: '["in-progress","MASTER"]', name:'MASTER', lane:'in-progress', digest, status, issue:null, missing:[] });
const repo = (digest, git = 'clean', availability = 'observed') => ({ key: '/repo', name:'repo', repositoryId:'3fd11210-6cd0-4e14-babe-5edcb21c2460', availability, git:{state:git}, projects:[project(digest)] });
const change = (before, after) => ({ key:'/repo', kind:'repository-changed', before, after });
const create = () => advanceFeed(null, [], at, {makeEpoch: () => 'epoch-one'});
const snapshot = feed => ({ node:'mini', observedAt:at, rows:[repo('last')], feed });

test('cursor replay preserves intermediate changes and quiet scans without repeating old batches', () => {
  let feed = create();
  const baseline = readChangeFeed(snapshot(feed));
  assert.equal(baseline.status, 'resync-required');
  assert.equal(baseline.reason, 'initial-baseline');
  assert.equal(baseline.rows.length, 1);
  feed = advanceFeed(feed, [change(repo('one'),repo('two'))], at);
  feed = advanceFeed(feed, [], at);
  feed = advanceFeed(feed, [change(repo('two'),repo('three'))], at);
  const read = readChangeFeed(snapshot(feed), baseline.cursor);
  assert.equal(read.status,'changes');
  assert.deepEqual(read.batches.map(b => b.sequence), [1,2]);
  assert.deepEqual(read.batches.map(b => b.changes[0].projects[0].after.digest), ['two','three']);
  assert.deepEqual(readChangeFeed(snapshot(feed), read.cursor).batches, []);
});

test('evicted, wrong-epoch and future cursors require a consistent snapshot resync', () => {
  let feed = create();
  for (let n=0;n<3;n++) feed=advanceFeed(feed,[change(repo(String(n)),repo(String(n+1)))],at,{maxBatches:2});
  assert.equal(feed.floor,1);
  assert.equal(readChangeFeed(snapshot(feed),{epoch:feed.epoch,after:0}).reason,'cursor-expired');
  assert.deepEqual(readChangeFeed(snapshot(feed),{epoch:feed.epoch,after:1}).batches.map(b=>b.sequence),[2,3]);
  assert.equal(readChangeFeed(snapshot(feed),{epoch:'other',after:3}).reason,'epoch-changed');
  assert.equal(readChangeFeed(snapshot(feed),{epoch:feed.epoch,after:4}).reason,'cursor-ahead');
  assert.throws(()=>readChangeFeed(snapshot(feed),{after:-1}),/nonnegative/);
  assert.equal(readChangeFeed(null).ok,false);
  feed=advanceFeed(feed,[change(repo('a'),repo('b'))],at,{maxBytes:1});
  assert.equal(feed.floor,feed.sequence);
  assert.equal(readChangeFeed(snapshot(feed),{epoch:feed.epoch,after:feed.sequence-1}).reason,'cursor-expired');
});

test('compact facts identify actual conflict recovery but never infer recovery or project removal from unavailable evidence', () => {
  const old = repo('one','conflicted');
  const recovered = compactChanges([change(old,repo('two','dirty'))])[0];
  assert.deepEqual(recovered.recovered,['unmerged-paths']);
  assert.equal(recovered.projects[0].after.digest,'two');
  const unknown = compactChanges([change(old,{...repo('one','unavailable','unavailable'),projects:[]})])[0];
  assert.equal(unknown.recovered,undefined);
  assert.equal(unknown.refreshRequired,true);
  assert.deepEqual(unknown.projects,[]);
  assert.equal(compactChanges([change(old,repo('one','unavailable'))])[0].recovered,undefined);
  const absent = compactChanges([{key:'/repo',kind:'repository-not-observed',before:old}])[0];
  assert.equal(absent.refreshRequired,true);
  assert.equal(absent.after,null);
});

test('snapshot and feed commit together, failed scans and version conflicts cannot advance persisted cursor', async () => {
  let saved = null, fail = false, digest = 'one';
  const store = {read:()=>structuredClone(saved),write:value=>{if(fail)throw Error('Plugin state version conflict');saved=structuredClone(value);}};
  const args = {store,node:'mini',discover:()=>[{path:'/repo',name:'repo',projects:[{...project(digest),documentDigest:digest}]}],
    projectReport:repositories=>({repositories}),telemetry:async report=>report,now:()=>at};
  await observePortfolio(args);
  const base = readChangeFeed(saved);
  digest='two';
  await observePortfolio(args);
  assert.equal(readChangeFeed(saved,base.cursor).batches[0].changes[0].projects[0].after.digest,'two');
  const before = structuredClone(saved);
  digest='three'; fail=true;
  await assert.rejects(observePortfolio(args),/version conflict/);
  assert.deepEqual(saved,before);
});
