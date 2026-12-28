// Only the DSH NEXT test operator imports this file. The exam launcher never runs it.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const switchLimitMs = 12_000;
const flat = (s) => s.trim().replace(/\s+/g, ' ');
const lines = (s) =>
  String(s?.accessibility?.tree ?? '')
    .split('\n')
    .map((x) => x.trim());
const completed = / button .*已完成，用时 (.+)$/;
const busy = / button .*停止生成| text .*深度求索中/;
const local = /选择模型，当前 本机 (?:4B · 课件工具|GPU · 题图与课件) · 32K/;
const offline = /已关闭：本会话不注入联网搜索与网页读取/;

// Count only time spent changing conversations. Never time out an active answer.
export function checkSwitch(state, elapsedMs) {
  const rows = lines(state);
  if (rows.some((r) => busy.test(r))) return 'busy';
  const tree = rows.filter((r) => r.includes(' tree item '));
  const n = tree.findIndex((r) => r.endsWith(' 新会话'));
  const blank = rows.some((r) => / text field .*描述你想要构建的内容/.test(r) && !/ Value:\s*\S/.test(r)) &&
    !rows.some((r) => / button .*Preview image\.png/.test(r));
  if (blank && !rows.some((r) => completed.test(r)) && rows.some((r) => r.endsWith('(disabled) 发送消息'))) {
    if (n > 0 && / GPU-Study(?: |$)/.test(tree[n - 1]) && rows.some((r) => local.test(r))) {
      if (rows.some((r) => offline.test(r))) return 'ready';
      if (rows.some((r) => r.includes('已开启：本会话可使用联网搜索'))) return 'disable-search';
    }
  }
  return elapsedMs >= switchLimitMs ? 'restart' : 'wait';
}

export function result(state, question) {
  const rows = lines(state);
  const done = rows.filter((r) => completed.test(r));
  if (
    done.length !== 1 ||
    rows.some((r) => busy.test(r)) ||
    !rows.some((r) => r.endsWith('(disabled) 发送消息'))
  )
    throw Error('只接受已完成一题的独立会话');
  if (!rows.some((r) => local.test(r)) || !rows.some((r) => offline.test(r)))
    throw Error('本机模型或搜索状态不符');
  const index = rows.indexOf(done[0]);
  const text = (r) => r.replace(/^\d+ text \(文本\) /, '');
  const needle = flat(question);
  const body = rows
    .slice(0, index)
    .filter((r) => /^\d+ text \(文本\) /.test(r))
    .map(text);
  if (needle === 'image.png') {
    if (rows.slice(0,index).filter(r=>/ image \(图形\) image\.png$/.test(r)).length!==1 ||
        !rows.slice(0,index).some(r=>r.includes('image.png，点击查看原图'))) throw Error('图片未发送或数量异常');
  } else if (!needle || !flat(body.join(' ')).includes(needle)) throw Error('题目与当前窗口不一致');
  const answer = [];
  for (const r of rows.slice(index + 1)) {
    if (/本次回答的费用| text field | button .*复制$| text \(文本\) 费用：/.test(r)) break;
    if (/^\d+ text \(文本\) /.test(r)) answer.push(text(r));
  }
  if (!answer.length) throw Error('未看到回答，保留当前对话');
  return { question, answer: answer.join('\n'), duration: done[0].match(completed)[1] };
}

// Persist and verify the visible answer before allowing even a single New Chat click.
// On resume, an existing identical record is safe to advance. Never overwrite another answer.
export async function save(dir, id, state, question) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw Error('无效题号');
  const record = result(state, question);
  await mkdir(dir, { recursive: true });
  const path = join(dir, id + '.json');
  const data = JSON.stringify({ id, ...record }, null, 2);
  try {
    await writeFile(path, data, { flag: 'wx', flush: true });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  if ((await readFile(path, 'utf8')) !== data) throw Error('题号已有不同的测试记录，停止切换');
  return record;
}

// In the Sky REPL the operator inspects each fresh observation before supplying a button index.
// Every invocation performs at most one input. A restart must use NEXT's own menu between turns.
export async function advance({ sky, state, button, dir, id, question }) {
  if (!lines(state).includes(button + ' button (按钮) 新建会话')) throw Error('请重新观察新建会话按钮');
  const record = await save(dir, id, state, question);
  const start = Date.now();
  await sky.click({ window: state.window, element_index: button });
  let action, elapsedMs;
  do {
    state = await sky.get_window_state({
      window: state.window,
      include_text: true,
      include_screenshot: false,
    });
    elapsedMs = Date.now() - start;
    action = checkSwitch(state, elapsedMs);
    if (action === 'wait') await new Promise((resolve) => setTimeout(resolve, 200));
  } while (action === 'wait');
  await writeFile(join(dir, id + '.switch.json'), JSON.stringify({ id, elapsedMs, action }), { flag: 'wx' });
  return { state, record, action, elapsedMs };
}

export async function restart({ sky, state, button, action }) {
  const rows = lines(state);
  if (
    action !== 'restart' ||
    rows.some((r) => busy.test(r)) ||
    !rows.some((r) => r.startsWith(button + ' menu item ') && r.endsWith(' 退出并重启'))
  )
    throw Error('仅在切换超时且当前没有生成任务时，通过应用菜单重启 DSH NEXT');
  await sky.click({ window: state.window, element_index: button });
  // The old window can disappear immediately. The operator must select a fresh returned window.
  return sky.list_windows();
}
