(() => {
  if (window.__samepageZhihu) return;
  window.__samepageZhihu = true;

  const HOST_ID = "samepage-zhihu-host";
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
      .layer { position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; }
      .launcher, .panel, .mark, .toast { pointer-events: auto; }
      .launcher {
        position: fixed; right: 20px; bottom: 22px; width: 58px; height: 58px; border-radius: 50%;
        display: grid; place-items: center; background: linear-gradient(135deg, #0d54bd, #1772f6);
        color: #fff; box-shadow: 0 16px 40px rgba(23,114,246,.34);
        cursor: grab; touch-action: none; user-select: none;
      }
      .launcher b { width: 42px; height: 42px; border-radius: 50%; display: grid; place-items: center; background: #fff; color: #0d54bd; font-size: 18px; }
      .launcher[hidden], .panel[hidden], .mark[hidden], .toast[hidden] { display: none; }
      .panel {
        --companion-blue: #0666ed;
        --companion-soft-blue: #edf4ff;
        --companion-bubble: #f1f3f5;
        --companion-text: #191b1f;
        --companion-muted: #647187;
        --companion-line: #e2e7ef;
        --companion-white: #fff;
        position: fixed; right: 18px; bottom: 18px; width: min(358px, calc(100vw - 24px)); height: min(700px, 76dvh);
        display: flex; flex-direction: column; overflow: hidden; container-type: inline-size; border: 1px solid rgba(23,114,246,.15);
        border-radius: 21px; background: var(--companion-white); color: var(--companion-text); box-shadow: 0 18px 55px rgba(20,41,74,.17);
        font: 14px/1.55 "PingFang SC", "Segoe UI", "Microsoft YaHei", sans-serif;
      }
      header {
        display: flex; align-items: center; gap: 10px; padding: 14px 16px 12px;
        cursor: grab; touch-action: none; user-select: none;
      }
      .launcher.dragging, header.dragging { cursor: grabbing; }
      .resize-grip {
        position: absolute; z-index: 1; top: 0; left: 0; width: 28px; height: 28px;
        display: grid; place-items: start; padding: 6px; cursor: nwse-resize; touch-action: none;
      }
      .resize-grip::before {
        content: ""; width: 10px; height: 10px; border: solid #547190; border-width: 2px 0 0 2px;
        border-radius: 3px 0 0; opacity: .78;
      }
      .resize-grip:hover::before, .resize-grip.dragging::before { border-color: var(--companion-blue); opacity: 1; }
      .badge { flex: none; width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--companion-blue); color: var(--companion-white); font-weight: 700; }
      .title { min-width: max-content; flex: 1; font-size: 15px; font-weight: 600; }
      .header-actions { display: flex; align-items: center; flex: none; gap: 10px; }
      .library { display: grid; place-items: center; height: 28px; padding: 0 12px; border: none; border-radius: 999px; background-color: var(--companion-soft-blue); color: var(--companion-blue); font-size: 13px; font-weight: 600; text-decoration: none; white-space: nowrap; transition: background-color .2s, color .2s; }
      .library:hover, .library:focus-visible { background-color: var(--companion-blue); color: var(--companion-white); }
      .library .label-short { display: none; }
      @container (width < 320px) {
        .library .label-wide { display: none; }
        .library .label-short { display: inline; }
      }
      .icon { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border-radius: 8px; color: #596273; font-size: 16px; line-height: 1; }
      .icon:hover { background: #f1f4f8; }
      .messages { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 16px; padding: 8px 16px; }
      .msg { max-width: 86%; align-self: flex-start; }
      .msg.user { align-self: flex-end; }
      .bubble { padding: 10px 14px; border-radius: 18px 18px 18px 6px; background: var(--companion-bubble); font-size: 14px; line-height: 1.65; white-space: pre-wrap; text-wrap: balance; overflow-wrap: anywhere; }
      .msg.user .bubble { background: var(--companion-blue); color: var(--companion-white); }
      .save { display: block; height: 26px; padding: 0 10px; margin-top: 6px; border-radius: 999px; background: var(--companion-soft-blue); color: var(--companion-blue); font-size: 12px; }
      .save:disabled { background: transparent; color: var(--companion-muted); cursor: default; }
      .context { position: relative; display: flex; align-items: center; gap: 6px; margin-bottom: 8px; padding: 8px 12px; background: var(--companion-soft-blue); border-radius: 12px; color: var(--companion-text); font-size: 12px; }
      .context::before { content: ""; position: absolute; inset: 8px auto 8px 12px; width: 3px; border-radius: 999px; background: var(--companion-blue); }
      .context[hidden] { display: none; }
      .context strong { flex: none; margin-inline-start: 9px; color: var(--companion-blue); }
      .context span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      form { padding: 8px 16px 14px; }
      .compose-box { min-height: 44px; padding: 6px 6px 6px 16px; border: 1px solid var(--companion-line); border-radius: 22px; background: var(--companion-white); }
      .compose-box:focus-within { border-color: var(--companion-blue); box-shadow: 0 0 0 3px color-mix(in srgb, var(--companion-blue) 12%, transparent); }
      textarea { width: 100%; min-width: 0; height: 32px; resize: none; border: 0; border-radius: 6px; padding: 5px 0 4px; background: transparent; outline: none; font-size: 14px; }
      textarea::placeholder { color: var(--companion-muted); }
      .composer { display: flex; align-items: flex-end; gap: 6px; }
      .compose-hint { display: block; margin-top: 6px; padding-inline-end: 8px; text-align: right; color: var(--companion-muted); font-size: 12px; }
      .send { display: grid; place-items: center; flex: none; width: 32px; height: 32px; padding: 0; border-radius: 50%; background-color: var(--companion-blue); color: var(--companion-white); transition: background-color .2s; }
      .send svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .send:disabled { cursor: default; }
      .library:focus-visible, .panel button:focus-visible { outline: 2px solid var(--companion-blue); outline-offset: 2px; }
      .mark:focus-visible { outline: 2px solid #1762c8; outline-offset: 2px; }
      .mark { position: fixed; z-index: 1; height: 32px; padding: 0 12px; border-radius: 999px; background: #1772f6; color: #fff; font-size: 13px; font-weight: 650; box-shadow: 0 8px 20px rgba(23,114,246,.32); }
      .mark:hover { background: #0d55bd; }
      .toast { position: fixed; right: 24px; bottom: 92px; padding: 10px 14px; border-radius: 8px; background: #20242a; color: #fff; font-size: 13px; }
    </style>
    <div class="layer">
      <button class="launcher" type="button" aria-label="打开书友" title="点击打开书友，拖动调整位置"><b>S</b></button>
      <section class="panel" hidden aria-label="SamePage 书友">
        <div class="resize-grip" title="拖动调整窗口大小"></div>
        <header>
          <div class="badge">S</div>
          <b class="title">书友</b>
          <div class="header-actions">
            <a class="library" href="http://127.0.0.1:4181/library?view=library" target="_blank" rel="noopener noreferrer" aria-label="去整理日记"><span class="label-wide">去整理日记</span><span class="label-short">日记</span></a>
            <button class="icon close" type="button" aria-label="关闭书友">×</button>
          </div>
        </header>
        <div class="messages"></div>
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
  const contextNode = shadow.querySelector(".context");
  const quoteNode = contextNode.querySelector("span");
  const form = shadow.querySelector("form");
  const input = shadow.querySelector("textarea");
  const send = shadow.querySelector(".send");
  const markButton = shadow.querySelector(".add-mark");
  const removeMarkButton = shadow.querySelector(".remove-mark");
  const toastNode = shadow.querySelector(".toast");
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

  function renderMessages() {
    messagesNode.replaceChildren();
    for (const item of state.messages) {
      const row = document.createElement("div");
      row.className = `msg ${item.role === "user" ? "user" : "assistant"}`;
      const bubble = document.createElement("div");
      bubble.className = "bubble";
      bubble.textContent = item.text;
      row.append(bubble);
      if (item.role === "user" || item.role === "assistant") {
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
    input.focus();
  }

  function closePanel() {
    panel.hidden = true;
    launcher.hidden = false;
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
    if (!changed) return;
    state.selection = "";
    state.selectionSource = "";
    state.paragraph = null;
    showContext();
    state.session = `reading-${article.id}`;
    const loaded = await api(`/api/messages?content_id=${encodeURIComponent(article.id)}`);
    const rows = loaded?.ok ? loaded.data?.messages || [] : [];
    state.messages = rows.map((item) => ({ id: item.id, role: item.role, text: item.content }));
    if (!state.messages.length) {
      state.messages = [{ role: "assistant", text: `我们现在一起看《${article.title}》。选中一句话，点「标记」，会记进随记。` }];
    }
    renderMessages();
  }

  async function syncArticle() {
    if (!pageIdentity()) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    const article = readArticle();
    if (!article) return;
    try {
      await publishReading(article);
      await adoptArticle(article);
      restoreHighlights(article.bodyNode);
    } catch (error) {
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

  function addHighlight(range, body) {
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
      entry = { start: prefix.toString().length, text: range.toString() };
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

  function removeHoveredHighlight() {
    if (!hoveredMark || !markedRanges.has(hoveredMark)) return;
    const entry = markedRanges.get(hoveredMark);
    if (entry) {
      const kept = savedHighlights().filter(item => !sameHighlight(item, entry));
      sessionStorage.setItem(highlightKey(), JSON.stringify(kept));
    }
    highlights.delete(hoveredMark);
    markedRanges.delete(hoveredMark);
    hideRemoveMark();
    toast("已清除这处高亮");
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
      addHighlight(markedRange, source === "正文" ? article.bodyNode : null);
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

  bindFloatingDrag(launcher, launcher);
  bindFloatingDrag(shadow.querySelector("header"), panel);
  bindFloatingDrag(shadow.querySelector(".resize-grip"), panel, true);
  window.addEventListener("resize", () => {
    for (const [target, bounds] of floatingBounds) setFloatingBounds(target, bounds);
  });
  launcher.addEventListener("click", openPanel);
  shadow.querySelector(".close").addEventListener("click", closePanel);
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
