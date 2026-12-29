'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
// a timer whose first argument is not a function written in place: () => ..., (a) => ..., a => ..., function ...
const TIMER = /\bset(?:Timeout|Interval)\s*\((?!\s*(?:async\s*)?(?:function\b|\([^()]*\)\s*=>|[\w$]+\s*=>))[^\n]*/g;

test('timers get a function written in place', () => {
  // setTimeout also runs a string as code, so a scanner that cannot tell what a name holds may report
  // setTimeout(tick, 250) as eval
  for (const bad of ['setTimeout(tick, 250)', 'setInterval( tick, 250)', "setTimeout('tick()', 250)", 'setTimeout(make(), 9)', 'setTimeout(\n  tick, 250)']) {
    assert.equal((bad.match(TIMER) || []).length, 1, bad);
  }
  for (const ok of ['setTimeout(() => tick(), 250)', 'setTimeout(\n  () => tick(), 250)', 'setTimeout(async () => {', 'setInterval( function () {', 'setTimeout(x => x(), 1)']) {
    assert.equal(ok.match(TIMER), null, ok);
  }
  const files = fs.readdirSync(SRC).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 5);
  const found = files.flatMap((f) => (fs.readFileSync(path.join(SRC, f), 'utf8').match(TIMER) || []).map((m) => `${f}: ${m}`));
  assert.deepEqual(found, []);
});
