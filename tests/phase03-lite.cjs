const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { chromium } = require(process.env.SAMEPAGE_PLAYWRIGHT_PATH || 'playwright');

const url = process.env.SAMEPAGE_TEST_URL || 'http://127.0.0.1:4173/';
const key = 'samepage-prototype-v1';
const originalNote = { id: 'verified-existing-note', article: null, date: '2026-12-01', time: '08:15', text: '原有用户随记保留验证' };
const originalJournal = { id: 'verified-existing-journal', date: '2026-12-01', time: '09:05', title: '既有手写日记', text: '原有用户日记保留验证', sources: [originalNote.id] };
const legacy = { articles: [], notes: [originalNote], journals: [originalJournal] };
const todayId = 'lite-note-01';
const historicalId = 'lite-note-10';
const manualText = '联调新随记：我还是想先把手头的工作做完。';

const readState = (page) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), key);
const readingKeys = (page) => page.evaluate(() => Object.keys(localStorage).filter((name) => name.startsWith('samepage-zhihu-reading-v1:')));

async function verify() {
  const fixture = JSON.parse(await readFile(join(__dirname, '..', 'data/demo/zhihu_content.json'), 'utf8'));
  const articleId = `zhihu-${fixture.content.ContentID}`;
  const browser = await chromium.launch({ executablePath: process.env.SAMEPAGE_CHROME_PATH, headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, timezoneId: 'Asia/Shanghai' });
    const outgoing = [];
    const errors = [];
    await context.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === new URL(url).origin) return route.continue();
      outgoing.push(route.request().url());
      return route.fulfill({ status: 200, body: 'Verified source navigation in the test browser.' });
    });
    await context.route('**/api/companion/chat', (route) => route.fulfill({
      contentType: 'application/x-ndjson',
      body: '{"type":"delta","text":"回归用书友回复。"}\n{"type":"done"}\n',
    }));

    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(({ key, legacy }) => {
      if (location.pathname === '/' && localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(legacy));
    }, { key, legacy });
    await page.goto(url);
    assert.deepEqual((await page.locator('.sidebar .nav').allTextContents()).map((label) => label.trim()), ['浏览库', '日记库']);
    assert.equal(await page.locator('#demo-note-form').count(), 0);

    const seeded = await readState(page);
    const seedNotes = seeded.notes.filter((note) => note.isDemo);
    const seedJournals = seeded.journals.filter((journal) => journal.isDemo);
    assert.equal(seedNotes.length, 12, 'The desktop must add 12 labeled notes to an existing store');
    assert.equal(seedJournals.length, 3);
    assert.deepEqual(seeded.notes.find((note) => note.id === originalNote.id), originalNote);
    assert.deepEqual(seeded.journals.find((journal) => journal.id === originalJournal.id), originalJournal);
    const dates = await page.evaluate(() => [0, 1, 6].map((offset) => {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
    }));
    const [today, yesterday, oldest] = dates;
    assert.equal(seedNotes.filter((note) => note.date === today && note.article === articleId).length, 5);
    assert.equal(seedNotes.filter((note) => note.article === articleId).length, 5);
    assert.ok(seedNotes.some((note) => note.date === yesterday));
    assert.equal(seedNotes.map((note) => note.date).sort()[0], oldest);
    assert.ok(seedJournals.every((journal) => journal.date < today && journal.date >= oldest));
    assert.match(await page.locator(`#records [data-detail="note:${todayId}"]`).innerText(), /模拟演示/);
    assert.match(await page.locator('#records [data-detail="journal:lite-journal-01"]').innerText(), /模拟演示/);
    assert.deepEqual(await readingKeys(page), []);
    console.log('L01 PASS | 12 simulated notes and 3 journals merge once, with existing user records preserved');

    const integration = await context.newPage();
    integration.on('pageerror', (error) => errors.push(error.message));
    await integration.goto(new URL('/dev/zhihu-reading', url).href);
    await integration.getByLabel('随记内容').fill(manualText);
    await integration.getByLabel('阅读来源').selectOption('zhihu');
    await integration.getByRole('button', { name: '保存模拟随记' }).click();
    await integration.getByText('已保存模拟随记。', { exact: true }).waitFor();
    await page.locator('#records').getByText(manualText, { exact: true }).waitFor();
    const afterEntry = await readState(page);
    const manual = afterEntry.notes.find((note) => note.text === manualText);
    assert.equal(manual.article, articleId);
    assert.equal(manual.date, today);
    assert.equal(manual.isDemo, true);
    assert.deepEqual(await readingKeys(page), []);
    console.log('L02 PASS | The standalone form saved a linked simulated note and the existing desktop tab updated');

    const todayCell = page.locator(`#cal-region [data-caldate="${today}"]`);
    assert.match(await todayCell.getAttribute('aria-label'), /6条记录/);
    await todayCell.click();
    assert.equal(await page.locator('#records [data-detail^="note:"]').count(), 6);
    const librarySearch = page.getByRole('textbox', { name: '搜索随记或日记' });
    await librarySearch.fill('对待家人');
    assert.equal(await page.locator('#records .item').count(), 1);
    await librarySearch.fill('');
    await page.locator(`#cal-region [data-caldate="${yesterday}"]`).click();
    assert.match(await page.locator('#records').innerText(), /一个人走路/);
    assert.equal(await page.locator(`#records [data-detail="note:${todayId}"]`).count(), 0);
    await todayCell.click();
    console.log('L03 PASS | Calendar count, day filtering and keyword search include the new records');

    await page.locator('#hero-start').click();
    assert.equal(await page.locator('.desktop-chat .materials').isVisible(), true);
    const todayMaterial = page.locator(`[data-material="${todayId}"]`);
    assert.equal(await todayMaterial.count(), 1);
    await todayMaterial.check();
    const historySearch = page.locator('#ref-search');
    await historySearch.fill('烤红薯');
    const historicalMaterial = page.locator(`[data-material="${historicalId}"]`);
    await historicalMaterial.check();
    await page.locator('#material-confirm').click();
    assert.match(await page.locator('#chat').innerText(), /选择了 2 条随记/);
    console.log('L04 PASS | The existing three-column material panel selected one current and one historical note');

    await page.locator('#message').fill('这次我想先写两种感受。');
    await page.locator('[data-action="send"]').click();
    await page.locator('[data-action="generate"]').click();
    const draft = page.locator('#draft-text');
    assert.match(await draft.inputValue(), /做选择时的坚定/);
    assert.match(await draft.inputValue(), /烤红薯/);
    const title = '联调验收：选择和烤红薯';
    const text = '今天先把这些想法记下。买红薯时也没想那么多。';
    await page.locator('#draft-title').fill(title);
    await draft.fill(text);
    await page.locator('[data-action="save"]').click();
    await page.locator('#share-canvas').waitFor();
    const saved = (await readState(page)).journals.find((journal) => journal.title === title);
    assert.equal(saved.text, text);
    assert.deepEqual(new Set(saved.sources), new Set([todayId, historicalId]));
    assert.equal(saved.hasDemoSources, true);
    console.log('L05 PASS | Existing draft generation, manual editing and save preserve both sources');

    await page.reload();
    const reloaded = await readState(page);
    assert.deepEqual(reloaded.notes.find((note) => note.id === manual.id), manual);
    assert.deepEqual(reloaded.journals.find((journal) => journal.id === saved.id), saved);
    assert.equal(reloaded.notes.filter((note) => note.isDemo).length, 13);
    assert.equal(reloaded.journals.filter((journal) => journal.isDemo).length, 3);
    await page.locator(`#records [data-detail="journal:${saved.id}"]`).click();
    await page.locator(`#overlay [data-detail="note:${todayId}"]`).click();
    await page.locator(`#overlay [data-detail="article:${articleId}"]`).click();
    const reader = page.locator('#zhihu-reader');
    assert.equal(await reader.locator('#zhihu-summary').textContent(), fixture.content.ContentText);
    assert.equal(await page.getByRole('link', { name: '查看知乎原文' }).getAttribute('href'), fixture.content.Url);
    const popupPromise = page.waitForEvent('popup');
    await page.getByRole('link', { name: '查看知乎原文' }).click();
    const popup = await popupPromise;
    await popup.waitForLoadState();
    assert.equal(popup.url(), fixture.content.Url);
    await popup.close();
    assert.deepEqual(outgoing, [fixture.content.Url]);
    assert.deepEqual(await readingKeys(page), []);
    await page.getByRole('button', { name: '返回上一页' }).click();
    assert.match(await page.locator('#overlay').innerText(), /我羡慕的是他做选择时的坚定/);
    console.log('L06 PASS | Refresh retains the additions without reseeding and links remain intact');
    console.log('L07 PASS | Saved journal → demo note → authentic Zhihu summary and exact original URL without creating browse history');

    await page.locator('#overlay [data-action="detail-back"]').click();
    await page.locator('#overlay [data-action="detail-back"]').click();
    await page.locator(`#records [data-detail="note:${todayId}"]`).click();
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#overlay [data-action="delete"]').click();
    await page.reload();
    const afterDeletion = await readState(page);
    assert.ok(!afterDeletion.notes.some((note) => note.id === todayId));
    assert.deepEqual(afterDeletion.notes.find((note) => note.id === originalNote.id), originalNote);
    assert.deepEqual(afterDeletion.journals.find((journal) => journal.id === originalJournal.id), originalJournal);
    const independentText = '联调独立随记：今天想早点睡。';
    assert.equal(await integration.getByLabel('阅读来源').inputValue(), 'independent');
    await integration.getByLabel('随记内容').fill(independentText);
    await integration.getByRole('button', { name: '保存模拟随记' }).click();
    await integration.getByText('已保存模拟随记。', { exact: true }).waitFor();
    const independent = (await readState(page)).notes.find((note) => note.text === independentText);
    assert.equal(independent.article, null);
    assert.equal(independent.isDemo, true);
    assert.equal(Object.hasOwn(independent, 'sourceUrl'), false);

    await page.locator('#hero-start').click();
    await page.locator(`[data-material="${manual.id}"]`).check();
    await page.locator('#material-confirm').click();
    await page.locator('[data-action="generate"]').click();
    await page.locator('.document-sources summary').click();
    await page.locator(`.document-sources [data-detail="note:${manual.id}"]`).click();
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#overlay [data-action="delete"]').click();
    assert.equal(await page.locator('#draft-text').inputValue(), manualText);
    const removedSourceTitle = '已删除原随记的草稿';
    await page.locator('#draft-title').fill(removedSourceTitle);
    await page.locator('[data-action="save"]').click();
    const savedAfterDeletion = (await readState(page)).journals.find((journal) => journal.title === removedSourceTitle);
    assert.equal(savedAfterDeletion.text, manualText);
    assert.equal(savedAfterDeletion.hasDemoSources, true);
    assert.deepEqual(savedAfterDeletion.sources, []);
    assert.deepEqual(errors, []);
    console.log('EXTRA PASS | Seed deletion survives reload, original user data is unchanged and independent notes carry no fabricated URL');
    console.log('EXTRA PASS | Saved draft retains demo provenance after its associated note is deleted');
  } finally {
    await browser.close();
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
