// 即聊即记 page inside the desktop shell.
function renderCompanion() {
  const app = document.getElementById('app');
  if (!app || document.getElementById('companion-root')) return;
  app.innerHTML = `
    <div id="companion-root" class="companion-page">
      <section class="companion-read" aria-label="阅读区">
        <div class="eyebrow">即聊即记</div>
        <h1 id="companion-title">先打开一篇阅读</h1>
        <p id="companion-meta" class="muted">搜索知乎摘要，或打开标明来源的演示短文。模拟内容会标成演示，不会伪装成实时知乎。</p>
        <div class="companion-actions">
          <button class="primary" type="button" id="companion-search">搜索知乎</button>
          <button class="secondary" type="button" id="companion-demo">打开演示短文</button>
          <button class="plain" type="button" id="companion-settings">交流偏好</button>
        </div>
        <div id="companion-search-box" class="companion-search hidden">
          <form id="companion-search-form"><input id="companion-query" type="search" maxlength="500" placeholder="输入想读的问题或关键词" required><button class="primary" type="submit">搜索</button></form>
          <div id="companion-results"></div>
        </div>
        <article id="companion-body" class="companion-body"></article>
      </section>
      <section class="companion-chat" aria-label="书友">
        <header class="companion-chat-head"><div><h2>书友</h2><p id="companion-status" class="muted">围绕当前阅读交流</p></div><button class="plain" type="button" id="companion-debug-toggle">调试信息</button></header>
        <pre id="companion-debug" class="companion-debug hidden">等待输入</pre>
        <div id="companion-messages" class="companion-messages"></div>
        <form id="companion-form" class="companion-form">
          <textarea id="companion-input" rows="2" placeholder="说说你读到这里的感觉…"></textarea>
          <button class="primary" type="submit">发送</button>
        </form>
      </section>
    </div>
    <dialog id="companion-prefs"><form method="dialog" id="companion-prefs-form">
      <h2>交流偏好</h2>
      <label>语气<select id="pref-tone"><option>自然随意</option><option>温和细腻</option><option>直接简洁</option></select></label>
      <label>回复长度<select id="pref-length"><option>简短</option><option>适中</option><option>详细</option></select></label>
      <label>追问频率<select id="pref-frequency"><option>较少</option><option>适中</option><option>较多</option></select></label>
      <label>阅读兴趣<input id="pref-interests" maxlength="500" placeholder="由你填写，如文学、社会观察"></label>
      <label><input id="pref-memory" type="checkbox"> 允许书友引用已保存的随记</label>
      <p id="pref-model" class="muted"></p>
      <button class="primary" value="default">保存</button>
    </form></dialog>`;
  bindCompanion();
}

const DEMO_STORY = {
  id: 'samepage-original-demo-01',
  content_id: 'samepage-original-demo-01',
  title: '把一盏灯留给晚归的人',
  author: 'SamePage 演示文章',
  type: '演示原创',
  platform: 'demo',
  isDemo: true,
  excerpt: '小区门口有一家很小的便利店，老板总把门边那盏灯开到很晚。灯不亮，也不特别，只把台阶照出浅浅的一块，让夜里回来的人看清脚下。\n\n有天我问他，凌晨以后还有人来吗。他说，有时会有晚班回来的护士，有时是赶末班车的学生，也可能只是附近的人想买一瓶水。“总有人会路过，”他说，“亮着就行。”\n\n后来我经过那条街，发现那盏灯照不到整条路，只照到门前几步。但那几步已经够了：让人知道门在哪里，也让人不必摸黑找钥匙。\n\n我想，陪伴大概也不总是把所有问题都解决。有时候，只是在对方回来的路上，留一小块看得见的地方。'
};

let companionArticle = null;
let companionSession = '';
let companionSelection = '';
let companionParagraph = '';
let companionSending = false;

