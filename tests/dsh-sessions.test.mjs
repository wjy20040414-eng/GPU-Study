import assert from 'node:assert/strict';
import { checkSwitch, restart, result, switchLimitMs } from './dsh-sessions.mjs';

const snapshot = (...lines) => ({ window: {}, accessibility: { tree: lines.join('\n') } });
const common = [
  '1 tree item (树项目) GPU-Study',
  '2 tree item (树项目) (selectable) 新会话',
  '3 text field (编辑) 描述你想要构建的内容',
  '4 button (按钮) 选择模型，当前 本机 4B · 课件工具 · 32K',
  '5 button (按钮) (disabled) 发送消息',
];
const off = '6 button (切换按钮) 已关闭：本会话不注入联网搜索与网页读取。';
const on = '6 button (切换按钮) 已开启：本会话可使用联网搜索与网页读取。';
const done = '7 button (按钮) (disabled) 已完成，用时 3秒';
const active = '8 button (按钮) 停止生成';
const old = snapshot(common[3], common[4], off, '9 text (文本) 题干', done, '10 text (文本) 答案');

assert.equal(switchLimitMs, 12000);
assert.equal(checkSwitch(snapshot(...common, off), 400), 'ready');
assert.equal(checkSwitch(snapshot(...common, on), 500), 'disable-search');
assert.equal(checkSwitch(snapshot(...common.slice(1), off), 700), 'wait');
assert.equal(checkSwitch(snapshot(...common, off, done), 700), 'wait');
assert.equal(checkSwitch(old, 11999), 'wait');
assert.equal(checkSwitch(snapshot(active), 90000), 'busy');
assert.equal(result(old, '题干').answer, '答案');
assert.throws(() => result(old, '另一题'));
assert.throws(() => result(snapshot(old.accessibility.tree, done), '题干'));
assert.throws(() => result(snapshot(old.accessibility.tree, active), '题干'));

const menu = '11 menu item (菜单项) 退出并重启';
const clicks = [];
const sky = {
  click: async ({ element_index }) => clicks.push(element_index),
  list_windows: async () => [],
};
const action = checkSwitch(old, 12000);
assert.equal(action, 'restart');
const request = { sky, state: snapshot(menu), action, button: 11 };
await assert.rejects(restart({ ...request, action: 'wait' }));
await assert.rejects(restart({ ...request, state: snapshot(menu, active) }));
await assert.rejects(restart({ ...request, button: 12 }));
await restart(request);
assert.deepEqual(clicks, [11]);
console.log('PASS single-chat isolation, offline gate, 12s restart and in-flight protection');
