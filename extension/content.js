(() => {
  if (window.__samepageZhihu) return;
  window.__samepageZhihu = true;

  const HOST_ID = "samepage-zhihu-host";
  const LOCAL_ORIGIN = "http://127.0.0.1:4181";
  const TITLE_SELECTOR = ".QuestionHeader-title, .QuestionPage > div > h1, .Post-Title";
  const POST_BODY_SELECTOR = ".Post-RichText, .Post-RichTextContainer .RichText";
  const WINDOW_GUTTER = 8;
  const PANEL_MIN_WIDTH = 280;
  const PANEL_MIN_HEIGHT = 280;
  const state = {
    article: null,
    selection: "",
    selectionSource: "",
    paragraph: null,
    messages: [],
    session: "",
    sending: false,
    tab: "chat",
  };
  const highlights = typeof Highlight === "function" ? new Highlight() : null;
  const markedRanges = new Map();
  let restoredBody = null;

  const host = document.createElement("div");
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; }
      button, textarea { font: inherit; color: inherit; }
      button { cursor: pointer; border: 0; background: none; }
      .layer { position: fixed; inset: 0; z-index: 2147483645; pointer-events: none; }
      .launcher, .panel, .mark, .toast { pointer-events: auto; }
      /* Sit left of Zhihu 看山 FAB (~56–72px wide with Hi badge); soft white chip */
      .launcher {
        position: fixed; right: 120px; bottom: 28px; width: 52px; height: 52px; border-radius: 50%;
        display: grid; place-items: center;
        background: #fff; color: #056de8;
        border: 1px solid rgba(18, 18, 18, .06);
        box-shadow: 0 6px 24px rgba(18, 18, 18, .10), 0 1px 4px rgba(18, 18, 18, .04);
        cursor: grab; touch-action: none; user-select: none;
        transition: transform .18s ease, box-shadow .18s ease;
      }
      .launcher:hover { transform: translateY(-1px); box-shadow: 0 10px 28px rgba(18, 18, 18, .14), 0 2px 6px rgba(18, 18, 18, .06); }
      .launcher b {
        width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center;
        background: #056de8; color: #fff; font: 700 16px/1 "PingFang SC", "Segoe UI", sans-serif;
        letter-spacing: -.02em;
      }
      .launcher[hidden], .panel[hidden], .mark[hidden], .toast[hidden] { display: none; }
      .panel {
        --companion-blue: #056de8;
        --companion-blue-press: #0456c4;
        --companion-soft-blue: #eef5ff;
        --companion-bubble: #f6f6f6;
        --companion-text: #121212;
        --companion-muted: #8590a6;
        --companion-line: #ebebeb;
        --companion-white: #fff;
        --companion-page: #f6f6f6;
        position: fixed; right: 24px; bottom: 96px; width: min(360px, calc(100vw - 32px)); height: min(640px, 72dvh);
        display: flex; flex-direction: column; overflow: hidden; container-type: inline-size;
        border: 0;
        border-radius: 16px; background: var(--companion-white); color: var(--companion-text);
        box-shadow: 0 16px 48px rgba(18, 18, 18, .14), 0 2px 12px rgba(18, 18, 18, .06);
        font: 14px/1.55 "PingFang SC", "Helvetica Neue", "Segoe UI", "Microsoft YaHei", sans-serif;
      }
      header {
        display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 8px;
        padding: 10px 12px 10px 14px;
        border-bottom: 1px solid var(--companion-line);
        background: var(--companion-white);
        cursor: grab; touch-action: none; user-select: none;
      }
      .launcher.dragging, header.dragging { cursor: grabbing; }
      .resize-grip {
        position: absolute; z-index: 1; top: 0; left: 0; width: 28px; height: 28px;
        display: grid; place-items: start; padding: 6px; cursor: nwse-resize; touch-action: none;
      }
      .resize-grip::before {
        content: ""; width: 10px; height: 10px; border: solid #c0c5ce; border-width: 2px 0 0 2px;
        border-radius: 3px 0 0; opacity: .75;
      }
      .resize-grip:hover::before, .resize-grip.dragging::before { border-color: var(--companion-blue); opacity: 1; }
      .badge {
        flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center;
        background: var(--companion-blue); color: var(--companion-white); font-weight: 700; font-size: 13px;
      }
      .title { min-width: 0; font-size: 15px; font-weight: 600; color: var(--companion-text); letter-spacing: .02em; text-align: center; }
      .header-actions { display: flex; align-items: center; flex: none; gap: 6px; }
      .icon { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border-radius: 50%; color: #646464; font-size: 18px; line-height: 1; }
      .icon:hover { background: var(--companion-page); color: var(--companion-text); }
      .tabs {
        display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 8px 12px 0;
        background: var(--companion-white); border-bottom: 1px solid var(--companion-line);
      }
      .tab {
        height: 34px; border-radius: 10px 10px 0 0; color: var(--companion-muted); font-size: 13px; font-weight: 600;
      }
      .tab.on { color: var(--companion-blue); background: var(--companion-soft-blue); }
      .tab:hover { color: var(--companion-text); }
      .panel-main { flex: 1; min-height: 0; display: flex; flex-direction: column; }
      .messages, .shelf {
        flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 12px;
        padding: 14px 16px 12px; background: var(--companion-white);
      }
      .shelf[hidden], .messages[hidden], form[hidden] { display: none; }
      .jump-bar {
        display: flex; flex-wrap: wrap; gap: 8px; padding: 0 16px 12px; background: var(--companion-white);
      }
      .jump {
        height: 30px; padding: 0 12px; border-radius: 999px; background: var(--companion-soft-blue);
        color: var(--companion-blue); font-size: 12px; font-weight: 600;
      }
      .jump:hover { background: var(--companion-blue); color: #fff; }
      .jump.primary { background: var(--companion-blue); color: #fff; }
      .jump.primary:hover { background: var(--companion-blue-press); }
      .shelf-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
      .shelf-head b { font-size: 14px; }
      .shelf-head span { color: var(--companion-muted); font-size: 12px; }
      .shelf-card {
        padding: 12px; border: 1px solid var(--companion-line); border-radius: 12px; background: var(--companion-page);
      }
      .shelf-card strong { display: block; font-size: 13px; line-height: 1.45; color: var(--companion-text); }
      .shelf-card p { margin: 6px 0 0; color: var(--companion-muted); font-size: 12px; line-height: 1.5; }
      .shelf-empty { color: var(--companion-muted); font-size: 13px; line-height: 1.6; padding: 18px 4px; }
      .msg { max-width: 88%; align-self: flex-start; }
      .msg.user { align-self: flex-end; }
      .bubble {
        padding: 10px 14px; border-radius: 14px 14px 14px 4px; background: var(--companion-bubble);
        color: var(--companion-text); font-size: 14px; line-height: 1.65; white-space: pre-wrap; text-wrap: balance; overflow-wrap: anywhere;
      }
      .msg.user .bubble { background: var(--companion-blue); color: var(--companion-white); border-radius: 14px 14px 4px 14px; }
      .save { display: block; height: 26px; padding: 0 10px; margin-top: 6px; border-radius: 999px; background: var(--companion-soft-blue); color: var(--companion-blue); font-size: 12px; }
      .save:disabled { background: transparent; color: var(--companion-muted); cursor: default; }
      .context { position: relative; display: flex; align-items: center; gap: 6px; margin-bottom: 8px; padding: 8px 12px; background: var(--companion-soft-blue); border-radius: 12px; color: var(--companion-text); font-size: 12px; }
      .context::before { content: ""; position: absolute; inset: 8px auto 8px 12px; width: 3px; border-radius: 999px; background: var(--companion-blue); }
      .context[hidden] { display: none; }
      .context strong { flex: none; margin-inline-start: 9px; color: var(--companion-blue); }
      .context span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      form { padding: 8px 14px 14px; border-top: 0; background: var(--companion-white); }
      .compose-box {
        min-height: 44px; padding: 6px 6px 6px 14px; border: 1px solid var(--companion-line);
        border-radius: 22px; background: var(--companion-page);
      }
      .compose-box:focus-within { background: var(--companion-white); border-color: #c5d8f5; box-shadow: 0 0 0 3px rgba(5, 109, 232, .10); }
      textarea { width: 100%; min-width: 0; height: 32px; resize: none; border: 0; border-radius: 6px; padding: 5px 0 4px; background: transparent; outline: none; font-size: 14px; color: var(--companion-text); }
      textarea::placeholder { color: var(--companion-muted); }
      .composer { display: flex; align-items: flex-end; gap: 6px; }
      .compose-hint { display: block; margin-top: 6px; padding-inline-end: 8px; text-align: right; color: var(--companion-muted); font-size: 12px; }
      .send { display: grid; place-items: center; flex: none; width: 32px; height: 32px; padding: 0; border-radius: 50%; background-color: var(--companion-blue); color: var(--companion-white); transition: background-color .16s, opacity .16s; }
      .send:hover:not(:disabled) { background-color: var(--companion-blue-press); }
      .send svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .send:disabled { background-color: #d3d6de; color: #fff; opacity: 1; cursor: default; }
      .panel button:focus-visible, .jump:focus-visible, .tab:focus-visible { outline: 2px solid rgba(5, 109, 232, .45); outline-offset: 2px; }
      .mark:focus-visible { outline: 2px solid rgba(5, 109, 232, .45); outline-offset: 2px; }
      .mark { position: fixed; z-index: 1; height: 32px; padding: 0 12px; border-radius: 999px; background: #056de8; color: #fff; font-size: 13px; font-weight: 650; box-shadow: 0 8px 20px rgba(5, 109, 232, .28); }
      .mark:hover { background: #0456c4; }
      .toast { position: fixed; right: 96px; bottom: 96px; padding: 10px 14px; border-radius: 10px; background: rgba(18, 18, 18, .92); color: #fff; font-size: 13px; box-shadow: 0 8px 24px rgba(0,0,0,.18); }
    </style>
    <div class="layer">
      <button class="launcher" type="button" aria-label="打开书友" title="点击打开书友，拖动调整位置"><b>S</b></button>
      <section class="panel" hidden aria-label="SamePage 书友">
        <div class="resize-grip" title="拖动调整窗口大小"></div>
        <header>
          <div class="badge">S</div>
          <b class="title">书友</b>
          <div class="header-actions">
            <button class="icon close" type="button" aria-label="关闭书友">×</button>
          </div>
        </header>
        <nav class="tabs" aria-label="书友功能">
          <button class="tab on" type="button" data-tab="chat">即聊即记</button>
          <button class="tab" type="button" data-tab="history">浏览</button>
          <button class="tab" type="button" data-tab="journal">日记</button>
        </nav>
        <div class="panel-main">
          <div class="messages"></div>
          <div class="shelf" hidden></div>
          <div class="jump-bar">
            <button class="jump primary" type="button" data-jump="arrange">去整理日记</button>
            <button class="jump" type="button" data-jump="space">书友空间</button>
            <button class="jump" type="button" data-jump="tour">完整引导</button>
          </div>
          <form>
            <div class="context" hidden><strong>已选中</strong><span></span></div>
            <div class="compose-box">
              <div class="composer">
                <textarea aria-label="给书友发送消息" placeholder="说说你读到这里的感觉…"></textarea>
                <button class="send" type="submit" aria-label="发送" title="发送" disabled><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3m-4 4 4-4 4 4"/></svg></button>
              </div>
            </div>
            <span class="compose-hint">Enter 发送</span>
          </form>
        </div>
      </section>
      <button class="mark add-mark" type="button" hidden>标记</button>
      <button class="mark remove-mark" type="button" hidden>清除高亮</button>
      <div class="toast" role="status" hidden></div>
    </div>
  `;
  document.documentElement.append(host);

  const launcher = shadow.querySelector(".launcher");
  const panel = shadow.querySelector(".panel");
  const floatingBounds = new Map();
  const messagesNode = shadow.querySelector(".messages");
  const shelfNode = shadow.querySelector(".shelf");
  const form = shadow.querySelector("form");
  const contextNode = shadow.querySelector(".context");
  const quoteNode = contextNode.querySelector("span");
  const input = shadow.querySelector("textarea");
  const send = shadow.querySelector(".send");
  const markButton = shadow.querySelector(".add-mark");
  const removeMarkButton = shadow.querySelector(".remove-mark");
  const toastNode = shadow.querySelector(".toast");
  const tabButtons = [...shadow.querySelectorAll(".tab")];
  let toastTimer;
  let hoverTimer;
  let hoveredMark = null;

  function toast(message) {
    toastNode.textContent = message;
    toastNode.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastNode.hidden = true; }, 2400);
  }

  function api(path, method, body) {
    return chrome.runtime.sendMessage({ type: "samepage-api", path, method, body });
  }

  function localPath(kind) {
    const article = state.article;
    const q = new URLSearchParams();
    if (kind === "history") {
      q.set("view", "history");
      return `${LOCAL_ORIGIN}/library?${q}`;
    }
    if (kind === "journal" || kind === "arrange") {
      q.set("view", "library");
      if (kind === "arrange") q.set("arrange", "1");
      if (article?.id) q.set("content_id", article.id);
      return `${LOCAL_ORIGIN}/library?${q}`;
    }
    if (kind === "tour") return `${LOCAL_ORIGIN}/?tour=1`;
    return `${LOCAL_ORIGIN}/library`;
  }

  async function openLocal(kind) {
    const url = localPath(kind);
    const probe = await api("/api/messages?content_id=__ping__");
    if (!probe || probe.status === 0) {
      toast(probe?.error || "本机 SamePage 没有打开，请先启动服务再跳转");
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function setTab(tab) {
    state.tab = tab;
    for (const button of tabButtons) button.classList.toggle("on", button.dataset.tab === tab);
    const onChat = tab === "chat";
    messagesNode.hidden = !onChat;
    shelfNode.hidden = onChat;
    form.hidden = !onChat;
    if (!onChat) renderShelf(tab);
  }

  async function renderShelf(tab) {
    shelfNode.replaceChildren();
    const loading = document.createElement("div");
    loading.className = "shelf-empty";
    loading.textContent = "正在读取本机记录…";
    shelfNode.append(loading);
    const library = await api("/api/library");
    shelfNode.replaceChildren();
    if (!library?.ok) {
      const empty = document.createElement("div");
      empty.className = "shelf-empty";
      empty.textContent = library?.error || "读不到本机记录。确认 SamePage 已在 4181 启动后，再用下方按钮打开完整页面。";
      shelfNode.append(empty);
      return;
    }
    const data = library.data || {};
    const head = document.createElement("div");
    head.className = "shelf-head";
    const title = document.createElement("b");
    const meta = document.createElement("span");
    head.append(title, meta);
    shelfNode.append(head);

    if (tab === "history") {
      const articles = data.articles || data.history || [];
      title.textContent = "浏览";
      meta.textContent = `${articles.length} 篇`;
      if (!articles.length) {
        const empty = document.createElement("div");
        empty.className = "shelf-empty";
        empty.textContent = "还没有浏览记录。在知乎划线或聊几句后，会同步到本机浏览库。";
        shelfNode.append(empty);
      } else {
        for (const item of articles.slice(0, 12)) {
          const card = document.createElement("article");
          card.className = "shelf-card";
          const strong = document.createElement("strong");
          strong.textContent = item.title || "未命名阅读";
          const p = document.createElement("p");
          p.textContent = item.excerpt || item.url || item.type || "";
          card.append(strong, p);
          shelfNode.append(card);
        }
      }
      return;
    }

    const notes = data.notes || [];
    const journals = data.journals || [];
    title.textContent = "日记";
    meta.textContent = `随记 ${notes.length} · 日记 ${journals.length}`;
    if (!notes.length && !journals.length) {
      const empty = document.createElement("div");
      empty.className = "shelf-empty";
      empty.textContent = "还没有随记或日记。先在「即聊即记」标记句子、点「记下来」，再到这里整理。";
      shelfNode.append(empty);
      return;
    }
    for (const item of [...journals, ...notes].slice(0, 12)) {
      const card = document.createElement("article");
      card.className = "shelf-card";
      const strong = document.createElement("strong");
      strong.textContent = item.title || item.content_title || (item.record_mode === "highlight" ? "原文标记" : "随记");
      const p = document.createElement("p");
      p.textContent = item.text || item.content || "";
      card.append(strong, p);
      shelfNode.append(card);
    }
  }

  function clean(value) {
    return String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  function pageIdentity() {
    const path = location.pathname;
    const column = path.match(/^\/p\/(\d+)/);
    if (location.hostname === "zhuanlan.zhihu.com" && column) {
      return { id: `zhuanlan-${column[1]}`, type: "知乎专栏" };
    }
    const question = path.match(/^\/question\/(\d+)(?:\/answer\/(\d+))?/);
    if (location.hostname.endsWith("zhihu.com") && question) {
      return question[2]
        ? { id: `zhihu-answer-${question[2]}`, type: "知乎回答", answerId: question[2] }
        : { id: `zhihu-question-${question[1]}`, type: "知乎问题" };
    }
    return null;
  }

  function answerNode(answerId) {
    if (answerId) {
      const named = document.getElementsByName(answerId)[0];
      const card = named?.closest(".AnswerItem");
      if (card) return card;
      const linked = [...document.querySelectorAll("a[href*='/answer/']")].find((link) => link.href.includes(`/answer/${answerId}`));
      const linkedCard = linked?.closest(".AnswerItem");
      if (linkedCard) return linkedCard;
    }
    const cards = document.querySelectorAll(".AnswerItem");
    let best = null;
    let bestVisible = 0;
    for (const card of cards) {
      if (!card.querySelector(".RichContent-inner")) continue;
      const rect = card.getBoundingClientRect();
      const visible = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 80);
      if (visible > bestVisible) {
        bestVisible = visible;
        best = card;
      }
    }
    return best;
  }

  function readArticle() {
    const identity = pageIdentity();
    if (!identity) return null;
    const titleNode = document.querySelector(TITLE_SELECTOR);
    const title = clean(titleNode?.innerText || document.querySelector('meta[property="og:title"]')?.content || document.title);
    let bodyNode = null;
    let authorNode = null;
    if (identity.type === "知乎专栏") {
      bodyNode = document.querySelector(POST_BODY_SELECTOR);
      authorNode = document.querySelector(".Post-Header .AuthorInfo-name, .AuthorInfo-name");
    } else {
      const card = answerNode(identity.answerId);
      const answerBody = card?.querySelector(".RichContent-inner");
      const questionBody = document.querySelector(".QuestionRichText");
      bodyNode = answerBody?.querySelector(".RichText") || answerBody
        || questionBody?.querySelector(".RichText") || questionBody;
      authorNode = card?.querySelector(".AuthorInfo-name, .UserLink-link") || document.querySelector(".AuthorInfo-name");
    }
    const excerpt = clean(bodyNode?.innerText || "").slice(0, 7000);
    if (!title || (!excerpt && !titleNode)) return null;
    return {
      id: identity.id,
      content_id: identity.id,
      title: title.slice(0, 300),
      author: clean(authorNode?.innerText || "").slice(0, 200),
      type: identity.type,
      excerpt,
      url: location.href.split("#")[0],
      platform: "zhihu-live",
      is_demo: false,
      captureMode: "browser-extension",
      titleNode,
      bodyNode,
    };
  }

  function guideText(article) {
    const title = article?.title ? `《${article.title}》` : "这篇文章";
    return `我们现在一起看${title}。\n\n知乎页上的书友负责「即聊即记」：划线标记、边读边聊。\n完整的浏览库、日记库、整理对话和引导，在本机 SamePage 里——用上方「浏览 / 日记」或下方「书友空间」「完整引导」跳转。`;
  }

  function ensureGuideMessage(article) {
    if (state.messages.length) return;
    state.messages = [{ role: "assistant", text: guideText(article), guide: true }];
  }

  function renderMessages() {
    messagesNode.replaceChildren();
    for (const item of state.messages) {
      const row = document.createElement("div");
      row.className = `msg ${item.role === "user" ? "user" : "assistant"}`;
      const bubble = document.createElement("div");
      bubble.className = "bubble";
      bubble.textContent = item.text;
      row.append(bubble);
      if (!item.guide && (item.role === "user" || item.role === "assistant")) {
        const save = document.createElement("button");
        save.type = "button";
        save.className = "save";
        save.textContent = item.saved ? "✓ 已记下" : "＋ 记下来";
        save.disabled = !!item.saved;
        save.addEventListener("click", () => saveUtterance(item, save));
        row.append(save);
      }
      messagesNode.append(row);
    }
    messagesNode.scrollTop = messagesNode.scrollHeight;
  }

  function showContext() {
    contextNode.hidden = !state.selection;
    quoteNode.textContent = state.selection
      ? `${state.paragraph ? `第 ${state.paragraph} 段` : state.selectionSource} · “${state.selection}”` : "";
    quoteNode.title = state.selection;
  }

  function openPanel() {
    panel.hidden = false;
    launcher.hidden = true;
    placePanelClearOfNative();
    if (!state.messages.length) {
      ensureGuideMessage(state.article || readArticle());
      renderMessages();
    }
    if (!state.article) syncArticle();
    input.focus();
  }

  function closePanel() {
    panel.hidden = true;
    launcher.hidden = false;
    placeLauncherClearOfNative();
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
  }

  function setFloatingBounds(target, { left, top, width, height }) {
    const availableWidth = window.innerWidth - WINDOW_GUTTER * 2;
    const availableHeight = window.innerHeight - WINDOW_GUTTER * 2;
    width = Math.min(width, availableWidth);
    height = Math.min(height, availableHeight);
    left = clamp(left, WINDOW_GUTTER, window.innerWidth - WINDOW_GUTTER - width);
    top = clamp(top, WINDOW_GUTTER, window.innerHeight - WINDOW_GUTTER - height);
    floatingBounds.set(target, { left, top, width, height });
    Object.assign(target.style, {
      left: `${left}px`, top: `${top}px`, right: "auto", bottom: "auto",
      width: `${width}px`, height: `${height}px`,
    });
  }

  function bindFloatingDrag(handle, target, resize = false) {
    let drag = null;
    let moved = false;

    handle.addEventListener("pointerdown", (event) => {
      const control = event.target.closest("button, a");
      if (!event.isPrimary || event.button !== 0 || (control && control !== handle)) return;
      drag = {
        pointerId: event.pointerId, x: event.clientX, y: event.clientY,
        bounds: target.getBoundingClientRect(),
      };
      moved = false;
      handle.setPointerCapture(event.pointerId);
    });

    handle.addEventListener("pointermove", (event) => {
      if (event.pointerId !== drag?.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      moved = true;
      handle.classList.add("dragging");

      const bounds = drag.bounds;
      let left = bounds.left + dx;
      let top = bounds.top + dy;
      if (resize) {
        left = clamp(left, WINDOW_GUTTER, Math.max(WINDOW_GUTTER, bounds.right - PANEL_MIN_WIDTH));
        top = clamp(top, WINDOW_GUTTER, Math.max(WINDOW_GUTTER, bounds.bottom - PANEL_MIN_HEIGHT));
      }
      setFloatingBounds(target, {
        left, top,
        width: resize ? bounds.right - left : bounds.width,
        height: resize ? bounds.bottom - top : bounds.height,
      });
    });

    handle.addEventListener("lostpointercapture", (event) => {
      if (event.pointerId !== drag?.pointerId) return;
      drag = null;
      handle.classList.remove("dragging");
    });

    if (target === launcher) {
      handle.addEventListener("click", (event) => {
        if (moved && event.detail) event.stopImmediatePropagation();
      }, true);
    }
  }

  async function publishReading(article) {
    if (!article.excerpt) return;
    const result = await api("/api/history", "POST", {
      id: article.id,
      content_id: article.content_id,
      title: article.title,
      author: article.author,
      type: article.type,
      excerpt: article.excerpt,
      url: article.url,
      platform: article.platform,
      isDemo: false,
      captureMode: article.captureMode,
    });
    if (!result?.ok) throw new Error(result?.error || "这一页没有写入本机");
  }

  async function adoptArticle(article) {
    const changed = state.article?.id !== article.id;
    state.article = article;
    if (!changed) {
      if (!state.messages.length) {
        ensureGuideMessage(article);
        renderMessages();
      }
      return;
    }
    state.selection = "";
    state.selectionSource = "";
    state.paragraph = null;
    showContext();
    state.session = `reading-${article.id}`;
    try {
      const loaded = await api(`/api/messages?content_id=${encodeURIComponent(article.id)}`);
      const rows = loaded?.ok ? loaded.data?.messages || [] : [];
      state.messages = rows
        .map((item) => ({ id: item.id, role: item.role, text: item.content || item.text || "" }))
        .filter((item) => item.text);
    } catch {
      state.messages = [];
    }
    ensureGuideMessage(article);
    renderMessages();
  }

  async function syncArticle() {
    if (!pageIdentity()) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    const article = readArticle();
    if (!article) {
      if (!panel.hidden && !state.messages.length) {
        ensureGuideMessage(null);
        renderMessages();
      }
      return;
    }
    // Show local tip first so the panel is never a blank white box while waiting on API.
    if (!state.messages.length || state.article?.id !== article.id) {
      if (state.article?.id !== article.id) state.messages = [];
      ensureGuideMessage(article);
      renderMessages();
    }
    try {
      await publishReading(article);
      await adoptArticle(article);
      restoreHighlights(article.bodyNode);
    } catch (error) {
      state.article = article;
      ensureGuideMessage(article);
      renderMessages();
      if (!panel.hidden) toast(error.message);
    }
  }

  function paragraphIndex(body, node) {
    if (!node) return null;
    const parent = node.nodeType === 1 ? node : node.parentElement;
    const block = parent?.closest("p, li, blockquote, h2");
    if (!block || !body.contains(block)) return null;
    return [...body.querySelectorAll("p, li, blockquote, h2")].indexOf(block) + 1;
  }

  function highlightKey() {
    return `samepage-live-highlights-${state.article?.id || "page"}`;
  }

  function savedHighlights() {
    try {
      const entries = JSON.parse(sessionStorage.getItem(highlightKey()) || "[]");
      return Array.isArray(entries) ? entries : [];
    } catch { return []; }
  }

  function sameHighlight(left, right) {
    return left === right || (typeof left === "object" && typeof right === "object"
      && left?.text && left.text === right?.text && left.start === right.start);
  }

  function restoredRange(body, start, end) {
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let offset = 0;
    let started = false;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const next = offset + node.length;
      if (!started && start >= offset && start < next) {
        range.setStart(node, start - offset);
        started = true;
      }
      if (started && end <= next) {
        range.setEnd(node, end - offset);
        return range;
      }
      offset = next;
    }
    return null;
  }

  function trackHighlight(range, entry) {
    if (!highlights || !CSS.highlights) return;
    highlights.add(range);
    markedRanges.set(range, entry);
    CSS.highlights.set("samepage-mark", highlights);
  }

  function restoreHighlights(body) {
    if (!body || body === restoredBody) return;
    restoredBody = body;
    hideRemoveMark();
    for (const [range, entry] of markedRanges) {
      if (!entry) continue;
      markedRanges.delete(range);
      highlights?.delete(range);
    }
    const fullText = body.textContent;
    for (const entry of savedHighlights()) {
      const legacy = typeof entry === "string";
      const text = legacy ? entry : entry?.text;
      if (!text) continue;
      let start = entry?.start;
      if (!Number.isInteger(start) || fullText.slice(start, start + text.length) !== text) {
        start = fullText.indexOf(text);
        if (start < 0 || (!legacy && start !== fullText.lastIndexOf(text))) continue;
      }
      const range = restoredRange(body, start, start + text.length);
      if (range) trackHighlight(range, entry);
    }
  }

  function addHighlight(range, body, link) {
    if (!range.startContainer.isConnected || range.collapsed) return;
    for (const existing of markedRanges.keys()) {
      if (existing.compareBoundaryPoints(Range.START_TO_START, range) === 0
        && existing.compareBoundaryPoints(Range.END_TO_END, range) === 0) return;
    }
    let entry = null;
    if (body?.contains(range.startContainer) && body.contains(range.endContainer)) {
      const prefix = document.createRange();
      prefix.selectNodeContents(body);
      prefix.setEnd(range.startContainer, range.startOffset);
      entry = { start: prefix.toString().length, text: range.toString(), noteId: link?.noteId || "", highlightId: link?.highlightId || "" };
      const stored = savedHighlights();
      if (!stored.some(item => sameHighlight(item, entry))) {
        sessionStorage.setItem(highlightKey(), JSON.stringify([...stored, entry].slice(-40)));
      }
    }
    trackHighlight(range, entry);
  }

  function placeMarkButton(button, rect) {
    button.hidden = false;
    button.style.left = `${clamp(rect.left, 8, window.innerWidth - button.offsetWidth - 8)}px`;
    button.style.top = `${Math.max(8, rect.top - button.offsetHeight - 6)}px`;
  }

  function hideRemoveMark() {
    clearTimeout(hoverTimer);
    hoveredMark = null;
    removeMarkButton.hidden = true;
  }

  function hoverHighlight(event) {
    clearTimeout(hoverTimer);
    const path = event.composedPath();
    if (path.includes(removeMarkButton)) return;
    if (event.buttons || !markButton.hidden || path.includes(host) || !markedRanges.size) {
      hideRemoveMark();
      return;
    }
    const { clientX: x, clientY: y } = event;
    const hit = CSS.highlights.highlightsFromPoint?.(x, y).find(item => item.highlight === highlights);
    const ranges = CSS.highlights.highlightsFromPoint ? hit?.ranges || [] : [...markedRanges.keys()];
    for (const range of [...ranges].reverse()) {
      if (!markedRanges.has(range) || !range.startContainer.isConnected) continue;
      const rect = [...range.getClientRects()].find(box => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
      if (!rect) continue;
      hoveredMark = range;
      placeMarkButton(removeMarkButton, rect);
      return;
    }
    if (hoveredMark) hoverTimer = setTimeout(hideRemoveMark, 200);
  }

  async function removeHoveredHighlight() {
    if (!hoveredMark || !markedRanges.has(hoveredMark)) return;
    const entry = markedRanges.get(hoveredMark);
    const range = hoveredMark;
    if (entry?.noteId) {
      const result = await api(`/api/highlights/${encodeURIComponent(entry.noteId)}`, "DELETE");
      if (!result?.ok || result.data?.deleted !== true) {
        toast(result?.error || result.data?.message || "摘录没有删除，高亮仍保留");
        return;
      }
    }
    if (entry) {
      const kept = savedHighlights().filter(item => !sameHighlight(item, entry));
      sessionStorage.setItem(highlightKey(), JSON.stringify(kept));
    }
    highlights.delete(range);
    markedRanges.delete(range);
    hideRemoveMark();
    toast(entry?.noteId ? "已清除高亮，对应摘录也已删除" : "这处高亮没有关联摘录，只去掉了颜色");
  }

  async function applyMark() {
    markButton.hidden = true;
    const found = readingSelection(window.getSelection());
    if (!found) return;
    const { text, article, range, selection, source } = found;
    state.article = article;
    state.selection = text;
    state.selectionSource = source;
    state.paragraph = source === "正文" ? paragraphIndex(article.bodyNode, selection.anchorNode) : null;
    const markedRange = range.cloneRange();
    selection.removeAllRanges();
    showContext();
    ensureGuideMessage(article);
    renderMessages();
    openPanel();
    try {
      await publishReading(article);
      const result = await api("/api/notes", "POST", {
        text,
        article: article.id,
        content_id: article.content_id,
        content_title: article.title,
        content_url: article.url,
        record_mode: "highlight",
        is_demo: false,
      });
      if (!result?.ok) throw new Error(result?.error || "标记没有写入");
      if (pageIdentity()?.id !== article.id) {
        toast("已记入随记");
        return;
      }
      const saved = result.data || {};
      addHighlight(markedRange, source === "正文" ? article.bodyNode : null, { noteId: saved.note_id || "", highlightId: saved.highlight_id || "" });
      toast("已标出，并记入随记");
    } catch (error) {
      toast(error.message);
    }
  }

  async function saveUtterance(item, button) {
    const article = state.article;
    if (!article) return;
    button.disabled = true;
    const result = await api("/api/notes", "POST", {
      text: item.text,
      source_message_id: item.id || "",
      article: article.id,
      content_id: article.content_id,
      content_title: article.title,
      content_url: article.url,
      record_mode: "original",
      is_demo: false,
    });
    if (!result?.ok) {
      button.disabled = false;
      toast(result?.error || "这句没有记下");
      return;
    }
    item.saved = true;
    button.textContent = "✓ 已记下";
    toast("已存入随记");
  }

  function nativeCornerObstacles() {
    const hostEl = document.getElementById(HOST_ID);
    const hits = [];
    const seen = new Set();
    const cornerLeft = window.innerWidth - 180;
    const cornerTop = window.innerHeight - 180;
    for (const node of document.querySelectorAll("button, a, [role='button'], iframe, div, aside, section")) {
      if (!node || node === hostEl || hostEl?.contains(node)) continue;
      const style = getComputedStyle(node);
      if (style.position !== "fixed" && style.position !== "sticky") continue;
      if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) continue;
      const rect = node.getBoundingClientRect();
      if (rect.width < 24 || rect.height < 24) continue;
      // Any fixed chrome occupying the bottom-right pocket (看山 FAB / Hi badge / panel).
      if (rect.right < cornerLeft || rect.bottom < cornerTop) continue;
      if (rect.left > window.innerWidth - 8 || rect.top > window.innerHeight - 8) continue;
      const isFab = rect.width <= 140 && rect.height <= 140;
      const isAssistantPanel = rect.width >= 220 && rect.height >= 280 && rect.left >= window.innerWidth * 0.3;
      if (!isFab && !isAssistantPanel) continue;
      const key = `${Math.round(rect.left)}:${Math.round(rect.top)}:${Math.round(rect.width)}:${Math.round(rect.height)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ rect, isFab, isAssistantPanel });
    }
    return hits;
  }

  function placeLauncherClearOfNative() {
    if (floatingBounds.has(launcher) || launcher.hidden) return;
    const size = 52;
    const gap = 16;
    let right = 120;
    let bottom = 28;
    for (const { rect, isAssistantPanel } of nativeCornerObstacles()) {
      // Prefer sit to the left of 看山 FAB / expanded panel.
      const fromRight = Math.ceil(window.innerWidth - rect.left + gap);
      if (fromRight > right) right = fromRight;
      const launcherLeft = window.innerWidth - right - size;
      const launcherTop = window.innerHeight - bottom - size;
      const overlap =
        launcherLeft < rect.right + gap &&
        launcherLeft + size > rect.left - gap &&
        launcherTop < rect.bottom + gap &&
        launcherTop + size > rect.top - gap;
      if (overlap) {
        if (isAssistantPanel) {
          // Keep S beside the open 看山 window, not on its footer.
          right = Math.max(right, fromRight);
          bottom = Math.max(bottom, 28);
        } else {
          bottom = Math.max(bottom, Math.ceil(window.innerHeight - rect.top + gap));
        }
      }
    }
    right = Math.min(Math.max(right, 24), Math.max(24, window.innerWidth - size - 24));
    bottom = Math.min(Math.max(bottom, 24), Math.max(24, window.innerHeight - size - 24));
    Object.assign(launcher.style, {
      right: `${right}px`,
      bottom: `${bottom}px`,
      left: "auto",
      top: "auto",
      width: `${size}px`,
      height: `${size}px`,
    });
  }

  function placePanelClearOfNative() {
    if (floatingBounds.has(panel) || panel.hidden) return;
    const panelWidth = panel.getBoundingClientRect().width || Math.min(360, window.innerWidth - 32);
    const panelHeight = panel.getBoundingClientRect().height || Math.min(640, window.innerHeight * 0.72);
    let right = 24;
    let bottom = 96;
    for (const { rect, isFab, isAssistantPanel } of nativeCornerObstacles()) {
      if (isFab) {
        bottom = Math.max(bottom, Math.ceil(window.innerHeight - rect.top + 16));
      }
      if (isAssistantPanel) {
        // Park 书友 to the left of an open 看山 panel.
        right = Math.max(right, Math.ceil(window.innerWidth - rect.left + 16));
      }
    }
    right = Math.min(right, Math.max(16, window.innerWidth - panelWidth - 16));
    bottom = Math.min(bottom, Math.max(16, window.innerHeight - panelHeight - 16));
    Object.assign(panel.style, {
      right: `${right}px`,
      bottom: `${bottom}px`,
      left: "auto",
      top: "auto",
    });
  }

  bindFloatingDrag(launcher, launcher);
  bindFloatingDrag(shadow.querySelector("header"), panel);
  bindFloatingDrag(shadow.querySelector(".resize-grip"), panel, true);
  window.addEventListener("resize", () => {
    for (const [target, bounds] of floatingBounds) setFloatingBounds(target, bounds);
    placeLauncherClearOfNative();
    placePanelClearOfNative();
  });
  placeLauncherClearOfNative();
  let cornerRelayoutTimer = 0;
  const scheduleCornerRelayout = () => {
    if (cornerRelayoutTimer) return;
    cornerRelayoutTimer = window.setTimeout(() => {
      cornerRelayoutTimer = 0;
      placeLauncherClearOfNative();
      placePanelClearOfNative();
    }, 120);
  };
  if (typeof MutationObserver === "function") {
    new MutationObserver(scheduleCornerRelayout).observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class", "hidden"],
    });
  }
  setInterval(scheduleCornerRelayout, 2000);
  launcher.addEventListener("click", openPanel);
  shadow.querySelector(".close").addEventListener("click", closePanel);
  for (const button of tabButtons) {
    button.addEventListener("click", () => setTab(button.dataset.tab));
  }
  for (const button of shadow.querySelectorAll("[data-jump]")) {
    button.addEventListener("click", () => openLocal(button.dataset.jump));
  }
  for (const button of [markButton, removeMarkButton]) {
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
  }
  markButton.addEventListener("click", applyMark);
  removeMarkButton.addEventListener("click", removeHoveredHighlight);

  document.addEventListener("mousemove", hoverHighlight);
  document.documentElement.addEventListener("mouseleave", hideRemoveMark);
  window.addEventListener("scroll", hideRemoveMark, { capture: true, passive: true });
  window.addEventListener("resize", hideRemoveMark);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    const article = state.article;
    if (!text || state.sending || !article) return;
    state.sending = true;
    send.disabled = true;
    input.value = "";
    const user = { role: "user", text };
    state.messages.push(user);
    renderMessages();
    const messages = state.messages;
    try {
      const result = await api("/api/chat", "POST", {
        text,
        session_id: state.session,
        context: {
          id: article.id,
          content_id: article.content_id,
          title: article.title,
          author: article.author,
          url: article.url,
          excerpt: article.excerpt.slice(0, 4000),
          selected_text: state.selection,
          selection_source: state.selectionSource,
          paragraph_index: state.paragraph,
          is_demo: false,
        },
      });
      if (!result?.ok) throw new Error(result?.error || "书友没有返回内容。");
      user.id = result.data?.user?.id || "";
      if (result.data?.save_note) user.saved = true;
      const reply = { role: "assistant", id: result.data?.assistant?.id || "", text: result.data?.assistant?.content || "书友暂时没有返回内容。" };
      messages.push(reply);
      if (result.data?.save_note) toast("随记已保存");
    } catch (error) {
      messages.push({ role: "assistant", text: error.message || "书友暂时无法连接。" });
    } finally {
      state.sending = false;
      send.disabled = !input.value.trim();
      renderMessages();
    }
  });

  input.addEventListener("input", () => { send.disabled = state.sending || !input.value.trim(); });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  function quoteSource(node, article) {
    const element = node.nodeType === 1 ? node : node.parentElement;
    if (!element || element.closest("button, [role='button'], [contenteditable='true']")) return null;
    const comment = element.closest(".CommentContent, .CommentItem-content");
    if (comment) return { body: comment, source: "评论" };

    if (article.titleNode?.contains(node)) return { body: article.titleNode, source: "标题" };

    const question = element.closest(".QuestionRichText");
    if (question) {
      const details = question.querySelector(".RichText") || question;
      return details.contains(node) ? { body: details, source: "问题内容" } : null;
    }

    const answer = element.closest(".AnswerItem .RichContent-inner");
    const body = answer?.querySelector(".RichText") || answer
      || element.closest(POST_BODY_SELECTOR) || article.bodyNode;
    if (!body?.contains(node)) return null;
    return { body, source: body === article.bodyNode ? "正文" : "回复正文" };
  }

  function readingSelection(selection) {
    if (selection?.isCollapsed !== false || selection.rangeCount !== 1) return null;
    const text = selection.toString().replace(/\s+/g, " ").trim();
    if (text.length < 2 || text.length > 3000) return null;
    const identity = pageIdentity();
    const currentArticle = state.article;
    const article = currentArticle?.id === identity?.id && currentArticle?.bodyNode?.isConnected
      ? currentArticle : readArticle();
    if (!article) return null;
    const range = selection.getRangeAt(0);
    const start = quoteSource(range.startContainer, article);
    const end = quoteSource(range.endContainer, article);
    if (!start || start.body !== end?.body) return null;
    return { selection, range, text, article, source: start.source };
  }

  function showMarkForSelection() {
    const selection = window.getSelection();
    const found = readingSelection(selection);
    if (!found) {
      markButton.hidden = true;
      if (selection && !selection.isCollapsed && state.selection) {
        state.selection = "";
        state.selectionSource = "";
        state.paragraph = null;
        showContext();
      }
      return;
    }
    state.selection = found.text;
    state.selectionSource = found.source;
    state.paragraph = found.source === "正文" ? paragraphIndex(found.article.bodyNode, selection.anchorNode) : null;
    showContext();
    hideRemoveMark();
    placeMarkButton(markButton, found.range.getBoundingClientRect());
  }

  document.addEventListener("mouseup", (event) => {
    if (!event.composedPath().includes(host)) setTimeout(showMarkForSelection, 30);
  });

  document.addEventListener("mousedown", (event) => {
    if (event.composedPath().includes(markButton)) return;
    markButton.hidden = true;
    hideRemoveMark();
  });

  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      restoredBody = null;
      markedRanges.clear();
      highlights?.clear();
      hideRemoveMark();
      syncArticle();
    }
  }, 1000);
  syncArticle();
  setTimeout(syncArticle, 1200);
  setTimeout(syncArticle, 3000);
})();
