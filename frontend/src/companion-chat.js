// The desktop workspace owns the selected notes, transcript and journal draft.
function companionHistory(messages) {
  return messages.filter((message) => message.role === 'user' ||
    (message.role === 'assistant' && message.status === 'complete'))
    .map(({ role, text }) => ({ role, content: text }));
}

function companionNotes(newlyReferenced) {
  return selectedNotes().map((note) => {
    const article = source(note);
    return {
      text: note.text,
      ...(article ? { source: { id: article.id, title: article.title, summary: article.text } } : {}),
      ...(newlyReferenced.includes(note.id) ? { newlyReferenced: true } : {}),
    };
  });
}

function companionConversations() {
  return [...noteConversationMaterials(selectedNotes()), ...selectedReadingConversations().map((conversation) => ({
    sessionId: conversation.sessionId,
    title: conversation.title,
    ...(conversation.source ? { source: { title: conversation.source.title, summary: conversation.source.summary } } : {}),
    messages: conversation.messages.map(({ id, role, content }) => ({ id, role, content })),
  }))];
}

function renderCompanionMessage(message, index) {
  const author = message.role === 'user' ? '我' : message.role === 'assistant' ? 'SamePage 书友' : message.label || '随记提示';
  const modelReply = message.role === 'assistant';
  const canRetry = work.lastReply === message && !work.activeReply && ['error', 'stopped'].includes(message.status);
  const status = message.status === 'error' ? message.error : message.status === 'stopped' ? '已停止回复。' : '';
  const bubble = message.text || (message.status === 'waiting' ? '书友正在想…' : '');
  const timing = message.status === 'complete' ? ` data-first-ms="${message.firstMs}" data-total-ms="${message.totalMs}"` : '';
  return `<div class="msg ${message.role === 'user' ? 'user' : ''}"${modelReply ? ` data-companion-reply="${index}" data-companion-state="${message.status}"${timing}` : ''}>
    <small>${esc(author)}</small>${bubble || modelReply ? `<div class="bubble"${modelReply ? ' data-companion-text' : ''}${bubble ? '' : ' hidden'}>${esc(bubble)}</div>` : ''}
    ${referenceCards(message.refs)}${status ? `<div class="companion-message-state" role="status">${esc(status)}${canRetry ? '<button class="plain" data-action="retry-companion" type="button">重试</button>' : ''}</div>` : ''}
  </div>`;
}

function queueCompanionReply(intent, { message = '', history = companionHistory(work.messages), refs = [] } = {}) {
  if (work.activeReply) return;
  const reply = { id: `journal-${work.sessionId}-${uid()}`, role: 'assistant', text: '', status: 'waiting', request: { intent, history, message }, refsForRequest: refs };
  work.messages.push(reply);
  work.lastReply = reply;
  requestCompanionReply(work, reply);
}

function send() {
  if (!work || work.choosing || work.activeReply) return;
  const text = $('message')?.value.trim();
  if (!text) return;
  const history = companionHistory(work.messages);
  work.generationError = '';
  work.messageText = '';
  work.additions.push(text);
  work.messages.push({ id: `journal-${work.sessionId}-${uid()}`, role: 'user', text });
  queueCompanionReply('message', { message: text, history });
}

async function consumeCompanionResponse(response, onDelta) {
  if (!response.ok) {
    const info = await response.json().catch(() => null);
    throw new Error(info?.message || '书友暂时无法回复，可以重试。');
  }
  if (!response.body) throw new Error('书友回复中断，可以重试。');
  let pending = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    let newline;
    while ((newline = pending.indexOf('\n')) !== -1) {
      const line = pending.slice(0, newline);
      pending = pending.slice(newline + 1);
      if (!line.trim()) continue;
      let event;
      try { event = JSON.parse(line); } catch { throw new Error('书友回复中断，可以重试。'); }
      if (event.type === 'delta' && typeof event.text === 'string') onDelta(event.text);
      if (event.type === 'error') throw new Error(event.message || '书友回复中断，可以重试。');
      if (event.type === 'done') return;
    }
  }
  throw new Error('书友回复中断，可以重试。');
}

function refreshCompanionTurn(session) {
  if (view !== 'work' || work !== session) return;
  const input = $('message');
  const selection = input && document.activeElement === input ? [input.selectionStart, input.selectionEnd] : null;
  renderWork();
  if (selection && !modal) {
    $('message').focus({ preventScroll: true });
    $('message').setSelectionRange(...selection);
  }
}

async function requestCompanionReply(session, reply) {
  if (session.activeReply) return;
  const controller = new AbortController();
  const attempt = { controller, reply };
  session.activeReply = attempt;
  reply.status = 'waiting';
  reply.error = '';
  const index = session.messages.indexOf(reply);
  refreshCompanionTurn(session);
  if (view === 'work' && work === session && !modal) $('message').focus({ preventScroll: true });
  const started = performance.now();
  let received = false;

  try {
    const response = await fetch('/api/companion/chat', {
      method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...reply.request, notes: companionNotes(reply.refsForRequest), conversations: companionConversations() }),
    });
    await consumeCompanionResponse(response, (delta) => {
      if (session.activeReply !== attempt) return;
      if (!received) {
        reply.firstMs = Math.round(performance.now() - started);
        reply.text = '';
        reply.status = 'streaming';
        received = true;
      }
      reply.text += delta;
      if (view !== 'work' || work !== session) return;
      const chat = $('chat');
      const row = chat?.querySelector(`[data-companion-reply="${index}"]`);
      if (!row) return;
      const follow = chat.scrollHeight - chat.clientHeight - chat.scrollTop < 64;
      row.dataset.companionState = reply.status;
      const bubble = row.querySelector('[data-companion-text]');
      bubble.hidden = false;
      bubble.textContent = reply.text;
      if (follow) chat.scrollTop = chat.scrollHeight;
    });
    if (session.activeReply !== attempt) return;
    if (!received) throw new Error('书友暂时没有返回正文，可以重试。');
    reply.status = 'complete';
    reply.totalMs = Math.round(performance.now() - started);
    delete reply.request;
    delete reply.refsForRequest;
  } catch (error) {
    if (error?.name === 'AbortError' || session.activeReply !== attempt) {
      if (reply.status !== 'complete') reply.status = 'stopped';
      return;
    }
    reply.status = 'error';
    reply.error = error instanceof TypeError ? '连接中断，内容已保留，可以重试。' : error.message;
  } finally {
    if (session.activeReply === attempt) {
      session.activeReply = null;
      refreshCompanionTurn(session);
    }
  }
}

function stopCompanionReply(session = work, refresh = true) {
  const active = session?.activeReply;
  if (!active) return;
  session.activeReply = null;
  active.reply.status = 'stopped';
  active.controller.abort();
  if (refresh) refreshCompanionTurn(session);
}

function retryCompanionReply() {
  const reply = work?.lastReply;
  if (reply && !work.choosing && !work.activeReply && ['stopped', 'error'].includes(reply.status)) {
    requestCompanionReply(work, reply);
  }
}
