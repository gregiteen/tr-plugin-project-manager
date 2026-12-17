import test from 'node:test';
import assert from 'node:assert/strict';
import {projectAttention} from '../attention-provider.mjs';

const root='/repo/main', projectId='3fd11210-6cd0-4e14-babe-5edcb21c2460';
const now=Date.parse('2026-12-17T10:50:00Z');
const registrations=[{path:root,project_id:projectId,enabled:true},{path:'/other/main',project_id:projectId,enabled:true}];
const own={key:root,name:'main',repositoryId:projectId,availability:'observed',git:{state:'dirty',head:'a'.repeat(40)},
  projects:[{key:'a',name:'ACTIVE_PLAN',lane:'in-progress',status:'ready'},{key:'b',name:'HISTORICAL',lane:'completed',status:'archived'}]};
const other={...own,key:'/other/main',projects:[{key:'c',name:'OTHER_PRIVATE',lane:'in-progress',status:'ready'}]};
const snapshot={schemaVersion:1,observedAt:new Date(now).toISOString(),rows:[own,other],feed:{batches:[
  {observedAt:new Date(now-1000).toISOString(),changes:[{key:root,repositoryId:projectId,projects:[{key:'a',after:{name:'ACTIVE_PLAN'}},{key:'b',after:{name:'HISTORICAL'}}],recovered:['unmerged-paths']}]},
  {observedAt:new Date(now).toISOString(),changes:[{key:other.key,repositoryId:projectId,projects:[{key:'c',after:{name:'OTHER_PRIVATE'}}]}]}
]}};
const read=overrides=>projectAttention({projectRoot:root,registrations,snapshot,now,...overrides});

test('only exact enabled checkout, active records and recent own changes reach attention',()=>{
  const result=read();
  assert.equal(result.status,'observed');
  const text=result.facts.join('\n');
  assert.match(text,/Git state: dirty/);
  assert.match(text,/Active project records: 1/);
  assert.match(text,/Recent observed document changes: ACTIVE_PLAN/);
  assert.match(text,/recovery was observed/);
  assert.doesNotMatch(text,/HISTORICAL|OTHER_PRIVATE/);
  assert.ok(result.facts.length<=8);
});
test('refuse unregistered, ambiguous, held, disabled and mismatched scope',()=>{
  assert.equal(read({projectRoot:'/different/main'}).status,'not-observed');
  assert.equal(read({held:true}).status,'not-observed');
  assert.equal(read({registrations:[{...registrations[0],enabled:false}]}).status,'not-observed');
  assert.equal(read({registrations:[registrations[0],registrations[0]]}).status,'not-observed');
  assert.equal(read({snapshot:{...snapshot,rows:[{...own,repositoryId:null}]}}).status,'unavailable');
  assert.equal(read({snapshot:{...snapshot,rows:[other]}}).status,'not-observed');
});
test('stale, unavailable and malformed observations never claim clean current state',()=>{
  const stale=read({now:now+16*60000});
  assert.equal(stale.status,'stale');
  assert.doesNotMatch(stale.facts.join(' '),/Git state|ACTIVE_PLAN/);
  assert.equal(read({snapshot:null}).status,'unavailable');
  assert.equal(read({snapshot:{...snapshot,observedAt:'nonsense'}}).status,'unavailable');
  assert.equal(read({now:now-120000}).status,'unavailable');
  assert.equal(read({snapshot:{...snapshot,rows:[{...own,availability:'unavailable'}]}}).status,'unavailable');
  const unknown=read({snapshot:{...snapshot,rows:[{...own,git:{state:'unavailable'}}]}});
  assert.match(unknown.facts.join(' '),/cleanliness unknown/);
});
