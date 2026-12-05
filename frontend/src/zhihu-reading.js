// The storage and mapping functions also run on the standalone integration page.
let zhihuReading = null;
let loadedZhihuDemoArticle = null;
const ZHIHU_READING_KEY = 'samepage-zhihu-reading-v1:';

function mapZhihuArticle(record) {
  const { content, retrieval, contentTextKind, source } = record;
  if (source !== 'zhihu' || contentTextKind !== 'summary' || !content || !retrieval ||
      ![content.ContentID, content.Title, content.ContentText, content.Url].every(
        (value) => typeof value === 'string' && value.trim(),
      ) || !Number.isFinite(Date.parse(retrieval.fetchedAt))) {
    throw new Error('Invalid Zhihu demo content.');
  }

  const url = new URL(content.Url);
  if (url.protocol !== 'https:' || (url.hostname !== 'zhihu.com' && !url.hostname.endsWith('.zhihu.com'))) {
    throw new Error('Invalid Zhihu source URL.');
  }

  return {
    id: `zhihu-${encodeURIComponent(content.ContentID)}`,
    contentId: content.ContentID,
    title: content.Title,
    author: content.AuthorName,
    type: content.ContentType,
    text: content.ContentText,
    sourceUrl: content.Url,
    fetchedAt: retrieval.fetchedAt,
    contentScope: contentTextKind,
    platform: source,
  };
}

function zhihuTypeLabel(article) {
  return { Answer: '知乎回答', Article: '知乎文章', Question: '知乎问题' }[article.type] || '知乎内容';
}

async function loadZhihuDemoArticle() {
  if (!loadedZhihuDemoArticle) {
    const response = await fetch('/data/demo/zhihu_content.json');
    if (!response.ok) throw new Error(`Demo content returned ${response.status}.`);
    const article = mapZhihuArticle(await response.json());
    if (article.id !== LITE_ZHIHU_SOURCE.id) throw new Error('Unexpected Zhihu demo content ID.');
    loadedZhihuDemoArticle = article;
  }
  return loadedZhihuDemoArticle;
}

function findDesktopArticle(id) {
  return data.articles.find((article) => article.id === id) || readZhihuReading(id) ||
    (id === LITE_ZHIHU_SOURCE.id ? LITE_ZHIHU_SOURCE : null);
}

async function openReferencedZhihuArticle(article, anchor = null) {
  if (article.sourceUrl) {
    openZhihuReader(article, anchor);
    return;
  }

  const previousView = view;
  const previousModal = modal;
  try {
    const original = await loadZhihuDemoArticle();
    if (view === previousView && modal === previousModal) openZhihuReader(original, anchor);
  } catch {
    if (view === previousView && modal === previousModal) toast('知乎来源暂时无法读取，请稍后再试。');
  }
}

function zhihuReadingKeys() {
  const keys = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key?.startsWith(ZHIHU_READING_KEY)) keys.push(key);
  }
  return keys;
}

function readZhihuReading(id) {
  try {
    const record = JSON.parse(localStorage.getItem(ZHIHU_READING_KEY + id));
    return record?.id === id && record.platform === 'zhihu' ? record : null;
  } catch {
    return null;
  }
}

function desktopArticles() {
  let readings = [];
  try {
    readings = zhihuReadingKeys().map((key) => readZhihuReading(key.slice(ZHIHU_READING_KEY.length))).filter(Boolean);
  } catch {
    // The sample library is still available when local storage is blocked.
  }
  return [...readings, ...data.articles];
}

function recordZhihuOpening(article, { captureMode = 'user-reading' } = {}) {
  if (captureMode === 'integration-test') {
    const existing = readZhihuReading(article.id);
    if (existing && existing.captureMode !== captureMode) {
      return { record: existing, saved: false, preserved: true };
    }
  }
  const opened = new Date();
  const twoDigits = (number) => String(number).padStart(2, '0');
  const openedDate = [opened.getFullYear(), twoDigits(opened.getMonth() + 1), twoDigits(opened.getDate())].join('-');
  const openedTime = [opened.getHours(), opened.getMinutes()].map(twoDigits).join(':');
  const record = { ...article, captureMode, openedAt: opened.toISOString(), date: openedDate, time: openedTime };

  try {
    localStorage.setItem(ZHIHU_READING_KEY + record.id, JSON.stringify(record));
    return { record, saved: true };
  } catch {
    return { record, saved: false };
  }
}