function companionText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function bindCompanion() {
  document.getElementById('companion-search').onclick = () => document.getElementById('companion-search-box').classList.toggle('hidden');
  document.getElementById('companion-demo').onclick = () => openCompanionArticle(DEMO_STORY);
  document.getElementById('companion-settings').onclick = openCompanionPrefs;
  document.getElementById('companion-debug-toggle').onclick = () => document.getElementById('companion-debug').classList.toggle('hidden');
  document.getElementById('companion-search-form').onsubmit = searchCompanion;
  document.getElementById('companion-form').onsubmit = (event) => { event.preventDefault(); sendCompanion(document.getElementById('companion-input').value); };
  document.getElementById('companion-input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      document.getElementById('companion-form').requestSubmit();
    }
  });
  document.addEventListener('selectionchange', () => {
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    const body = document.getElementById('companion-body');
    if (text && body && body.contains(selection.anchorNode)) {
      companionSelection = text;
      const node = selection.anchorNode.nodeType === 1 ? selection.anchorNode : selection.anchorNode.parentElement;
      const paragraph = node?.closest?.('p');
      companionParagraph = paragraph ? String([...body.querySelectorAll('p')].indexOf(paragraph) + 1) : '';
    }
  });
  const saved = sessionStorage.getItem('samepage-companion-article');
  if (saved) {
    try { openCompanionArticle(JSON.parse(saved), false); } catch { /* A broken cache just leaves the empty state. */ }
  }
  fetch('/api/state').then((response) => response.json()).then((state) => {
    const model = document.getElementById('companion-status');
    if (!model) return;
    model.textContent = state.model?.test_mode ? '当前是测试模型，不是 DeepSeek 真实回复' : (state.model?.configured ? 'DeepSeek 已由服务器配置' : '服务器尚未配置 DeepSeek API Key');
  }).catch(() => {});
}

async function openCompanionArticle(article, record = true) {
  companionArticle = article;
  companionSession = article.session_id || `article-${article.id}-${Date.now().toString(36)}`;
  companionSelection = '';
  companionParagraph = '';
  sessionStorage.setItem('samepage-companion-article', JSON.stringify(article));
  document.getElementById('companion-title').textContent = article.title;
  document.getElementById('companion-meta').textContent = [article.author, article.isDemo ? '演示内容 · 非实时知乎' : '知乎搜索摘要'].filter(Boolean).join(' · ');
  const body = document.getElementById('companion-body');
  body.replaceChildren();
  for (const chunk of String(article.excerpt || '').split(/\n{1,}/).filter(Boolean)) {
    const paragraph = document.createElement('p');
    paragraph.textContent = chunk;
    body.append(paragraph);
  }
  if (article.url) {
    const link = document.createElement('a');
    link.href = article.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '在知乎阅读原文';
    body.append(link);
  }
  if (record) {
    const payload = {
      id: article.id, content_id: article.content_id || article.id, title: article.title, author: article.author || '',
      type: article.type || '', excerpt: article.excerpt || '', url: article.url || '', isDemo: !!article.isDemo,
      platform: article.platform || (article.isDemo ? 'demo' : 'zhihu'), captureMode: article.isDemo ? 'demo' : 'user-reading'
    };
    const writeHistory = async () => {
      if (typeof queueLibraryOperation === 'function' && typeof libraryRequest === 'function') {
        const result = await queueLibraryOperation(() => libraryRequest('/api/history', 'POST', payload));
        if (result.ok !== true) throw new Error('服务器未确认浏览记录');
        return;
      }
      const response = await fetch('/api/history', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok !== true) throw new Error(data.error || '浏览记录未能保存');
    };
    writeHistory().catch(() => { if (window.toast) window.toast('浏览记录未能保存，重新打开内容可重试。'); });
  }
  const box = document.getElementById('companion-messages');
  box.replaceChildren();
  addCompanionBubble('assistant', article.isDemo ? `我们现在一起看的是《${article.title}》。这是一篇标明来源的演示短文。` : `我们现在一起看的是《${article.title}》。正文来自知乎搜索摘要。`);
}

async function searchCompanion(event) {
  event.preventDefault();
  const mount = document.getElementById('companion-results');
  mount.textContent = '正在搜索知乎…';
  let response, data;
  try {
    response = await fetch('/api/zhihu/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: document.getElementById('companion-query').value.trim(), count: 5 }) });
    data = await response.json();
  } catch {
    mount.textContent = '暂时无法连接搜索服务，请检查本地服务后重试。';
    return;
  }
  mount.replaceChildren();
  if (!response.ok || !data.ok) {
    mount.textContent = data.message || '知乎搜索暂时不可用。';
    return;
  }
  for (const item of data.results || []) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'companion-result';
    card.innerHTML = `<b>${companionText(item.title)}</b><small>${companionText(item.author || '知乎用户')}</small>`;
    card.onclick = () => openCompanionArticle({
      id: item.content_id ? `zhihu-${item.content_id}` : `zhihu-${Date.now().toString(36)}`,
      content_id: item.content_id, title: item.title, author: item.author, excerpt: item.excerpt,
      url: item.url, type: item.content_type || '知乎内容', platform: 'zhihu', isDemo: false
    });
    mount.append(card);
  }
}

