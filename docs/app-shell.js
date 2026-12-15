// ============================================================
// App shell: left navigation, hash routes (#/overview, #/map, ...)
// and the pages behind them.
//
// Loaded after dashboard.html's main script and uses its globals:
// map, popup, appEl, streetViewPanel, searchInput, searchList,
// searchEmpty, mapControls, getWardStats, getFlaggedData, getAreaData,
// AREA_CONFIG, featureCentroid, showParcelPopup,
// closeStreetView, setDrawerOpen, closeSearchResults,
// isAboutOpen.
// ============================================================
(() => {
  'use strict';

  const ROUTES = {
    overview:    'Overview',
    map:         'Risk map',
    areas:       'Areas',
    flagged:     'Flagged parcels',
    watchlist:   'Watchlist',
    reports:     'Reports and exports',
    settings:    'Settings'
  };
  const DEFAULT_ROUTE = 'map';

  const NAV_KEY = 'ps360.nav';
  const WATCH_KEY = 'ps360.watchlist';
  const CHORO_KEY = 'ps360.choroDefault';

  const nav = document.getElementById('nav');
  const shell = document.getElementById('shell');
  const pagesEl = document.getElementById('pages');
  const scrim = document.getElementById('nav-scrim');
  const openBtn = document.getElementById('nav-open');
  const collapseBtn = document.getElementById('nav-collapse');
  const searchBox = document.getElementById('search-box');
  const searchBtn = document.getElementById('search-btn');
  const tip = document.getElementById('nav-tip');
  const printArea = document.getElementById('print-area');

  const mqMobile = window.matchMedia('(max-width: 899px)');
  const mqWide = window.matchMedia('(min-width: 1440px)');

  // ── Small helpers ───────────────────────────────────────────
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
    remove(k) { try { localStorage.removeItem(k); } catch (_) {} }
  };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtInt = n => Number(n || 0).toLocaleString('en-US');
  const pct = (x, d = 1) => Number.isFinite(x) ? `${(x * 100).toFixed(d)}%` : '—';
  const idStr = v => { const n = parseInt(v, 10); return Number.isFinite(n) ? String(n) : ''; };
  const icon = (name, cls = 'ic') => `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
  const isTyping = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  function resizeMap() {
    if (map && !appEl.hidden) map.resize();
  }

  // ── Navigation: expanded, icon rail, mobile drawer ──────────
  let tempRail = false; // collapsed while Street View is open; not saved

  function preferredRail() {
    const saved = store.get(NAV_KEY);
    if (saved === 'rail') return true;
    if (saved === 'expanded') return false;
    return !mqWide.matches;
  }

  function updateCollapseButton() {
    const rail = nav.classList.contains('rail');
    document.getElementById('nav-collapse-label').textContent = rail ? 'Expand' : 'Collapse';
    document.getElementById('nav-collapse-icon').setAttribute('href', rail ? '#i-panel-left-open' : '#i-panel-left-close');
    collapseBtn.setAttribute('aria-expanded', String(!rail));
    collapseBtn.dataset.tip = rail ? 'Expand menu  [' : 'Collapse menu  [';
  }

  function setRail(rail, { save = true } = {}) {
    if (mqMobile.matches) return;
    tempRail = false;
    nav.classList.toggle('rail', rail);
    if (save) store.set(NAV_KEY, rail ? 'rail' : 'expanded');
    updateCollapseButton();
    hideTip();
    closeSearchPop();
  }

  function applyNavMode() {
    nav.classList.add('no-anim');
    if (mqMobile.matches) {
      nav.classList.remove('rail');
    } else {
      setDrawer(false, { focus: false });
      nav.classList.toggle('rail', tempRail || preferredRail());
    }
    updateCollapseButton();
    hideTip();
    closeSearchPop();
    void nav.offsetWidth;
    requestAnimationFrame(() => { nav.classList.remove('no-anim'); resizeMap(); });
  }

  // The map only needs one resize, once the width animation is done. Search
  // results opened while the menu was moving are re-anchored to the box.
  nav.addEventListener('transitionend', e => {
    if (e.target !== nav) return;
    if (e.propertyName === 'width') resizeMap();
    if (!searchList.hidden) fitSearchDropdown(searchList);
    if (!searchEmpty.hidden) fitSearchDropdown(searchEmpty);
  });

  collapseBtn.addEventListener('click', () => setRail(!nav.classList.contains('rail')));

  // Street View takes a third of the screen: give the map the nav's width back.
  function onStreetView(open) {
    if (mqMobile.matches) return;
    if (open && !nav.classList.contains('rail')) {
      tempRail = true;
      nav.classList.add('rail');
    } else if (!open && tempRail) {
      tempRail = false;
      nav.classList.toggle('rail', preferredRail());
    }
    updateCollapseButton();
  }

  // Mobile drawer
  const isDrawerOpen = () => nav.classList.contains('open');

  function setDrawer(open, { focus = true } = {}) {
    if (open && !mqMobile.matches) return;
    const was = isDrawerOpen();
    nav.classList.toggle('open', open);
    scrim.classList.toggle('open', open);
    openBtn.setAttribute('aria-expanded', String(open));
    // Inert keeps keyboard and screen-reader focus inside the open menu.
    shell.inert = open || isAboutOpen();
    if (!focus) return;
    if (open) {
      (nav.querySelector('.nav-item[aria-current="page"]') || document.getElementById('nav-close')).focus();
    } else if (was) {
      openBtn.focus();
    }
  }

  openBtn.addEventListener('click', () => setDrawer(true));
  document.getElementById('nav-close').addEventListener('click', () => setDrawer(false));
  scrim.addEventListener('click', () => setDrawer(false));

  // Swipe left on the drawer to close it. There is no edge swipe to open:
  // it would fight with panning the map.
  let touch = null;
  nav.addEventListener('touchstart', e => {
    if (!isDrawerOpen() || e.touches.length !== 1) return;
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), dx: 0, dragging: false };
  }, { passive: true });
  nav.addEventListener('touchmove', e => {
    if (!touch) return;
    const dx = e.touches[0].clientX - touch.x;
    const dy = e.touches[0].clientY - touch.y;
    if (!touch.dragging) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) { touch = null; return; } // vertical scroll
      touch.dragging = true;
      nav.style.transition = 'none';
    }
    touch.dx = Math.min(0, dx);
    nav.style.transform = `translateX(${touch.dx}px)`;
  }, { passive: true });
  nav.addEventListener('touchend', () => {
    if (!touch) return;
    const { dx, t, dragging } = touch;
    touch = null;
    if (!dragging) return;
    nav.style.transition = '';
    nav.style.transform = '';
    const fast = dx < -40 && Date.now() - t < 250;
    if (dx < -nav.offsetWidth * 0.3 || fast) setDrawer(false);
  });

  mqMobile.addEventListener('change', applyNavMode);
  mqWide.addEventListener('change', applyNavMode);

  // ── Rail tooltips ───────────────────────────────────────────
  let tipTimer = null, tipFor = null, tipWarmUntil = 0;
  const TIP_TARGETS = '.nav-item, #search-btn, .nav-logo';

  function tipText(el) {
    return el.dataset.tip || el.querySelector('.nav-label')?.textContent.trim() || el.getAttribute('aria-label') || '';
  }
  function showTip(el) {
    if (!nav.classList.contains('rail') || mqMobile.matches || searchBox.classList.contains('pop')) return;
    if (tipFor === el) return;
    hideTip();
    tipFor = el;
    tipTimer = setTimeout(() => {
      tip.textContent = tipText(el);
      const r = el.getBoundingClientRect();
      tip.style.left = `${Math.round(r.right + 8)}px`;
      tip.style.top = `${Math.round(r.top + r.height / 2 - tip.offsetHeight / 2)}px`;
      tip.classList.add('show');
    }, Date.now() < tipWarmUntil ? 0 : 300);
  }
  function hideTip() {
    clearTimeout(tipTimer);
    if (tip.classList.contains('show')) tipWarmUntil = Date.now() + 500;
    tip.classList.remove('show');
    tipFor = null;
  }
  nav.addEventListener('mouseover', e => { const el = e.target.closest(TIP_TARGETS); if (el) showTip(el); });
  nav.addEventListener('mouseout', e => {
    const el = e.target.closest(TIP_TARGETS);
    if (el && !el.contains(e.relatedTarget)) hideTip();
  });
  nav.addEventListener('focusin', e => {
    const el = e.target.closest(TIP_TARGETS);
    if (el && el.matches(':focus-visible')) showTip(el);
  });
  nav.addEventListener('focusout', hideTip);
  nav.addEventListener('click', hideTip);
  nav.querySelector('.nav-scroll').addEventListener('scroll', hideTip, { passive: true });

  // ── Search in the nav ───────────────────────────────────────
  document.getElementById('search-kbd').textContent = isMac ? '⌘K' : 'Ctrl K';
  searchBtn.dataset.tip = `Search flagged parcels  ${isMac ? '⌘K' : 'Ctrl K'}`;

  function openSearchPop() {
    const top = searchBox.getBoundingClientRect().top;
    searchBox.style.top = `${top}px`;
    searchBox.classList.add('pop');
    hideTip();
  }
  function closeSearchPop() {
    if (!searchBox.classList.contains('pop')) return;
    searchBox.classList.remove('pop');
    searchBox.style.top = '';
    closeSearchResults();
  }
  function openSearch() {
    if (isAboutOpen()) return;
    if (mqMobile.matches) setDrawer(true, { focus: false });
    else if (nav.classList.contains('rail')) openSearchPop();
    searchInput.focus();
    searchInput.select();
  }

  searchBtn.addEventListener('click', () => {
    if (!mqMobile.matches && nav.classList.contains('rail') && !searchBox.classList.contains('pop')) openSearch();
  });
  searchBox.addEventListener('focusout', e => {
    if (!e.relatedTarget || !searchBox.contains(e.relatedTarget)) {
      // Let a click on a result finish before the popover closes.
      setTimeout(() => { if (!searchBox.contains(document.activeElement)) closeSearchPop(); }, 0);
    }
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('#search-box')) closeSearchPop();
  });
  window.addEventListener('resize', () => { if (!searchList.hidden) fitSearchDropdown(searchList); });

  // ── Keyboard: ⌘K / Ctrl K search, [ collapse, Escape ─────────
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
    } else if (e.key === '[' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(e.target) && !mqMobile.matches && !isAboutOpen()) {
      e.preventDefault();
      setRail(!nav.classList.contains('rail'));
    }
  });
  // Capture phase, so the menu closes before the map's own Escape handling.
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || isAboutOpen()) return;
    const resultsOpen = !searchList.hidden || !searchEmpty.hidden;
    if (resultsOpen) return; // the search box closes its list first
    if (searchBox.classList.contains('pop')) {
      e.stopPropagation();
      closeSearchPop();
      searchBtn.focus();
    } else if (isDrawerOpen()) {
      e.stopPropagation();
      setDrawer(false);
    }
  }, true);

  // Help and about: close the drawer behind the dialog on phones.
  document.getElementById('about-btn').addEventListener('click', () => {
    if (isDrawerOpen()) setDrawer(false, { focus: false });
  });

  // ── Routing ─────────────────────────────────────────────────
  let current = null;
  const rendered = new Set();

  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, query = ''] = raw.split('?');
    return { name: ROUTES[path] ? path : DEFAULT_ROUTE, params: new URLSearchParams(query) };
  }

  function leaveMap() {
    if (popup) popup.remove();
    if (!streetViewPanel.hidden) closeStreetView({ restoreFocus: false });
    if (appEl.classList.contains('drawer-open')) setDrawerOpen(false);
  }

  function focusHeading(name) {
    const h = name === 'map' ? document.getElementById('map-title') : pagesEl.querySelector(`.page[data-page="${name}"] h1`);
    if (h) h.focus({ preventScroll: true });
  }

  function render(fromUser) {
    const { name, params } = parseHash();
    const prev = current;
    current = name;
    if (prev === 'map' && name !== 'map') leaveMap();
    closeSearchPop();
    hideTip();

    nav.querySelectorAll('[data-route]').forEach(a => {
      if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    const title = ROUTES[name];
    document.title = `${title} — Vacancy Risk Dashboard`;
    document.getElementById('topbar-title').textContent = title;

    const onMap = name === 'map';
    appEl.hidden = !onMap;
    pagesEl.hidden = onMap;
    if (onMap) {
      resizeMap();
      if (params.toString()) mapControls.route(params);
      else syncMapHash();
    } else {
      showPage(name, params);
    }

    const finish = () => { if (fromUser) focusHeading(name); };
    if (isDrawerOpen()) setTimeout(() => { setDrawer(false, { focus: false }); finish(); }, 150);
    else finish();
  }

  window.addEventListener('hashchange', () => render(true));
  // Clicking the item for the page you're on still closes the drawer.
  nav.addEventListener('click', e => {
    const link = e.target.closest('[data-route]');
    if (link && link.dataset.route === current && isDrawerOpen()) setTimeout(() => setDrawer(false, { focus: false }), 150);
  });

  // Show the map now (no hashchange round trip), so the caller can fly to a parcel.
  function showMap() {
    closeSearchPop();
    if (current !== 'map') {
      history.pushState(null, '', '#/map');
      render(false);
    }
    if (isDrawerOpen()) setDrawer(false, { focus: false });
    resizeMap();
  }

  function showParcelOnMap(row) {
    showMap();
    mapControls.prepareParcel();
    if (!map || !Number.isFinite(row.lat) || !Number.isFinite(row.lng)) return;
    if (popup) popup.remove();
    map.flyTo({ center: [row.lng, row.lat], zoom: 16 });
    map.once('moveend', () => showParcelPopup(row, { lng: row.lng, lat: row.lat }));
  }

  // ── Map filters in the URL ──────────────────────────────────
  function syncMapHash() {
    if (current !== 'map') return;
    const q = mapControls.query();
    const hash = q ? `#/map?${q}` : '#/map';
    if (location.hash !== hash && (location.hash || q)) history.replaceState(null, '', hash);
  }
  appEl.addEventListener('areachange', syncMapHash);

  // ── Watchlist (this browser only) ───────────────────────────
  const watchBadge = document.getElementById('watch-count');
  const watchItem = nav.querySelector('[data-route="watchlist"]');

  function loadWatch() {
    try {
      const v = JSON.parse(store.get(WATCH_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (_) { return []; }
  }
  function saveWatch(list) {
    store.set(WATCH_KEY, JSON.stringify(list));
    updateWatchBadge();
  }
  const isSaved = pn => loadWatch().some(w => w.parcel_number === String(pn));

  function snapshot(props, lat, lng) {
    return {
      parcel_number: String(props.parcel_number || ''),
      address: props.address || '',
      geographic_ward: idStr(props.geographic_ward),
      census_tract: idStr(props.census_tract),
      zip_code: idStr(props.zip_code),
      risk_score: Number(props.risk_score) || 0,
      ensemble_prob: Number(props.ensemble_prob) || 0,
      ensemble_flag: Number(props.ensemble_flag) || 0,
      ovs: Number(props.ovs) || 0,
      qtile_tier: props.qtile_tier || '',
      lat: Number(lat),
      lng: Number(lng),
      saved_at: new Date().toISOString()
    };
  }
  function toggleSaved(props, lat, lng) {
    const pn = String(props.parcel_number || '');
    if (!pn) return false;
    const list = loadWatch();
    const i = list.findIndex(w => w.parcel_number === pn);
    if (i >= 0) list.splice(i, 1);
    else list.unshift(snapshot(props, lat, lng));
    saveWatch(list);
    return i < 0;
  }
  function updateWatchBadge() {
    const n = loadWatch().length;
    watchBadge.hidden = !n;
    watchBadge.textContent = String(n);
    watchItem.dataset.tip = n ? `Watchlist · ${n} saved` : 'Watchlist';
    watchItem.setAttribute('aria-label', n ? `Watchlist, ${n} saved` : 'Watchlist');
  }
  window.addEventListener('storage', e => {
    if (e.key !== WATCH_KEY) return;
    updateWatchBadge();
    if (current === 'watchlist') showPage('watchlist');
  });

  const saveLabel = saved => (saved ? 'Saved to watchlist' : 'Save to watchlist');

  // Save button in the parcel popup
  document.getElementById('map-container').addEventListener('click', e => {
    const btn = e.target.closest('.popup-save-btn');
    if (!btn || !selectedStreetViewParcel) return;
    const { props, lat, lng } = selectedStreetViewParcel;
    const saved = toggleSaved(props, lat, lng);
    btn.setAttribute('aria-pressed', String(saved));
    btn.textContent = saveLabel(saved);
  });

  // ── CSV and printing ────────────────────────────────────────
  function csvCell(v) {
    let s = v == null ? '' : String(v);
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = `'${s}`; // no spreadsheet formulas
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function downloadCsv(filename, columns, rows) {
    const lines = [columns.map(c => csvCell(c.label)).join(',')];
    rows.forEach(r => lines.push(columns.map(c => csvCell(c.get(r))).join(',')));
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function printHtml(html) {
    printArea.innerHTML = html;
    window.print();
  }
  const today = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const stamp = () => new Date().toISOString().slice(0, 10);

  const PARCEL_CSV = [
    { label: 'parcel_number', get: r => r.parcel_number },
    { label: 'address', get: r => r.address },
    { label: 'ward', get: r => idStr(r.geographic_ward) },
    { label: 'census_tract', get: r => idStr(r.census_tract) },
    { label: 'zip_code', get: r => idStr(r.zip_code) },
    { label: 'risk_score', get: r => r.risk_score },
    { label: 'ensemble_prob', get: r => (Number(r.ensemble_prob) || 0).toFixed(4) },
    { label: 'city_vacancy_signal', get: r => (Number(r.ovs) === 1 ? 'yes' : 'no') }
  ];

  function fieldListHtml(title, subtitle, rows) {
    const body = rows.map((r, i) => `<tr><td class="num">${i + 1}</td><td>${esc(r.parcel_number)}</td><td>${esc(r.address)}</td><td>${esc(idStr(r.geographic_ward))}</td><td>${esc(idStr(r.census_tract))}</td><td class="num">${esc(r.risk_score)}</td><td class="num">${pct(Number(r.ensemble_prob), 1)}</td><td>${Number(r.ovs) === 1 ? 'Yes' : 'No'}</td><td class="notes"></td></tr>`).join('');
    return `<h1>${esc(title)}</h1><p>${esc(subtitle)}</p><p>Printed ${esc(today())} from the Vacancy Risk Dashboard (experimental model; not a determination of vacancy).</p>
      <table><thead><tr><th class="num">#</th><th>Parcel</th><th>Address</th><th>Ward</th><th>Tract</th><th class="num">Risk score</th><th class="num">Probability</th><th>City signal</th><th>Field notes</th></tr></thead><tbody>${body}</tbody></table>`;
  }

  // ── Shared table builder ────────────────────────────────────
  // columns: { key, label, num?, get(row), html?(row) }; state: { key, dir }
  function tableHtml(columns, rows, state, actions) {
    const head = columns.map(c => {
      const sorted = state && state.key === c.key;
      const aria = sorted ? ` aria-sort="${state.dir < 0 ? 'descending' : 'ascending'}"` : '';
      const arrow = sorted ? `<span class="sort-arrow" aria-hidden="true">${state.dir < 0 ? '▼' : '▲'}</span>` : '';
      const inner = state ? `<button class="sort-btn" type="button" data-sort="${c.key}">${esc(c.label)}${arrow}</button>` : esc(c.label);
      return `<th scope="col"${c.num ? ' class="num"' : ''}${aria}>${inner}</th>`;
    }).join('') + (actions ? '<th scope="col" class="actions"><span class="sr-only">Actions</span></th>' : '');
    const body = rows.map((r, i) => '<tr>' + columns.map(c => {
      const cls = [c.num ? 'num' : '', c.wrap ? 'wrap' : ''].filter(Boolean).join(' ');
      return `<td${cls ? ` class="${cls}"` : ''}>${c.html ? c.html(r) : esc(c.get(r))}</td>`;
    }).join('') + (actions ? `<td class="actions">${actions(r, i)}</td>` : '') + '</tr>').join('');
    return `<div class="table-wrap"><table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  function sortRows(rows, columns, state) {
    const col = columns.find(c => c.key === state.key) || columns[0];
    return [...rows].sort((a, b) => {
      const x = col.sortVal ? col.sortVal(a) : col.get(a);
      const y = col.sortVal ? col.sortVal(b) : col.get(b);
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * state.dir;
      return String(x).localeCompare(String(y), 'en', { numeric: true }) * state.dir;
    });
  }
  function nextSort(state, key, defaultDir = -1) {
    return state.key === key ? { key, dir: -state.dir } : { key, dir: defaultDir };
  }

  // ── Data shaping ────────────────────────────────────────────
  let flaggedRowsPromise = null;
  function getFlaggedRows() {
    if (!flaggedRowsPromise) {
      flaggedRowsPromise = getFlaggedData().then(fc => fc.features.map(f => {
        const c = featureCentroid(f.geometry) || [NaN, NaN];
        return { ...f.properties, lng: c[0], lat: c[1] };
      }).sort((a, b) => (b.risk_score - a.risk_score) || (b.ensemble_prob - a.ensemble_prob)));
      flaggedRowsPromise.catch(() => { flaggedRowsPromise = null; });
    }
    return flaggedRowsPromise;
  }

  const AREA_LEVELS = {
    ward:  { label: 'Wards', one: 'Ward', key: 'ward' },
    tract: { label: 'Census tracts', one: 'Tract', key: 'tract' },
    zip:   { label: 'ZIP codes', one: 'ZIP', key: 'zip' }
  };
  async function getAreaStats(level) {
    const data = await getAreaData(level);
    return Object.values(data.statsBy);
  }
  const areaColumns = level => [
    { key: 'area', label: AREA_LEVELS[level].one, get: r => `${AREA_LEVELS[level].one} ${r[level]}`, sortVal: r => Number(r[level]) },
    { key: 'total', label: 'Parcels', num: true, get: r => fmtInt(r.total), sortVal: r => r.total || 0 },
    { key: 'flagged', label: 'Flagged', num: true, get: r => fmtInt(r.flagged), sortVal: r => r.flagged || 0 },
    { key: 'share', label: 'Flagged share', num: true, get: r => pct(r.total ? r.flagged / r.total : NaN, 2), sortVal: r => (r.total ? r.flagged / r.total : 0) },
    { key: 'ovs', label: 'Observed vacancy', num: true, get: r => pct(r.total ? r.observed_vacant / r.total : NaN, 2), sortVal: r => (r.total ? r.observed_vacant / r.total : 0) },
    { key: 'under', label: 'No city signal', num: true, get: r => fmtInt(r.underreported), sortVal: r => r.underreported || 0 },
    { key: 'mean', label: 'Mean probability', num: true, get: r => pct(r.mean_prob, 2), sortVal: r => r.mean_prob || 0 }
  ];
  const mapLink = (level, id, label = 'Show on map') =>
    `<a class="btn" href="#/map?${level}=${encodeURIComponent(id)}">${icon('map-pin')}${esc(label)}</a>`;

  // ── Pages ───────────────────────────────────────────────────
  function pageSection(name) {
    let sec = pagesEl.querySelector(`.page[data-page="${name}"]`);
    if (!sec) {
      sec = document.createElement('section');
      sec.className = 'page';
      sec.dataset.page = name;
      sec.setAttribute('aria-labelledby', `page-title-${name}`);
      pagesEl.appendChild(sec);
    }
    return sec;
  }
  function head(name, lead) {
    return `<div class="page-head"><h1 id="page-title-${name}" tabindex="-1">${esc(ROUTES[name])}</h1>${lead ? `<p class="page-lead">${lead}</p>` : ''}</div>`;
  }
  // Draws the heading once; async pages fill in only the body below it, so a
  // focused heading isn't replaced when the data arrives.
  function pageFrame(sec, name, lead) {
    sec.innerHTML = head(name, lead) + '<div class="page-body"><div class="loading">Loading…</div></div>';
    return sec.querySelector('.page-body');
  }
  const kpi = (label, value, note) => `<div class="kpi"><div class="kpi-label">${esc(label)}</div><div class="kpi-value">${esc(value)}</div>${note ? `<div class="kpi-note">${esc(note)}</div>` : ''}</div>`;
  const failed = (what, err) => {
    console.warn(`${what} failed:`, err);
    return `<div class="empty"><strong>Couldn't load ${esc(what)}</strong>Check your connection and reload the page.</div>`;
  };

  // Pages that keep state between visits re-render on every visit; the
  // static ones render once.
  const DYNAMIC = new Set(['watchlist', 'settings']);

  function showPage(name, params) {
    pagesEl.querySelectorAll('.page').forEach(s => { s.hidden = s.dataset.page !== name; });
    const sec = pageSection(name);
    sec.hidden = false;
    pagesEl.scrollTop = 0;
    if (rendered.has(name) && !DYNAMIC.has(name)) return;
    rendered.add(name);
    PAGES[name](sec, params);
  }

  const PAGES = {
    async overview(sec) {
      const body = pageFrame(sec, 'overview', 'Predicted vacancy risk for Philadelphia’s residential parcels. Scores use city records from before October 1, 2025.');
      try {
        const wards = await getWardStats();
        const sum = k => wards.reduce((a, w) => a + (Number(w[k]) || 0), 0);
        const total = sum('total'), flagged = sum('flagged'), ovs = sum('observed_vacant'), under = sum('underreported');
        const top = [...wards].sort((a, b) => b.flagged - a.flagged).slice(0, 10);
        const cols = areaColumns('ward').filter(c => c.key !== 'mean');
        body.innerHTML = `
          <div class="kpi-grid">
            ${kpi('Parcels scored', fmtInt(total), 'Residential parcels with a risk score')}
            ${kpi('Flagged parcels', fmtInt(flagged), `About the top 1% of risk scores (${pct(flagged / total, 2)} of parcels)`)}
            ${kpi('Observed vacancy', pct(ovs / total, 2), `${fmtInt(ovs)} parcels with a city vacancy signal`)}
            ${kpi('Flagged, no city signal', fmtInt(under), 'Flagged parcels with no city vacancy record')}
          </div>
          <h2>Wards with the most flagged parcels</h2>
          ${tableHtml(cols, top, null, r => mapLink('ward', r.ward))}
          <p class="note">Counts are summed from the ward totals. A few parcels have no ward, so citywide totals elsewhere can differ slightly.</p>
          <div class="toolbar" style="margin-top:20px"><a class="btn" href="#/map">${icon('map')}Open the risk map</a><a class="btn" href="#/areas">${icon('land-plot')}Compare all areas</a></div>`;
      } catch (err) { body.innerHTML = failed('ward statistics', err); }
    },

    areas(sec) {
      const state = { level: 'ward', sort: { key: 'flagged', dir: -1 }, q: '' };
      sec.innerHTML = head('areas', 'Compare wards, census tracts and ZIP codes. Each row opens the map zoomed to that area.') + `
        <div class="toolbar">
          <div class="seg" role="group" aria-label="Area level">
            ${Object.entries(AREA_LEVELS).map(([k, v]) => `<button type="button" data-level="${k}" aria-pressed="${k === state.level}">${v.label}</button>`).join('')}
          </div>
          <input class="field" type="search" id="areas-q" placeholder="Find a number" aria-label="Find an area by number" inputmode="numeric">
          <span class="spacer"></span>
          <span class="note" id="areas-count" role="status" style="margin:0"></span>
        </div>
        <div id="areas-table"><div class="loading">Loading…</div></div>
        <p class="note">Totals differ slightly between levels because a few parcels have no ward, tract or ZIP.</p>`;
      const tableEl = sec.querySelector('#areas-table');
      const draw = async () => {
        try {
          const all = await getAreaStats(state.level);
          const cols = areaColumns(state.level);
          const rows = sortRows(all.filter(r => !state.q || String(r[state.level]).includes(state.q)), cols, state.sort);
          sec.querySelector('#areas-count').textContent = `${fmtInt(rows.length)} of ${fmtInt(all.length)} ${AREA_LEVELS[state.level].label.toLowerCase()}`;
          tableEl.innerHTML = rows.length
            ? tableHtml(cols, rows, state.sort, r => mapLink(state.level, r[state.level]))
            : '<div class="empty"><strong>No matching areas</strong>Try a different number.</div>';
        } catch (err) { tableEl.innerHTML = failed('area statistics', err); }
      };
      sec.querySelector('.seg').addEventListener('click', e => {
        const b = e.target.closest('[data-level]');
        if (!b) return;
        state.level = b.dataset.level;
        sec.querySelectorAll('[data-level]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        draw();
      });
      sec.querySelector('#areas-q').addEventListener('input', e => { state.q = e.target.value.trim(); draw(); });
      tableEl.addEventListener('click', e => {
        const b = e.target.closest('[data-sort]');
        if (!b) return;
        state.sort = nextSort(state.sort, b.dataset.sort, b.dataset.sort === 'area' ? 1 : -1);
        draw().then(() => tableEl.querySelector(`[data-sort="${b.dataset.sort}"]`)?.focus());
      });
      draw();
    },

    async flagged(sec) {
      const PAGE_SIZE = 50;
      const state = { ward: '', tract: '', noSignal: false, sort: { key: 'risk', dir: -1 }, page: 0 };
      const body = pageFrame(sec, 'flagged', 'Parcels the model flags, about the top 1% of risk scores. Filter by area, then print a field list or export the rows.');
      let all;
      try { all = await getFlaggedRows(); } catch (err) { body.innerHTML = failed('flagged parcels', err); return; }
      const wards = [...new Set(all.map(r => idStr(r.geographic_ward)).filter(Boolean))].sort((a, b) => a - b);
      const cols = [
        { key: 'parcel', label: 'Parcel', get: r => r.parcel_number },
        { key: 'address', label: 'Address', get: r => r.address || '', wrap: true },
        { key: 'ward', label: 'Ward', num: true, get: r => idStr(r.geographic_ward), sortVal: r => Number(r.geographic_ward) || 0 },
        { key: 'tract', label: 'Tract', num: true, get: r => idStr(r.census_tract), sortVal: r => Number(r.census_tract) || 0 },
        { key: 'zip', label: 'ZIP', num: true, get: r => idStr(r.zip_code), sortVal: r => Number(r.zip_code) || 0 },
        { key: 'risk', label: 'Risk score', num: true, get: r => r.risk_score, sortVal: r => Number(r.risk_score) || 0 },
        { key: 'prob', label: 'Probability', num: true, get: r => pct(Number(r.ensemble_prob), 1), sortVal: r => Number(r.ensemble_prob) || 0 },
        { key: 'signal', label: 'City signal', get: r => (Number(r.ovs) === 1 ? 'Yes' : 'No') }
      ];
      body.innerHTML = `
        <div class="toolbar">
          <select class="field" id="fl-ward" aria-label="Ward"><option value="">All wards</option>${wards.map(w => `<option value="${w}">Ward ${w}</option>`).join('')}</select>
          <input class="field" type="search" id="fl-tract" placeholder="Tract number" aria-label="Census tract number" inputmode="numeric" style="width:130px">
          <label class="inline"><input type="checkbox" id="fl-nosignal"> No city vacancy signal only</label>
          <span class="spacer"></span>
          <button class="btn" type="button" id="fl-print">${icon('printer')}Print field list</button>
          <button class="btn" type="button" id="fl-csv">${icon('download')}Export CSV</button>
        </div>
        <p class="note" id="fl-count" role="status" style="margin:0 0 10px"></p>
        <div id="fl-table"></div>
        <div class="pager"><button class="btn" type="button" id="fl-prev">Previous</button><span id="fl-page"></span><button class="btn" type="button" id="fl-next">Next</button></div>
        <p class="note">Risk score ranks parcels against all scored parcels (higher is riskier). Probability is the calibrated ensemble probability. “City signal” means a Clean &amp; Seal, open vacancy violation or vacant license is already on record.</p>`;
      const tableEl = sec.querySelector('#fl-table');
      const filtered = () => sortRows(all.filter(r =>
        (!state.ward || idStr(r.geographic_ward) === state.ward) &&
        (!state.tract || idStr(r.census_tract) === state.tract) &&
        (!state.noSignal || Number(r.ovs) !== 1)), cols, state.sort);
      let rows = [];
      const draw = () => {
        rows = filtered();
        const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
        state.page = Math.min(state.page, pages - 1);
        const slice = rows.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
        sec.querySelector('#fl-count').textContent = `${fmtInt(rows.length)} of ${fmtInt(all.length)} flagged parcels`;
        tableEl.innerHTML = slice.length
          ? tableHtml(cols, slice, state.sort, (r, i) => {
              const saved = isSaved(r.parcel_number);
              const idx = state.page * PAGE_SIZE + i;
              return `<button class="btn btn-icon" type="button" data-act="map" data-i="${idx}" aria-label="Show parcel ${esc(r.parcel_number)} on the map">${icon('map-pin')}</button>`
                + `<button class="btn btn-icon" type="button" data-act="save" data-i="${idx}" aria-pressed="${saved}" aria-label="Save parcel ${esc(r.parcel_number)} to watchlist">${icon('bookmark')}</button>`;
            })
          : '<div class="empty"><strong>No flagged parcels match</strong>Clear a filter to see more.</div>';
        sec.querySelector('#fl-page').textContent = `Page ${state.page + 1} of ${pages}`;
        sec.querySelector('#fl-prev').disabled = state.page === 0;
        sec.querySelector('#fl-next').disabled = state.page >= pages - 1;
      };
      const refilter = () => { state.page = 0; draw(); };
      sec.querySelector('#fl-ward').addEventListener('change', e => { state.ward = e.target.value; refilter(); });
      sec.querySelector('#fl-tract').addEventListener('input', e => { state.tract = idStr(e.target.value.trim()); refilter(); });
      sec.querySelector('#fl-nosignal').addEventListener('change', e => { state.noSignal = e.target.checked; refilter(); });
      sec.querySelector('#fl-prev').addEventListener('click', () => { state.page--; draw(); });
      sec.querySelector('#fl-next').addEventListener('click', () => { state.page++; draw(); });
      tableEl.addEventListener('click', e => {
        const s = e.target.closest('[data-sort]');
        if (s) {
          state.sort = nextSort(state.sort, s.dataset.sort, ['parcel', 'address', 'signal'].includes(s.dataset.sort) ? 1 : -1);
          draw();
          tableEl.querySelector(`[data-sort="${s.dataset.sort}"]`)?.focus();
          return;
        }
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const r = rows[Number(b.dataset.i)];
        if (!r) return;
        if (b.dataset.act === 'map') showParcelOnMap(r);
        else {
          const saved = toggleSaved(r, r.lat, r.lng);
          b.setAttribute('aria-pressed', String(saved));
        }
      });
      const filterText = () => [state.ward && `Ward ${state.ward}`, state.tract && `Tract ${state.tract}`, state.noSignal && 'no city vacancy signal'].filter(Boolean).join(', ') || 'All flagged parcels';
      sec.querySelector('#fl-csv').addEventListener('click', () => downloadCsv(`flagged-parcels-${stamp()}.csv`, PARCEL_CSV, filtered()));
      sec.querySelector('#fl-print').addEventListener('click', () => {
        const list = filtered();
        printHtml(fieldListHtml('Flagged parcels — field list', `${filterText()} · ${fmtInt(list.length)} parcels, highest risk first`, list));
      });
      draw();
    },

    watchlist(sec) {
      const list = loadWatch();
      const lead = 'Parcels you saved from the map or the flagged list. They’re kept in this browser only, so they won’t appear on another device.';
      if (!list.length) {
        sec.innerHTML = head('watchlist', lead) + '<div class="empty"><strong>Your watchlist is empty</strong>Open a parcel on the risk map and choose “Save to watchlist”, or use the bookmark button in Flagged parcels.</div>';
        return;
      }
      const cols = [
        { key: 'parcel', label: 'Parcel', get: r => r.parcel_number },
        { key: 'address', label: 'Address', get: r => r.address || '', wrap: true },
        { key: 'ward', label: 'Ward', num: true, get: r => r.geographic_ward },
        { key: 'risk', label: 'Risk score', num: true, get: r => r.risk_score },
        { key: 'prob', label: 'Probability', num: true, get: r => pct(r.ensemble_prob, 1) },
        { key: 'signal', label: 'City signal', get: r => (r.ovs === 1 ? 'Yes' : 'No') },
        { key: 'saved', label: 'Saved', get: r => (r.saved_at ? new Date(r.saved_at).toLocaleDateString('en-US') : '') }
      ];
      sec.innerHTML = head('watchlist', lead) + `
        <div class="toolbar"><span class="note" style="margin:0">${fmtInt(list.length)} saved ${list.length === 1 ? 'parcel' : 'parcels'}</span><span class="spacer"></span>
          <button class="btn" type="button" id="wl-print">${icon('printer')}Print list</button>
          <button class="btn" type="button" id="wl-csv">${icon('download')}Export CSV</button></div>
        ${tableHtml(cols, list, null, (r, i) =>
          `<button class="btn btn-icon" type="button" data-act="map" data-i="${i}" aria-label="Show parcel ${esc(r.parcel_number)} on the map">${icon('map-pin')}</button>`
          + `<button class="btn btn-icon" type="button" data-act="remove" data-i="${i}" aria-label="Remove parcel ${esc(r.parcel_number)} from watchlist">${icon('trash-2')}</button>`)}`;
      sec.querySelector('.table-wrap').addEventListener('click', e => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const r = list[Number(b.dataset.i)];
        if (!r) return;
        if (b.dataset.act === 'map') showParcelOnMap(r);
        else {
          saveWatch(loadWatch().filter(w => w.parcel_number !== r.parcel_number));
          PAGES.watchlist(sec);
          (sec.querySelector('[data-act="remove"]') || sec.querySelector('h1')).focus();
        }
      });
      sec.querySelector('#wl-csv').addEventListener('click', () => downloadCsv(`watchlist-${stamp()}.csv`, PARCEL_CSV, list));
      sec.querySelector('#wl-print').addEventListener('click', () => printHtml(fieldListHtml('Watchlist', `${fmtInt(list.length)} saved parcels`, list)));
    },

    async reports(sec) {
      const body = pageFrame(sec, 'reports', 'Print a one-ward brief for a field team, or download the data behind the dashboard.');
      let wards;
      try { wards = await getWardStats(); } catch (err) { body.innerHTML = failed('ward statistics', err); return; }
      const sorted = [...wards].sort((a, b) => a.ward - b.ward);
      body.innerHTML = `
        <h2>Ward brief</h2>
        <p>One page of ward totals followed by its flagged parcels, highest risk first, with space for field notes.</p>
        <div class="toolbar">
          <select class="field" id="rp-ward" aria-label="Ward for the brief">${sorted.map(w => `<option value="${w.ward}">Ward ${w.ward} · ${fmtInt(w.flagged)} flagged</option>`).join('')}</select>
          <button class="btn" type="button" id="rp-print">${icon('printer')}Print ward brief</button>
        </div>
        <h2>Downloads</h2>
        <div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">File</th><th scope="col">What it holds</th><th scope="col" class="actions"><span class="sr-only">Download</span></th></tr></thead><tbody>
          <tr><td>Ward statistics</td><td class="wrap">Parcels, flagged, observed vacancy, no-signal count and mean probability for each of ${fmtInt(wards.length)} wards</td><td class="actions"><button class="btn" type="button" data-dl="ward">${icon('download')}CSV</button></td></tr>
          <tr><td>Census tract statistics</td><td class="wrap">The same measures for each census tract</td><td class="actions"><button class="btn" type="button" data-dl="tract">${icon('download')}CSV</button></td></tr>
          <tr><td>ZIP code statistics</td><td class="wrap">The same measures for each ZIP code</td><td class="actions"><button class="btn" type="button" data-dl="zip">${icon('download')}CSV</button></td></tr>
          <tr><td>Flagged parcels</td><td class="wrap">Every flagged parcel with its address, area, risk score, probability and city signal</td><td class="actions"><button class="btn" type="button" data-dl="flagged">${icon('download')}CSV</button></td></tr>
        </tbody></table></div>`;
      sec.querySelector('#rp-print').addEventListener('click', async () => {
        const ward = sec.querySelector('#rp-ward').value;
        const w = wards.find(x => String(x.ward) === ward);
        const rows = (await getFlaggedRows()).filter(r => idStr(r.geographic_ward) === ward);
        const summary = w ? `<h2>Ward totals</h2><table><tbody>
            <tr><th>Parcels scored</th><td class="num">${fmtInt(w.total)}</td><th>Flagged parcels</th><td class="num">${fmtInt(w.flagged)}</td></tr>
            <tr><th>Observed vacancy</th><td class="num">${pct(w.total ? w.observed_vacant / w.total : NaN, 2)}</td><th>Flagged, no city signal</th><td class="num">${fmtInt(w.underreported)}</td></tr>
          </tbody></table><h2>Flagged parcels</h2>` : '';
        const list = fieldListHtml(`Ward ${ward} brief`, `${fmtInt(rows.length)} flagged parcels, highest risk first`, rows);
        printHtml(list.replace('<table>', `${summary}<table>`));
      });
      sec.addEventListener('click', async e => {
        const b = e.target.closest('[data-dl]');
        if (!b) return;
        const level = b.dataset.dl;
        try {
          if (level === 'flagged') {
            downloadCsv(`flagged-parcels-${stamp()}.csv`, PARCEL_CSV, await getFlaggedRows());
          } else {
            const rows = (await getAreaStats(level)).sort((a, c) => a[level] - c[level]);
            downloadCsv(`${level}-statistics-${stamp()}.csv`, [
              { label: level, get: r => r[level] },
              { label: 'parcels', get: r => r.total },
              { label: 'flagged', get: r => r.flagged },
              { label: 'observed_vacant', get: r => r.observed_vacant },
              { label: 'flagged_no_city_signal', get: r => r.underreported },
              { label: 'mean_prob', get: r => (Number(r.mean_prob) || 0).toFixed(5) }
            ], rows);
          }
        } catch (err) { console.warn('Download failed:', err); }
      });
    },

    settings(sec) {
      const level = store.get(CHORO_KEY) || 'ward';
      const n = loadWatch().length;
      sec.innerHTML = head('settings', 'Preferences are saved in this browser.') + `
        <div class="settings-row"><div class="settings-text"><strong>Map shading</strong><span>Which areas shade the risk map when it opens</span></div>
          <select class="field" id="st-choro" aria-label="Default map shading">
            ${[['ward', 'Wards'], ['tract', 'Census tracts'], ['zip', 'ZIP codes'], ['none', 'None']].map(([v, l]) => `<option value="${v}"${v === level ? ' selected' : ''}>${l}</option>`).join('')}
          </select></div>
        <div class="settings-row"><div class="settings-text"><strong>Layout</strong><span>Reset the navigation, map controls and legend</span></div>
          <button class="btn" type="button" id="st-layout">Reset layout</button></div>
        <div class="settings-row"><div class="settings-text"><strong>Watchlist</strong><span>${n ? `${fmtInt(n)} saved ${n === 1 ? 'parcel' : 'parcels'}` : 'No saved parcels'}</span></div>
          <button class="btn" type="button" id="st-watch"${n ? '' : ' disabled'}>${icon('trash-2')}Clear watchlist</button></div>
        <p class="status-line" id="st-status" role="status"></p>`;
      const status = text => { sec.querySelector('#st-status').textContent = text; };
      sec.querySelector('#st-choro').addEventListener('change', e => {
        store.set(CHORO_KEY, e.target.value);
        applyChoroDefault(e.target.value);
        status('Map shading saved.');
      });
      sec.querySelector('#st-layout').addEventListener('click', () => {
        store.remove(NAV_KEY);
        mapControls.resetLayout();
        applyNavMode();
        status('Layout reset.');
      });
      sec.querySelector('#st-watch').addEventListener('click', () => {
        if (!window.confirm(`Remove all ${n} saved parcels from your watchlist? This can’t be undone.`)) return;
        saveWatch([]);
        PAGES.settings(sec);
        sec.querySelector('#st-status').textContent = 'Watchlist cleared.';
      });
    }
  };

  function applyChoroDefault(level) {
    if (!['ward', 'tract', 'zip', 'none'].includes(level)) return;
    mapControls.setDefault(level);
  }

  // ── Start ───────────────────────────────────────────────────
  const savedChoro = store.get(CHORO_KEY);
  applyChoroDefault(['tract','zip','none'].includes(savedChoro) ? savedChoro : 'ward');
  updateCollapseButton();
  updateWatchBadge();
  render(false);
  requestAnimationFrame(() => nav.classList.remove('no-anim'));

  window.AppShell = {
    showMap,
    onStreetView,
    isSaved,
    saveLabel
  };
})();
