import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyProject } from '../verify.mjs';

const scope = { repo: 'owner', project: 'CAPACITY', node: 'macmini' };
const discover = () => [{ path: '/owner', projects: [{ missing: [] }] }];

function runner({ local = true, exitCode = 0, stale = false } = {}) {
  const calls = [];
  const plugin = { valid: true };
  const receipt = { runId: 'test-receipt', tier: 'fast', host: 'test-host', exitCode,
    startedAt: new Date(Date.now() + 1000).toISOString() };
  const core = async name => ({
    'plugin-loader': { getPlugin: () => plugin },
    'plugin-runtime': { loadPluginModule: () => ({ findMeshNode: () => ({ self: local, hostname: scope.node }) }) },
    'plugin-runner': { runPluginCommand: async (owner, command) => {
      assert.equal(owner, plugin);
      assert.equal(command.cwd, '/owner');
      assert.equal(command.timeoutMs, command.subcommand === 'run' ? 480000 : 30000);
      calls.push(command.subcommand);
      const payload = command.subcommand === 'run' ? { ok: exitCode === 0 }
        : { runs: calls.length > 1 || stale ? [receipt] : [] };
      return { stdout: JSON.stringify(payload), exitCode: command.subcommand === 'run' ? exitCode : 0 };
    } },
  })[name];
  return { core, host: () => 'test-host', calls, receipt };
}

test('coordinates a registered fast check and joins its new Code Quality receipt', async () => {
  const fixture = runner();
  const result = await verifyProject(discover, scope, fixture);
  assert.deepEqual(fixture.calls, ['report', 'run', 'report']);
  assert.equal(result.ok, true);
  assert.equal(result.node, 'macmini');
  assert.deepEqual(result.receipt, fixture.receipt);
});

test('returns failed gate evidence, refuses stale receipts and checks node and scope before running', async () => {
  const failure = await verifyProject(discover, scope, runner({ exitCode: 2 }));
  assert.equal(failure.exitCode, 2);
  assert.equal(failure.ok, false);
  assert.equal(failure.receipt.exitCode, 2);
  const stale = await verifyProject(discover, scope, runner({ stale: true }));
  assert.equal(stale.ok, false);
  assert.equal(stale.receipt, null);
  const remote = runner({ local: false });
  await assert.rejects(verifyProject(discover, scope, remote), /sanctioned node/);
  assert.deepEqual(remote.calls, []);
  await assert.rejects(verifyProject(() => [], scope, remote), /one complete registered project/);
});

const releaseReceipt='cq-11111111-2222-3333-4444-555555555555';
const releaseScope={...scope,node:'cloud',releaseReceipt};
const binding={schema:1,ok:true,recorded:true,releaseQualified:true,provenance:'local-cloudroom-receipt',
  receiptId:releaseReceipt,node:'cloud',revision:'a'.repeat(40),tree:'b'.repeat(40),
  receiptSha256:'c'.repeat(64),configDigest:'d'.repeat(64),expectedChecks:['test']};
function releaseRunner(payload=binding,exitCode=0,{known=true}={}) {
  const calls=[];
  const core=async name=>({
    'plugin-loader':{getPlugin:()=>({valid:true})},
    'plugin-runtime':{loadPluginModule:()=>({findMeshNode:()=>known?{self:false,hostname:'cloud'}:null})},
    'plugin-runner':{runPluginCommand:async(_owner,command)=>{
      calls.push(command);return {stdout:JSON.stringify(payload),exitCode};
    }}
  })[name];
  return {core,calls};
}
test('reads one named full Cloudroom receipt from the owner checkout without running gates',async()=>{
  const f=releaseRunner();
  const result=await verifyProject(discover,releaseScope,f);
  assert.equal(result.ok,true);assert.equal(result.tier,'full');assert.deepEqual(result.receipt,binding);
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].cwd,'/owner');
  assert.equal(f.calls[0].subcommand,'report');
  assert.deepEqual(f.calls[0].args,['--release-receipt',releaseReceipt,'--json']);
});
test('fails closed for wrong, missing, unrecorded or failed release evidence',async()=>{
  for(const payload of [null,{...binding,recorded:false},{...binding,releaseQualified:false},
    {...binding,node:'other'},{...binding,receiptId:'other'},{...binding,revision:'invalid'},
    {...binding,expectedChecks:[]},{...binding,ok:false}]){
    const result=await verifyProject(discover,releaseScope,releaseRunner(payload));
    assert.equal(result.ok,false);assert.equal(result.receipt,null);assert.notEqual(result.exitCode,0);
  }
  assert.equal((await verifyProject(discover,releaseScope,releaseRunner(binding,1))).ok,false);
  const unknown=releaseRunner(binding,0,{known:false});
  await assert.rejects(verifyProject(discover,releaseScope,unknown),/sanctioned node/);
  assert.equal(unknown.calls.length,0);
  await assert.rejects(verifyProject(discover,{...releaseScope,releaseReceipt:'../invalid'},releaseRunner()),/valid named/);
});
