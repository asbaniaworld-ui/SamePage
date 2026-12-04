(function installJournalMode(global) {
  const originalRenderWork = global.renderWork;
  const originalUpdateMaterials = global.updateMaterials;
  const originalEditorSources = global.editorSources;
  const originalShowDetail = global.showDetail;

  function conversationTerms() {
    return (work?.refQuery || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  }

  function matchingConversations() {
    const terms = conversationTerms();
    return readingConversations.filter((conversation) => {
      const haystack = [conversation.title, conversation.source?.title, ...conversation.messages.map((message) => message.content)].join(' ').toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }

  function conversationPreview(conversation) {
    const firstUser = conversation.messages.find((message) => message.role === 'user');
    return firstUser?.content || conversation.messages[0]?.content || '';
  }

  function appendConversationMaterials() {
    const list = $('material-list');
    if (!list || !work) return;
    const rows = matchingConversations();
    const selected = new Set(work.selectedConversations || []);
    const section = document.createElement('section');
    section.className = 'conversation-materials';
    section.innerHTML = `<div class="material-section-label"><b>阅读对话 · ${rows.length} 段</b><span class="demo-badge">演示对话</span></div>${rows.map((conversation) => `
      <div class="note-choice conversation-choice">
        <input type="checkbox" data-conversation-material="${esc(conversation.sessionId)}" aria-label="选择阅读对话 ${esc(conversation.title)}" ${selected.has(conversation.sessionId) ? 'checked' : ''}>
        <div><small>${esc(new Date(conversation.startedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }))} · ${conversation.messages.length} 条消息</small>
        <p><b>${esc(conversation.title)}</b></p><small>${esc(conversationPreview(conversation))}</small>
        <button class="plain" type="button" data-action="open-reading-conversation" data-session-id="${esc(conversation.sessionId)}">展开完整消息 ${icon('right')}</button></div>
      </div>`).join('') || `<p class="muted" style="padding:12px 6px">${esc(readingConversationsError || '没有匹配的阅读对话。')}</p>`}`;
    list.appendChild(section);
    section.querySelectorAll('[data-conversation-material]').forEach((input) => {
      input.onchange = () => {
        const id = input.dataset.conversationMaterial;
        work.selectedConversations = input.checked ? [...new Set([...(work.selectedConversations || []), id])] : (work.selectedConversations || []).filter((value) => value !== id);
        updateMaterials();
      };
    });
    const noteCount = selectedNotes().length;
    const conversationCount = selectedReadingConversations().length;
    $('material-count').textContent = work.choosing ? `已选择 ${noteCount} 条随记 · ${conversationCount} 段对话` : `已引用 ${noteCount} 条随记 · ${conversationCount} 段对话${work.pendingRefs.length ? ' · 待引用 ' + work.pendingRefs.length + ' 条' : ''}`;
    const confirm = $('material-confirm');
    if (confirm && work.choosing) confirm.disabled = !!work.activeReply || (!noteCount && !conversationCount);
    const generateButton = document.querySelector('[data-action="generate"]');
    if (generateButton) generateButton.disabled = !!work.activeReply || !!work.generating || work.choosing || !hasJournalMaterial();
  }

  global.updateMaterials = function updateJournalMaterials() {
    originalUpdateMaterials();
    $('material-list')?.querySelectorAll('[data-material]').forEach(input => {
      const note = data.notes.find(item => item.id === input.dataset.material);
      const detail = note && noteReadingDetail(note);
      if (!detail) return;
      const badge = document.createElement('small');
      badge.className = 'demo-badge';
      badge.textContent = detail.kind === 'conversation' ? `含对话 · ${detail.messages.length} 条` : '句子评论';
      input.nextElementSibling?.prepend(badge);
    });
    appendConversationMaterials();
  };

  global.renderWork = function renderJournalWork() {
    originalRenderWork();
    const title = document.querySelector('.materials-top h2');
    if (title) title.textContent = '整理素材';
    const hint = document.querySelector('.materials-tools .muted');
    if (hint) hint.textContent = '关键词可搜索随记和阅读对话';
    const button = document.querySelector('[data-action="generate"]');
    if (button) button.innerHTML = `${icon('spark')} ${work.generating ? '正在整理…' : work.draft === null ? '整理成日记' : '重新整理日记'}`;
    if (work.generationError) {
      const composer = document.querySelector('.composer');
      composer.insertAdjacentHTML('afterbegin', `<div class="generation-error" role="alert">${esc(work.generationError)} <button class="plain" data-action="generate" type="button">重试</button></div>`);
    }
  };

  function journalNotes() {
    return selectedNotes().map((note) => {
      const article = source(note);
      return { id: note.id, text: note.text, ...(article ? { source: { title: article.title, summary: article.text } } : {}) };
    });
  }

  function journalConversations() {
    return [...noteConversationMaterials(selectedNotes()), ...selectedReadingConversations().map((conversation) => ({
      sessionId: conversation.sessionId, title: conversation.title,
      ...(conversation.source ? { source: { title: conversation.source.title, summary: conversation.source.summary } } : {}),
      messages: conversation.messages.map(({ id, role, content }) => ({ id, role, content })),
    }))];
  }

  function journalTranscript() {
    return work.messages.filter((message) => message.role === 'user' || (message.role === 'assistant' && message.status === 'complete'))
      .map((message, index) => ({ id: message.id || `journal-${work.sessionId}-${index}`, role: message.role, content: message.text }));
  }

  global.generate = async function generateJournal() {
    if (!work || work.choosing || work.activeReply || work.generating) return;
    if (!hasJournalMaterial()) { toast('请先补充一句自己的想法，或选择一条素材。'); return; }
    if (work.draft !== null && work.dirty && !confirm('重新整理会覆盖当前手动修改过的草稿，继续吗？')) return;
    const session = work;
    session.generating = true;
    session.generationError = '';
    renderWork();
    try {
      const response = await fetch('/api/journal/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: journalNotes(), conversations: journalConversations(), transcript: journalTranscript() }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message || '日记生成失败，可以重试。');
      if (!result || typeof result.title !== 'string' || !result.title.trim() || typeof result.body !== 'string' || !result.body.trim()) throw new Error('日记格式无效，可以重试。');
      if (work !== session) return;
      session.title = result.title.trim();
      session.draft = result.body.trim();
      session.draftSources = selectedNotes().map((note) => note.id);
      session.draftSourceRefs = [
        ...selectedNotes().map((note) => ({ type: 'note', id: note.id })),
        ...selectedReadingConversations().map((conversation) => ({ type: 'conversation', sessionId: conversation.sessionId, messageIds: conversation.messages.map((message) => message.id) })),
      ];
      session.draftHasDemoSources = selectedNotes().some((note) => note.isDemo) || selectedReadingConversations().some((conversation) => conversation.isDemo);
      session.draftAdditions = session.additions.length > 0;
      session.dirty = false;
      session.editorEntry = 'draft';
      session.messages.push({ role: 'interface', label: '日记整理', text: 'AI 已生成草稿，可修改后确认保存。' });
      view = 'editor';
      render();
      window.scrollTo(0, 0);
    } catch (error) {
      if (work === session) {
        session.generationError = error instanceof TypeError ? '连接中断，原对话、素材和草稿均已保留。' : error.message;
        renderWork();
      }
    } finally {
      if (work === session) session.generating = false;
      if (work === session && view === 'work') renderWork();
    }
  };

  function conversationSourceRefs(refs) {
    return (refs || []).filter((ref) => ref?.type === 'conversation' && readingConversations.some((conversation) => conversation.sessionId === ref.sessionId));
  }

  global.editorSources = function journalEditorSources(ids, added) {
    const base = originalEditorSources(ids, added);
    const saved = work?.editorEntry && work.editorEntry !== 'draft' ? data.journals.find((journal) => journal.id === work.editorEntry) : null;
    const refs = conversationSourceRefs(saved?.sourceRefs || work?.draftSourceRefs);
    if (!refs.length) return base;
    return base + `<details class="document-sources"><summary>阅读对话 · ${refs.length} 段</summary>${refs.map((ref) => {
      const conversation = readingConversations.find((item) => item.sessionId === ref.sessionId);
      return `<button class="source-preview" type="button" data-action="open-reading-conversation" data-session-id="${esc(ref.sessionId)}"><span class="muted">演示对话 · ${conversation.messages.length} 条消息</span><p>${esc(conversation.title)}</p></button>`;
    }).join('')}</details>`;
  };

  global.save = function saveJournalWithSources() {
    if (!work?.draft?.trim()) return;
    const journal = { id: uid(), date: work.date, time: timeNow(), title: work.title.trim() || '无标题日记', text: work.draft.trim(), sources: work.draftSources || [], sourceRefs: work.draftSourceRefs || [], durationSeconds: Math.max(0, Math.round((Date.now() - work.startedAt) / 1000)), savedAt: new Date().toISOString() };
    if (work.draftHasDemoSources) journal.hasDemoSources = true;
    if (!persistLibraryChange((state) => ({ ...state, journals: [{ ...journal, sources: journal.sources.filter((id) => state.notes.some((note) => note.id === id)), sourceRefs: journal.sourceRefs.filter((ref) => ref.type === 'conversation' || state.notes.some((note) => note.id === ref.id)) }, ...state.journals] }))) { toast('本地保存失败，请检查浏览器存储权限。'); return; }
    work = null; view = 'library'; calendarOpen = true; filter = 'journal'; query = ''; calendarDate = journal.date; calendarMonth = journal.date.slice(0, 7); render(); window.scrollTo(0, 0); showDetail('journal', journal.id); showShareCard(journal.id);
  };

  function showReadingConversation(sessionId) {
    const conversation = readingConversations.find((item) => item.sessionId === sessionId);
    if (!conversation) { toast('原阅读对话暂时不可用。'); return; }
    if (modal && modal.kind !== 'conversation') detailStack.push({ ...modal, scroll: $('overlay').querySelector('.modal-body')?.scrollTop || 0 });
    modal = { kind: 'conversation', id: sessionId };
    const messages = conversation.messages.map((message) => `<div class="msg ${message.role === 'user' ? 'user' : ''}"><small>${message.role === 'user' ? '我' : '阅读书友'} · ${esc(new Date(message.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }))}</small><div class="bubble">${esc(message.content)}</div></div>`).join('');
    openModal(`${modalHead('阅读对话')}<div class="muted">演示对话 · sessionId: ${esc(conversation.sessionId)}</div><h2 class="detail-title">${esc(conversation.title)}</h2><div class="chat conversation-source-detail">${messages}</div>`);
  }
  global.showReadingConversation = showReadingConversation;

  global.showDetail = function showJournalDetail(kind, id, push = true) {
    originalShowDetail(kind, id, push);
    if (kind === 'note') {
      const note = data.notes.find(item => item.id === id);
      const detail = note && noteReadingDetail(note);
      const body = $('overlay').querySelector('.modal-body');
      if (!detail || !body) return;
      const comment = body.querySelector('.detail-text');
      if (detail.kind === 'conversation') {
        const section = document.createElement('section');
        section.className = 'detail-section';
        section.innerHTML = `<h3>即聊即记 · 完整对话</h3><div class="chat">${detail.messages.map(message =>
          `<div class="msg ${message.role === 'user' ? 'user' : ''}"><small>${message.role === 'user' ? '我' : '阅读书友'}</small><div class="bubble">${esc(message.content)}</div></div>`).join('')}</div>`;
        comment?.replaceWith(section);
      }
      const card = body.querySelector('.article-source');
      const article = source(note);
      const anchor = detail.anchor;
      if (card && article?.platform === 'zhihu' && anchor?.text) {
        card.querySelector('small').textContent = (anchor.scope === 'summary' ? '摘要摘句' : '原文摘句') + ' · ' + anchor.text;
        card.removeAttribute('data-detail');
        card.onclick = () => openReferencedZhihuArticle(article, anchor);
      }
      return;
    }
    if (kind !== 'journal') return;
    const journal = data.journals.find((item) => item.id === id);
    const refs = conversationSourceRefs(journal?.sourceRefs);
    if (!refs.length) return;
    const body = $('overlay').querySelector('.modal-body');
    const actions = body?.querySelector('.row-buttons');
    const section = document.createElement('div');
    section.className = 'detail-section';
    section.innerHTML = `<h3>关联阅读对话</h3>${refs.map((ref) => {
      const conversation = readingConversations.find((item) => item.sessionId === ref.sessionId);
      return `<button class="item" type="button" data-action="open-reading-conversation" data-session-id="${esc(ref.sessionId)}"><span class="item-body"><span class="meta">演示对话 · ${conversation.messages.length} 条消息</span><span class="item-title">${esc(conversation.title)}</span><span class="item-desc">${esc(conversationPreview(conversation))}</span></span>${icon('right')}</button>`;
    }).join('')}`;
    body.insertBefore(section, actions || null);
  };

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="open-reading-conversation"]');
    if (button) showReadingConversation(button.dataset.sessionId);
  });

  loadReadingConversations().then((items) => {
    readingConversations = items;
    readingConversationsError = '';
    if (view === 'work') renderWork();
  }).catch((error) => {
    readingConversationsError = error.message;
    if (view === 'work') renderWork();
  });
})(window);
