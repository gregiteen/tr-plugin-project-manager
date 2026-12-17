import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverPortfolio } from '../portfolio.mjs';

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'pm-select-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const registrations = [];
  const add = (name, enabled = true) => {
    const checkout = path.join(root, name);
    mkdirSync(checkout);
    registrations.push({ name, path: checkout, enabled });
    return checkout;
  };
  const select = repo => discoverPortfolio(registrations, { repo });
  return { root, registrations, add, select };
}

test('short, full, case-insensitive and physical path selectors resolve one checkout', t => {
  const { root, registrations, add, select } = fixture(t);
  const checkout = add('festech.live');
  add('unrelated');
  const canonical = select('festech.live');
  for (const selector of ['festech', 'FESTECH', 'FESTECH.LIVE', checkout, checkout + '/.']) {
    assert.deepEqual(select(selector), canonical, selector);
  }
  const linked = path.join(root, 'linked');
  symlinkSync(checkout, linked);
  assert.deepEqual(select(linked), canonical);
  registrations.push({ name: 'festech.live', path: linked, enabled: true });
  assert.deepEqual(select('festech'), canonical);
  assert.equal(discoverPortfolio(registrations).length, 2);
});

test('exact repository names take precedence over short domain aliases', t => {
  const { add, select } = fixture(t);
  add('festech.live');
  add('festech');
  assert.equal(select('festech')[0].name, 'festech');
  assert.equal(select('FESTECH')[0].name, 'festech');
});

test('ambiguous aliases and ambiguous exact names fail closed', t => {
  const { registrations, add, select } = fixture(t);
  add('festech.live');
  const other = add('festech.com');
  assert.throws(() => select('festech'), /ambiguous/i);
  assert.equal(select('festech.live')[0].name, 'festech.live');
  registrations.push({ name: 'festech.live', path: other, enabled: true });
  assert.throws(() => select('festech.live'), /ambiguous/i);
});

test('disabled exact names cannot fall through to enabled aliases; unknown names fail', t => {
  const { add, select } = fixture(t);
  add('festech', false);
  add('festech.live');
  add('disabled.live', false);
  for (const selector of ['festech', 'FESTECH', 'disabled', 'missing', 'fest']) {
    assert.throws(() => select(selector), /No enabled registered repository matches/);
  }
});
