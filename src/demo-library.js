const INITIAL_LIBRARY = {
  "articles": [
    {
      "id": "a1",
      "date": "2026-12-03",
      "time": "09:32",
      "title": "为什么我们有时候需要独处？",
      "type": "知乎文章",
      "text": "独处并不一定意味着孤独。有时候，暂时离开人群，能够让我们更清楚地感受到自己的节奏。一个人吃饭、散步或者阅读，也可以是充实的日常。"
    },
    {
      "id": "a2",
      "date": "2026-12-03",
      "time": "09:15",
      "title": "如何理解《月亮与六便士》中的理想与现实？",
      "type": "知乎问答",
      "text": "文学作品中的理想与现实，常常并不是简单的对立。人物做出的选择会让读者重新思考：我们所羡慕的，究竟是某一种生活，还是选择生活的自由？"
    },
    {
      "id": "a3",
      "date": "2026-12-03",
      "time": "08:46",
      "title": "阅读给我们带来了什么？",
      "type": "知乎文章",
      "text": "阅读不一定需要带来明确的知识或者结论。它也可以提供一个暂时停留的空间，让某些原本难以说清的想法逐渐浮现。"
    },
    {
      "id": "a4",
      "date": "2026-12-02",
      "time": "20:10",
      "title": "为什么有些平常的小事会被记很久？",
      "type": "知乎文章",
      "text": "有些回忆并不来自重要的时刻，而是普通日子里一个细小的片段。多年之后，重新想起它们，仍然会有熟悉的感受。"
    }
  ],
  "notes": [
    {
      "id": "n1",
      "article": "a1",
      "date": "2026-12-03",
      "time": "09:32",
      "text": "有时候一个人待着也挺舒服的，不一定非得和别人分享每一件事情。",
      "isDemo": true
    },
    {
      "id": "n2",
      "article": "a2",
      "date": "2026-12-03",
      "time": "09:15",
      "text": "我羡慕的并不是他的生活，而是他做选择时的坚定。",
      "isDemo": true
    },
    {
      "id": "n3",
      "article": "a1",
      "date": "2026-12-03",
      "time": "09:36",
      "text": "自己散步的时候，好像更容易注意到路上的小事。",
      "isDemo": true
    },
    {
      "id": "n4",
      "article": "a4",
      "date": "2026-12-02",
      "time": "20:15",
      "text": "有些以前不太在意的事情，后来反而记了很久。",
      "isDemo": true
    },
    {
      "id": "n5",
      "article": null,
      "date": "2026-11-29",
      "time": "19:12",
      "text": "有些文字不需要马上理解，过一段时间再读可能会有不同的感受。",
      "isDemo": true
    },
    {
      "id": "n6",
      "article": null,
      "date": "2026-12-01",
      "time": "18:05",
      "text": "读到喜欢的句子，就想先把它记下来。",
      "isDemo": true
    }
  ],
  "journals": [
    {
      "id": "j1",
      "date": "2026-12-02",
      "time": "21:30",
      "title": "那些平常的小事",
      "text": "今天读到一篇关于回忆的文章，突然想到那些以前不太在意、后来却记了很久的事情。\n\n有些事情并没有什么特别的意义，但想起来的时候，还是觉得很熟悉。",
      "sources": [
        "n4"
      ],
      "isDemo": true
    }
  ]
};

const LIBRARY_STORAGE_KEY = 'samepage-prototype-v1';
const LITE_ZHIHU_SOURCE = {
  id: 'zhihu-2544946903432148751',
  title: '怎么评价《月亮与六便士》?我看完甚至有点恶心? - 知乎',
  platform: 'zhihu',
};

// Each sample has a stable ID and a calendar offset from the first load.
const LITE_NOTES = [
  ['lite-note-01', 0, '08:45', LITE_ZHIHU_SOURCE.id, '我羡慕的是他做选择时的坚定。'],
  ['lite-note-02', 0, '09:02', LITE_ZHIHU_SOURCE.id, '我其实不太认同他对待家人的方式。看到这儿还挺生气的。'],
  ['lite-note-03', 0, '09:28', LITE_ZHIHU_SOURCE.id, '有时候觉得自己想要的东西太多了，反而不知道该怎么选。'],
  ['lite-note-04', 0, '10:07', LITE_ZHIHU_SOURCE.id, '真让我选，我可能还是会先留着这份工作。看书的时候倒是挺敢想。'],
  ['lite-note-05', 0, '10:24', LITE_ZHIHU_SOURCE.id, '说不上来。也许我羡慕的是他不用跟每个人解释。'],
  ['lite-note-06', -1, '07:58', 'a1', '一个人走路的时候，好像更容易注意到平时忽略的事情。'],
  ['lite-note-07', -1, '20:40', null, '昨晚没回消息，今天见面又聊了半天。人多我想走，真不叫我又有点失落。'],
  ['lite-note-08', -2, '21:35', 'a3', '这两天划了好几处，合上书就想不起来刚刚到底在看什么。'],
  ['lite-note-09', -3, '22:04', null, '最近做了很多事情，但好像很少有时间认真想想自己到底想做什么。'],
  ['lite-note-10', -4, '18:56', 'a4', '下班路上闻见有人烤红薯。我已经走过去了，还是掉头买了一个。'],
  ['lite-note-11', -5, '21:14', null, '读到那句话想发给她，点开聊天框又关了。也不是非得有人接着说。'],
  ['lite-note-12', -6, '07:25', null, '雨停了，楼下那把蓝伞还挂着。昨晚就看见它了。'],
];

