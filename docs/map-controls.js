// One selection drives the area picker, summary, ranking, URL and map layers.
const mapControls = (() => {
  'use strict';
  const el = id => document.getElementById(id);
  const fmt = n => n.toLocaleString('en-US');
  const input = el('area-search');
  const options = el('area-options');
  const picker = document.querySelectorAll('.level-picker button');
  const fields = { ward:'geographic_ward', tract:'census_tract', zip:'zip_code' };
  const plural = { ward:'wards', tract:'tracts', zip:'ZIP codes' };
  const labels = { ward:'ward', tract:'census tract', zip:'ZIP code' };
  const palette = ['#fff0ad','#ffca6b','#fa8a47','#e6452b','#a5102c'];
  const metrics = {
    risk: { title:'Mean predicted risk', breaks:[1,3,5,8], value:s => 100*s.mean_prob },
    observed: { title:'Observed vacancy rate', breaks:[0.5,1.5,3,5], value:s => 100*s.observed_vacant/s.total },
    underreported: { title:'Underreported rate', breaks:[0.1,0.3,0.6,1.2], value:s => 100*s.underreported/s.total }
  };
  let level = 'ward', selected = '', review = false, data = null, city = null;
  let ready = false, parcelZoom = false, loadedLevel = '', request = 0, active = -1;
  let points = null, loadingPoints = false, autoFit = true;
  const layer = () => el('map-layer').value;
  const areaName = id => AREA_CONFIG[level].label + ' ' + id;
  const scope = () => selected ? areaName(selected) : 'Philadelphia';
  const rows = () => Object.values(data?.statsBy || {});
  const rowId = row => String(row[level]);
  const fitsArea = p => !selected || Number(p[fields[level]]) === Number(selected);
  const scopeStats = () => selected ? data?.statsBy[selected] : city;

  function status(text) {
    el('area-status').textContent = text;
    el('area-status').hidden = !text;
  }
  function summary() {
    const row = scopeStats();
    el('scope-name').textContent = scope();
    el('val-total').textContent = row ? fmt(row.total) : '—';
    el('val-flagged').textContent = row ? fmt(row.flagged) : '—';
    el('area-reset').hidden = !selected;
    el('drawer-label').textContent = review ? 'Parcel filters' : selected ? scope() : 'Map controls';
    el('area-clear').hidden = !selected && !input.value;
    el('scope-label').textContent = review ? 'Area totals' : 'Area summary';
    el('group-label').textContent = review || !metrics[layer()] ? 'Find by' : 'Group by';
    el('area-actions').hidden = el('layer-field').hidden = review;
    el('back-to-areas').hidden = el('parcel-filters').hidden = !review;
    el('area-label').textContent = 'Find a ' + labels[level];
    for (const b of picker) b.setAttribute('aria-pressed', String(b.dataset.level === level));
  }

  function closeOptions() {
    active = -1;
    options.hidden = true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
    input.value = selected ? areaName(selected) : '';
    el('area-clear').hidden = !selected;
  }
  function suggest() {
    if (!data) return;
    const q = input.value.trim().replace(/^(ward|tract|zip( code)?)\s*/i,'');
    const matches = rows().filter(r => rowId(r).includes(q))
      .sort((a,b) => Number(rowId(b)===q)-Number(rowId(a)===q) || a[level]-b[level]);
    // Only numeric IDs and counts from the static statistics are rendered here.
    options.innerHTML = matches.map(r =>
      `<div id="area-opt-${r[level]}" role="option" data-id="${r[level]}" aria-selected="false">${areaName(r[level])}<small>${fmt(r.flagged)} flagged</small></div>`
    ).join('') || '<div role="status">No matching areas</div>';
    active = -1;
    options.hidden = false;
    options.scrollTop = 0;
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded','true');
    el('area-clear').hidden = !q && !selected;
    options.scrollIntoView({block:'nearest'});
  }
  input.addEventListener('focus', () => { input.value = ''; suggest(); });
  input.addEventListener('click', () => { if (options.hidden) { input.value = ''; suggest(); } });
  input.addEventListener('input', suggest);
  input.addEventListener('blur', closeOptions);
  options.addEventListener('mousedown', e => e.preventDefault());
  options.addEventListener('click', e => {
    const option = e.target.closest('[data-id]');
    if (option) select(option.dataset.id);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !options.hidden) { e.stopPropagation(); closeOptions(); return; }
    if (e.key === 'Enter' && !options.hidden) {
      e.preventDefault();
      const id = options.children[Math.max(active,0)]?.dataset.id;
      if (id) select(id);
      return;
    }
    if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    if (options.hidden) { input.value = ''; suggest(); }
    const items = options.querySelectorAll('[role=option]');
    if (!items.length) return;
    items[active]?.setAttribute('aria-selected','false');
    active = e.key === 'ArrowDown' ? (active+1)%items.length : active<=0 ? items.length-1 : active-1;
    items[active].setAttribute('aria-selected','true');
    input.setAttribute('aria-activedescendant',items[active].id);
    items[active].scrollIntoView({block:'nearest'});
  });

  function ranking(open) {
    const button = el('compare-areas'), list = el('area-ranking');
    button.setAttribute('aria-expanded', String(open));
    button.querySelector('span').textContent = open ? 'Hide ranking' : 'Compare ' + plural[level];
    list.hidden = !open;
    if (!open) return;
    const top = rows().sort((a,b) => b.flagged-a.flagged).slice(0,10);
    list.innerHTML = '<p>Citywide top 10 by flagged count</p>' + top.map(r =>
      `<button type="button" class="rank-row" data-id="${r[level]}"><span>${areaName(r[level])}</span><i style="width:${100*r.flagged/top[0].flagged}%"></i><span>${fmt(r.flagged)}</span></button>`
    ).join('');
    list.scrollIntoView({block:'nearest'});
  }
  el('compare-areas').onclick = () => ranking(el('area-ranking').hidden);
  el('area-ranking').onclick = e => {
    const b = e.target.closest('button');
    if (b) { el('compare-areas').focus(); select(b.dataset.id); }
  };

  // Several tract polygons share the integer tract ID used in the model.
  // Fit all of them. For unmatched IDs, use flagged locations if available.
  function fit() {
    autoFit = true;
    if (!ready || !data || appEl.hidden) return;
    const b = selected ? data.bounds[selected] : data.cityBounds;
    if (!b?.set) {
      const fallback = {};
      for (const f of points || []) if (fitsArea(f.properties)) walkCoords(f.geometry.coordinates, fallback);
      if (!fallback.set) return;
      return fitBounds(fallback);
    }
    fitBounds(b);
  }
  function fitBounds(b) {
    const pad = Math.min(56, Math.floor(Math.min(el('map').clientHeight,el('map').clientWidth)*.12));
    map.fitBounds([[b.minlng,b.minlat],[b.maxlng,b.maxlat]], {
      padding:pad, maxZoom:review || !metrics[layer()] ? 16 : 12.8, duration:0
    });
  }
  function dismissPopup() {
    if (!streetViewPanel.hidden) closeStreetView({restoreFocus:false});
    popup.remove();
  }
  function closeSheet() {
    if (!drawerLayout.matches || !appEl.classList.contains('drawer-open')) return;
    setDrawerOpen(false);
    drawerToggle.focus();
  }
  function select(id, {move=true, fromRoute=false}={}) {
    selected = data && Object.hasOwn(data.statsBy,id) ? String(id) : '';
    dismissPopup();
    closeOptions();
    ranking(false);
    summary();
    status(id && !selected ? 'No statistics for this area.' :
      selected && !data.bounds[selected] ? 'Boundary unavailable. Only matching locations can be shown.' : '');
    if (selected && !data.bounds[selected]) loadPoints();
    if (move) {
      if (selected) closeSheet();
      el('panel-scroll').scrollTop = 0;
      fit();
    }
    syncMap();
    if (!fromRoute || !selected) appEl.dispatchEvent(new Event('areachange'));
  }
  async function group(next, id='', fromRoute=false) {
    if (!Object.hasOwn(fields,next)) return;
    const seq = ++request;
    level = next;
    selected = '';
    data = null;
    closeOptions();
    ranking(false);
    summary();
    status('');
    input.disabled = el('compare-areas').disabled = true;
    input.placeholder = 'Loading areas…';
    syncMap();
    try {
      const result = await getAreaData(level);
      if (seq !== request) return;
      if (!result.bounds) {
        result.bounds = {};
        result.cityBounds = {};
        for (const f of result.boundaries.features) {
          const key = result.cfg.boundaryKey(f.properties);
          walkCoords(f.geometry.coordinates, result.bounds[key] ??= {});
          walkCoords(f.geometry.coordinates, result.cityBounds);
        }
      }
      data = result;
      input.placeholder = 'Search ' + fmt(rows().length) + ' ' + plural[level];
      input.disabled = el('compare-areas').disabled = false;
      select(id,{fromRoute});
    } catch (err) {
      if (seq !== request) return;
      input.placeholder = 'Areas unavailable';
      status('Could not load area data. Refresh the page to retry.');
      console.warn('Area data failed', err);
    }
  }
  picker.forEach(b => b.onclick = () => {
    if (level !== b.dataset.level || !data) group(b.dataset.level);
  });
  el('area-clear').addEventListener('mousedown', e => e.preventDefault());
  el('area-reset').onclick = el('area-clear').onclick = () => {
    select('');
    if (document.activeElement !== input) input.focus({preventScroll:true});
    closeOptions();
    el('panel-scroll').scrollTop = 0;
  };

  function setReview(on) {
    review = on;
    dismissPopup();
    el('no-signal').checked = on && layer()==='underreported';
    el('top-only').checked = false;
    ranking(false);
    summary();
    el('panel-scroll').scrollTop = 0;
    (on ? el('back-to-areas') : el('review-flags')).focus({preventScroll:true});
    closeSheet();
    fit();
    syncMap();
  }
  el('review-flags').onclick = () => setReview(true);
  el('back-to-areas').onclick = () => setReview(false);
  el('map-layer').onchange = () => { dismissPopup(); summary(); syncMap(); };
  for (const id of ['top-only','no-signal']) el(id).onchange = () => { dismissPopup(); syncPoints(); };

  async function loadPoints() {
    if (points || loadingPoints) return;
    loadingPoints = true;
    try {
      const fc = await getFlaggedData();
      points = fc.features.map(f => ({
        type:'Feature', geometry:{type:'Point',coordinates:featureCentroid(f.geometry)},
        properties:{...f.properties, weight:f.properties.ensemble_prob ?? 0.5}
      })).filter(f => f.geometry.coordinates);
      syncPoints();
      if (selected && data && !data.bounds[selected]) fit();
    } catch (err) {
      if (review || layer()==='heatmap') status('Flagged locations could not be loaded. Refresh to retry.');
      el('parcel-count').textContent = 'Count unavailable';
      renderLegend();
      console.warn('Flagged locations failed',err);
    } finally { loadingPoints = false; }
  }
  // Filter the same set used for the count, including at low zoom where
  // individual parcel polygons are not yet available in the vector tiles.
  function syncPoints() {
    if (!review && layer()!=='heatmap') return;
    if (!points) {
      el('parcel-count').textContent = 'Loading flagged locations…';
      loadPoints();
      return;
    }
    const features = points.filter(({properties:p}) => fitsArea(p) && (!review || (
      (!el('top-only').checked || p.qtile_tier === 'Top 1% (highest risk)') &&
      (!el('no-signal').checked || Number(p.ovs)===0)
    )));
    if (ready) map.getSource('flagged-points').setData({type:'FeatureCollection',features});
    if (review) {
      const total = scopeStats()?.flagged ?? points.length;
      el('parcel-count').textContent = `Showing ${fmt(features.length)} of ${fmt(total)} flagged parcels.`;
      renderLegend();
    }
  }

  function renderLegend() {
    const key = (color, label) => `<div class="legend-key"><i style="background:${color}"></i>${label}</div>`;
    const scale = (colors, ticks) => '<div class="legend-scale">' +
      colors.map(c => `<i style="background:${c}"></i>`).join('') + '</div><div class="legend-values">' +
      ticks.map(t => `<span>${t}</span>`).join('') + '</div>';
    const metric = metrics[layer()];
    let title, body;
    if (review) {
      title = 'Flagged parcels';
      body = key('#ba3623','One dot per flagged parcel') +
        '<div class="legend-count">' + el('parcel-count').textContent + '</div>';
    } else if (layer()==='heatmap') {
      title = 'Flagged density';
      body = '<div class="legend-scale" style="background:linear-gradient(90deg,#96c9ff,#f3c613,#cc3000,#7f0000,#330000)"></div><div class="legend-values"><span>Lower</span><span>Higher</span></div>';
    } else if (!parcelZoom && metric) {
      title = metric.title + ' by ' + labels[level];
      body = scale(palette,['0%',...metric.breaks.map(t => t+'%'),'+']);
      if (data?.boundaries.features.some(f => !data.statsBy[data.cfg.boundaryKey(f.properties)]))
        body += key('#b7c1cc','No data');
    } else if (!parcelZoom) {
      title = 'No area shading';
      body = 'Zoom in to level 13 to see parcels.';
    } else if (layer()==='observed') {
      title = 'Predicted vs observed';
      body = key('#3a833c','Model flag and city signal') + key('#cc3000','Model flag only') +
        key('#2176d2','City signal only') + key('#ccc','Neither');
    } else {
      title = layer()==='underreported' ? 'Risk · flagged without city signal' : 'Predicted parcel risk';
      body = '<div class="legend-scale" style="background:linear-gradient(90deg,#daedfe,#96c9ff 20%,#f3c613 40%,#cc3000 60%,#7f0000 80%)"></div>' +
        '<div class="legend-values"><span>0%</span><span>20%</span><span>40%</span><span>60%</span><span>80%</span><span>100%</span></div>';
    }
    el('legend-title').textContent = title;
    el('legend-body').innerHTML = body;
  }

  function visibility(id, on) {
    map.setLayoutProperty(id,'visibility',on ? 'visible' : 'none');
  }
  function syncMap() {
    syncPoints();
    renderLegend();
    if (!ready) return;
    const heat = layer()==='heatmap', metric = metrics[layer()];
    const filter = selected ? ['==',['get','area_id'],Number(selected)] : null;
    if (data && loadedLevel!==level) {
      const features = data.boundaries.features.map(f => {
        const id = data.cfg.boundaryKey(f.properties), stats = data.statsBy[id];
        const properties = {area_id:id};
        for (const [name,m] of Object.entries(metrics)) {
          properties[name] = stats?.total ? palette[m.breaks.filter(t => m.value(stats)>=t).length] : '#b7c1cc';
        }
        return {type:'Feature', geometry:f.geometry, properties};
      });
      map.getSource('area-choro').setData({type:'FeatureCollection',features});
      loadedLevel = level;
    }
    const areas = !!data && !!metric && !review && !parcelZoom;
    visibility('area-choro-fill',areas);
    visibility('area-choro-line',areas);
    if (map.getLayer('ward-labels')) visibility('ward-labels',areas && level==='ward');
    if (metric) {
      map.setPaintProperty('area-choro-fill','fill-color',['get',layer()]);
      map.setPaintProperty('area-choro-fill','fill-opacity',filter ? ['case',filter,.78,.22] : .7);
    }
    visibility('area-outline',!!selected);
    map.setFilter('area-outline',filter);
    visibility('flagged-heat',!review && heat);
    visibility('review-dots',review);
    const paint = getParcelPaint(layer());
    const parts = [];
    if (selected) parts.push(['==',['to-number',['get',fields[level]],-1],Number(selected)]);
    if (layer()==='underreported') parts.push(['==',['get','ensemble_flag'],1],['==',['get','ovs'],0]);
    for (const id of ['parcel-fill','parcel-line']) {
      visibility(id,!review && !heat && parcelZoom);
      map.setFilter(id,parts.length ? ['all',...parts] : null);
    }
    map.setPaintProperty('parcel-fill','fill-color',paint.color);
    map.setPaintProperty('parcel-fill','fill-opacity',paint.opacity);
    map.setPaintProperty('parcel-line','line-color',paint.color);
  }

  // Local number sprites keep the polygon tiles independent of a remote
  // glyph server. MapLibre places the numbers and hides overlapping labels.
  function addWardLabels(stats) {
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 40;
    const ctx = canvas.getContext('2d');
    ctx.font = '600 24px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,.8)';
    ctx.fillStyle = '#4b3021';
    for (const {ward} of stats) {
      ctx.clearRect(0,0,48,40);
      ctx.strokeText(String(ward),24,21);
      ctx.fillText(String(ward),24,21);
      map.addImage('ward-'+ward,ctx.getImageData(0,0,48,40),{pixelRatio:2});
    }
    map.addLayer({id:'ward-labels',type:'symbol',source:'area-choro',maxzoom:11.5,
      layout:{'icon-image':['concat','ward-',['to-string',['get','area_id']]],'icon-padding':1,
        visibility:level==='ward' && !parcelZoom && !review && metrics[layer()] ? 'visible' : 'none'}});
  }

  function attach() {
    getWardStats().then(addWardLabels).catch(err => console.warn('Ward labels unavailable',err));
    map.addLayer({id:'area-outline',type:'line',source:'area-choro',layout:{visibility:'none'},
      paint:{'line-color':'#095da9','line-width':2.5}});
    map.addLayer({id:'review-dots',type:'circle',source:'flagged-points',layout:{visibility:'none'},
      paint:{'circle-color':'#ba3623','circle-radius':['interpolate',['linear'],['zoom'],9,2.5,15,6],
        'circle-stroke-width':.7,'circle-stroke-color':'#fff'}});
    map.on('click','area-choro-fill',e => {
      const id = e.features[0].properties.area_id;
      if (data?.statsBy[id]) select(id);
    });
    map.on('click','review-dots',e => {
      const f = e.features[0], [lng,lat] = f.geometry.coordinates;
      showParcelPopup(f.properties,{lng,lat});
    });
    for (const id of ['area-choro-fill','review-dots']) {
      map.on('mouseenter',id,()=>map.getCanvas().style.cursor='pointer');
      map.on('mouseleave',id,()=>map.getCanvas().style.cursor='');
    }
    ready = true;
    fit();
    parcelZoom = map.getZoom() >= 13;
    syncMap();
    // Refit after a resize, but leave a manually explored view alone.
    map.on('movestart',e => { if (e.originalEvent && e.originalEvent.type !== 'resize') autoFit = false; });
    let pendingResize;
    map.on('resize',() => {
      cancelAnimationFrame(pendingResize);
      pendingResize = requestAnimationFrame(() => {
        if (autoFit && !popup.isOpen() && streetViewPanel.hidden) fit();
      });
    });
    map.on('zoom',() => {
      const next = map.getZoom() >= 13;
      if (parcelZoom === next) return;
      parcelZoom = next;
      if (!review && layer()!=='heatmap') syncMap();
    });
  }

  function prepareParcel() {
    autoFit = false;
    review = false;
    el('map-layer').value = 'risk';
    closeSheet();
    select('',{move:false});
  }
  function route(params) {
    const key = Object.keys(fields).find(k => params.has(k));
    if (!key) return;
    review = false;
    if (!metrics[layer()]) el('map-layer').value = 'risk';
    group(key,params.get(key),true);
  }
  function setDefault(key) {
    review = false;
    el('map-layer').value = key==='none' ? 'none' : 'risk';
    group(key==='none' ? 'ward' : key);
  }
  function resetLayout() {
    appEl.classList.remove('panel-closed');
    setDrawerOpen(false);
    ranking(false);
    el('map-legend').open = true;
  }
  getWardStats().then(stats => {
    city = stats.reduce((s,w) => ({total:s.total+w.total, flagged:s.flagged+w.flagged}),{total:0,flagged:0});
    summary();
  }).catch(() => status('City totals unavailable.'));
  return {attach, route, setDefault, resetLayout, prepareParcel,
    query:() => selected ? level+'='+encodeURIComponent(selected) : ''};
})();
