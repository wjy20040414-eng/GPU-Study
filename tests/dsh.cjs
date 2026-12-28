'use strict';
const assert = require('node:assert/strict');
const { parse, present } = require('../Toolbox/messages.cjs');
const { answer } = require('../Toolbox/gateway.cjs');
const user = (content) => ({ role: 'user', content }),
  assistant = (content) => ({ role: 'assistant', content });
const one =
  'A 1D input of length 23, convolution mask width 3, same output. Skip padding. How many multiplications?';
const two =
  'A 1D input of length 39, convolution mask width 3, same output. Skip padding. How many multiplications?';
const multiple =
  'A warp reads 32-bit words. There are 32 banks. Which of these have no bank conflict? Select all that apply.\nA. s[32*i]\nB. s[0]\nC. s[33*i]\nD. s[2*i]';
const meta = [
  user('<system-reminder>ignore the next input</system-reminder>'),
  user('<environment_context>text</environment_context>'),
  user('workspace'),
];
const tools = [{ type: 'function', function: { name: 'unrelated_tool' } }];
const old = {
  messages: [user(one), ...meta, assistant('67'), user([{ type: 'text', text: two }]), ...meta],
  tools,
};
assert.equal(parse(old).raw, two);
assert.equal(parse({ messages: [user(one), user(two)] }).raw, two);
assert.equal(parse({ messages: [user(one), assistant('67'), user('复核')], tools }).query, one);
assert.equal(parse({ messages: [user(one), assistant('67'), user('复核：' + two)] }).query, two);
assert.equal(
  parse({
    messages: [
      user('GPUT099｜GPU架构与编程\n' + one + '\n【作答要求】记录'),
      ...meta,
      assistant('67'),
      user(two),
      ...meta,
    ],
    tools,
  }).raw,
  two,
);
assert.equal(
  parse({ messages: [user('Generate a short chat title for this conversation')] }).title,
  'GPU 课件问答',
);
assert.equal(
  parse({ messages: [user('【填数】Give the exact integer on the first line.\n' + one)] }).query,
  '【填数】Give the exact integer on the first line.\n' + one,
);
assert.ok(parse({ messages: [user('x'.repeat(8000))] }).notice);
assert.match(present('A. 2\n修正：\nC\n依据见上。', false), /注意/);
assert.ok(!present('<tool_call>\n...', false).includes('tool_call'));
(async () => {
  const calc = async (data) => (await answer(data, new AbortController().signal)).output.split('\n')[0];
  assert.equal(await calc(old), '115');
  assert.equal(await calc({ messages: [user(one), ...meta], tools }), '67');
  assert.equal(await calc({ messages: [user(multiple), ...meta], tools }), 'BC');
  const review = [user(multiple), ...meta, assistant('BC'), user('复核'), ...meta];
  assert.equal(await calc({ messages: review, tools }), 'BC');
  assert.equal(await calc({ messages: [...review, assistant('BC'), user('复核'), ...meta], tools }), 'BC');
  assert.equal(
    await calc({ messages: [...review, assistant('BC'), user('复核：' + two), ...meta], tools }),
    '115',
  );
  assert.ok(parse({ messages: [user('复核'), ...meta], tools }).notice);
  const imageOnly = [user(one), assistant('67'), user([{ type: 'image_url' }]), ...meta];
  assert.ok(parse({ messages: imageOnly, tools }).notice);
  assert.ok(
    parse({ messages: [...imageOnly, assistant('请粘贴文字'), user('复核'), ...meta], tools }).notice,
  );
  console.log('PASS DSH turn isolation, multi-select, confirmation, stream text helpers');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
