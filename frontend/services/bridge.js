// Serialize library reads and writes so a delayed read cannot roll back a save.
let libraryQueue = Promise.resolve();
function queueLibraryOperation(run) {
  const operation = libraryQueue.then(run);
  libraryQueue = operation.catch(() => {});
  return operation;
}

async function libraryRequest(url, method = 'GET', payload) {
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    ...(payload === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    }),
  });
  const result = await response.json();
  if (!response.ok || result.ok === false) throw new Error('服务器未确认操作');
  return result;
}

function conversationNotes(articles) {
  return readingConversations.flatMap((conversation) => {
    const messages = conversation.messages.filter((message) => message.role === 'user');
    if (!messages.length) return [];
    const stamp = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(conversation.startedAt || '');
    const sourceId = conversation.source?.id;
    const matches = sourceId ? [] : articles.filter((item) => item.title === conversation.source?.title);
    const article = articles.find((item) => sourceId && (item.id === sourceId || item.contentId === sourceId)) ||
      (matches.length === 1 ? matches[0] : null);
    return [{
      id: 'conversation-' + encodeURIComponent(conversation.sessionId),
      article: article?.id || sourceId || null,
      date: stamp?.[1] || '', time: stamp?.[2] || '',
      text: messages.map((message) => message.content).join('\n'),
      isDemo: conversation.isDemo, content_title: conversation.source?.title,
      readingDetail: { kind: 'conversation', sessionId: conversation.sessionId, messages: conversation.messages },
    }];
  });
}

function refreshSharedLibrary() {
  return queueLibraryOperation(async () => {
    const library = await libraryRequest('/api/library');
    if (!['articles', 'notes', 'journals'].every((key) => Array.isArray(library[key]))) {
      throw new Error('记录格式有误');
    }
    try {
      const result = await libraryRequest('/api/conversations');
      if (Array.isArray(result.conversations)) {
        readingConversations = result.conversations;
        readingConversationsError = '';
      }
    } catch {
      readingConversationsError = '阅读对话暂时无法读取。';
    }
    data = {
      ...data, articles: library.articles, journals: library.journals,
      notes: [...library.notes, ...conversationNotes(library.articles)],
    };
    writeLibraryState(data);
  });
}

let librarySaving = false;
async function saveSharedLibrary(update) {
  if (librarySaving) return false;
  librarySaving = true;
  try {
    return await queueLibraryOperation(async () => {
      const next = update(data);
      const changes = [];
      for (const [key, path] of [['notes', '/api/notes'], ['journals', '/api/journals'], ['articles', '/api/history']]) {
        const before = new Map(data[key].map((item) => [item.id, item]));
        for (const item of next[key]) {
          const previous = before.get(item.id);
          if (!previous) changes.push([path, 'POST', item]);
          else if (JSON.stringify(previous) !== JSON.stringify(item)) {
            changes.push([key === 'articles' ? path : path + '/' + encodeURIComponent(item.id), key === 'articles' ? 'POST' : 'PATCH', item]);
          }
          before.delete(item.id);
        }
        for (const id of before.keys()) changes.push([path + '/' + encodeURIComponent(id), 'DELETE']);
      }
      if (changes.length > 1) throw new Error('一次仅提交一条记录');
      if (changes.length) {
        const result = await libraryRequest(...changes[0]);
        if (result.ok !== true) throw new Error('服务器未确认保存');
      }
      data = next;
      writeLibraryState(data);
      return true;
    });
  } catch {
    return false;
  } finally {
    librarySaving = false;
  }
}

const originalFinishGo = finishGo;
finishGo = function (viewName) {
  if (librarySaving) return;
  originalFinishGo(viewName);
  if (viewName === 'library' || viewName === 'history') {
    refreshSharedLibrary().then(() => {
      if (view === viewName && !modal && !librarySaving) render();
    }).catch(() => toast('暂时无法同步记录，请稍后重试。'));
  }
};

async function changeDemoLibrary(button, path, method, message) {
  if (librarySaving) return;
  librarySaving = true;
  button.disabled = true;
  try {
    await queueLibraryOperation(() => libraryRequest(path, method));
    await refreshSharedLibrary();
    render();
    toast(message);
  } catch {
    toast('演示记录未能同步，请重试。');
  } finally {
    button.disabled = false;
    librarySaving = false;
  }
}

const foot = document.querySelector('.sidebar-foot');
if (foot && !document.getElementById('load-demo')) {
  const load = document.createElement('button');
  load.id = 'load-demo';
  load.type = 'button';
  load.textContent = '加载演示数据';
  load.onclick = () => changeDemoLibrary(load, '/api/demo/seed', 'POST', '演示数据已加载，并标成模拟内容');
  foot.prepend(load);
}

const reset = document.getElementById('reset');
if (reset) {
  reset.onclick = () => {
    if (!librarySaving && confirm('清除已加载的演示数据？你自己保存的随记、浏览和日记会保留。')) {
      changeDemoLibrary(reset, '/api/demo', 'DELETE', '演示数据已清除');
    }
  };
}

refreshSharedLibrary().catch(() => toast('暂时无法同步记录，请稍后重试。')).finally(() => {
  if (typeof renderCompanion === 'function' && view === 'companion') renderCompanion();
  else render();
});