const LITE_JOURNALS = [
  {
    id: 'lite-journal-01', offset: -1, time: '22:18', title: '走回来的那段路',
    text: '下午聚餐时坐得有点久，出来想一个人走会儿，就没跟他们一起打车。走到小区门口才想起来，刚才还说到那家面馆，下次想去试试。回家看见群里问我到没到，我回了个到了，顺手又聊了几句。',
    sources: ['lite-note-06', 'lite-note-07'],
  },
  {
    id: 'lite-journal-02', offset: -3, time: '22:36', title: '书还摊在桌上',
    text: '今天回了好多消息，晚上把书翻开，没读几页就开始看手机。前天夹进去的地铁票还在原处。算了，洗完澡再读两页吧。刚才那条想写什么的随记也先留着，周末起床再看。',
    sources: ['lite-note-09'],
  },
  {
    id: 'lite-journal-03', offset: -6, time: '22:09', title: '楼下那把蓝伞',
    text: '早上出门看见那把蓝伞还在楼梯口，晚上回来就没了。应该是主人收走了。电梯里闻到一点洗衣粉味，才想起来自己那桶衣服还没晾。又走回去晾衣服，差点忘了先把饭热上。',
    sources: ['lite-note-12'],
  },
];

function localLibraryDate(offset = 0, base = new Date()) {
  const date = new Date(base);
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
}

function withLiteDemoRecords(state) {
  if (state.liteDemoSeeded) return state;

  const now = new Date();
  const appendMissing = (existing, additions) => {
    const ids = new Set(existing.map((entry) => entry.id));
    return [...existing, ...additions.filter((entry) => !ids.has(entry.id))];
  };
  const notes = LITE_NOTES.map(([id, offset, time, article, text]) => ({
    id, date: localLibraryDate(offset, now), time, article, text, isDemo: true,
  }));
  const journals = LITE_JOURNALS.map(({ offset, ...journal }) => ({
    ...journal, date: localLibraryDate(offset, now), isDemo: true,
  }));

  return {
    ...state,
    notes: appendMissing(state.notes, notes),
    journals: appendMissing(state.journals, journals),
    liteDemoSeeded: true,
  };
}

function readLibraryState() {
  try {
    const state = JSON.parse(localStorage.getItem(LIBRARY_STORAGE_KEY));
    if (Array.isArray(state?.articles) && Array.isArray(state.notes) && Array.isArray(state.journals)) return state;
  } catch {
    // The desktop can still show the demo data if local storage is unavailable.
  }
  return null;
}

function writeLibraryState(state) {
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function newLibraryState() {
  return withLiteDemoRecords(structuredClone(INITIAL_LIBRARY));
}

function loadLibraryState() {
  const stored = readLibraryState();
  if (stored?.liteDemoSeeded) return stored;
  const state = stored ? withLiteDemoRecords(stored) : newLibraryState();
  writeLibraryState(state);
  return state;
}

function updateLibraryState(update, fallback) {
  const latest = readLibraryState() || fallback || newLibraryState();
  const next = update(withLiteDemoRecords(latest));
  return writeLibraryState(next) ? next : null;
}

// Read-only fixtures for the two note shapes expected from 即聊即记.
const demoNoteDetails = {
  'lite-note-01': {
    kind: 'comment',
    anchor: { contentId: '2544946903432148751', scope: 'summary', paragraphId: 'p-3', offset: 0,
      text: '也许没有绝对的正确，只是一种个人选择。' },
  },
  'lite-note-02': {
    kind: 'conversation',
    anchor: { contentId: '2544946903432148751', scope: 'summary', paragraphId: 'p-12', offset: 0,
      text: '将世俗意义的成就，放在生活选择的价值天平，其实与书的意旨背道而驰。' },
    sessionId: 'demo-instant-note-02',
    messages: [
      { id: 'instant-note-02-1', role: 'user', content: '我其实不太认同他对待家人的方式。看到这儿还挺生气的。' },
      { id: 'instant-note-02-2', role: 'assistant', content: '摘要里谈到别用世俗成就衡量生活选择。就算他后来成了画家，你对他离开时的态度也还是介意吗？' },
      { id: 'instant-note-02-3', role: 'user', content: '更在意他的态度。我能理解他想改变，但我希望他至少肯坐下来把话讲清楚。' },
      { id: 'instant-note-02-4', role: 'assistant', content: '你在意的是，做自己的选择时也给别人留一点说话的余地。' },
    ],
  },
};

function noteReadingDetail(note) {
  return note.readingDetail || (note.isDemo ? demoNoteDetails[note.id] : null);
}

function noteConversationMaterials(notes) {
  return notes.flatMap(note => {
    const detail = noteReadingDetail(note);
    if (detail?.kind !== 'conversation' || !detail.sessionId || !detail.messages?.length) return [];
    return [{
      sessionId: detail.sessionId,
      title: '随记中的阅读讨论',
      source: { title: source(note)?.title },
      messages: detail.messages.map(({ id, role, content }) => ({ id, role, content })),
    }];
  });
}

function demoRecordLabel(record) {
  if (record.isDemo) return ' · 模拟演示';
  if (record.hasDemoSources) return record.sourceRefs?.some((ref) => ref.type === 'conversation') ? ' · 含演示素材' : ' · 含模拟随记';
  return '';
}