async function deleteZhihuReading(article) {
  if (librarySaving || !confirm('删除这条浏览记录？关联随记仍会保留。')) return;
  if (!await persistLibraryChange((state) => ({
    ...state, articles: state.articles.filter((item) => item.id !== article.id),
  }))) {
    toast('服务器未确认删除，可以重试。');
    return;
  }
  try {
    localStorage.removeItem(ZHIHU_READING_KEY + article.id);
  } catch {
    toast('删除失败，请检查浏览器的本地存储设置。');
    return;
  }
  finishGo('history');
  toast('记录已删除');
}

function clearZhihuReadings() {
  try {
    zhihuReadingKeys().forEach((key) => localStorage.removeItem(key));
    return true;
  } catch {
    return false;
  }
}

function openZhihuReader(article, anchor = null) {
  const alreadyReading = view === 'reader' && zhihuReading.record.id === article.id;
  const previous = alreadyReading ? zhihuReading.previous : {
    view,
    modal,
    detailStack,
    focusedDetail: document.activeElement?.dataset.detail,
    scroll: window.scrollY,
    detailScroll: $('overlay').querySelector('.modal-body')?.scrollTop || 0,
    reader: view === 'reader' ? zhihuReading : null,
  };
  zhihuReading = { record: article, previous, anchor };
  closeModal();
  view = 'reader';
  render();
  window.scrollTo(0, 0);
  $('zhihu-reader-title').focus({ preventScroll: true });
  requestAnimationFrame(() => $('zhihu-excerpt-target')?.scrollIntoView({ block: 'center' }));
}

function closeZhihuReader() {
  const { previous } = zhihuReading;
  zhihuReading = previous.reader;
  view = previous.view;
  render();
  window.scrollTo(0, previous.scroll);
  if (previous.modal) {
    detailStack = previous.detailStack;
    showDetail(previous.modal.kind, previous.modal.id, false);
    const body = $('overlay').querySelector('.modal-body');
    if (body) body.scrollTop = previous.detailScroll;
  } else if (previous.focusedDetail) {
    const items = $('app').querySelectorAll('[data-detail]');
    [...items].find((item) => item.dataset.detail === previous.focusedDetail)?.focus({ preventScroll: true });
  }
}

function renderZhihuReader() {
  const { record: article, previous, anchor } = zhihuReading;
  const paragraphs = (article.text || '').split('\n');
  const index = /^p-[1-9]\d*$/.test(anchor?.paragraphId) ? Number(anchor.paragraphId.slice(2)) - 1 : -1;
  const paragraph = paragraphs[index];
  const start = anchor?.offset;
  const end = start + (anchor?.text?.length || 0);
  const located = anchor?.text && anchor.contentId === article.contentId && anchor.scope === article.contentScope &&
    Number.isInteger(start) && start >= 0 && paragraph?.slice(start, end) === anchor.text;
  const summary = located ? paragraphs.map((line, i) => i === index
    ? `${esc(line.slice(0, start))}<mark id="zhihu-excerpt-target">${esc(anchor.text)}</mark>${esc(line.slice(end))}`
    : esc(line)).join('\n') : esc(article.text);
  const notes = data.notes.filter((note) => note.article === article.id);
  const backLabel = !previous.modal && previous.view === 'history' ? '返回浏览库' : '返回上一页';

  $('app').innerHTML = `<section class="content zhihu-reader-content">
    <div class="zhihu-reader-toolbar">
      <button class="detail-back" id="zhihu-reader-back" type="button">${icon('back')} ${backLabel}</button>
      <a class="primary zhihu-source-link" href="${esc(article.sourceUrl)}" target="_blank" rel="noopener noreferrer">查看知乎原文 ${icon('right')}</a>
    </div>
    <article id="zhihu-reader" class="zhihu-card" data-article-id="${esc(article.id)}" data-content-id="${esc(article.contentId)}" aria-labelledby="zhihu-reader-title">
      <p class="zhihu-meta"><span class="pill">知乎内容摘要</span>${article.author ? `<span>${esc(article.author)}</span>` : ''}${article.captureMode === 'integration-test' ? '<span class="pill">联调模拟</span>' : ''}</p>
      <h1 id="zhihu-reader-title" class="detail-title" tabindex="-1">${esc(article.title)}</h1>
      ${anchor && !located ? '<p class="muted" role="status">当前来源无法定位到该句</p>' : ''}
      <div id="zhihu-summary" class="detail-text">${summary}</div>
      ${browseNotesMarkup(notes)}
      ${readZhihuReading(article.id) ? '<button class="plain danger zhihu-delete" id="zhihu-delete-reading" type="button">删除浏览记录</button>' : ''}
    </article>
  </section>`;

  $('zhihu-reader-back').onclick = closeZhihuReader;
  const deleteButton = $('zhihu-delete-reading');
  if (deleteButton) deleteButton.onclick = () => deleteZhihuReading(article);
}