function addCompanionBubble(role, text, id) {
  const box = document.getElementById('companion-messages');
  const row = document.createElement('article');
  row.className = `companion-msg ${role}`;
  row._sourceArticle = companionArticle;
  row.innerHTML = `<div>${companionText(text)}</div>${role === 'user' ? '<button type="button" class="plain">记下来</button>' : ''}`;
  const saveButton = row.querySelector('button');
  if (saveButton) {
    saveButton.dataset.sourceMessageId = id || '';
    saveButton.addEventListener('click', (event) => saveCompanionNote(text, event.currentTarget.dataset.sourceMessageId, event.currentTarget, row._sourceArticle));
  }
  box.append(row);
  box.scrollTop = box.scrollHeight;
  return row;
}

async function saveCompanionNote(text, id, button, article = companionArticle) {
  if (button) button.disabled = true;
  try {
    const payload = {
      text, source_message_id: id || '', content_id: article?.content_id || article?.id || '', article: article?.id || '',
      content_title: article?.title || '', content_url: article?.url || '', isDemo: !!article?.isDemo
    };
    let data;
    if (typeof queueLibraryOperation === 'function' && typeof libraryRequest === 'function') {
      data = await queueLibraryOperation(() => libraryRequest('/api/notes', 'POST', payload));
    } else {
      const response = await fetch('/api/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      data = await response.json();
      if (!response.ok) data = { ok: false, error: data.error || '保存失败' };
    }
    if (window.toast) window.toast(data.ok === true ? '已存入随记，日记库可以看到' : (data.error || '保存失败'));
    if (data.ok === true && button) button.textContent = '已记下';
    else if (button) button.disabled = false;
  } catch {
    if (window.toast) window.toast('暂时无法保存，请检查本地服务后重试');
    if (button) button.disabled = false;
  }
}

async function sendCompanion(text) {
  const value = text.trim();
  if (!value || companionSending) return;
  companionSending = true;
  const sendButton = document.querySelector('#companion-form button[type="submit"]');
  if (sendButton) sendButton.disabled = true;
  document.getElementById('companion-input').value = '';
  const userBubble = addCompanionBubble('user', value);
  const userSaveButton = userBubble.querySelector('button');
  if (userSaveButton) userSaveButton.disabled = true;
  const requestSession = companionSession;
  try {
    const response = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      text: value,
      session_id: companionSession,
      context: companionArticle ? {
        title: companionArticle.title, author: companionArticle.author || '', excerpt: companionArticle.excerpt || '',
        content_id: companionArticle.content_id || companionArticle.id, url: companionArticle.url || '', selected_text: companionSelection,
        paragraph_index: companionParagraph, is_demo: !!companionArticle.isDemo
      } : {}
    })});
    const data = await response.json();
    if (data.user?.id) userSaveButton.dataset.sourceMessageId = data.user.id;
    if (userSaveButton) userSaveButton.disabled = false;
    if (requestSession !== companionSession) return;
    addCompanionBubble('assistant', data.assistant?.content || data.message || data.error || '发送失败');
    const debug = document.getElementById('companion-debug');
    if (debug && data.decision) debug.textContent = JSON.stringify(data.decision, null, 2);
    if (response.ok && data.save_note && window.toast) window.toast('已存入随记，日记库可以看到');
  } catch {
    if (userSaveButton) userSaveButton.disabled = false;
    addCompanionBubble('assistant', '暂时无法发送，请检查本地服务后重试。');
  } finally {
    companionSending = false;
    if (sendButton) sendButton.disabled = false;
  }
}

async function openCompanionPrefs() {
  const state = await (await fetch('/api/state')).json();
  const prefs = state.preferences || {};
  document.getElementById('pref-tone').value = prefs.tone || '自然随意';
  document.getElementById('pref-length').value = prefs.reply_length || '简短';
  document.getElementById('pref-frequency').value = prefs.follow_up_frequency || '较少';
  document.getElementById('pref-interests').value = prefs.reading_interests || '';
  document.getElementById('pref-memory').checked = !!prefs.memory_permission;
  document.getElementById('pref-model').textContent = state.model?.test_mode ? '模型：测试模型（本地联调）' : (state.model?.configured ? `模型：${state.model.model}` : '模型密钥未配置，聊天会提示而不会假装回答。知乎搜索同样读取服务器上的 Access Secret。');
  const dialog = document.getElementById('companion-prefs');
  dialog.showModal();
  document.getElementById('companion-prefs-form').onsubmit = async (event) => {
    event.preventDefault();
    await fetch('/api/preferences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      tone: document.getElementById('pref-tone').value,
      reply_length: document.getElementById('pref-length').value,
      follow_up_frequency: document.getElementById('pref-frequency').value,
      reading_interests: document.getElementById('pref-interests').value,
      memory_permission: document.getElementById('pref-memory').checked
    })});
    dialog.close();
    if (window.toast) window.toast('偏好已更新');
  };
}

window.renderCompanion = renderCompanion;
