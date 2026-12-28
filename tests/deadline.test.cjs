'use strict';
const assert = require('node:assert/strict');
const { getEventListeners } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { withDeadline } = require('../Toolbox/deadline.cjs');

async function run() {
  const normal = new AbortController();
  const ok = await withDeadline(async () => 'done', normal.signal, 500);
  assert.equal(ok, 'done');
  assert.equal(getEventListeners(normal.signal, 'abort').length, 0);
  await assert.rejects(withDeadline(() => { throw Error('failure'); }, normal.signal, 500), /failure/);
  const controller = new AbortController();
  const stalled = new Promise(() => {});
  const pending = withDeadline(() => stalled, controller.signal, 5000);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  await assert.rejects(withDeadline(() => 'ignored', controller.signal, 100), { name: 'AbortError' });
  let child;
  const began = Date.now();
  await assert.rejects(withDeadline(signal => {
    child = signal;
    return stalled;
  }, normal.signal, 80), { name: 'TimeoutError' });
  const elapsed = Date.now() - began;
  assert.ok(elapsed >= 50 && elapsed < 2000, 'stalled job failed to time out');
  assert.ok(child.aborted);
  assert.equal(getEventListeners(normal.signal, 'abort').length, 0);
  await assert.rejects(withDeadline(async () => {
    await sleep(120);
    throw Error('late');
  }, normal.signal, 50), { name: 'TimeoutError' });
  await sleep(120);
  assert.equal(await withDeadline(() => 7, normal.signal, 200), 7);
  console.log('PASS timeout, unresponsive task, disconnect, late rejection, listener cleanup and next request', elapsed+' ms');
}
run().catch(e => { console.error(e); process.exitCode=1; });
