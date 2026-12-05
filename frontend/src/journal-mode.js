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
    document.querySelectorAll('[data-action="generate"]').forEach((button) => {
      button.disabled = !!work.activeReply || !!work.generating || !hasJournalMaterial();
    });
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
    const confirm = $('material-confirm');
    if (work.choosing && confirm) {
      const direct = document.createElement('button');
      direct.type = 'button';
      direct.className = 'secondary';
      direct.dataset.action = 'generate';
      direct.textContent = work.generating ? '正在整理…' : '直接整理日记';
      direct.disabled = !hasJournalMaterial() || work.generating;
      confirm.after(direct);
    }
    if (work.generationError) {
      const composer = document.querySelector('.composer');
      composer.insertAdjacentHTML('afterbegin', `<div class="generation-error" role="alert">${esc(work.generationError)} <button class="plain" data-action="generate" type="button">重试</button></div>`);
    }
  };

  function journalNotes() {
    return selectedNotes().filter((note) => !note.id.startsWith('conversation-')).map((note) => {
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

  function journalConversationRef(transcript) {
    if (!transcript.some((message) => message.role === 'user')) return [];
    return [{ type: 'journal-conversation', sessionId: work.sessionId, messages: transcript }];
  }

  global.generateJournalDraft = async function generateJournal() {
    if (!work || work.activeReply || work.generating) return;
    if (!hasJournalMaterial()) { toast('请先补充一句自己的想法，或选择一条素材。'); return; }
    if (work.draft !== null && work.dirty && !confirm('重新整理会覆盖当前手动修改过的草稿，继续吗？')) return;
    const session = work;
    const transcript = journalTranscript();
    const notes = selectedNotes();
    const readings = selectedReadingConversations();
    const payload = { notes: journalNotes(), conversations: journalConversations(), transcript };
    session.generating = true;
    session.generationError = '';
    renderWork();
    try {
      const response = await fetch('/api/journal/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message || '日记生成失败，可以重试。');
      if (!result || typeof result.title !== 'string' || !result.title.trim() || typeof result.body !== 'string' || !result.body.trim()) throw new Error('日记格式无效，可以重试。');
      if (work !== session) return;
      session.title = result.title.trim();
      session.draft = result.body.trim();
      session.draftSources = notes.map((note) => note.id);
      session.draftSourceRefs = [
        ...journalConversationRef(transcript),
        ...notes.map((note) => ({ type: 'note', id: note.id })),
        ...readings.map((conversation) => ({ type: 'conversation', sessionId: conversation.sessionId, messageIds: conversation.messages.map((message) => message.id) })),
      ];
      session.draftHasDemoSources = notes.some((note) => note.isDemo) || readings.some((conversation) => conversation.isDemo);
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
    return (refs || []).filter((ref) => ref?.type === 'journal-conversation'
      ? Array.isArray(ref.messages) && ref.messages.length
      : ref?.type === 'conversation' && readingConversations.some((conversation) => conversation.sessionId === ref.sessionId));
  }

  function resolveConversation(ref, journalTitle) {
    if (ref?.type === 'journal-conversation') {
      return { title: journalTitle?.trim() || '日记整理对话', messages: ref.messages, isJournal: true };
    }
    return readingConversations.find((item) => item.sessionId === ref?.sessionId);
  }

  global.editorSources = function journalEditorSources(ids) {
    const entryId = work?.editorEntry || libraryJournalId;
    const saved = entryId && entryId !== 'draft' ? data.journals.find((journal) => journal.id === entryId) : null;
    const refs = conversationSourceRefs(saved?.sourceRefs || work?.draftSourceRefs);
    if (!refs.length) return originalEditorSources(ids, false);
    const notes = (ids || []).filter((id) => data.notes.some((note) => note.id === id));
    const sources = document.createElement('template');
    sources.innerHTML = originalEditorSources(ids, false);
    const list = sources.content.querySelector('details');
    const readingRefs = refs.filter((ref) => ref.type === 'conversation');
    const journalRefs = refs.filter((ref) => ref.type === 'journal-conversation');
    const preview = (ref) => {
      const conversation = resolveConversation(ref, saved?.title || work?.title);
      return `<button class="source-preview" type="button" data-action="open-reading-conversation" data-session-id="${esc(ref.sessionId)}"><span class="muted">${conversation.messages.length} 条消息${conversation.isDemo ? ' · 演示' : ''}</span><p>${esc(conversation.title)}</p></button>`;
    };
    list.querySelector('summary').textContent = `关联随记 · ${notes.length + readingRefs.length} 条`;
    list.insertAdjacentHTML('beforeend', readingRefs.map(preview).join(''));
    const journalSection = journalRefs.length
      ? `<details class="document-sources"><summary>日记整理对话</summary>${journalRefs.map(preview).join('')}</details>` : '';
    return list.outerHTML + journalSection;
  };

  global.save = async function saveJournalWithSources(onSaved) {
    if (librarySaving || !work?.draft?.trim()) return;
    const sourceRefs = [
      ...journalConversationRef(journalTranscript()),
      ...(work.draftSourceRefs || []).filter((ref) => ref.type !== 'journal-conversation'),
    ];
    const journal = { id: (work.saveId ||= uid()), date: work.date, time: timeNow(), title: work.title.trim() || '无标题日记', text: work.draft.trim(), sources: work.draftSources || [], sourceRefs, durationSeconds: Math.max(0, Math.round((Date.now() - work.startedAt) / 1000)), savedAt: new Date().toISOString() };
    if (work.draftHasDemoSources) journal.hasDemoSources = true;
    if (!await persistLibraryChange((state) => ({ ...state, journals: [{ ...journal, sources: journal.sources.filter((id) => state.notes.some((note) => note.id === id)), sourceRefs: journal.sourceRefs.filter((ref) => ref.type !== 'note' || state.notes.some((note) => note.id === ref.id)) }, ...state.journals] }))) { toast('服务器未确认保存，可以重试。'); return; }
    if (onSaved) {
      onSaved();
      toast('日记已自动保存');
      return;
    }
    work = null; view = 'library'; calendarOpen = true; filter = 'journal'; query = ''; calendarDate = journal.date; calendarMonth = journal.date.slice(0, 7); render(); window.scrollTo(0, 0); showDetail('journal', journal.id); showShareCard(journal.id);
  };

  function showReadingConversation(sessionId) {
    const journal = data.journals.find((item) => item.id === (modal?.kind === 'journal' ? modal.id : work?.editorEntry || libraryJournalId));
    const ref = (journal?.sourceRefs || work?.draftSourceRefs || []).find((item) =>
      item.type === 'journal-conversation' && item.sessionId === sessionId);
    const conversation = resolveConversation(ref || { sessionId }, journal?.title || work?.title);
    if (!conversation) { toast('原阅读对话暂时不可用。'); return; }
    if (modal && modal.kind !== 'conversation') detailStack.push({ ...modal, scroll: $('overlay').querySelector('.modal-body')?.scrollTop || 0 });
    modal = { kind: 'conversation', id: sessionId };
    const messages = conversation.messages.map((message) => {
      const stamp = new Date(message.createdAt);
      const time = Number.isFinite(stamp.getTime()) ? ' · ' + stamp.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
      return `<div class="msg ${message.role === 'user' ? 'user' : ''}"><small>${message.role === 'user' ? '我' : '阅读书友'}${esc(time)}</small><div class="bubble">${esc(message.content)}</div></div>`;
    }).join('');
    const label = conversation.isJournal ? '整理日记对话' : '阅读对话';
    const header = conversation.isJournal
      ? `<div class="modal-head"><span class="muted" style="font-weight:600">${label}</span><button type="button" class="icon-button" data-action="detail-back" aria-label="关闭整理对话">${icon('close')}</button></div>`
      : modalHead(label);
    openModal(`${header}<h2 class="detail-title">${esc(conversation.title)}</h2>${conversation.isDemo ? '<div class="muted">演示对话</div>' : ''}<div class="chat conversation-source-detail">${messages}</div>`);
  }
  global.showReadingConversation = showReadingConversation;

  const journalSourcesState = new Map();

  function placeJournalSources(body, section, id) {
    const state = journalSourcesState.get(id) || { open: !matchMedia('(max-width: 680px)').matches, scroll: 0 };
    journalSourcesState.set(id, state);
    const layout = document.createElement('div');
    layout.className = 'journal-detail-layout';
    const sidebar = document.createElement('details');
    sidebar.className = 'journal-notes-sidebar';
    sidebar.open = state.open;
    sidebar.innerHTML = '<summary><span>关联随记</span></summary>';
    sidebar.querySelector('summary').insertAdjacentHTML('beforeend', icon('right'));
    section.querySelector('h3')?.remove();
    section.classList.add('journal-notes-list');
    section.setAttribute('aria-label', '关联随记列表');
    section.tabIndex = 0;
    sidebar.append(section);
    body.before(layout);
    layout.append(sidebar, body);
    section.scrollTop = state.scroll;
    sidebar.addEventListener('toggle', () => {
      state.open = sidebar.open;
      if (sidebar.open) section.scrollTop = state.scroll;
    });
    section.addEventListener('scroll', () => {
      if (sidebar.open) state.scroll = section.scrollTop;
    });
  }

  global.showDetail = function showJournalDetail(kind, id, push = true) {
    originalShowDetail(kind, id, push);
    if (kind === 'note') {
      const note = data.notes.find(item => item.id === id);
      const detail = note && noteReadingDetail(note);
      const body = $('overlay').querySelector('.modal-body');
      if (!detail || !body) return;
      const comment = body.querySelector('.detail-text');
      if (detail.kind === 'conversation') {
        if (note.id.startsWith('conversation-')) body.querySelector('[data-action="delete"]')?.remove();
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
    const body = $('overlay').querySelector('.modal-body');
    if (!journal || !body) return;
    const refs = conversationSourceRefs(journal?.sourceRefs).filter((ref) =>
      ref.type === 'journal-conversation' || !journal.sources.includes('conversation-' + encodeURIComponent(ref.sessionId)));
    const section = body?.querySelector('.journal-source-section');
    if (!section) return;
    const readingRefs = refs.filter((ref) => ref.type === 'conversation');
    const journalRefs = refs.filter((ref) => ref.type === 'journal-conversation');
    if (readingRefs.length) section.querySelector('.journal-sources-empty')?.remove();
    const row = (ref) => {
      const conversation = resolveConversation(ref, journal.title);
      if (conversation.isJournal) {
        return `<button class="item" type="button" data-action="open-reading-conversation" data-session-id="${esc(ref.sessionId)}"><span class="tile note">${icon('note')}</span><span class="item-body"><span class="meta">日记整理对话 · ${conversation.messages.length} 条消息</span><span class="item-title" style="display:block">${esc(conversation.title)}</span></span><span class="chevron">${icon('right')}</span></button>`;
      }
      return `<button class="item" type="button" data-action="open-reading-conversation" data-session-id="${esc(ref.sessionId)}"><span class="item-body"><span class="meta">对话 · ${conversation.messages.length} 条消息${conversation.isDemo ? ' · 演示' : ''}</span><span class="item-title">${esc(conversation.title)}</span><span class="item-desc">${esc(conversationPreview(conversation))}</span></span>${icon('right')}</button>`;
    };
    section.insertAdjacentHTML('beforeend', readingRefs.map(row).join(''));
    if (journalRefs.length) {
      section.insertAdjacentHTML('afterend', `<section class="detail-section"><h3>日记整理对话</h3>${journalRefs.map(row).join('')}</section>`);
    }
    placeJournalSources(body, section, id);
  };

  const journalChatSend = send;
  send = function sendJournalTurn() {
    const text = $('message')?.value.trim() || '';
    if (work?.draft && /第[0-9一二三四五六七八九十]+段|删掉|加一句|保留我的原话|随意一点|不是我想表达|不要写进日记|排除/.test(text)) {
      editJournalDraft(text);
      return;
    }
    journalChatSend();
  };

  async function editJournalDraft(text) {
    const input = $('message');
    if (input) input.value = '';
    work.messageText = '';
    work.messages.push({ id: `journal-${work.sessionId}-${uid()}`, role: 'user', text });
    renderWork();
    try {
      const response = await fetch('/api/journal/edit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: work.draft, title: work.title || '', instruction: text,
          journal_id: work.editorEntry && work.editorEntry !== 'draft' ? work.editorEntry : `draft-${work.sessionId}`,
          notes: selectedNotes().map((note) => ({ id: note.id, text: note.original_text || note.text })),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message || '这次没改成');
      if (result?.changed && result.body) {
        work.draft = result.body;
        if (result.title) work.title = result.title;
        work.dirty = true;
      }
      work.messages.push({ role: 'assistant', text: result?.message || '草稿没有改动。', status: 'complete' });
    } catch (error) {
      work.messages.push({ role: 'assistant', text: error.message || '这次没改成', status: 'complete' });
    }
    renderWork();
  }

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
