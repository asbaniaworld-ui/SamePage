const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdir, readFile } = require('node:fs/promises');
const { join, resolve } = require('node:path');

const { chromium } = require(process.env.SAMEPAGE_PLAYWRIGHT_PATH || 'playwright');
const root = resolve(__dirname, '..');
const appUrl = process.env.SAMEPAGE_TEST_URL || 'http://127.0.0.1:4173/';
const integrationUrl = new URL('/dev/zhihu-reading', appUrl).href;
const screenshotDir = process.env.SAMEPAGE_SCREENSHOTS_DIR;
const originalHashes = {
  'SamePage_Desktop_Prototype_V042.html': 'db558c92a90acb199a3d614d729438e616e88538f26d1c59283b3e5707fa863d',
  'SamePage_Mobile_App_Prototype_V041.html': '58bfd81c93dfcd30d417a2542e2e209dbd1b780a0f4ea0249c8069a3c612f336',
};

async function screenshot(page, name, options = {}) {
  if (!screenshotDir) return;
  await mkdir(screenshotDir, { recursive: true });
  await page.screenshot({ path: join(screenshotDir, name), animations: 'disabled', ...options });
}

async function getReadings(page, contentId) {
  return page.evaluate((id) => {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith('samepage-zhihu-reading-v1:'))
      .map((key) => JSON.parse(localStorage.getItem(key)))
      .filter((article) => article.contentId === id);
  }, contentId);
}

async function assertOriginalFiles() {
  for (const [filename, expected] of Object.entries(originalHashes)) {
    const bytes = await readFile(join(root, filename));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, filename);
  }
  console.log('T12 PASS | Original desktop and mobile SHA-256 match the baseline');
}