function fullChatTranscript(messages, mode) {
  const rows = (messages || []).filter((message) => message && (message.role === 'user' || message.role === 'assistant') && message.content);
  if (!rows.length) return '<p class="muted">这次聊天还没有内容。</p>';
  if (mode === 'bubbles') {
    return `<div class="chat-transcript chat-bubbles">${rows.map((message) => {
      const mine = message.role !== 'assistant';
      return `<div class="chat-bubble ${mine ? 'user' : 'assistant'}"><span class="who">${mine ? '我' : '阅读书友'}</span><p>${esc(message.content)}</p></div>`;
    }).join('')}</div>`;
  }
  return `<div class="chat-transcript">${rows.map((message) => `<article class="chat-transcript-line ${message.role === 'assistant' ? 'assistant' : 'user'}"><b>${message.role === 'assistant' ? '书友' : '我'}</b><p>${esc(message.content)}</p></article>`).join('')}</div>`;
}

function collapsedChatList(messages, label) {
  const rows = (messages || []).filter((message) => message && (message.role === 'user' || message.role === 'assistant') && message.content);
  const name = label || '聊天记录';
  const cards = rows.map((message) => {
    const who = message.role === 'assistant' ? '书友' : '我';
    const text = String(message.content);
    const preview = text.replace(/\s+/g, ' ').slice(0, 42);
    return `<article class="browse-chat-card"><button type="button" data-browse-chat="line"><b>${who}</b><span>${esc(preview)}</span></button><p hidden>${esc(text)}</p></article>`;
  }).join('');
  return `<div class="browse-chat"><button type="button" data-browse-chat="fold" data-fold-label="${esc(name)}" aria-expanded="false">${esc(name)} · ${rows.length} 条 · 展开</button><div class="browse-chat-list" hidden>${cards || '<p class="muted">这次阅读还没有聊天。</p>'}</div></div>`;
}

function browseNotesMarkup(notes) {
  const highlights = (notes || []).filter((note) => note.record_mode === 'highlight');
  const markHTML = highlights.length
    ? highlights.map((note) => (typeof excerptAnchor === 'function' ? excerptAnchor(note) : `<button class="mark-excerpt" type="button" data-action="open-excerpt-chat" data-note-id="${esc(note.id)}"><span class="meta">摘录</span><p>${esc(note.original_text || note.text || '')}</p></button>`)).join('')
    : '<p class="muted">还没有基于原文的摘录。在文章里选中文字，点「标记」。</p>';
  return `<div class="detail-section"><h3>原文标记 · ${highlights.length}</h3>${markHTML}</div>`;
}

document.addEventListener('click', (event) => {
  const line = event.target.closest('[data-browse-chat="line"]');
  const fold = event.target.closest('[data-browse-chat="fold"]');
  if (!line && !fold) return;
  event.preventDefault();
  event.stopPropagation();
  if (fold) {
    const list = fold.parentElement.querySelector('.browse-chat-list');
    if (!list) return;
    const open = list.hidden;
    list.hidden = !open;
    fold.setAttribute('aria-expanded', String(open));
    const count = list.querySelectorAll('.browse-chat-card').length;
    const name = fold.dataset.foldLabel || '聊天记录';
    fold.textContent = open ? `${name} · ${count} 条 · 收起` : `${name} · ${count} 条 · 展开`;
    return;
  }
  const copy = line.parentElement.querySelector('p');
  if (copy) copy.hidden = !copy.hidden;
}, true);
