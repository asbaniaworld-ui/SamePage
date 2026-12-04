const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readFile } = require('node:fs/promises');
const { chromium } = require(process.env.SAMEPAGE_PLAYWRIGHT_PATH || 'playwright');

async function main() {
  const { createDesktopServer } = await import('../scripts/serve-desktop.mjs');
  const chat = (_req, res) => res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
    .end('{"type":"delta","text":"想多说说那片海吗？"}\n{"type":"done"}\n');
  const journal = (_req, res) => res.writeHead(200, { 'Content-Type': 'application/json' })
    .end(JSON.stringify({ title: '海边的帆船', body: '我想起海洋和远处的帆船，心里生出一点自由。' }));
  const server = createDesktopServer({ chat, journal }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.SAMEPAGE_CHROME_PATH, headless: true });
    const context = await browser.newContext({ acceptDownloads: true });
    const external = [];
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === base) return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.locator('#records [data-detail="note:lite-note-01"]').click();
    const directComment = page.locator('#overlay .detail-text');
    await directComment.waitFor();
    assert.equal(await page.getByRole('heading', { name: '我的评论' }).count(), 0);
    assert.equal(await page.locator('#overlay .msg').count(), 0);
    const sourceCard = page.locator('#overlay .article-source');
    const highlighted = page.locator('#zhihu-excerpt-target');
    assert.match(await sourceCard.innerText(), /摘要摘句 · 也许没有绝对的正确，只是一种个人选择。/);
    assert.equal(await page.getByText('阅读句子 · 模拟示例', { exact: true }).count(), 0);
    await sourceCard.click();
    await highlighted.waitFor();
    assert.equal(await highlighted.innerText(), '也许没有绝对的正确，只是一种个人选择。');
    await page.locator('#zhihu-reader-back').click();
    await directComment.waitFor();
    await page.getByRole('button', { name: '关闭随记' }).click();
    await page.locator('#records [data-detail="note:lite-note-02"]').click();
    await page.getByRole('heading', { name: '即聊即记 · 完整对话' }).waitFor();
    assert.equal(await page.locator('#overlay .msg').count(), 4);
    await page.getByRole('button', { name: '关闭随记' }).click();
    await page.locator('#hero-start').click();
    await page.locator('[data-material="lite-note-02"]').check();
    const openingRequest = page.waitForRequest(request => request.url().endsWith('/api/companion/chat'));
    await page.locator('#material-confirm').click();
    assert.deepEqual((await openingRequest).postDataJSON().conversations[0].messages.map(message => message.role), ['user','assistant','user','assistant']);
    await page.locator('[data-companion-state="complete"]').waitFor();
    const journalRequest = page.waitForRequest(request => request.url().endsWith('/api/journal/generate'));
    await page.locator('[data-action="generate"]').click();
    assert.equal((await journalRequest).postDataJSON().conversations[0].sessionId, 'demo-instant-note-02');
    await page.locator('#draft-text').waitFor();
    await page.locator('[data-action="save"]').click();
    const card = page.locator('#share-canvas[data-art-id]');
    await card.waitFor();
    const ocean = await card.getAttribute('data-art-id');
    assert.equal(await page.locator('.ticket-controls button').count(), 3);
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: '保存图片' }).click(),
    ]);
    const png = await readFile(await download.path());
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 1080);
    assert.equal(png.readUInt32BE(20), 1940);
    assert.ok(png.length > 100000);
    if (process.env.SAMEPAGE_BOOKMARK_SAMPLE) await download.saveAs(process.env.SAMEPAGE_BOOKMARK_SAMPLE);
    await page.getByRole('button', { name: '关闭纪念卡' }).click();
    await page.getByRole('heading', { name: '海边的帆船' }).waitFor();
    await page.locator('#overlay [data-detail^="note:"]').first().click();
    await page.getByRole('heading', { name: '阅读来源' }).waitFor();
    await sourceCard.click();
    await highlighted.waitFor();
    assert.match(await highlighted.innerText(), /^将世俗意义的成就/);
    await page.locator('#zhihu-reader-back').click();
    await page.getByRole('heading', { name: '即聊即记 · 完整对话' }).waitFor();
    await page.getByRole('button', { name: '关闭随记' }).click();
    await page.getByRole('heading', { name: '海边的帆船' }).waitFor();
    await page.reload();
    await page.getByRole('button', { name: /阅读日记.*那些平常的小事/ }).click();
    await page.getByRole('button', { name: '阅读纪念卡' }).click();
    await card.waitFor();
    const memory = await card.getAttribute('data-art-id');
    assert.notEqual(ocean, memory);
    const items = await (await fetch(base + '/api/bookmark/images')).json();
    assert.ok(items.includes(ocean));
    assert.ok(items.includes(memory));
    await page.evaluate(() => {
      const key = 'samepage-prototype-v1';
      const state = JSON.parse(localStorage.getItem(key));
      state.notes.find(note => note.id === 'lite-note-01').readingDetail = {
        kind: 'comment', anchor: { contentId: '2544946903432148751', scope: 'summary', paragraphId: 'p-3', offset: 1, text: '也许没有绝对的正确，只是一种个人选择。' },
      };
      localStorage.setItem(key, JSON.stringify(state));
    });
    await page.reload();
    await page.locator('#records [data-detail="note:lite-note-01"]').click();
    await sourceCard.click();
    await page.getByText('当前来源无法定位到该句').waitFor();
    assert.equal(await highlighted.count(), 0);
    await page.locator('#zhihu-reader-back').click();
    await page.getByRole('button', { name: '关闭随记' }).click();
    await page.locator('#records [data-detail="note:lite-note-03"]').click();
    assert.doesNotMatch(await sourceCard.innerText(), /摘句/);
    await sourceCard.click();
    await page.locator('#zhihu-summary').waitFor();
    assert.equal(await highlighted.count(), 0);
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    console.log(`PASS: local-only browser flow, ${ocean} / ${memory}, source return, 1080×1940 PNG (${png.length} bytes)`);
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
