(() => {
  const titleNode = document.querySelector('.post-title');
  const bodyNode = document.querySelector('.post-body');
  const hasArticle = Boolean(titleNode && bodyNode);

  const authorNode = document.querySelector('.post-author .name');
  const articleId = hasArticle ? (location.pathname.match(/article-\d+/) || ['article'])[0] : 'shelf';
  const article = hasArticle ? {
    id: articleId,
    content_id: articleId,
    title: titleNode.textContent.trim(),
    author: (authorNode?.childNodes[0]?.textContent || authorNode?.textContent || '').trim(),
    excerpt: bodyNode.innerText.trim().slice(0, 7000),
    url: location.pathname,
    type: '知乎文章',
    platform: 'zhihu-demo',
    is_demo: true,
  } : {
    id: 'shelf',
    content_id: '',
    title: '阅读书架',
    author: '',
    excerpt: '',
    url: location.pathname,
    type: '书架',
    platform: 'shelf',
    is_demo: false,
  };
  const sessionKey = `samepage-reading-session-${articleId}`;
  let sessionId;
  try {
    sessionId = sessionStorage.getItem(sessionKey);
    if (!sessionId) {
      sessionId = `reading-${articleId}-${Date.now().toString(36)}`;
      sessionStorage.setItem(sessionKey, sessionId);
    }
  } catch { sessionId = `reading-${articleId}`; }
  const state = { tab: 'chat', library: null, query: '', selection: '', paragraph: null, session: sessionId, messages: [], webSearch: false, searchReturnToChat: false };
  let highlighterActive = false;

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (label, cls, onClick) => {
    const node = el('button', cls, label);
    node.type = 'button';
    if (onClick) node.addEventListener('click', onClick);
    return node;
  };
  const guideEvent = (name, detail = {}) => document.dispatchEvent(new CustomEvent(`samepage:${name}`, { detail }));
  const request = async (path, options = {}) => {
    const response = await fetch(path, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || data.error || '请求失败，请稍后重试。');
    return data;
  };

  const side = el('div', 'sp-floating-shell');
  side.id = 'samepage-panel';
  const panel = el('section', 'samepage-panel');
  panel.setAttribute('aria-label', 'SamePage 书友');
  const toastNode = el('div', 'sp-toast');
  document.body.append(toastNode);
  let toastTimer;
  const toast = (message) => {
    toastNode.textContent = message;
    toastNode.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastNode.classList.remove('show'), 2200);
  };

  const head = el('header', 'sp-head');
  head.append(el('div', 'sp-mark', 'S'));
  const heading = el('div', 'sp-title');
  heading.append(el('b', '', '书友'), el('small', '', hasArticle ? `正在共读《${article.title}》` : '打开文章后可以边读边标记'));
  const settingsButton = button('⚙', 'sp-icon-btn', () => renderSettings());
  settingsButton.setAttribute('aria-label', '交流偏好');
  const closeButton = button('×', 'sp-icon-btn sp-panel-close', () => closePanel());
  closeButton.setAttribute('aria-label', '关闭书友面板');
  head.append(heading, settingsButton, closeButton);

  const tabs = el('nav', 'sp-tabs');
  const tabNames = { chat: '即聊即记', history: '浏览', journal: '日记' };
  Object.entries(tabNames).forEach(([key, label]) => {
    const tab = button(label, 'sp-tab', () => setTab(key));
    tab.dataset.tab = key;
    tabs.append(tab);
  });
  const body = el('div', 'sp-body');
  let mode = null;
  if (hasArticle) {
    mode = el('div', 'sp-mode');
    const seg = el('div', 'seg');
    const noteMode = button('随聊随记', 'on', () => { if (state.tab === 'journal') setTab('chat'); });
    noteMode.setAttribute('aria-pressed', 'true');
    const diaryMode = button('整理日记', '', () => openJournalWorkspace());
    diaryMode.setAttribute('aria-pressed', 'false');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', '书友模式');
    seg.append(noteMode, diaryMode);
    mode.append(seg);
    panel.append(head, mode, tabs, body);
  } else {
    panel.append(head, tabs, body);
  }
  side.append(panel);
  const resizeHandle = button('', 'sp-resize-handle');
  resizeHandle.setAttribute('aria-label', '拖动左上角调整书友面板大小');
  side.append(resizeHandle);
  let resizing = null;
  const endResize = () => { resizing = null; side.classList.remove('sp-resizing'); };
  resizeHandle.addEventListener('pointerdown', (event) => {
    if (!side.classList.contains('sp-open')) return;
    event.preventDefault();
    const rect = side.getBoundingClientRect();
    resizing = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height };
    resizeHandle.setPointerCapture(event.pointerId);
    side.classList.add('sp-resizing');
  });
  resizeHandle.addEventListener('pointermove', (event) => {
    if (!resizing) return;
    const minWidth = Math.min(320, window.innerWidth - 16);
    const minHeight = Math.min(420, window.innerHeight - 24);
    const width = Math.max(minWidth, Math.min(window.innerWidth - 24, resizing.width + resizing.x - event.clientX));
    const height = Math.max(minHeight, Math.min(window.innerHeight - 36, resizing.height + resizing.y - event.clientY));
    side.style.width = `${width}px`;
    side.style.height = `${height}px`;
  });
  resizeHandle.addEventListener('pointerup', endResize);
  resizeHandle.addEventListener('pointercancel', endResize);
  document.body.append(side);

  const launcher = button('', 'sp-mobile-launcher', () => openPanel());
  launcher.append(
    el('span', 'sp-launcher-mark', 'S'),
    el('span', 'sp-launcher-copy')
  );
  launcher.querySelector('.sp-launcher-copy').append(
    el('strong', '', '我是书友'),
    el('small', '', '你的阅读情绪伙伴')
  );
  launcher.append(el('span', 'sp-launcher-arrow', '↗'));
  launcher.setAttribute('aria-label', '打开书友：你的阅读情绪伙伴');
  launcher.setAttribute('aria-controls', side.id);
  launcher.setAttribute('aria-expanded', 'false');
  document.body.append(launcher);

  function openPanel() {
    side.classList.add('sp-open');
    side.removeAttribute('aria-hidden');
    side.inert = false;
    launcher.setAttribute('aria-expanded', 'true');
    guideEvent('panel-toggle', { open: true });
    window.setTimeout(() => panel.querySelector('button, input, textarea, select')?.focus(), 180);
  }

  function closePanel() {
    side.classList.remove('sp-open');
    side.setAttribute('aria-hidden', 'true');
    side.inert = true;
    launcher.setAttribute('aria-expanded', 'false');
    // A reader's manual resize is temporary; each reopen starts at the safe article-side size.
    side.style.width = '';
    side.style.height = '';
    guideEvent('panel-toggle', { open: false });
    launcher.focus({ preventScroll: true });
  }

  side.setAttribute('aria-hidden', 'true');
  side.inert = true;
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && side.classList.contains('sp-open')) closePanel();
  });

  function updateTabs() {
    const hidden = state.tab === 'settings' || state.tab === 'search' || state.tab === 'search-read';
    tabs.hidden = hidden;
    if (mode) mode.hidden = hidden;
    tabs.querySelectorAll('.sp-tab').forEach((node) => node.classList.toggle('active', node.dataset.tab === state.tab));
  }

  function setTab(tab) {
    state.tab = tab;
    updateTabs();
    if (tab === 'chat') renderChat();
    if (tab === 'history') renderHistory();
    if (tab === 'journal') renderJournal();
    guideEvent('tab-change', { tab });
  }

  function addMessage(role, text, id = '') {
    const item = { role, text, id };
    state.messages.push(item);
    persistCompanion();
    return item;
  }

  function companionStorageKey() {
    return `samepage-companion-${articleId}`;
  }

  function persistCompanion() {
    if (!hasArticle) return;
    try {
      sessionStorage.setItem(companionStorageKey(), JSON.stringify({
        messages: state.messages.map((item) => ({
          role: item.role,
          text: item.text,
          id: item.id || '',
          saved: !!item.saved,
          webSearch: item.webSearch || null,
        })),
        selection: state.selection || '',
        paragraph: state.paragraph,
        session: state.session,
      }));
    } catch { /* The in-memory transcript still remains on this page. */ }
  }

  function readJson(key) {
    try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { return null; }
  }

  function openJournalWorkspace() {
    if (!hasArticle) { renderJournal(); return; }
    persistCompanion();
    const page = new URL(location.href);
    page.searchParams.delete('arrange');
    const handoff = {
      sourcePage: 'article',
      sourceUrl: `${page.pathname}${page.search}${page.hash}`,
      articleId,
      articleScrollPosition: window.scrollY || 0,
      companionSessionId: state.session,
      companionPanelState: {
        open: side.classList.contains('sp-open'),
        width: side.style.width || '',
        height: side.style.height || '',
        tab: state.tab === 'journal' ? 'chat' : state.tab,
      },
      selectedText: state.selection || '',
      paragraph: state.paragraph,
      highlights: readHighlights(),
      restoreCompanion: false,
    };
    try { sessionStorage.setItem('samepage-handoff', JSON.stringify(handoff)); } catch { /* Navigation still opens the workspace. */ }
    const depart = () => { location.assign('/library?arrange=1'); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !side.classList.contains('sp-open')) {
      depart();
      return;
    }
    const sidebar = 228;
    const materials = window.innerWidth >= 1180 ? 340 : 300;
    side.classList.add('sp-expanding');
    document.body.classList.add('sp-leaving');
    side.style.right = '0px';
    side.style.bottom = '0px';
    side.style.width = `${Math.max(360, window.innerWidth - sidebar - materials)}px`;
    side.style.height = `${window.innerHeight}px`;
    side.style.maxWidth = 'none';
    side.style.maxHeight = 'none';
    side.style.borderRadius = '0px';
    window.setTimeout(depart, 420);
  }

  function renderMessage(item, mount) {
    const row = el('article', `sp-msg ${item.role === 'user' ? 'user' : item.role === 'assistant' ? 'assistant' : ''}`);
    row.append(el('div', 'sp-bubble', item.text));
    if (item.role === 'assistant' && item.webSearch) {
      const sourceBox = el('section', 'sp-chat-sources');
      const results = item.webSearch.results || [];
      sourceBox.append(el('div', 'sp-chat-sources-title', `联网搜索 · ${results.length} 条知乎来源`));
      if (!results.length) sourceBox.append(el('p', 'sp-chat-sources-empty', item.webSearch.error || '本次没有检索到可引用的公开内容。'));
      results.forEach((source) => {
        const card = el('article', 'sp-chat-source');
        card.append(el('strong', '', source.title || '知乎内容'));
        if (source.excerpt) card.append(el('p', '', source.excerpt));
        card.append(el('span', 'sp-chat-source-author', source.author || '知乎用户'));
        const actions = el('div', 'sp-chat-source-actions');
        actions.append(button('在书友中阅读', 'sp-secondary', () => {
          state.searchQuery = item.webSearch.query;
          state.searchResults = results;
          state.searchReturnToChat = true;
          renderSearchReader(item.webSearch.query, source);
        }));
        try {
          const url = new URL(source.url);
          if (url.protocol === 'https:') {
            const original = el('a', '', '阅读知乎原文 ↗');
            original.href = url.href; original.target = '_blank'; original.rel = 'noopener noreferrer';
            actions.append(original);
          }
        } catch { /* A source without a valid HTTPS link can still be read in the panel. */ }
        card.append(actions); sourceBox.append(card);
      });
      row.append(sourceBox);
    }
    if (item.role === 'user' || item.role === 'assistant') {
      const save = button(item.saved ? '已记下' : '记下来', 'sp-note-action', async () => {
        save.disabled = true;
        try {
          await request('/api/notes', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: item.text, source_message_id: item.id, content_id: article.content_id, article: article.id, content_title: article.title, content_url: article.url, is_demo: true }),
          });
          item.saved = true; save.textContent = '已记下'; toast('已存入随记');
          guideEvent('note-saved', { role: item.role, content_id: article.content_id });
        } catch (error) { save.disabled = false; toast(error.message); }
      });
      save.disabled = !!item.saved || (item.role === 'user' && !item.id);
      if (item.role === 'assistant') save.setAttribute('aria-label', '将这条书友回复保存到随记');
      row.append(save);
    }
    mount.append(row);
  }

  function renderChat() {
    body.replaceChildren();
    const wrap = el('div', 'sp-chat');
    const messages = el('div', 'sp-messages');
    state.messages.forEach((item) => renderMessage(item, messages));
    const context = el('div', 'sp-context');
    context.innerHTML = state.selection
      ? `<strong>已选中第 ${state.paragraph || '—'} 段</strong> · ${state.selection.slice(0, 42)}`
      : '选中文章中的一句话，书友会带着这段上下文交流';
    const compose = el('form', 'sp-compose');
    const input = el('textarea');
    input.placeholder = '说说你读到这里的感觉…';
    input.setAttribute('aria-label', '给书友发送消息');
    const row = el('div', 'sp-compose-row');
    const tools = el('div', 'sp-compose-tools');
    const highlighter = button('', 'sp-tool-button sp-highlighter-toggle', () => {
      highlighterActive = !highlighterActive;
      document.body.classList.toggle('sp-highlighter-active', highlighterActive);
      highlighter.setAttribute('aria-pressed', String(highlighterActive));
      highlighter.setAttribute('aria-label', highlighterActive ? '关闭荧光笔，停止标记文字' : '开启荧光笔，在文章中逐段选择并高亮文字');
      highlighter.classList.toggle('is-active', highlighterActive);
      toast(highlighterActive ? '选中文字后，点击旁边的「高亮并记下」' : '已关闭荧光笔提示');
      if (highlighterActive) closePanel();
    });
      highlighter.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 16.7 4.3 4.3h2.1l9.7-9.7-6.4-6.4L3 14.6v2.1Zm2.1-1.2 7.7-7.7 3.6 3.6-7.7 7.7H8.1l-3-3v-.6ZM15 3.8l1.4-1.4 6.4 6.4-1.4 1.4L15 3.8ZM3 22h18v-1.8H3V22Z"/></svg><span>荧光笔</span>';
    highlighter.setAttribute('aria-label', '开启荧光笔，在文章中逐段选择并高亮文字');
    highlighter.setAttribute('aria-pressed', String(highlighterActive));
    highlighter.classList.toggle('is-active', highlighterActive);
    const clearHighlights = button('清除高亮', 'sp-tool-button sp-clear-highlights', async () => {
      if (!bodyNode) return toast('先打开一篇文章');
      const marks = [...bodyNode.querySelectorAll('mark.sp-reader-highlight')];
      if (!marks.length) return toast('当前文章没有黄色高亮');
      const groups = new Map();
      const loose = [];
      marks.forEach((mark) => {
        const id = mark.dataset.noteId;
        if (!id) loose.push(mark);
        else {
          const group = groups.get(id) || [];
          group.push(mark);
          groups.set(id, group);
        }
      });
      const removed = new Set();
      let failed = 0;
      for (const [id, group] of groups) {
        try {
          const data = await request(`/api/highlights/${encodeURIComponent(id)}`, { method: 'DELETE' });
          if (!data.deleted) { failed += 1; continue; }
          group.forEach(unwrapMark);
          removed.add(id);
        } catch (error) {
          if (String(error.message || '').includes('没有找到')) {
            group.forEach(unwrapMark);
            removed.add(id);
          } else failed += 1;
        }
      }
      loose.forEach(unwrapMark);
      bodyNode.normalize();
      const kept = readHighlights().filter((item) => item && typeof item === 'object' && item.noteId && !removed.has(item.noteId));
      try { sessionStorage.setItem(highlightKey, JSON.stringify(kept)); } catch { /* The remaining marks stay on the page. */ }
      if (failed) toast('有摘录没有删除，对应高亮仍留在原文上');
      else if (loose.length) toast(groups.size ? '已删除关联摘录。没有编号的旧高亮只去掉了颜色' : '这些高亮没有关联摘录，只去掉了颜色');
      else toast('已清除高亮，对应摘录也已删除');
    });
    clearHighlights.setAttribute('aria-label', '清除当前文章的所有黄色高亮');
    clearHighlights.title = '取消当前文章中所有已选文字的高亮';
    const webSearch = button('', 'sp-tool-button sp-web-search-toggle', () => {
      state.webSearch = !state.webSearch;
      webSearch.setAttribute('aria-pressed', String(state.webSearch));
      webSearch.classList.toggle('is-active', state.webSearch);
      hint.textContent = state.webSearch ? '本条消息将搜索知乎公开内容' : 'Enter 发送 · Shift+Enter 换行';
    });
    webSearch.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><span>联网搜索</span>';
    webSearch.setAttribute('aria-label', '使用知乎公开搜索结果辅助书友回答；每次发送会调用一次搜索');
    webSearch.title = '先检索知乎公开内容，再让书友结合结果回答；每次发送调用一次搜索';
    webSearch.setAttribute('aria-pressed', String(state.webSearch));
    webSearch.classList.toggle('is-active', state.webSearch);
    const hint = el('span', 'sp-hint', state.webSearch ? '本条消息将搜索知乎公开内容' : 'Enter 发送 · Shift+Enter 换行');
    tools.append(highlighter, clearHighlights, webSearch);
    row.append(tools, hint);
    const send = button('发送', 'sp-primary');
    send.type = 'submit'; row.append(send);
    compose.append(input, row);
    compose.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text || send.disabled) return;
      const useWebSearch = state.webSearch;
      state.webSearch = false;
      input.value = ''; send.disabled = true;
      const user = addMessage('user', text);
      renderChat();
      try {
        const data = await request('/api/chat', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, web_search: useWebSearch, session_id: state.session, context: { ...article, selected_text: state.selection, paragraph_index: state.paragraph } }),
        });
        user.id = data.user?.id || '';
        if (data.save_note) user.saved = true;
        const assistant = addMessage('assistant', data.assistant?.content || '书友暂时没有返回内容。', data.assistant?.id);
        if (useWebSearch) assistant.webSearch = { query: text, results: data.zhihu_results || [], error: data.zhihu_error ? '联网搜索暂时不可用，请稍后再试。' : '' };
        persistCompanion();
        renderChat();
        guideEvent('assistant-received', { id: data.assistant?.id || '', save_note: !!data.save_note });
        if (data.save_note) toast('随记已保存');
      } catch (error) {
        addMessage('assistant', error.message);
        renderChat();
      }
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); compose.requestSubmit(); }
    });
    wrap.append(messages, context, compose);
    body.append(wrap);
    messages.scrollTop = messages.scrollHeight;
  }

  async function loadLibrary() {
    state.library = await request('/api/library');
    return state.library;
  }

  function listShell(title, placeholder, onInput) {
    const head = el('div', 'sp-list-head');
    const titleRow = el('div', 'sp-list-title-row');
    titleRow.append(el('h3', '', title));
    head.append(titleRow);
    const search = el('input', 'sp-search');
    search.type = 'search'; search.placeholder = placeholder; search.value = state.query;
    search.addEventListener('input', () => { state.query = search.value.trim(); onInput(); });
    head.append(search);
    const list = el('div', 'sp-list');
    body.replaceChildren(head, list);
    return list;
  }

  async function renderHistory() {
    state.tab = 'history'; updateTabs();
    const list = listShell('浏览', '搜索读过的文章', renderHistory);
    list.append(el('div', 'sp-empty', '正在读取浏览记录…'));
    try {
      const library = await loadLibrary();
      list.replaceChildren();
      const query = state.query.toLowerCase();
      const rows = (library.articles || []).filter((item) => `${item.title} ${item.author || ''}`.toLowerCase().includes(query));
      if (!rows.length) {
        list.append(el('div', 'sp-empty', query ? '没有匹配的文章。' : '打开过的文章会出现在这里。有随记或聊天的文章排在前面。'));
        guideEvent('history-loaded', { count: 0 });
        return;
      }
      rows.forEach((item) => {
        const notes = (library.notes || []).filter((note) => (note.content_id || note.article) === item.content_id);
        const card = el('article', 'sp-thought-card');
        const title = button('', 'sp-thought-title', () => toggleThoughtMap(card, item, notes));
        title.append(el('span', 'sp-thought-title-text', item.title), el('span', 'sp-thought-expand', '展开随记  ·  ' + notes.length));
        card.append(title);
        const opened = `打开于 ${item.date || ''} ${item.time || ''}`.trim();
        const interacted = item.interaction_at ? ` · 最近交流 ${String(item.interaction_at).slice(0, 16)}` : '';
        const records = ` · 随记 ${item.note_count || notes.length}`;
        card.append(el('div', 'sp-meta', `${opened}${interacted}${records} · ${item.author || '知乎专栏'}${item.isDemo ? ' · 演示' : ''}`));
        const map = el('div', 'sp-thought-map');
        map.hidden = true;
        map.setAttribute('aria-label', `${item.title}的随记思维导图`);
        const rootNode = el('div', 'sp-thought-root', '共读片段');
        const branches = el('div', 'sp-thought-branches');
        if (notes.length) {
          notes.forEach((note, index) => {
            const branch = el('article', `sp-thought-bubble bubble-${index % 4}`);
            branch.style.setProperty('--bubble-index', index);
            branch.append(el('span', 'sp-thought-date', `原文标记 · ${note.date || ''} ${note.time || ''}`), el('p', '', note.text));
            branches.append(branch);
          });
        } else {
          const branch = el('article', 'sp-thought-bubble');
          branch.append(el('span', 'sp-thought-date', '原文标记'), el('p', '', '还没有标出的句子。在文章里选中文字，点「高亮并记下」。'));
          branches.append(branch);
        }
        map.append(rootNode, branches); card.append(map);
        appendChatFold(card, item.content_id);
        title.setAttribute('aria-expanded', 'false');
        title.setAttribute('aria-label', `展开文章 ${item.title} 的随记`);
        const actions = el('div', 'sp-card-actions');
        const open = button('回到文章', '', () => {
          const target = item.url || (item.id === article.id ? article.url : '');
          if (target) location.href = target;
        });
        open.setAttribute('aria-label', `继续阅读：${item.title}`);
        const remove = button('删除记录', '', async () => {
          await request(`/api/history/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
          toast('浏览记录已删除'); renderHistory();
        });
        actions.append(open, remove); card.append(actions); list.append(card);
      });
      guideEvent('history-loaded', { count: rows.length });
    } catch (error) { list.replaceChildren(el('div', 'sp-empty', error.message)); }
  }

  function toggleThoughtMap(card, item, notes) {
    const map = card.querySelector('.sp-thought-map');
    const title = card.querySelector('.sp-thought-title');
    const opening = map.hidden;
    map.hidden = !opening;
    title.setAttribute('aria-expanded', String(opening));
    title.querySelector('.sp-thought-expand').textContent = opening ? '收起随记  ·  ' + notes.length : '展开随记  ·  ' + notes.length;
    if (opening) guideEvent('thought-map-opened', { note_count: notes.length });
  }

  function appendChatFold(card, contentId) {
    const fold = el('div', 'sp-chat-fold');
    const toggle = button('聊天记录 · 展开', 'sp-chat-fold-toggle');
    toggle.setAttribute('aria-expanded', 'false');
    const list = el('div', 'sp-chat-fold-list');
    list.hidden = true;
    toggle.addEventListener('click', async () => {
      const opening = list.hidden;
      list.hidden = !opening;
      toggle.setAttribute('aria-expanded', String(opening));
      if (!opening) { toggle.textContent = '聊天记录 · 展开'; return; }
      if (!fold.dataset.loaded) {
        fold.dataset.loaded = '1';
        list.append(el('p', 'sp-chat-fold-status', '正在读取聊天…'));
        try {
          const result = await request(`/api/messages?content_id=${encodeURIComponent(contentId)}`);
          const messages = (result.messages || []).filter((message) => message.role === 'user' || message.role === 'assistant');
          list.replaceChildren();
          if (!messages.length) {
            list.append(el('p', 'sp-chat-fold-status', '这次阅读还没有聊天。'));
          } else {
            messages.forEach((message) => {
              const item = el('article', 'sp-chat-mini');
              const copy = el('p', '');
              copy.hidden = true;
              copy.textContent = message.content;
              const preview = message.content.replace(/\s+/g, ' ').slice(0, 42);
              const head = button('', 'sp-chat-mini-head', () => { copy.hidden = !copy.hidden; });
              head.append(el('b', '', message.role === 'user' ? '我' : '书友'), el('span', '', preview));
              item.append(head, copy);
              list.append(item);
            });
          }
          fold.dataset.count = String(messages.length);
        } catch (error) {
          list.replaceChildren(el('p', 'sp-chat-fold-status', error.message));
        }
      }
      const count = fold.dataset.count ? ` · ${fold.dataset.count} 条` : '';
      toggle.textContent = `聊天记录${count} · 收起`;
    });
    fold.append(toggle, list);
    card.append(fold);
  }

  async function searchZhihu(query) {
    const term = String(query || '').trim();
    if (!term) return;
    state.returnToTab = state.tab === 'search' || state.tab === 'search-read' ? 'chat' : state.tab;
    state.searchQuery = term;
    openPanel();
    state.tab = 'search'; updateTabs();
    body.replaceChildren(el('div', 'sp-empty', '正在知乎搜索…'));
    try {
      const data = await request('/api/zhihu/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: term, count: 10 }) });
      if (!data.ok) throw new Error(data.message || '知乎搜索暂时不可用。');
      state.searchResults = data.results || [];
      renderSearchResults(term, state.searchResults);
      guideEvent('search-results', { count: state.searchResults.length });
    } catch (error) {
      body.replaceChildren();
      const result = el('div', 'sp-empty'); result.append(el('p', '', error.message));
      result.append(button('返回原文章', 'sp-secondary', closePanel)); body.append(result);
      guideEvent('search-error', { message: error.message });
    }
  }

  function renderSearchResults(term, results) {
    const head = el('div', 'sp-list-head sp-search-head');
    head.append(el('h3', '', `知乎搜索 · ${term}`), button('返回原文章', 'sp-search-back', closePanel));
    const list = el('div', 'sp-list sp-search-results');
    body.replaceChildren(head, list);
    if (!results.length) { list.append(el('div', 'sp-empty', '没有找到匹配内容，换个关键词试试。')); return; }
    results.forEach((item, index) => {
      const card = el('article', 'sp-search-card');
      card.style.setProperty('--search-index', index);
      card.append(el('div', 'sp-search-rank', String(index + 1).padStart(2, '0')));
      const content = el('div', 'sp-search-copy');
      content.append(el('h4', '', item.title || '知乎内容'), el('div', 'sp-meta', `${item.author || '知乎用户'}${item.content_type ? ' · ' + item.content_type : ''}`));
      if (item.excerpt) content.append(el('p', 'sp-card-copy sp-search-excerpt', item.excerpt));
      const actions = el('div', 'sp-card-actions');
      actions.append(button('在书友中阅读', 'sp-secondary', () => renderSearchReader(term, item)));
      if (item.url) {
        const full = el('a', '', '打开知乎全文 ↗'); full.href = item.url; full.target = '_blank'; full.rel = 'noopener noreferrer'; actions.append(full);
      }
      content.append(actions); card.append(content); list.append(card);
    });
  }

  function renderSearchReader(term, item) {
    state.tab = 'search-read'; updateTabs();
    const reader = el('article', 'sp-search-reader');
    reader.append(button(state.searchReturnToChat ? '← 返回对话' : '← 返回搜索结果', 'sp-search-back', () => {
      if (state.searchReturnToChat) {
        state.searchReturnToChat = false; state.tab = 'chat'; updateTabs(); renderChat();
      } else renderSearchResults(term, state.searchResults || []);
    }));
    reader.append(el('div', 'sp-meta', `${item.author || '知乎用户'} · 知乎搜索`));
    reader.append(el('h3', '', item.title || '知乎内容'));
    reader.append(el('div', 'sp-search-reader-body', item.excerpt || '知乎接口暂未返回正文摘要，可打开知乎原文继续阅读。'));
    const actions = el('div', 'sp-search-reader-actions');
    if (item.url) {
      const full = el('a', 'sp-primary', '阅读知乎原文 ↗'); full.href = item.url; full.target = '_blank'; full.rel = 'noopener noreferrer'; actions.append(full);
    }
    actions.append(button('回到原文章', 'sp-secondary', () => {
      state.tab = 'chat'; updateTabs(); renderChat();
      guideEvent('search-return');
      closePanel();
    })); reader.append(actions); body.replaceChildren(reader);
    guideEvent('search-reader-opened');
  }

  async function editNote(note) {
    body.replaceChildren();
    const settings = el('div', 'sp-settings');
    settings.append(el('h3', '', '编辑随记'));
    const field = el('label', 'sp-field'); field.append('随记内容');
    const input = el('textarea'); input.value = note.text; input.rows = 8; input.style.cssText = 'width:100%;padding:10px;border:1px solid #dfe3e8;border-radius:8px;font:inherit'; field.append(input); settings.append(field);
    const actions = el('div', 'sp-settings-actions');
    actions.append(button('返回', 'sp-secondary', renderJournal), button('保存修改', 'sp-primary', async () => {
      const text = input.value.trim(); if (!text) return toast('随记不能为空');
      await request(`/api/notes/${encodeURIComponent(note.id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      toast('随记已更新'); renderJournal();
    }), button('删除', 'sp-danger', async () => {
      await request(`/api/notes/${encodeURIComponent(note.id)}`, { method: 'DELETE' }); toast('随记已删除'); renderJournal();
    }));
    settings.append(actions); body.append(settings);
  }

  async function editJournal(journal) {
    body.replaceChildren(el('div', 'sp-empty', '正在读取日记版本…'));
    let versions = [];
    try { versions = (await request(`/api/journals/${encodeURIComponent(journal.id)}/versions`)).versions || []; } catch { /* Editing remains available without version history. */ }
    const settings = el('div', 'sp-settings');
    settings.append(el('h3', '', '编辑日记'));
    const titleField = el('label', 'sp-field'); titleField.append('标题');
    const titleInput = el('input'); titleInput.type = 'text'; titleInput.value = journal.title; titleField.append(titleInput);
    const bodyField = el('label', 'sp-field'); bodyField.append('正文');
    const bodyInput = el('textarea'); bodyInput.value = journal.text; bodyInput.rows = 10; bodyInput.style.cssText = 'width:100%;padding:10px;border:1px solid #dfe3e8;border-radius:8px;font:inherit;line-height:1.6'; bodyField.append(bodyInput);
    const memoryLabel = el('label', 'sp-toggle'); const memory = el('input'); memory.type = 'checkbox'; memory.checked = !!journal.memoryPermission; memoryLabel.append(memory, '允许书友在之后的交流中引用这篇日记');
    memory.addEventListener('change', () => guideEvent('journal-memory-toggle'));
    const instructionField = el('label', 'sp-field'); instructionField.append('让书友修改');
    const instruction = el('input'); instruction.type = 'text'; instruction.placeholder = '例如：把第二段删掉'; instructionField.append(instruction);
    const instructionRow = el('div', 'sp-settings-actions');
    instructionRow.append(button('执行修改', 'sp-secondary', async (event) => {
      const value = instruction.value.trim(); if (!value) return toast('请先输入修改要求');
      const actionButton = event.currentTarget;
      actionButton.disabled = true;
      try {
        const edited = await request('/api/journal/edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ journal_id: journal.id, title: titleInput.value.trim(), content: bodyInput.value, instruction: value, notes: [] }) });
        bodyInput.value = edited.body; titleInput.value = edited.title || titleInput.value; instruction.value = ''; toast(edited.message || '日记已修改');
        try {
          const refreshedVersions = await request(`/api/journals/${encodeURIComponent(journal.id)}/versions`);
          renderVersions(refreshedVersions.versions || []);
        } catch { /* Keep the edit available if version history cannot be refreshed. */ }
        guideEvent('journal-edited', { version: edited.version });
      } catch (error) { toast(error.message); }
      actionButton.disabled = false;
    }));
    const versionContainer = el('div', 'sp-version-list');
    const renderVersions = (items) => {
      versionContainer.replaceChildren();
      if (items.length) {
        versionContainer.append(el('div', 'sp-section-label', `历史版本 · ${items.length}`));
      }
      items.slice().reverse().forEach((version) => {
        const row = el('div', 'sp-card');
        row.append(el('div', 'sp-card-title', `版本 ${version.version}`), el('div', 'sp-card-copy', version.content));
        row.append(button('恢复这个版本', 'sp-note-action', async () => {
          const restored = await request(`/api/journals/${encodeURIComponent(journal.id)}/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: version.version }) });
          bodyInput.value = restored.text; titleInput.value = restored.title || titleInput.value; toast('版本已恢复');
          guideEvent('journal-version-restored', { version: version.version });
        }));
        versionContainer.append(row);
      });
    };
    settings.append(titleField, bodyField, memoryLabel, instructionField, instructionRow, versionContainer);
    renderVersions(versions);
    const actions = el('div', 'sp-settings-actions');
    actions.append(button('返回', 'sp-secondary', renderJournal), button('保存日记', 'sp-primary', async () => {
      const text = bodyInput.value.trim(); if (!text) return toast('日记正文不能为空');
      await request(`/api/journals/${encodeURIComponent(journal.id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: titleInput.value.trim() || '无标题日记', text, memoryPermission: memory.checked }) });
      toast('日记已保存'); renderJournal(); guideEvent('journal-saved');
    }));
    settings.append(actions); body.replaceChildren(settings);
    guideEvent('journal-editor-opened', { id: journal.id });
  }

  async function renderJournal() {
    state.tab = 'journal'; updateTabs();
    const list = listShell('日记', '搜索随记或日记', renderJournal);
    const selectLabel = hasArticle ? '全选本次高亮' : '全选随记';
    const selectAll = button(selectLabel, 'sp-select-all', () => {
      const checks = [...list.querySelectorAll(hasArticle ? 'input[type="checkbox"][data-current="1"]' : 'input[type="checkbox"]')];
      if (!checks.length) return toast(hasArticle ? '这次阅读还没有可整理的高亮' : '当前没有可选择的随记');
      const shouldSelect = checks.some((check) => !check.checked);
      checks.forEach((check) => { check.checked = shouldSelect; });
      selectAll.textContent = shouldSelect ? '取消全选' : selectLabel;
      guideEvent('journal-selection', { count: shouldSelect ? checks.length : 0 });
    });
    selectAll.disabled = true;
    const titleRow = body.querySelector('.sp-list-title-row');
    if (titleRow) {
      if (hasArticle) titleRow.append(button('去日记库整理', 'sp-secondary', () => openJournalWorkspace()));
      titleRow.append(selectAll);
    }
    list.append(el('div', 'sp-empty', '正在读取记录…'));
    try {
      const library = await loadLibrary();
      list.replaceChildren();
      const query = state.query.toLowerCase();
      const journals = (library.journals || []).filter((item) => `${item.title} ${item.text}`.toLowerCase().includes(query));
      const notes = (library.notes || []).filter((item) => `${item.content_title || ''} ${item.text}`.toLowerCase().includes(query));
      const articleNotes = hasArticle ? notes.filter((item) => {
        const key = item.content_id || item.article;
        return key === article.content_id || key === article.id || item.article === article.id;
      }) : notes;
      const marked = articleNotes.filter((item) => item.record_mode === 'highlight');
      const currentNotes = hasArticle ? (marked.length ? marked : articleNotes) : notes;
      selectAll.disabled = currentNotes.length === 0;
      list.append(el('div', 'sp-section-label', `日记 · ${journals.length}`));
      journals.forEach((item) => {
        const card = el('article', 'sp-card');
        card.append(el('div', 'sp-card-title', item.title), el('div', 'sp-card-copy', item.text), el('div', 'sp-meta', `${item.date || ''} ${item.time || ''}`));
        const actions = el('div', 'sp-card-actions');
        actions.append(button('编辑日记', '', () => editJournal(item)), button('删除日记', '', async () => { await request(`/api/journals/${encodeURIComponent(item.id)}`, { method: 'DELETE' }); toast('日记已删除'); renderJournal(); }));
        card.append(actions); list.append(card);
      });
      if (hasArticle) list.append(el('div', 'sp-section-label', `本次高亮 · ${currentNotes.length}`));
      else list.append(el('div', 'sp-section-label', `随记 · ${notes.length}`));
      const master = el('input');
      master.type = 'checkbox';
      master.disabled = currentNotes.length === 0;
      master.setAttribute('aria-label', selectLabel);
      const bar = el('label', 'sp-select-all-bar');
      bar.append(master, document.createTextNode(selectLabel));
      const syncMaster = () => {
        const checks = [...list.querySelectorAll('input[type="checkbox"][data-current="1"]')];
        const checked = checks.filter((node) => node.checked).length;
        master.checked = checks.length > 0 && checked === checks.length;
        master.indeterminate = checked > 0 && checked < checks.length;
        selectAll.textContent = master.checked ? '取消全选' : selectLabel;
      };
      master.addEventListener('change', () => {
        list.querySelectorAll('input[type="checkbox"][data-current="1"]').forEach((node) => { node.checked = master.checked; });
        selectAll.textContent = master.checked ? '取消全选' : selectLabel;
        guideEvent('journal-selection', { count: master.checked ? currentNotes.length : 0 });
      });
      selectAll.addEventListener('click', syncMaster);
      list.append(bar);
      const visibleNotes = hasArticle ? currentNotes : notes;
      visibleNotes.forEach((item) => {
        const current = !hasArticle || currentNotes.includes(item);
        if (hasArticle && !current) return;
        const card = el('article', 'sp-card sp-check');
        const check = el('input'); check.type = 'checkbox'; check.value = item.id; check.dataset.current = '1'; check.setAttribute('aria-label', `选择随记：${item.text.slice(0, 20)}`);
        check.addEventListener('change', () => {
          syncMaster();
          guideEvent('journal-selection', { count: [...list.querySelectorAll('input[type="checkbox"][data-current="1"]:checked')].length });
        });
        const copy = el('div'); copy.style.flex = '1';
        copy.append(el('div', 'sp-card-title', item.record_mode === 'highlight' ? '原文标记' : (item.content_title || '阅读随记')), el('div', 'sp-card-copy', item.text), el('div', 'sp-meta', `${item.date || ''} ${item.time || ''}`));
        copy.append(button('编辑随记', 'sp-note-action', () => editNote(item)));
        card.append(check, copy); list.append(card);
      });
      if (hasArticle && !currentNotes.length) list.append(el('div', 'sp-empty', '这次阅读还没有可整理的高亮。在原文里选中文字，点「高亮并记下」。'));
      else if (!journals.length && !notes.length) list.append(el('div', 'sp-empty', query ? '没有匹配的记录。' : '在对话里点击“记下来”，随记会出现在这里。'));
      const generate = el('div', 'sp-generate');
      generate.append(el('span', '', '选择随记后生成草稿，确认后才保存'));
      generate.append(button('整理成日记', 'sp-primary', async (event) => {
        const selected = [...list.querySelectorAll('input[type="checkbox"][data-current="1"]:checked')].map((node) => notes.find((item) => item.id === node.value)).filter(Boolean);
        if (!selected.length) return toast('请先选择随记');
        const actionButton = event.currentTarget;
        actionButton.disabled = true;
        generate.querySelector('.sp-draft')?.remove();
        try {
          const transcript = state.messages.filter((item) => item.id && (item.role === 'user' || item.role === 'assistant')).map((item) => ({ id: item.id, role: item.role, content: item.text }));
          const draft = await request('/api/journal/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notes: selected, conversations: [], transcript }) });
          const box = el('div', 'sp-draft');
          box.append(el('h3', '', draft.title || '日记草稿'), el('p', 'sp-card-copy', draft.body || ''), el('p', 'sp-meta', '这是草稿，确认后才会写入日记库。'));
          const row = el('div', 'sp-card-actions');
          row.append(button('确认保存', 'sp-primary', async (saveEvent) => {
            const saveButton = saveEvent.currentTarget;
            saveButton.disabled = true;
            try {
              const saved = await request('/api/journals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: draft.title, text: draft.body, sources: selected.map((item) => item.id), memoryPermission: false, isDemo: selected.some((item) => item.isDemo) }) });
              if (saved.ok !== true) throw new Error('服务器未确认日记');
              toast('日记已保存');
              guideEvent('journal-generated');
              renderJournal();
            } catch (error) {
              toast(error.message);
              saveButton.disabled = false;
            }
          }), button('放弃草稿', '', () => box.remove()));
          box.append(row);
          generate.append(box);
        } catch (error) { toast(error.message); }
        actionButton.disabled = false;
      }));
      const workspaceLink = el('a', 'sp-secondary', '去阅读空间整理');
      workspaceLink.href = '/library';
      generate.append(workspaceLink);
      body.append(generate);
      guideEvent('journal-loaded', { notes: notes.length, journals: journals.length });
    } catch (error) { list.replaceChildren(el('div', 'sp-empty', error.message)); }
  }

  async function renderSettings() {
    state.tab = 'settings'; updateTabs();
    body.replaceChildren(el('div', 'sp-empty', '正在读取交流偏好…'));
    try {
      const status = await request('/api/state');
      const prefs = status.preferences || {};
      body.replaceChildren();
      const form = el('form', 'sp-settings'); form.append(el('h3', '', '交流偏好'));
      const selectField = (label, name, values, current) => {
        const field = el('label', 'sp-field'); field.append(label);
        const select = el('select'); select.name = name;
        values.forEach((value) => { const option = el('option', '', value); option.value = value; option.selected = value === current; select.append(option); });
        field.append(select); return field;
      };
      form.append(selectField('语气', 'tone', ['自然随意', '温和细腻', '直接简洁'], prefs.tone || '自然随意'));
      form.append(selectField('回复长度', 'reply_length', ['简短', '适中', '详细'], prefs.reply_length || '简短'));
      form.append(selectField('追问频率', 'follow_up_frequency', ['较少', '适中', '较多'], prefs.follow_up_frequency || '较少'));
      const interestsField = el('label', 'sp-field'); interestsField.append('阅读兴趣');
      const interests = el('input'); interests.type = 'text'; interests.name = 'reading_interests'; interests.value = prefs.reading_interests || ''; interestsField.append(interests); form.append(interestsField);
      const memoryLabel = el('label', 'sp-toggle'); const memory = el('input'); memory.type = 'checkbox'; memory.name = 'memory_permission'; memory.checked = !!prefs.memory_permission; memoryLabel.append(memory, '允许书友引用已保存的随记'); form.append(memoryLabel);
      const suggestSection = el('section', 'sp-model-settings');
      suggestSection.append(el('h4', '', '偏好建议'));
      suggestSection.append(el('p', 'sp-field-help', '根据知乎创作标题和本机阅读记录给出建议。一键配置后才会保存。'));
      const suggestStatus = el('p', 'sp-field-help', '');
      const suggestActions = el('div', 'sp-settings-actions');
      const suggestButton = button('获取偏好建议', 'sp-secondary', async () => {
        suggestButton.disabled = true;
        suggestStatus.textContent = '正在读取阅读记录…';
        try {
          const data = await request('/api/preferences/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
          const suggestion = data.suggestion || {};
          if (form.tone) form.tone.value = suggestion.tone || form.tone.value;
          if (form.reply_length) form.reply_length.value = suggestion.reply_length || form.reply_length.value;
          if (form.follow_up_frequency) form.follow_up_frequency.value = suggestion.follow_up_frequency || form.follow_up_frequency.value;
          if (form.reading_interests) form.reading_interests.value = suggestion.reading_interests || '';
          suggestStatus.textContent = data.test_mode ? `测试建议：${data.message || suggestion.reason || ''}` : (suggestion.reason || data.message || '建议已填入，确认后保存。');
          applySuggestion.hidden = false;
        } catch (error) {
          suggestStatus.textContent = error.message;
        }
        suggestButton.disabled = false;
      });
      const applySuggestion = button('一键配置并保存', 'sp-primary', async () => {
        applySuggestion.disabled = true;
        try {
          await request('/api/preferences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tone: form.tone.value, reply_length: form.reply_length.value, follow_up_frequency: form.follow_up_frequency.value, reading_interests: form.reading_interests.value, memory_permission: form.memory_permission.checked }) });
          toast('偏好建议已保存');
          guideEvent('preferences-saved');
          setTab('chat');
        } catch (error) {
          toast(error.message);
          applySuggestion.disabled = false;
        }
      });
      applySuggestion.hidden = true;
      suggestActions.append(suggestButton, applySuggestion);
      suggestSection.append(suggestStatus, suggestActions);
      form.append(suggestSection);
      const modelSection = el('section', 'sp-model-settings');
      modelSection.append(el('h4', '', '模型'));
      const modelText = status.model?.test_mode
        ? '当前是测试模型，不是真实的 DeepSeek 回复。密钥写在本机 .env，这个页面不能修改服务器密钥。'
        : (status.model?.configured
          ? `已配置 ${status.model.model}。密钥只在本机 .env，页面不会显示或改写密钥。`
          : '尚未配置模型密钥。请在本机 .env 填写 DEEPSEEK_API_KEY 后重启服务。');
      modelSection.append(el('p', 'sp-field-help', modelText));
      form.append(modelSection);
      const actions = el('div', 'sp-settings-actions'); actions.append(button('返回', 'sp-secondary', () => setTab('chat')));
      const save = button('保存偏好', 'sp-primary'); save.type = 'submit'; actions.append(save); form.append(actions);
      form.addEventListener('submit', async (event) => {
        event.preventDefault(); save.disabled = true;
        try {
          await request('/api/preferences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tone: form.tone.value, reply_length: form.reply_length.value, follow_up_frequency: form.follow_up_frequency.value, reading_interests: form.reading_interests.value, memory_permission: form.memory_permission.checked }) });
          toast('交流偏好已保存'); guideEvent('preferences-saved'); setTab('chat');
        } catch (error) { toast(error.message); save.disabled = false; }
      });
      body.append(form);
      guideEvent('settings-opened', { configured: !!status.model?.configured });
    } catch (error) { body.replaceChildren(el('div', 'sp-empty', error.message)); }
  }

  const highlightKey = `samepage-highlights-${articleId}`;
  const highlighted = new Set();
  let pendingRange = null;
  const markButton = button('高亮并记下', 'sp-mark-selection', () => applyMark());
  markButton.hidden = true;
  markButton.setAttribute('aria-label', '把选中原文涂黄高亮，并记入本次随记');
  document.body.append(markButton);

  function readHighlights() {
    try { return JSON.parse(sessionStorage.getItem(highlightKey) || '[]'); } catch { return []; }
  }
  function unwrapMark(mark) {
    const text = mark.textContent || '';
    mark.replaceWith(document.createTextNode(text));
  }
  function textOffset(root, range) {
    const before = document.createRange();
    before.selectNodeContents(root);
    before.setEnd(range.startContainer, range.startOffset);
    return before.toString().length;
  }
  function rangeFromOffset(root, offset, length) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let seen = 0;
    let startNode = null;
    let startAt = 0;
    let node;
    while ((node = walker.nextNode())) {
      const next = seen + node.textContent.length;
      if (!startNode && offset >= seen && offset < next) {
        startNode = node;
        startAt = offset - seen;
      }
      if (startNode && offset + length <= next) {
        const range = document.createRange();
        range.setStart(startNode, startAt);
        range.setEnd(node, offset + length - seen);
        return range;
      }
      seen = next;
    }
    return null;
  }
  function tagMarks(marks, link) {
    marks.forEach((mark) => {
      if (link?.noteId) mark.dataset.noteId = link.noteId;
      if (link?.highlightId) mark.dataset.highlightId = link.highlightId;
    });
  }
  function wrapRange(range) {
    const walker = document.createTreeWalker(bodyNode, NodeFilter.SHOW_TEXT);
    const segments = [];
    const created = [];
    let node;
    while ((node = walker.nextNode())) {
      if (!node.parentElement || node.parentElement.closest('mark.sp-reader-highlight') || !range.intersectsNode(node)) continue;
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : node.textContent.length;
      if (end > start) segments.push({ node, start, end });
    }
    segments.reverse().forEach(({ node: textNode, start, end }) => {
      if (!textNode.isConnected) return;
      if (end < textNode.textContent.length) textNode.splitText(end);
      const markedText = start ? textNode.splitText(start) : textNode;
      const mark = document.createElement('mark');
      mark.className = 'sp-reader-highlight';
      mark.setAttribute('data-samepage-highlight', 'true');
      markedText.parentNode.insertBefore(mark, markedText);
      mark.append(markedText);
      created.push(mark);
    });
    return created;
  }
  function restoreHighlights() {
    readHighlights().forEach((item) => {
      const entry = typeof item === 'string' ? { text: item } : item;
      const text = entry?.text;
      if (!text) return;
      if (entry.noteId && bodyNode.querySelector(`mark[data-note-id="${entry.noteId}"]`)) return;
      let range = Number.isInteger(entry.offset) ? rangeFromOffset(bodyNode, entry.offset, text.length) : null;
      if (!range || range.toString() !== text) {
        const flat = bodyNode.textContent || '';
        let from = 0;
        range = null;
        while (from <= flat.length) {
          const at = flat.indexOf(text, from);
          if (at < 0) break;
          const candidate = rangeFromOffset(bodyNode, at, text.length);
          const taken = candidate && [...bodyNode.querySelectorAll('mark.sp-reader-highlight')].some((mark) => candidate.intersectsNode(mark));
          if (candidate && !taken) { range = candidate; break; }
          from = at + 1;
        }
      }
      if (!range) return;
      tagMarks(wrapRange(range), { noteId: entry.noteId || '', highlightId: entry.highlightId || '' });
    });
  }
  function placeMarkButton(range) {
    const rect = range.getBoundingClientRect();
    markButton.hidden = false;
    const width = Math.max(108, markButton.offsetWidth || 108);
    markButton.style.left = `${Math.min(window.innerWidth - width - 8, Math.max(8, rect.left))}px`;
    markButton.style.top = `${Math.max(8, rect.top - 40)}px`;
  }
  async function applyMark() {
    const range = pendingRange?.cloneRange();
    const text = range?.toString().replace(/\s+/g, ' ').trim().slice(0, 3000) || '';
    if (!text || !range) return;
    if ([...bodyNode.querySelectorAll('mark.sp-reader-highlight')].some((mark) => range.intersectsNode(mark))) {
      toast('这处文字已经标过了');
      return;
    }
    const offset = textOffset(bodyNode, range);
    const created = wrapRange(range);
    if (!created.length) return;
    state.selection = text;
    markButton.hidden = true;
    window.getSelection()?.removeAllRanges();
    pendingRange = null;
    const wasOpen = side.classList.contains('sp-open');
    openPanel();
    if (!wasOpen) setTab('chat');
    else if (state.tab === 'chat') {
      const context = body.querySelector('.sp-context');
      if (context) context.innerHTML = `<strong>已选中第 ${state.paragraph || '—'} 段</strong> · ${text.slice(0, 42)}`;
    }
    try {
      const saved = await request('/api/notes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, content_id: article.content_id, article: article.id, content_title: article.title, content_url: article.url, record_mode: 'highlight', is_demo: true, anchor_offset: offset }),
      });
      tagMarks(created, { noteId: saved.note_id, highlightId: saved.highlight_id });
      const stored = readHighlights().filter((item) => !(item && item.noteId === saved.note_id));
      stored.push({ noteId: saved.note_id, highlightId: saved.highlight_id || '', text, offset });
      sessionStorage.setItem(highlightKey, JSON.stringify(stored.slice(-40)));
      toast('已在原文标出，并记入本次随记');
      guideEvent('note-saved', { role: 'highlight', content_id: article.content_id });
    } catch (error) {
      created.forEach(unwrapMark);
      bodyNode.normalize();
      toast(error.message || '摘录没有保存，高亮已撤下');
    }
    guideEvent('highlight-marked', { length: text.length });
  }

  if (hasArticle) {
    restoreHighlights();
    document.addEventListener('selectionchange', () => {
      const selection = getSelection();
      const text = selection?.toString().trim();
      if (!text || !bodyNode.contains(selection.anchorNode)) return;
      state.selection = text.slice(0, 3000);
      const parent = selection.anchorNode.nodeType === 1 ? selection.anchorNode : selection.anchorNode.parentElement;
      const paragraph = parent?.closest('p,li,blockquote,h2');
      state.paragraph = paragraph ? [...bodyNode.querySelectorAll('p,li,blockquote,h2')].indexOf(paragraph) + 1 : null;
      const context = body.querySelector('.sp-context');
      if (state.tab === 'chat' && context) context.innerHTML = `<strong>已选中第 ${state.paragraph || '—'} 段</strong> · ${state.selection.slice(0, 42)}`;
    });
    document.addEventListener('mouseup', () => {
      const selection = window.getSelection();
      if (!selection?.rangeCount || !selection.toString().trim()) return;
      const range = selection.getRangeAt(0);
      if (!bodyNode.contains(range.commonAncestorContainer)) return;
      pendingRange = range.cloneRange();
      placeMarkButton(range);
    });
    document.addEventListener('mousedown', (event) => {
      if (!markButton.contains(event.target)) markButton.hidden = true;
    });
  }

  if (hasArticle && article.is_demo && !document.getElementById('samepage-demo-banner')) {
    document.body.prepend(el('div', 'samepage-demo-banner', '演示文章：正文、热搜和评论是静态展示，不是知乎实时数据。'));
  }
  if (hasArticle) {
    const savedCompanion = readJson(companionStorageKey());
    if (savedCompanion?.messages?.length) {
      state.messages = savedCompanion.messages;
      state.selection = savedCompanion.selection || '';
      state.paragraph = savedCompanion.paragraph ?? null;
      if (savedCompanion.session) state.session = savedCompanion.session;
    } else addMessage('assistant', `我们现在一起看《${article.title}》。选中一句话，点「高亮并记下」，原文会涂黄并记入随记。`);
    request('/api/history', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...article, isDemo: true }) })
      .then((data) => { if (data.ok !== true) toast('浏览记录未能保存，可以刷新重试。'); })
      .catch(() => toast('浏览记录未能保存，可以刷新重试。'));
  } else {
    addMessage('assistant', '书友在这里。打开一篇文章后，可以边读边标记。浏览和日记也可以直接看。');
  }
  setTab('chat');

  const searchInput = document.querySelector('#searchInput');
  const submitSearch = () => searchZhihu(searchInput?.value || '');
  if (searchInput) {
    searchInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault(); event.stopImmediatePropagation(); submitSearch();
    }, true);
  }
  document.addEventListener('click', (event) => {
    const hotItem = event.target.closest('.hot-item');
    if (hotItem) {
      event.preventDefault();
      event.stopPropagation();
      const query = hotItem.querySelector('.t')?.textContent || hotItem.textContent;
      if (searchInput) searchInput.value = query.trim();
      searchZhihu(query);
    }
  }, true);
  const searchIcon = document.querySelector('.search-ico');
  if (searchIcon && !searchIcon.closest('.search-submit')) {
    const searchButton = document.createElement('button');
    searchButton.type = 'button';
    searchButton.className = 'search-submit';
    searchButton.setAttribute('aria-label', '搜索');
    searchIcon.replaceWith(searchButton);
    searchButton.append(searchIcon);
    searchButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      submitSearch();
    });
  }
  const messageTool = document.querySelector('.top-right .tool');
  if (messageTool && !document.querySelector('.sp-space-link')) {
    const spaceLink = document.createElement('a');
    spaceLink.className = 'tool sp-space-link';
    spaceLink.href = '/library';
    spaceLink.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg><span>书友空间</span>';
    messageTool.parentElement.insertBefore(spaceLink, messageTool);
  }
  if (new URLSearchParams(location.search).get('companion') === '1') openPanel();

  function restoreSelectedText(text) {
    if (!hasArticle || !bodyNode || !text) return;
    const needle = text.slice(0, 80);
    const walker = document.createTreeWalker(bodyNode, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const index = node.textContent.indexOf(needle);
      if (index < 0) continue;
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, Math.min(node.textContent.length, index + text.length));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      state.selection = text;
      break;
    }
  }

  function resetExpandedPanel(panelState) {
    side.classList.remove('sp-expanding');
    document.body.classList.remove('sp-leaving');
    side.style.right = '';
    side.style.bottom = '';
    side.style.maxWidth = '';
    side.style.maxHeight = '';
    side.style.borderRadius = '';
    side.style.width = panelState?.width || '';
    side.style.height = panelState?.height || '';
  }

  const arrival = readJson('samepage-handoff');
  if (hasArticle && arrival?.articleId === articleId && Array.isArray(arrival.highlights) && arrival.highlights.length && !readHighlights().length) {
    try { sessionStorage.setItem(highlightKey, JSON.stringify(arrival.highlights)); } catch { /* Existing page marks remain. */ }
    restoreHighlights();
  }
  if (hasArticle && arrival?.restoreCompanion && arrival.articleId === articleId) {
    resetExpandedPanel(arrival.companionPanelState);
    if (arrival.selectedText) state.selection = arrival.selectedText;
    if (arrival.paragraph) state.paragraph = arrival.paragraph;
    if (arrival.companionPanelState?.open !== false) openPanel();
    if (arrival.companionPanelState?.tab) setTab(arrival.companionPanelState.tab);
    window.requestAnimationFrame(() => {
      window.scrollTo(0, arrival.articleScrollPosition || 0);
      restoreSelectedText(state.selection);
      const context = body.querySelector('.sp-context');
      if (state.tab === 'chat' && context && state.selection) context.innerHTML = `<strong>已选中第 ${state.paragraph || '—'} 段</strong> · ${state.selection.slice(0, 42)}`;
    });
    arrival.restoreCompanion = false;
    try { sessionStorage.setItem('samepage-handoff', JSON.stringify(arrival)); } catch { /* The restored page is already visible. */ }
  }

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    const saved = readJson('samepage-handoff');
    resetExpandedPanel(saved?.companionPanelState);
    if (hasArticle && saved?.restoreCompanion && saved.articleId === articleId) {
      if (saved.companionPanelState?.open !== false) openPanel();
      window.scrollTo(0, saved.articleScrollPosition || 0);
      saved.restoreCompanion = false;
      try { sessionStorage.setItem('samepage-handoff', JSON.stringify(saved)); } catch { /* Scroll and panel are already restored. */ }
    }
  });
})();