async function verify() {
  const fixture = JSON.parse(await readFile(join(root, 'data/demo/zhihu_content.json'), 'utf8'));
  const content = fixture.content;
  const browser = await chromium.launch({ executablePath: process.env.SAMEPAGE_CHROME_PATH, headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, timezoneId: 'Asia/Shanghai', acceptDownloads: true });
    const externalRequests = [];
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.protocol === 'file:' || url.origin === new URL(appUrl).origin) return route.continue();
      externalRequests.push(route.request().url());
      return route.fulfill({ status: 200, contentType: 'text/plain', body: 'External navigation captured locally.' });
    });
    await context.route('**/api/companion/chat', (route) => route.fulfill({
      contentType: 'application/x-ndjson',
      body: '{"type":"delta","text":"回归用书友回复。"}\n{"type":"done"}\n',
    }));

    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    const formalRequests = [];
    page.on('request', (request) => formalRequests.push(new URL(request.url()).pathname));
    await page.goto(appUrl);
    assert.deepEqual((await page.locator('.sidebar .nav').allTextContents()).map((label) => label.trim()), ['浏览库', '日记库']);
    assert.equal(await page.locator('a[href*="/dev/zhihu-reading"], #zhihu-catalog').count(), 0);
    assert.ok(!formalRequests.includes('/data/demo/zhihu_content.json'));
    assert.deepEqual(await getReadings(page, content.ContentID), []);
    console.log('P21-01 PASS | Formal navigation matches V042 and never loads the development fixture');

    const journalTab = await context.newPage();
    journalTab.on('pageerror', (error) => pageErrors.push(error.message));
    await journalTab.goto(appUrl);

    const integration = await context.newPage();
    integration.on('pageerror', (error) => pageErrors.push(error.message));
    const responsePromise = integration.waitForResponse((response) => new URL(response.url()).pathname === '/data/demo/zhihu_content.json');
    await integration.goto(integrationUrl);
    const response = await responsePromise;
    assert.equal(response.status(), 200);
    assert.deepEqual(await response.json(), fixture);
    console.log('T01 PASS | Browser fetched and parsed the exact workspace JSON over HTTP');

    const catalog = integration.locator('#zhihu-catalog');
    await catalog.getByRole('heading', { name: content.Title, exact: true }).waitFor();
    assert.match(await catalog.innerText(), new RegExp(content.AuthorName));
    assert.match(await catalog.innerText(), /真实知乎来源/);
    assert.match(await integration.locator('main').innerText(), /联调模拟/);
    assert.ok(content.ContentText.startsWith(await catalog.locator('.zhihu-preview').textContent()));
    assert.equal((await getReadings(page, content.ContentID)).length, 0);
    console.log('T03 PASS | Isolated fixture page showed the authentic source and performed no write before action');
    await screenshot(integration, '01-integration-entry.png');

    const simulation = integration.getByRole('button', { name: '模拟写入阅读记录' });
    const beforeOpen = await integration.evaluate(() => Date.now());
    await simulation.click();
    await integration.getByRole('status').getByText('已写入联调模拟记录。', { exact: true }).waitFor();
    const afterOpen = await integration.evaluate(() => Date.now());
    const [firstReading, ...duplicates] = await getReadings(page, content.ContentID);
    assert.ok(firstReading);
    assert.equal(duplicates.length, 0);
    assert.equal(firstReading.captureMode, 'integration-test');
    assert.equal(typeof firstReading.contentId, 'string');
    assert.equal(firstReading.contentId, '2544946903432148751');

    const history = page.getByRole('button', { name: '浏览库', exact: true });
    await history.click();
    const record = page.locator('#records').getByRole('button').filter({ hasText: content.Title });
    assert.equal(await record.count(), 1);
    assert.match(await record.innerText(), /5 条关联随记/);
    assert.match(await record.innerText(), /联调模拟/);
    assert.match(await record.innerText(), new RegExp(firstReading.time));
    console.log('T04 PASS | Formal history displays the injected record with a simulation label');
    await screenshot(page, '03-browse-history.png');

    const search = page.getByRole('textbox', { name: '搜索浏览记录' });
    await search.fill('恶心');
    assert.equal(await page.locator('#records .item').count(), 1);
    await record.click();
    const reader = page.locator('#zhihu-reader');
    await reader.waitFor();
    assert.equal(await reader.getAttribute('data-content-id'), firstReading.contentId);
    assert.equal(await reader.getAttribute('data-article-id'), firstReading.id);
    assert.ok(!firstReading.id.includes(':'));
    assert.deepEqual(
      [firstReading.title, firstReading.author, firstReading.type, firstReading.text, firstReading.sourceUrl, firstReading.contentScope, firstReading.platform],
      [content.Title, content.AuthorName, content.ContentType, content.ContentText, content.Url, 'summary', 'zhihu'],
    );
    console.log('T02 PASS | Exact 19-digit ContentID stays a string in storage and reader context');

    const opened = Date.parse(firstReading.openedAt);
    assert.ok(opened >= beforeOpen && opened <= afterOpen, 'Recent opening must use the actual click time');
    assert.equal(firstReading.fetchedAt, fixture.retrieval.fetchedAt);
    assert.notEqual(opened, Date.parse(firstReading.fetchedAt));
    console.log('T05 PASS | Simulated openedAt fell between action timestamps, independent of fetchedAt');

    assert.equal(await reader.getByRole('heading', { name: content.Title, exact: true }).count(), 1);
    assert.match(await reader.innerText(), new RegExp(content.AuthorName));
    assert.match(await reader.innerText(), /知乎内容摘要/);
    assert.match(await reader.innerText(), /联调模拟/);
    assert.equal(await reader.locator('#zhihu-summary').textContent(), content.ContentText);
    assert.doesNotMatch(await reader.innerText(), /完整演示文章|这些随记整理/);
    const associated = reader.locator('[data-detail^="note:"]');
    assert.equal(await associated.count(), 5);
    assert.ok((await associated.allTextContents()).every((label) => label.includes('模拟演示')));
    console.log('T09 PASS | Full summary matches the API field exactly, with simulated annotations clearly separated');
    await screenshot(page, '02-zhihu-reader.png', { fullPage: true });

    const source = page.getByRole('link', { name: '查看知乎原文' });
    assert.equal(await source.getAttribute('href'), content.Url);
    const popupPromise = page.waitForEvent('popup');
    await source.click();
    const popup = await popupPromise;
    await popup.waitForLoadState();
    assert.equal(popup.url(), content.Url);
    assert.deepEqual(externalRequests, [content.Url]);
    await popup.close();
    console.log('T08 PASS | Clicking the link opened a tab at the exact source URL; response isolated');

    await page.getByRole('button', { name: '返回浏览库' }).click();
    assert.equal(await search.inputValue(), '恶心');
    assert.equal(await page.locator('#records .item').count(), 1);
    assert.equal(await record.evaluate((element) => document.activeElement === element), true);
    await search.fill('');
    await page.evaluate(() => window.scrollTo(0, 110));
    await page.waitForFunction(() => window.scrollY > 0);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await record.click();
    await reader.getByRole('heading', { name: content.Title, exact: true }).waitFor();
    assert.equal(await reader.locator('#zhihu-summary').textContent(), content.ContentText);
    await page.getByRole('button', { name: '返回浏览库' }).click();
    await page.waitForFunction((scroll) => Math.abs(window.scrollY - scroll) <= 1, scrollBefore);
    assert.deepEqual(await getReadings(page, content.ContentID), [firstReading]);
    console.log('T07 / P21-02 PASS | History restores the search, focused item and scroll; reviewing writes no new reading event');

    await simulation.click();
    const readAgain = await getReadings(page, content.ContentID);
    assert.equal(readAgain.length, 1);
    assert.ok(Date.parse(readAgain[0].openedAt) > opened);
    assert.equal(readAgain[0].id, firstReading.id);
    assert.equal(readAgain[0].captureMode, 'integration-test');
    console.log('T06 PASS | Simulating a second reading updates the same integration record');
    assert.equal(await record.count(), 1);

    await page.reload();
    await history.click();
    assert.equal(await record.count(), 1);
    assert.deepEqual(await getReadings(page, content.ContentID), readAgain);
    console.log('T10 PASS | The exact browsing record survived a full reload');

    await journalTab.getByRole('button', { name: '浏览库', exact: true }).click();
    const sample = journalTab.locator('#records [data-detail="article:a2"]');
    await sample.click();
    assert.match(await journalTab.locator('#overlay').innerText(), /完整演示文章/);
    await journalTab.locator('[data-action="from-article"]').click();
    assert.equal(await journalTab.locator('.sidebar').isVisible(), true);
    assert.equal(await journalTab.locator('.materials').isVisible(), true);
    assert.equal(await journalTab.locator('#chat').isVisible(), true);
    await journalTab.locator('#ref-search').fill('喜欢的句子');
    assert.match(await journalTab.locator('#material-list').innerText(), /读到喜欢的句子/);
    await journalTab.locator('#ref-search').fill('');
    await journalTab.locator('#material-confirm').click();
    await journalTab.locator('#message').fill('验收：我也想要安稳。');
    await journalTab.locator('[data-action="send"]').click();
    await journalTab.locator('[data-action="generate"]').click();
    assert.equal(await journalTab.locator('.journal-directory').isVisible(), true);
    const edited = '验收：我仍然想要安稳。';
    await journalTab.locator('#draft-title').fill('Phase 02 验收日记');
    await journalTab.locator('#draft-text').fill(edited);
    await journalTab.locator('[data-action="save"]').click();
    assert.deepEqual(await getReadings(page, content.ContentID), readAgain);
    assert.equal(await journalTab.locator('#share-canvas').isVisible(), true);
    await journalTab.waitForFunction(() => Object.values(ticketArt).every((image) => image.naturalWidth > 0));
    const cardDownload = journalTab.waitForEvent('download');
    await journalTab.locator('[data-action="download-share"]').click();
    assert.match((await cardDownload).suggestedFilename(), /^samepage-.*\.png$/);
    await journalTab.reload();
    assert.equal(await journalTab.locator('#cal-region').isVisible(), true);
    const saved = await journalTab.evaluate(() => JSON.parse(localStorage.getItem('samepage-prototype-v1')).journals);
    assert.equal(saved.find((item) => item.title === 'Phase 02 验收日记').text, edited);
    await journalTab.locator('#records').getByText('Phase 02 验收日记', { exact: true }).click();
    await journalTab.locator('#overlay [data-detail="note:n2"]').click();
    await journalTab.locator('#overlay [data-detail="article:a2"]').click();
    assert.match(await journalTab.locator('#overlay').innerText(), /完整演示文章/);
    console.log('T11 PASS | Library, calendar, three columns, history search, editor, save, source chain and PNG download; old tab did not overwrite newer browsing history');

    await page.evaluate((articleId) => {
      const key = 'samepage-prototype-v1';
      const state = JSON.parse(localStorage.getItem(key));
      const date = state.articles[0].date;
      state.notes.push({ id: 'phase02-linked-note-test', article: articleId, date, time: '09:00', text: '联调验收随记' });
      state.journals.push({ id: 'phase21-linked-journal-test', title: '联调验收日记', text: '临时测试来源回溯', date, time: '09:01', sources: ['phase02-linked-note-test'] });
      localStorage.setItem(key, JSON.stringify(state));
    }, firstReading.id);
    await page.reload();
    await history.click();
    await record.click();
    await reader.getByText('联调验收随记', { exact: true }).click();
    assert.match(await page.locator(`#overlay [data-detail="article:${firstReading.id}"]`).innerText(), /查看知乎摘要/);
    await page.locator(`#overlay [data-detail="article:${firstReading.id}"]`).click();
    await page.getByRole('button', { name: '返回浏览库' }).click();
    assert.equal(await record.count(), 1);
    console.log('EXTRA PASS | A temporary note linked by articles.id returned to the real reader and back to history');

    await page.getByRole('button', { name: '日记库', exact: true }).click();
    await page.locator('#records').getByText('联调验收日记', { exact: true }).click();
    await page.locator('#overlay [data-detail="note:phase02-linked-note-test"]').click();
    await page.locator(`#overlay [data-detail="article:${firstReading.id}"]`).click();
    const journalSource = page.getByRole('link', { name: '查看知乎原文' });
    const journalPopupPromise = page.waitForEvent('popup');
    await journalSource.click();
    const journalPopup = await journalPopupPromise;
    await journalPopup.waitForLoadState();
    assert.equal(journalPopup.url(), content.Url);
    await journalPopup.close();
    await page.getByRole('button', { name: '返回上一页' }).click();
    assert.match(await page.locator('#overlay').innerText(), /联调验收随记/);
    await page.locator('#overlay [data-action="detail-back"]').click();
    assert.match(await page.locator('#overlay').innerText(), /联调验收日记/);
    await page.locator('#overlay [data-action="detail-back"]').click();
    console.log('P21-03 PASS | Saved journal → linked note → genuine source detail → exact Zhihu URL; back restores the note and journal');

    const legacyReading = await page.evaluate((articleId) => {
      const key = `samepage-zhihu-reading-v1:${articleId}`;
      const reading = JSON.parse(localStorage.getItem(key));
      delete reading.captureMode;
      localStorage.setItem(key, JSON.stringify(reading));
      return reading;
    }, firstReading.id);
    await simulation.click();
    await integration.getByRole('status').getByText('已保留同一内容的原有浏览记录。', { exact: true }).waitFor();
    assert.deepEqual(await getReadings(page, content.ContentID), [legacyReading]);
    await page.reload();
    await page.locator('#records').getByText('联调验收日记', { exact: true }).waitFor();
    await history.click();
    assert.doesNotMatch(await record.innerText(), /联调模拟/);
    console.log('P21-04 PASS | Simulation preserves existing user data; legacy reading and linked journal survive reload');

    await record.click();
    page.once('dialog', (dialog) => dialog.accept());
    await reader.getByRole('button', { name: '删除浏览记录' }).click();
    assert.equal(await record.count(), 0);
    assert.equal((await getReadings(page, content.ContentID)).length, 0);
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('samepage-prototype-v1')).notes.some((note) => note.id === 'phase02-linked-note-test')));
    await simulation.click();
    await integration.getByRole('status').getByText('已写入联调模拟记录。', { exact: true }).waitFor();
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#reset').click();
    assert.equal((await getReadings(page, content.ContentID)).length, 0);
    assert.equal(await page.locator('#cal-region').isVisible(), true);
    console.log('EXTRA PASS | Delete preserved linked notes and reset cleared the real browsing record');

    assert.deepEqual(pageErrors, []);
    assert.deepEqual(externalRequests, [content.Url, content.Url]);
    assert.ok(!formalRequests.includes('/data/demo/zhihu_content.json'));
    await assertOriginalFiles();
  } finally {
    await browser.close();
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
