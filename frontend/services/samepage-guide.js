(() => {
  const columnPage = !!document.querySelector('.recommend');
  const articlePage = !!document.querySelector('.post-title');
  if (!columnPage && !articlePage) return;

  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.className = 'sp-tour-launcher';
  launcher.setAttribute('aria-label', '从即聊即记开始完整功能引导');
  launcher.title = '从即聊即记开始，结束后会衔接到书友空间';
  launcher.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.25a8.75 8.75 0 1 0 8.75 8.75A8.76 8.76 0 0 0 12 3.25Zm0 15.6a6.85 6.85 0 1 1 6.85-6.85A6.86 6.86 0 0 1 12 18.85Zm-.05-10.9a2.55 2.55 0 0 0-2.57 2.43h1.9a.67.67 0 1 1 1.34.02c0 .42-.24.65-.76 1.02-.7.5-1.21 1.1-1.21 2.13v.35h1.9v-.28c0-.53.19-.78.74-1.19.62-.46 1.23-1.05 1.23-2.04a2.5 2.5 0 0 0-2.57-2.44Zm-.01 7.1a1.05 1.05 0 1 0 0 2.1 1.05 1.05 0 0 0 0-2.1Z"/></svg><span>完整引导</span>';
  launcher.addEventListener('click', () => {
    try {
      localStorage.removeItem(COMPLETE_KEY);
      localStorage.removeItem(DISMISS_KEY);
      localStorage.removeItem('samepage-space-tour-complete-v1');
      localStorage.removeItem('samepage-space-tour-dismissed-v1');
      sessionStorage.removeItem(STATE_KEY);
      sessionStorage.removeItem('samepage-space-tour-v1');
      sessionStorage.removeItem('samepage-space-tour-pending-v1');
    } catch { /* Restart still opens the plaza tour. */ }
    location.href = '/?tour=1';
  });
  document.body.append(launcher);

  const STATE_KEY = 'samepage-full-tour-v1';
  const COMPLETE_KEY = 'samepage-full-tour-complete-v1';
  const DISMISS_KEY = 'samepage-full-tour-dismissed-v1';
  const force = new URLSearchParams(location.search).get('tour') === '1';
  const stepsTotal = 13;
  const readState = () => {
    try { return JSON.parse(sessionStorage.getItem(STATE_KEY) || 'null'); } catch { return null; }
  };
  const writeState = () => {
    try { sessionStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* The tour still works for this page view. */ }
  };
  const clearState = () => {
    try { sessionStorage.removeItem(STATE_KEY); } catch { /* Ignore disabled storage. */ }
  };

  if (force) {
    try { localStorage.removeItem(COMPLETE_KEY); localStorage.removeItem(DISMISS_KEY); } catch { /* Ignore disabled storage. */ }
    clearState();
  }
  let state = readState();
  if (!state?.active) {
    let dismissed = false;
    try { dismissed = localStorage.getItem(COMPLETE_KEY) === '1' || localStorage.getItem(DISMISS_KEY) === '1'; } catch { /* Continue with a first-run tour. */ }
    if (dismissed) {
      launcher.hidden = false;
      return;
    }
    state = { active: true, step: columnPage ? 0 : 1, sub: 0 };
    writeState();
  }
  launcher.hidden = true;

  const card = document.createElement('aside');
  card.className = 'sp-tour-card';
  card.setAttribute('aria-label', '书友完整功能引导');
  card.setAttribute('aria-live', 'polite');
  card.setAttribute('role', 'region');
  const progress = document.createElement('span');
  progress.className = 'sp-tour-progress';
  const title = document.createElement('strong');
  title.className = 'sp-tour-title';
  const copy = document.createElement('p');
  copy.className = 'sp-tour-copy';
  const actions = document.createElement('div');
  actions.className = 'sp-tour-actions';
  const skipButton = document.createElement('button');
  skipButton.type = 'button';
  skipButton.className = 'sp-tour-skip';
  skipButton.textContent = '跳过本项';
  const endButton = document.createElement('button');
  endButton.type = 'button';
  endButton.className = 'sp-tour-end';
  endButton.textContent = '结束引导';
  actions.append(skipButton, endButton);
  card.append(progress, title, copy, actions);
  const cursor = document.createElement('span');
  cursor.className = 'sp-tour-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.innerHTML = '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M5 2.5c1.1 0 2 .9 2 2v11.2l1.2-1.4c.8-.9 2.2-1 3.1-.2l.4.4.6-.4c1-.7 2.3-.4 3 .5l.3.5.5-.2c1.1-.5 2.4 0 2.8 1.2l2.2 6.1c1.4 4-1 7.8-5.3 8.7l-1.7.4c-3.2.7-6.5-.5-8.5-3.1L2.2 22c-.7-.9-.5-2.2.4-2.9.8-.6 1.9-.5 2.5.2V4.5c0-1.1.9-2 1.9-2Z" fill="#fff" stroke="#124f9b" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  document.body.append(card, cursor);

  let currentTarget = null;
  let baselineSize = null;
  let resizeObserver = null;
  let intervalId = 0;
  let bodyObserver = null;
  let errorMessage = '';

  const copyForStep = () => {
    const step = state.step;
    const sub = state.sub || 0;
    if (step === 0) return ['从文章标题开始', '点击“如何提升身上能量？”，打开详情页。书友会跟着你一路体验。'];
    if (step === 1) {
      return columnPage
        ? ['先打开一篇文章', '点击任一文章标题进入详情页，再选中一句正文。']
        : ['标出一句原文', '拖选一句让你停下来的话，再点旁边的「高亮并记下」。原文会涂黄，并记入本次随记。'];
    }
    if (step === 2) return ['展开书友面板', '点击右下角的圆形书友按钮。悬停时它会展开名称。'];
    if (step === 3) return ['和书友聊一句', '输入一段感受或一个问题并发送，看看书友如何回应。'];
    if (step === 4) return ['保存自己的话', '点击你刚才那条消息下面的“记下来”，将原话存入这篇文章的随记。'];
    if (step === 5) return ['保存书友的回复', '书友说的话也可以留存。点击这条回复下方的“记下来”。'];
    if (step === 6) {
      if (sub === 0) return [errorMessage ? '搜索暂时失败' : '边读边搜知乎', errorMessage || '在顶部搜索框输入关键词，点击放大镜或按 Enter。结果会显示在书友面板里。'];
      if (sub === 1) return ['打开一条搜索结果', '点击“在书友中阅读”，先在书友面板里读结果摘要。'];
      if (sub === 2) return ['回到原文章', '点击“回到原文章”。搜索阅读会收起，当前文章仍留在原处。'];
      return ['搜索知乎', '输入关键词，看看知乎搜索结果。'];
    }
    if (step === 7) {
      if (!document.querySelector('#samepage-panel.sp-open')) return ['打开浏览', '展开书友面板，再切换到“浏览”。打开过的文章都会在这里，有交流的排在前面。'];
      if (document.querySelector('.sp-tab.active')?.dataset.tab !== 'history') return ['打开浏览', '点击“浏览”，查看打开过的文章。有随记或聊天的文章排在前面。'];
      return ['展开文章随记', '点文章标题展开思维导图气泡，看看自己的随记如何分成分支。'];
    }
    if (step === 8) {
      if (document.querySelector('.sp-tab.active')?.dataset.tab !== 'journal') return ['整理随记成日记', '切换到“日记”，选择一条或多条随记。'];
      const selected = document.querySelectorAll('#samepage-panel .sp-list input[type="checkbox"]:checked').length;
      if (!selected) return ['选择本次高亮', '可以逐条勾选，也可以点「全选本次高亮」，把这次标出的句子一起整理成草稿。'];
      if (!document.querySelector('#samepage-panel .sp-draft')) return ['生成一篇草稿', `已选 ${selected} 条随记。点击“整理成日记”，先看草稿。确认后才会保存。`];
      return ['确认保存日记', '看过草稿后，点击“确认保存”。放弃草稿不会写入日记库。'];
    }
    if (step === 9) {
      if (sub === 0) return ['编辑刚生成的日记', '点击日记卡片里的“编辑日记”，看看修改和记忆权限设置。'];
      if (sub === 1) return ['设置日记记忆权限', '可以决定这篇日记以后能否被书友引用，然后继续体验编辑。'];
      if (sub === 2) return ['提出一条修改要求', '输入简单的修改要求，例如“把标题写短一点”。'];
      if (sub === 3) return ['执行修改并留版本', '点击“执行修改”。书友会保存修改，并留下一个可恢复的版本。'];
      if (sub === 4) return ['恢复历史版本', '点击“恢复这个版本”，看看如何回到之前的日记内容。'];
      return ['保存日记', '点击“保存日记”完成本次编辑。'];
    }
    if (step === 10) {
      if (!document.querySelector('.sp-settings')) return ['调整交流偏好', '点击书友标题栏里的齿轮，打开交流偏好设置。'];
      return ['保存交流偏好', '可以手动调整，也可以先获取偏好建议，再一键配置并保存。模型密钥写在本机 .env，页面不能修改。'];
    }
    if (step === 11) {
      if (sub === 0) return ['调整书友面板大小', '拖动面板左上角，向左上拉大会变大，向右下收回会变小。收起后重新打开会恢复默认尺寸。'];
      if (sub === 1) return ['收起书友面板', '点击右上角 ×。收起后，知乎原本的作者和推荐栏目会显示出来。'];
      return ['重新展开书友面板', '点击右下角入口，确认它回到默认尺寸。'];
    }
    if (step === 12) {
      return ['接下来去书友空间', '顶栏「书友空间」会打开浏览库和日记库。点它继续，把刚才记下的随记整理成日记。'];
    }
    if (step >= stepsTotal) {
      return ['即聊即记体验完成', '阅读现场的引导已经走完。点「进入书友空间」，衔接浏览库、日记库和整理对话。'];
    }
    return ['接下来去书友空间', '点顶栏「书友空间」，继续体验整理日记的完整空间。'];
  };

  const queryTarget = () => {
    const step = state.step;
    const sub = state.sub || 0;
    if (step === 0) return document.querySelector('.art-title');
    if (step === 1) return document.querySelector('.post-body p') || document.querySelector('.post-body') || document.querySelector('.art-title');
    if (step === 2) return document.querySelector('.sp-mobile-launcher');
    if (step === 3) return document.querySelector('#samepage-panel.sp-open .sp-compose textarea');
    if (step === 4) return [...document.querySelectorAll('#samepage-panel .sp-msg.user .sp-note-action')].find((node) => !node.disabled) || document.querySelector('#samepage-panel .sp-msg.user .sp-note-action');
    if (step === 5) {
      const rows = [...document.querySelectorAll('#samepage-panel .sp-msg.assistant')];
      return rows.at(-1)?.querySelector('.sp-note-action');
    }
    if (step === 6) {
      if (sub === 0) return document.querySelector('#searchInput');
      if (sub === 1) return document.querySelector('#samepage-panel .sp-search-results .sp-secondary') || document.querySelector('#samepage-panel .sp-search-results');
      return document.querySelector('#samepage-panel .sp-search-reader-actions .sp-secondary');
    }
    if (step === 7) {
      const panel = document.querySelector('#samepage-panel');
      if (!panel?.classList.contains('sp-open')) return document.querySelector('.sp-mobile-launcher');
      if (panel.querySelector('.sp-tab.active')?.dataset.tab !== 'history') return panel.querySelector('.sp-tab[data-tab="history"]');
      return panel.querySelector('.sp-thought-title');
    }
    if (step === 8) {
      const panel = document.querySelector('#samepage-panel');
      if (!panel?.classList.contains('sp-open') || panel.querySelector('.sp-tab.active')?.dataset.tab !== 'journal') return panel?.querySelector('.sp-tab[data-tab="journal"]');
      if (panel.querySelectorAll('.sp-list input[type="checkbox"]:checked').length) return panel.querySelector('.sp-draft .sp-primary') || panel.querySelector('.sp-generate > .sp-primary');
      return panel.querySelector('.sp-list input[type="checkbox"]') || panel.querySelector('.sp-empty');
    }
    if (step === 9) {
      const panel = document.querySelector('#samepage-panel');
      if (sub === 0) return [...(panel?.querySelectorAll('.sp-card-actions button') || [])].find((node) => node.textContent.includes('编辑日记'));
      if (sub === 1) return panel?.querySelector('.sp-settings .sp-toggle input[type="checkbox"]');
      if (sub === 2) return panel?.querySelector('.sp-settings input[placeholder*="第二段"]');
      if (sub === 3) return [...(panel?.querySelectorAll('.sp-settings-actions button') || [])].find((node) => node.textContent.includes('执行修改'));
      if (sub === 4) return [...(panel?.querySelectorAll('.sp-settings button') || [])].find((node) => node.textContent.includes('恢复这个版本'));
      return [...(panel?.querySelectorAll('.sp-settings-actions button') || [])].find((node) => node.textContent.includes('保存日记'));
    }
    if (step === 10) {
      const panel = document.querySelector('#samepage-panel');
      if (sub === 0) return panel?.querySelector('.sp-head button[aria-label="交流偏好"]');
      return panel?.querySelector('.sp-settings-actions button[type="submit"]');
    }
    if (step === 11) {
      if (sub === 0) return document.querySelector('#samepage-panel.sp-open');
      if (sub === 1) return document.querySelector('#samepage-panel.sp-open .sp-panel-close');
      return document.querySelector('.sp-mobile-launcher');
    }
    if (step === 12) return document.querySelector('.sp-space-link') || document.querySelector('a[href="/library"]') || document.querySelector('.brand');
    return document.querySelector('.sp-space-link') || document.querySelector('a[href="/library"]');
  };

  const isVisible = (node) => !!node && node.isConnected && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden' && !node.closest('[hidden]');
  const place = () => {
    if (!card.isConnected) return;
    currentTarget?.classList.remove('sp-tour-target');
    currentTarget = queryTarget();
    const openPanel = document.querySelector('#samepage-panel.sp-open');
    card.classList.toggle('sp-tour-panel-safe', !!openPanel);
    const [heading, message] = copyForStep();
    const isComplete = state.step >= stepsTotal;
    card.dataset.step = String(state.step);
    card.dataset.sub = String(state.sub || 0);
    progress.textContent = isComplete ? '体验完成' : `第 ${state.step + 1} 步 / ${stepsTotal}`;
    title.textContent = heading;
    copy.textContent = message;
    skipButton.hidden = false;
    if (isComplete) {
      skipButton.textContent = '稍后再说';
      endButton.textContent = '进入书友空间';
    } else if (state.step === 12) {
      skipButton.textContent = '跳过并进入空间';
      endButton.textContent = '结束引导';
    } else {
      skipButton.textContent = '跳过本项';
      endButton.textContent = '结束引导';
    }

    if (isVisible(currentTarget)) {
      currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
      currentTarget.classList.add('sp-tour-target');
      const rect = currentTarget.getBoundingClientRect();
      cursor.hidden = false;
      cursor.style.left = `${Math.max(8, Math.min(innerWidth - 36, rect.left + Math.min(rect.width * .72, rect.width - 12)))}px`;
      cursor.style.top = `${Math.max(8, Math.min(innerHeight - 40, rect.top + Math.min(rect.height * .55, 34)))}px`;
      card.classList.remove('sp-tour-centered');
      const box = card.getBoundingClientRect();
      const clampLeft = (value) => Math.max(12, Math.min(innerWidth - box.width - 12, value));
      const clampTop = (value) => Math.max(12, Math.min(innerHeight - box.height - 12, value));
      const centerLeft = clampLeft(rect.left + rect.width / 2 - box.width / 2);
      const centerTop = clampTop(rect.top + rect.height / 2 - box.height / 2);
      const candidates = [];
      if (rect.bottom + 16 + box.height <= innerHeight - 12) candidates.push([centerLeft, rect.bottom + 16]);
      if (rect.top - box.height - 16 >= 12) candidates.push([centerLeft, rect.top - box.height - 16]);
      if (rect.right + 16 + box.width <= innerWidth - 12) candidates.push([rect.right + 16, centerTop]);
      if (rect.left - box.width - 16 >= 12) candidates.push([rect.left - box.width - 16, centerTop]);
      candidates.push([12, 12], [innerWidth - box.width - 12, 12], [12, innerHeight - box.height - 12], [innerWidth - box.width - 12, innerHeight - box.height - 12]);
      const safeCandidates = candidates.map(([left, top]) => [clampLeft(left), clampTop(top)]);
      const overlapArea = ([left, top]) => {
        const overlapWidth = Math.max(0, Math.min(left + box.width, rect.right) - Math.max(left, rect.left));
        const overlapHeight = Math.max(0, Math.min(top + box.height, rect.bottom) - Math.max(top, rect.top));
        return overlapWidth * overlapHeight;
      };
      safeCandidates.sort((a, b) => overlapArea(a) - overlapArea(b));
      card.style.left = `${safeCandidates[0][0]}px`;
      card.style.top = `${safeCandidates[0][1]}px`;
      if ((state.step === 3 || state.step === 6) && (currentTarget instanceof HTMLInputElement || currentTarget instanceof HTMLTextAreaElement)) {
        currentTarget.focus({ preventScroll: true });
      }
    } else {
      cursor.hidden = true;
      card.classList.add('sp-tour-centered');
      card.style.left = `${Math.max(12, (innerWidth - Math.min(360, innerWidth - 24)) / 2)}px`;
      card.style.top = `${Math.max(84, Math.min(innerHeight - card.offsetHeight - 20, innerHeight * .36))}px`;
    }
    if (openPanel) {
      const panelRect = openPanel.getBoundingClientRect();
      const headerRect = openPanel.querySelector('.sp-head')?.getBoundingClientRect() || panelRect;
      const cardRect = card.getBoundingClientRect();
      const gap = 12;
      const clampLeft = (value) => Math.max(8, Math.min(innerWidth - cardRect.width - 8, value));
      const clampTop = (value) => Math.max(8, Math.min(innerHeight - cardRect.height - 8, value));
      const candidates = [
        [panelRect.left - cardRect.width - gap, panelRect.top],
        [panelRect.left - cardRect.width - gap, 12],
        [12, innerHeight - cardRect.height - 12],
        [12, panelRect.bottom + gap],
        [12, 12],
      ].map(([left, top]) => [clampLeft(left), clampTop(top)]);
      const overlap = (left, top, rect) => {
        const width = Math.max(0, Math.min(left + cardRect.width, rect.right) - Math.max(left, rect.left));
        const height = Math.max(0, Math.min(top + cardRect.height, rect.bottom) - Math.max(top, rect.top));
        return width * height;
      };
      candidates.sort((a, b) => (overlap(a[0], a[1], headerRect) * 8 + overlap(a[0], a[1], panelRect)) - (overlap(b[0], b[1], headerRect) * 8 + overlap(b[0], b[1], panelRect)));
      card.style.left = `${candidates[0][0]}px`;
      card.style.top = `${candidates[0][1]}px`;
      card.classList.add('sp-tour-panel-safe');
    }
    if (state.step < stepsTotal) writeState();
  };

  const render = () => requestAnimationFrame(place);
  const advance = () => {
    errorMessage = '';
    state.step += 1;
    state.sub = 0;
    baselineSize = null;
    if (resizeObserver) { resizeObserver.disconnect(); resizeObserver = null; }
    writeState();
    render();
  };
  const SPACE_PENDING_KEY = 'samepage-space-tour-pending-v1';
  const goSpaceTour = (markComplete = true) => {
    try {
      if (markComplete) {
        localStorage.setItem(COMPLETE_KEY, '1');
        localStorage.removeItem(DISMISS_KEY);
      } else {
        localStorage.setItem(DISMISS_KEY, '1');
      }
      sessionStorage.setItem(SPACE_PENDING_KEY, '1');
    } catch { /* Navigation still opens the reading space. */ }
    clearState();
    location.href = '/library?spaceTour=1';
  };
  const finish = (dismissOnly = true) => {
    try {
      if (dismissOnly) localStorage.setItem(DISMISS_KEY, '1');
    } catch { /* Ignore disabled storage. */ }
    clearState();
    currentTarget?.classList.remove('sp-tour-target');
    if (intervalId) clearInterval(intervalId);
    bodyObserver?.disconnect();
    resizeObserver?.disconnect();
    card.remove(); cursor.remove();
    launcher.hidden = false;
  };
  const restart = () => {
    try { localStorage.removeItem(COMPLETE_KEY); localStorage.removeItem(DISMISS_KEY); } catch { /* Ignore disabled storage. */ }
    state = { active: true, step: 0, sub: 0 };
    writeState();
    if (!columnPage) location.href = '/?tour=1';
    else render();
  };

  skipButton.addEventListener('click', () => {
    if (state.step >= stepsTotal) { finish(true); return; }
    if (state.step === 12) { goSpaceTour(true); return; }
    if (columnPage && state.step === 0) {
      state.step = 1;
      writeState(); render();
      return;
    }
    advance();
  });
  endButton.addEventListener('click', () => {
    if (state.step >= stepsTotal) { goSpaceTour(true); return; }
    finish(true);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && card.isConnected) finish();
  });
  document.addEventListener('click', (event) => {
    if (columnPage && event.target.closest('a.art') && (state.step === 0 || state.step === 1)) {
      state.step = 1;
      state.sub = 0;
      writeState();
    }
    const spaceLink = event.target.closest('.sp-space-link, a.sp-space-link, a[href="/library"], a[href^="/library?"]');
    if (spaceLink && state.active && state.step >= 12) {
      event.preventDefault();
      goSpaceTour(true);
    }
  }, true);
  document.addEventListener('selectionchange', () => {
    if (state.step !== 1 || !articlePage) return;
    const selection = getSelection();
    if (selection?.toString().trim() && document.querySelector('.post-body')?.contains(selection.anchorNode)) advance();
  });

  document.addEventListener('samepage:panel-toggle', (event) => {
    if (state.step === 2 && event.detail.open) advance();
    else if (state.step === 7) render();
    else if (state.step === 11 && state.sub === 1 && !event.detail.open) { state.sub = 2; writeState(); render(); }
    else if (state.step === 11 && state.sub === 2 && event.detail.open) {
      setTimeout(() => {
        const shell = document.querySelector('#samepage-panel');
        const expected = innerWidth <= 860 ? innerWidth - 16 : Math.min(358, innerWidth - 24);
        if (shell && Math.abs(shell.getBoundingClientRect().width - expected) <= 4) advance();
        else { errorMessage = '面板已重新展开；可再收起并打开一次确认默认尺寸。'; render(); }
      }, 380);
    }
  });
  document.addEventListener('samepage:assistant-received', (event) => {
    if (state.step === 3) {
      if (event.detail.save_note) { state.step = 5; state.sub = 0; writeState(); render(); }
      else advance();
    }
  });
  document.addEventListener('samepage:note-saved', (event) => {
    if (state.step === 4 && event.detail.role === 'user') advance();
    else if (state.step === 5 && event.detail.role === 'assistant') advance();
  });
  document.addEventListener('samepage:search-results', () => {
    if (state.step === 6 && state.sub === 0) { state.sub = 1; writeState(); render(); }
  });
  document.addEventListener('samepage:search-error', (event) => {
    if (state.step === 6) { errorMessage = event.detail.message; render(); }
  });
  document.addEventListener('samepage:search-reader-opened', () => {
    if (state.step === 6 && state.sub === 1) { state.sub = 2; writeState(); render(); }
  });
  document.addEventListener('samepage:search-return', () => {
    if (state.step === 6 && state.sub === 2) advance();
  });
  document.addEventListener('samepage:tab-change', (event) => {
    if (state.step === 7 && event.detail.tab === 'history') { state.sub = 1; writeState(); render(); }
    if (state.step === 8 && event.detail.tab === 'journal') render();
  });
  document.addEventListener('samepage:history-loaded', render);
  document.addEventListener('samepage:thought-map-opened', () => { if (state.step === 7) advance(); });
  document.addEventListener('samepage:journal-selection', (event) => {
    if (state.step === 8 && event.detail.count > 0) render();
  });
  document.addEventListener('samepage:journal-loaded', render);
  document.addEventListener('samepage:journal-generated', () => { if (state.step === 8) advance(); });
  document.addEventListener('samepage:journal-editor-opened', () => {
    if (state.step === 9 && state.sub === 0) { state.sub = 1; writeState(); render(); }
  });
  document.addEventListener('samepage:journal-memory-toggle', () => {
    if (state.step === 9 && state.sub === 1) { state.sub = 2; writeState(); render(); }
  });
  document.addEventListener('input', (event) => {
    if (state.step === 9 && state.sub === 2 && event.target.matches('.sp-settings input[placeholder*="第二段"]') && event.target.value.trim()) {
      state.sub = 3; writeState(); render();
    }
  }, true);
  document.addEventListener('samepage:journal-edited', () => {
    if (state.step === 9 && state.sub === 3) { state.sub = 4; writeState(); render(); }
  });
  document.addEventListener('samepage:journal-version-restored', () => {
    if (state.step === 9 && state.sub === 4) { state.sub = 5; writeState(); render(); }
  });
  document.addEventListener('samepage:journal-saved', () => { if (state.step === 9) advance(); });
  document.addEventListener('samepage:settings-opened', () => {
    if (state.step === 10 && state.sub === 0) { state.sub = 1; writeState(); render(); }
  });
  document.addEventListener('samepage:preferences-saved', () => { if (state.step === 10) advance(); });

  const watchPanelSize = () => {
    const shell = document.querySelector('#samepage-panel');
    if (!shell || !window.ResizeObserver || state.step !== 11 || state.sub !== 0) return;
    if (!baselineSize) {
      const rect = shell.getBoundingClientRect();
      baselineSize = { width: rect.width, height: rect.height };
    }
    if (!resizeObserver) {
      resizeObserver = new ResizeObserver(() => {
        if (state.step !== 11 || state.sub !== 0 || !baselineSize) return;
        const rect = shell.getBoundingClientRect();
        if (Math.abs(rect.width - baselineSize.width) > 24 || Math.abs(rect.height - baselineSize.height) > 24) {
          state.sub = 1; writeState(); render();
        }
      });
      resizeObserver.observe(shell);
    }
  };
  window.addEventListener('resize', render, { passive: true });
  window.addEventListener('scroll', render, { passive: true });
  bodyObserver = new MutationObserver(() => {
    if (state.step === 11 && state.sub === 0) watchPanelSize();
  });
  bodyObserver.observe(document.body, { childList: true, subtree: true });
  intervalId = setInterval(() => {
    if (!card.isConnected) return;
    if (state.step === 11 && state.sub === 0) watchPanelSize();
  }, 650);

  render();
})();
