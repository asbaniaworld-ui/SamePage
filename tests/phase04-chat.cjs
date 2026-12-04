const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdir, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const { chromium } = require(process.env.SAMEPAGE_PLAYWRIGHT_PATH || 'playwright');

const live = process.argv.includes('--live');
const screenshotDir = process.env.SAMEPAGE_SCREENSHOTS_DIR;
const modelSelector = '[data-companion-reply]';
const firstNote = '我羡慕的是他做选择时的坚定。';
const secondTurn = '但我自己还是想要安稳一点的生活。';
const thirdTurn = '我觉得我羡慕的是他知道自己想要什么。';
const historyNote = '下班路上闻见有人烤红薯。';

async function createTestServer() {
  const { createDesktopServer } = await import('../scripts/serve-desktop.mjs');
  const { createCompanionChat } = await import('../src/companion-api.mjs');
  let cancelObserved = false;
  let timeoutCalls = 0;
  const calls = [];
  const journal = async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const text = [...payload.notes.map((note) => note.text), ...payload.transcript.filter((message) => message.role === 'user').map((message) => message.content)].join('\n\n');
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ title: '隔离测试日记', body: text }));
  };
  const server = createDesktopServer({ journal, chat: createCompanionChat({
    getSecret: async () => 'test-credential', timeoutMs: 2400,
    fetchUpstream: async (_url, { body, signal }) => {
      const messages = JSON.parse(body).messages;
      calls.push(messages);
      const user = messages.at(-1).content;
      if (user === '测试超时' && ++timeoutCalls === 1) {
        await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      }
      const isStop = user === '测试停止';
      let timer;
      const encoder = new TextEncoder();
      const encode = (data) => encoder.encode(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`);
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encode({ choices: [{ delta: { content: '测试首段。', reasoning_content: 'HIDDEN_TEST_REASONING' } }] }));
          timer = setTimeout(() => {
            controller.enqueue(encode({ choices: [{ delta: { content: '测试末段。' } }] }));
            controller.enqueue(encode('[DONE]'));
            controller.close();
          }, isStop ? 1800 : 500);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            if (isStop) cancelObserved = true;
            controller.error(signal.reason);
          }, { once: true });
        },
        cancel() { clearTimeout(timer); },
      });
      return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
    },
  }) });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { url: `http://127.0.0.1:${server.address().port}/`, server, calls, observedStop: () => cancelObserved };
}

async function enter(page, url) {
  await page.goto(url);
  await page.locator('#hero-start').click();
  assert.equal(await page.locator('.sidebar').isVisible(), true);
  assert.equal(await page.locator('.materials').isVisible(), true);
  assert.equal(await page.locator('#chat').isVisible(), true);
  assert.equal(await page.locator(modelSelector).count(), 0, 'The selection welcome belongs to the UI');
}

async function writeMessage(page, text) {
  await page.locator('#message').fill(text);
  await page.locator('[data-action="send"]').click();
}

async function readReply(page, index) {
  const reply = page.locator(modelSelector).nth(index);
  await reply.waitFor();
  await page.waitForFunction(({ selector, index }) => ['complete', 'error'].includes(document.querySelectorAll(selector)[index]?.dataset.companionState), { selector: modelSelector, index }, { timeout: 48000 });
  const result = await reply.evaluate((row) => ({
    status: row.dataset.companionState,
    text: row.querySelector('[data-companion-text]').textContent,
    error: row.querySelector('[role="status"]')?.textContent.trim(),
    firstMs: Number(row.dataset.firstMs),
    totalMs: Number(row.dataset.totalMs),
  }));
  assert.equal(result.status, 'complete', result.error || 'Expected a complete model response.');
  assert.ok(result.text.trim() && result.firstMs > 0 && result.totalMs >= result.firstMs);
  return result;
}

async function shot(page, name) {
  if (!screenshotDir) return;
  await mkdir(screenshotDir, { recursive: true });
  await page.screenshot({ path: join(screenshotDir, name), animations: 'disabled', timeout: 12000 });
}

async function verifyLive(page, url, report) {
  const requests = [];
  page.context().on('request', (request) => {
    if (new URL(request.url()).pathname !== '/api/companion/chat') return;
    assert.equal(request.headers().authorization, undefined);
    requests.push(request.postDataJSON());
  });
  await enter(page, url);
  await page.locator('[data-material="lite-note-01"]').check();
  await page.locator('#material-confirm').click();
  const opening = await readReply(page, 0);
  report.push({ scene: '选中随记后开场', user: firstNote, ...opening });
  assert.deepEqual(requests[0].history, []);
  assert.deepEqual(requests[0].notes.map(({ text }) => text), [firstNote]);
  await shot(page, '01-live-opening.png');

  await writeMessage(page, secondTurn);
  const second = await readReply(page, 1);
  report.push({ scene: '继续对话一', user: secondTurn, ...second });
  assert.deepEqual(requests[1].history, [{ role: 'assistant', content: opening.text }]);
  assert.equal(requests[1].message, secondTurn);
  if (process.argv.includes('--two-turns')) {
    await shot(page, '02-live-multiturn.png');
    console.log('LIVE PASS | Actual opening and one follow-up with measured first text and end-to-end time');
    return;
  }

  await writeMessage(page, thirdTurn);
  const third = await readReply(page, 2);
  report.push({ scene: '继续对话二', user: thirdTurn, ...third });
  assert.deepEqual(requests[2].history, [
    { role: 'assistant', content: opening.text }, { role: 'user', content: secondTurn }, { role: 'assistant', content: second.text },
  ]);
  await shot(page, '02-live-multiturn.png');
  console.log('LIVE PASS | Actual opening and two follow-up replies with measured first text and end-to-end time');

  await page.locator('#ref-search').fill('烤红薯');
  await page.locator('[data-material="lite-note-10"]').check();
  await page.locator('#material-confirm').click();
  const reference = await readReply(page, 3);
  assert.equal(requests[3].intent, 'reference');
  const [newReference] = requests[3].notes.filter((note) => note.newlyReferenced);
  assert.match(newReference.text, /烤红薯/);
  assert.equal(requests[3].notes.length, 2);
  assert.equal(requests[3].history.at(-1).content, third.text);
  report.push({ scene: '引用历史随记', user: newReference.text, ...reference });
  await shot(page, '03-live-reference.png');
  console.log('LIVE PASS | A newly requested historical note reached the model alongside genuine history');

  await page.locator('[data-action="generate"]').click();
  const draft = await page.locator('#draft-text').inputValue();
  for (const text of [firstNote, historyNote, secondTurn, thirdTurn]) assert.ok(draft.includes(text));
  await page.locator('[data-action="return-chat"]').click();
  assert.equal(await page.locator(`${modelSelector}[data-companion-state="complete"]`).count(), 4);
  for (const text of [secondTurn, thirdTurn]) assert.ok((await page.locator('#chat').innerText()).includes(text));
  console.log('LIVE PASS | Existing journal draft preserves user additions and the prior transcript remains available');

  const noNotes = await page.context().newPage();
  try {
    await enter(noNotes, url);
    await noNotes.locator('[data-action="skip-selection"]').click();
    const emptyOpening = await readReply(noNotes, 0);
    report.push({ scene: '不选随记开场', ...emptyOpening });
    await writeMessage(noNotes, '读完书之后，我还有点舍不得合上。');
    const emptyTurn = await readReply(noNotes, 1);
    report.push({ scene: '不选随记继续聊', user: '读完书之后，我还有点舍不得合上。', ...emptyTurn });
    assert.deepEqual(requests[4].notes, []);
    assert.deepEqual(requests[5].notes, []);
    await shot(noNotes, '04-live-no-notes.png');
    console.log('LIVE PASS | A fresh conversation opens and continues without selecting notes');
  } finally {
    await noNotes.close();
  }
}

async function verifyFailures(page, testServer) {
  await enter(page, testServer.url);
  await page.locator('[data-action="skip-selection"]').click();
  await page.locator('[data-companion-state="streaming"]').waitFor();
  assert.equal(await page.locator('[data-action="stop-companion"]').isVisible(), true);
  assert.equal(await page.locator('[data-action="send"]').isDisabled(), true);
  const opening = await readReply(page, 0);
  assert.equal(opening.text, '测试首段。测试末段。');
  assert.doesNotMatch(await page.locator('#chat').innerText(), /HIDDEN_TEST_REASONING/);
  console.log('ISOLATED PASS | Browser rendered a first fragment before completion and hid internal reasoning');

  await page.route('**/api/companion/chat', (route) => route.abort('failed'), { times: 1 });
  await writeMessage(page, '测试浏览器网络中断');
  await page.locator('[data-companion-state="error"]').waitFor();
  assert.equal(await page.locator('#chat').getByText('测试浏览器网络中断', { exact: true }).count(), 1);
  await page.locator('[data-action="retry-companion"]').click();
  await readReply(page, 1);
  assert.equal(await page.locator('#chat').getByText('测试浏览器网络中断', { exact: true }).count(), 1);
  console.log('ISOLATED PASS | Network failure retained the user turn; retry filled the same reply without duplicate send');

  await writeMessage(page, '测试超时');
  await page.locator('#message').fill('等待时正在写的补充');
  await page.locator('#message').press('Enter');
  const timeout = page.locator('[data-companion-state="error"]');
  await timeout.waitFor();
  assert.match(await timeout.innerText(), /书友回复超时/);
  assert.equal(await page.locator('#message').inputValue(), '等待时正在写的补充');
  assert.equal(await page.locator('#chat').getByText('等待时正在写的补充', { exact: true }).count(), 0);
  await page.locator('[data-action="retry-companion"]').click();
  await readReply(page, 2);
  console.log('ISOLATED PASS | Server model timeout was visible and retry succeeded');

  await writeMessage(page, '测试停止');
  await page.locator('[data-companion-state="streaming"]').waitFor();
  await page.locator('[data-action="stop-companion"]').click();
  const stopped = page.locator('[data-companion-state="stopped"]');
  await stopped.waitFor();
  assert.match(await stopped.innerText(), /测试首段/);
  assert.doesNotMatch(await stopped.innerText(), /测试末段/);
  const end = Date.now() + 3000;
  while (!testServer.observedStop() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(testServer.observedStop(), true);
  assert.equal(await page.locator('[data-action="send"]').isEnabled(), true);
  assert.equal(await page.locator(modelSelector).count(), 4);
  console.log('ISOLATED PASS | Stop kept the partial reply, canceled the upstream signal and restored the composer');
}

async function verifyReferencesAndDraft(page, testServer) {
  const callsBefore = testServer.calls.length;
  await enter(page, testServer.url);
  await page.locator('[data-material="lite-note-01"]').check();
  await page.locator('#material-confirm').click();
  assert.equal(await page.locator('[data-action="generate"]').isDisabled(), true);
  const opening = await readReply(page, 0);
  assert.ok(testServer.calls[callsBefore].at(-1).content.includes(firstNote));
  await writeMessage(page, secondTurn);
  const second = await readReply(page, 1);
  await page.locator('#ref-search').fill('烤红薯');
  await page.locator('[data-material="lite-note-10"]').check();
  await page.locator('#material-confirm').click();
  await readReply(page, 2);
  const messages = testServer.calls[callsBefore + 2];
  assert.match(messages.at(-1).content, /烤红薯/);
  assert.match(messages.at(-1).content, /本轮新增引用/);
  assert.ok(!messages.at(-1).content.includes('对待家人的方式'));
  assert.deepEqual(messages.slice(1, -1), [
    { role: 'assistant', content: opening.text }, { role: 'user', content: secondTurn }, { role: 'assistant', content: second.text },
  ]);

  await page.locator('#chat [data-detail="note:lite-note-01"]').click();
  await page.locator('[data-action="from-note"]').click();
  assert.match(await page.locator('#overlay').innerText(), /离开本次整理/);
  await page.getByRole('button', { name: '继续整理' }).click();
  await page.locator('#overlay [data-action="detail-back"]').click();
  assert.equal(await page.locator(`${modelSelector}[data-companion-state="complete"]`).count(), 3);

  await page.locator('[data-action="generate"]').click();
  const draft = await page.locator('#draft-text').inputValue();
  for (const text of [firstNote, historyNote, secondTurn]) assert.ok(draft.includes(text));
  assert.ok(!draft.includes(opening.text));
  await page.locator('[data-action="return-chat"]').click();
  assert.equal(await page.locator(`${modelSelector}[data-companion-state="complete"]`).count(), 3);
  assert.equal(await page.locator('#chat').getByText(secondTurn, { exact: true }).count(), 1);
  console.log('ISOLATED PASS | Explicit history reference, safe prompt history, duplicate-generation guard and reversible journal draft');
}

async function verify() {
  const testServer = live ? null : await createTestServer();
  let liveServer;
  let url = testServer?.url || process.env.SAMEPAGE_TEST_URL;
  if (live && !url) {
    const { createDesktopServer } = await import('../scripts/serve-desktop.mjs');
    liveServer = createDesktopServer().listen(0, '127.0.0.1');
    await once(liveServer, 'listening');
    url = `http://127.0.0.1:${liveServer.address().port}/`;
  }
  const report = [];
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.SAMEPAGE_CHROME_PATH, headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1020 }, timezoneId: 'Asia/Shanghai' });
    const page = await context.newPage();
    page.setDefaultTimeout(7500);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    if (live) await verifyLive(page, url, report);
    else {
      await verifyFailures(page, testServer);
      const reference = await context.newPage();
      reference.on('pageerror', (error) => errors.push(error.message));
      await verifyReferencesAndDraft(reference, testServer);
    }
    assert.deepEqual(errors, []);
  } finally {
    if (live && screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await writeFile(join(screenshotDir, 'live-transcript.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    }
    await browser?.close();
    if (liveServer) await new Promise((resolve) => liveServer.close(resolve));
    if (testServer) await new Promise((resolve) => testServer.server.close(resolve));
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
