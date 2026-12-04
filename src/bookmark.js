(() => {
  const storageKey = 'samepage-bookmarks-v1';
  const openCard = window.showShareCard;
  let saved = { cards: {}, recent: [] };
  try { saved = JSON.parse(localStorage.getItem(storageKey)) || saved; } catch {}
  function remember() {
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch {}
  }

  const palettes = [
    ['#b9c8c2', '#f5d6a4', '#83958d', '#596f65', '#314c43', '#d3b589'],
    ['#758a9a', '#efc5ae', '#9297a4', '#59697c', '#354458', '#b3c5c9'],
    ['#d2ad95', '#f7dfae', '#aa8874', '#896f60', '#53483d', '#e1be8d'],
    ['#9099ae', '#e6c5b2', '#8a8fa8', '#646780', '#41445d', '#c9b8bc'],
  ];
  const catalogue = Array.from({ length: 16 }, (_, index) => 'landscape-' + index);
  async function applyFolderArt(state, record) {
    const response = await fetch('/api/bookmark/images').catch(() => null);
    if (!response?.ok) return;
    const images = await response.json().catch(() => []);
    const currentCanvas = $('share-canvas');
    if (shareState !== state || !currentCanvas) return;
    const fresh = images.filter(path => !saved.recent.includes(path));
    const pool = fresh.length ? fresh : images;
    const art = images.includes(record.folderArt) ? record.folderArt : pool[Math.floor(Math.random() * pool.length)];
    if (!art) return;
    const image = new Image();
    image.src = art;
    try { await image.decode(); } catch { return; }
    if (shareState !== state || !currentCanvas.isConnected) return;
    state.paintArt = null;
    state.artImage = image;
    record.folderArt = art;
    const recent = saved.recent.filter(path => path.startsWith?.('/bookmark-images/') && path !== art);
    saved.recent = [...saved.recent.filter(path => path.startsWith?.('landscape-')), art, ...recent.slice(0, 7)];
    remember();
    currentCanvas.dataset.artId = art;
    drawShare();
  }

  // Original landscape artwork, drawn locally without third-party assets.
  function paintLandscape(c, w, h, index) {
    const [sky, glow, distant, middle, near, water] = palettes[index % palettes.length];
    let seed = index + 71;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const gradient = c.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, sky);
    gradient.addColorStop(0.65, glow);
    c.fillStyle = gradient;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff2d6';
    c.beginPath();
    c.arc(w * (0.22 + random() * 0.56), h * 0.17, w * 0.065, 0, Math.PI * 2);
    c.fill();
    [distant, middle, near].forEach((color, layer) => {
      const base = h * (0.49 + layer * 0.13);
      let y = base;
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(0, y);
      for (let x = w / 8; x <= w; x += w / 8) {
        const next = base - random() * h * (0.21 - layer * 0.045);
        c.quadraticCurveTo(x - w / 16, y, x, (y + next) / 2);
        y = next;
      }
      c.lineTo(w, h);
      c.lineTo(0, h);
      c.fill();
    });
    c.fillStyle = water;
    c.beginPath();
    c.moveTo(w * 0.58, h * 0.77);
    c.bezierCurveTo(w * 0.82, h * 0.86, w * 0.17, h * 0.88, w * 0.27, h);
    c.lineTo(w * 0.58, h);
    c.bezierCurveTo(w * 0.28, h * 0.9, w * 0.94, h * 0.84, w * 0.58, h * 0.77);
    c.fill();
    for (let i = 0; i < 9500; i++) {
      c.fillStyle = i % 2 ? '#fff8de15' : '#20242113';
      c.fillRect(random() * w, random() * h, 2, 2);
    }
  }

  function changeArt(state, record, reuse) {
    const eligible = catalogue.filter(id => !saved.recent.includes(id) && id !== record.art);
    const pool = eligible.length ? eligible : catalogue.filter(id => id !== record.art);
    const art = reuse && catalogue.includes(record.art) ? record.art : pool[Math.floor(Math.random() * pool.length)];
    state.paintArt = (context, width, height) => paintLandscape(context, width, height, catalogue.indexOf(art));
    record.art = art;
    const recent = saved.recent.filter(id => id.startsWith?.('landscape-') && id !== art);
    saved.recent = [...saved.recent.filter(id => id.startsWith?.('/bookmark-images/')), art, ...recent.slice(0, 7)];
    remember();
    drawShare();
  }

  window.showShareCard = function showLandscapeBookmark(id) {
    openCard(id);
    const state = shareState;
    const journal = data.journals.find(item => item.id === id);
    const canvas = $('share-canvas');
    if (!journal || !canvas) return;
    const record = saved.cards[id] ||= {};
    state.quote = record.quote || '';
    state.includeQuote = Boolean(state.quote) && !record.hidden;
    state.hideCaption = Boolean(record.hidden);
    changeArt(state, record, true);
    const exportButtons = [...document.querySelectorAll('.ticket-controls [data-action="download-share"], .ticket-controls [data-action="native-share"]')];
    exportButtons.forEach(button => { button.disabled = true; });
    applyFolderArt(state, record).finally(() => {
      exportButtons.forEach(button => { button.disabled = false; });
    });
  };
})();
