// 달력책 오프닝 연출. 주소만 열거나 ?intro=1 일 때. 발표 시연용.
// 흐름: 표지 → 펼치기(1월) → 페이지 넘기기 → 날짜 클릭
//       → 달력이 왼쪽 위로 작아짐 → 종이 위에 서울 윤곽이 그려짐 → 지도가 일어섬(3D)
//       → 기둥이 순위 순서대로 솟음 → 폰이 들어오며 알림 → 1위 동으로 카메라 이동
// index.html 의 전역(index, indexByDate, gus, showDate, render, select, items, deckgl, INITIAL_VIEW)을 쓴다.
(function () {
  const P = new URLSearchParams(location.search);
  // 켜지는 경우: 주소만 열었을 때(옵션 없음) 또는 ?intro=1. 끄기: ?intro=0
  // Tableau 대시보드 칸(ui=0)이나 날짜를 지정해 연 주소(date=, sel=)에서는 켜지지 않음
  const on = P.get('intro') === '1' ||
    (P.get('intro') !== '0' && P.get('ui') !== '0' && !P.has('date') && !P.has('sel'));
  if (!on || P.get('ui') === '0') return;

  const MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
                  '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  const EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const $ = s => document.querySelector(s);
  const ease = t => 1 - Math.pow(1 - t, 3);

  // ---------- 스타일
  const css = `
  body.intro-mode #map { transition: opacity .8s ease; }
  body.intro-mode header, body.intro-mode #legend { transition: opacity .7s ease, transform .7s ease; }
  body.intro-mode #panel { transition: transform .9s cubic-bezier(.2,.8,.2,1), opacity .5s; }
  body.hide-map #map { opacity: 0; }
  body.hide-head header { opacity: 0; transform: translateY(-14px); }
  body.hide-head #legend { opacity: 0; }
  body.hide-panel #panel { transform: translate(130%, -46%); opacity: 0; }
  body.hide-panel #pop { display: none !important; }
  body.hide-cal #cal { opacity: 0; pointer-events: none; }
  #cal .tobook { display: block; width: 100%; margin-top: 8px; border: 0; border-radius: 9px; padding: 6px;
    background: var(--bg); color: var(--blue-dark); font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
  #cal .tobook:hover { background: #d4e4f6; }

  #intro { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center;
    background: radial-gradient(ellipse at 50% 40%, #f3f7fc 0%, var(--bg) 60%, #dde8f4 100%);
    transition: opacity .8s ease; }
  #intro.gone { opacity: 0; pointer-events: none; }
  #intro .book { position: relative; width: min(1120px, 92vw); height: min(680px, 84vh); perspective: 2600px;
    transition: transform 1s cubic-bezier(.6,.05,.25,1); }
  #intro .book.closed { transform: translateX(-25%); }
  #intro .slot { position: absolute; top: 0; width: 50%; height: 100%; }
  #intro .slot.l { left: 0; } #intro .slot.r { left: 50%; }
  #intro .slot.l { transition: opacity .2s .55s; }
  #intro .book.closed .slot.l { opacity: 0; transition: none; }
  #intro .spine { position: absolute; left: calc(50% - 14px); top: 0; width: 28px; height: 100%; pointer-events: none; z-index: 3;
    background: linear-gradient(90deg, rgba(0,0,0,0) 0, rgba(19,32,46,.10) 45%, rgba(19,32,46,.16) 50%, rgba(19,32,46,.10) 55%, rgba(0,0,0,0) 100%); }
  #intro .book.closed .spine { opacity: 0; }

  .pg { position: absolute; inset: 0; background: #fffdf8; padding: 34px 38px; overflow: hidden;
    box-shadow: 0 18px 40px rgba(19,32,46,.16); }
  .pg.left { border-radius: 14px 4px 4px 14px; background: linear-gradient(90deg, #fffdf8 85%, #f4efe4); }
  .pg.right { border-radius: 4px 14px 14px 4px; background: linear-gradient(270deg, #fffdf8 85%, #f4efe4); }
  .pg::before { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .5;
    background-image: radial-gradient(rgba(19,32,46,.035) 1px, transparent 1px); background-size: 6px 6px; }

  .pg-year { font-size: 12px; font-weight: 800; letter-spacing: .22em; color: var(--blue); }
  .pg-mnum { font-size: 150px; line-height: .9; font-weight: 900; letter-spacing: -.06em; color: var(--ink); margin-top: 18px; }
  .pg-men { font-size: 15px; font-weight: 800; letter-spacing: .3em; color: var(--muted); margin-top: 8px; }
  .pg-stat { margin-top: 22px; font-size: 14px; color: var(--muted); }
  .pg-stat b { color: var(--ink); font-size: 20px; margin: 0 2px; }
  .pg-sub { margin-top: 26px; font-size: 12px; font-weight: 800; letter-spacing: .12em; color: var(--muted); }
  .pg-top { list-style: none; margin: 10px 0 0; padding: 0; }
  .pg-top li { display: flex; gap: 12px; align-items: baseline; padding: 9px 0; border-bottom: 1px dashed #e4dccb; cursor: pointer; }
  .pg-top li:hover .nm { color: var(--blue); }
  .pg-top .no { font-weight: 900; color: var(--blue); width: 18px; }
  .pg-top .dt { font-weight: 800; width: 74px; }
  .pg-top .nm { flex: 1; font-size: 13.5px; }
  .pg-top .nm small { color: var(--muted); }
  .pg-top .inc { font-weight: 800; color: var(--blue-dark); }
  .pg-seoul { position: absolute; right: -40px; bottom: -30px; width: 330px; opacity: .13; }
  .pg-foot { position: absolute; left: 38px; bottom: 26px; font-size: 11.5px; color: #a49b88; }

  .pg-head { display: flex; justify-content: space-between; align-items: baseline; }
  .pg-head b { font-size: 22px; font-weight: 900; }
  .pg-head span { font-size: 11px; color: var(--muted); }
  .pg-head span i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin: 0 3px 0 8px; vertical-align: -1px; }
  .bgrid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin-top: 18px; }
  .bgrid .wd { text-align: center; font-size: 12px; font-weight: 800; color: var(--muted); padding-bottom: 4px; }
  .bgrid .wd.sun { color: #d0453e; } .bgrid .wd.sat { color: #2f6fc0; }
  .bd { position: relative; height: 62px; border: 0; border-radius: 12px; background: #f6f1e6; font: inherit; text-align: left;
    padding: 7px 8px; cursor: pointer; color: var(--ink); transition: transform .25s, box-shadow .25s, opacity .4s; }
  .bd:hover { box-shadow: inset 0 0 0 2px var(--blue); }
  .bd .n { font-size: 15px; font-weight: 800; }
  .bd .x { position: absolute; left: 8px; right: 6px; bottom: 6px; font-size: 10.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bd.sun .n, .bd.hol .n { color: #d0453e; }
  .bd.sp1 { background: #cfe2f8; } .bd.sp2 { background: #8dbcef; }
  .bd.sp3 { background: var(--blue-dark); color: #fff; } .bd.sp3 .n { color: #fff; }
  .bd:disabled { cursor: default; opacity: .35; }
  .bd .stk { position: absolute; top: -12px; right: -8px; z-index: 2; background: var(--red); color: #fff; font-size: 10px; font-weight: 800;
    padding: 3px 7px; border-radius: 6px; transform: rotate(6deg); box-shadow: 0 3px 8px rgba(224,50,43,.35); white-space: nowrap; }
  .pg-hint { margin-top: 16px; font-size: 12.5px; color: var(--muted); text-align: center; }
  .book.picking .bd:not(.pick) { opacity: .25; }
  .bd.pick { transform: scale(1.18); box-shadow: 0 0 0 3px var(--red), 0 10px 24px rgba(224,50,43,.3); z-index: 3; }

  .leaf { position: absolute; top: 0; left: 50%; width: 50%; height: 100%; z-index: 4; transform-style: preserve-3d;
    transform-origin: left center; transition: transform 1s cubic-bezier(.55,.05,.3,1); }
  .leaf .face { position: absolute; inset: 0; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
  .leaf .face.back { transform: rotateY(180deg); }

  .cover { position: absolute; inset: 0; border-radius: 6px 18px 18px 6px; padding: 52px 48px; color: #fff; overflow: hidden;
    background: linear-gradient(150deg, #1e7be0 0%, #0b4f9c 55%, #06325f 100%); box-shadow: 0 24px 50px rgba(6,50,95,.35); }
  .cover .c-year { font-size: 18px; font-weight: 800; letter-spacing: .35em; opacity: .85; }
  .cover .c-title { font-size: 74px; line-height: .95; font-weight: 900; letter-spacing: -.03em; margin-top: 18px; }
  .cover .c-sub { margin-top: 18px; font-size: 16px; opacity: .85; }
  .cover svg { position: absolute; right: -60px; bottom: -40px; width: 120%; opacity: .22; }
  .cover button { position: absolute; left: 48px; bottom: 48px; border: 0; border-radius: 999px; padding: 12px 22px;
    background: #fff; color: var(--blue-dark); font: inherit; font-weight: 800; font-size: 15px; cursor: pointer;
    box-shadow: 0 8px 20px rgba(0,0,0,.2); }
  .cover button:hover { transform: translateY(-1px); }

  .navbtn { position: absolute; top: 50%; z-index: 6; width: 44px; height: 44px; margin-top: -22px; border: 0; border-radius: 50%;
    background: #fff; color: var(--ink); font-size: 20px; cursor: pointer; box-shadow: 0 6px 16px rgba(19,32,46,.15); }
  .navbtn.prev { left: -62px; } .navbtn.next { right: -62px; }
  .navbtn:disabled { opacity: .25; cursor: default; }
  .book.closed ~ .navbtn, .book.closed .navbtn { display: none; }

  #ink { position: absolute; z-index: 4; pointer-events: none; transition: opacity .6s; }
  #ink path { fill: none; stroke: #13202e; stroke-width: 1.6; stroke-dasharray: 1; stroke-dashoffset: 1;
    transition: stroke-dashoffset 1.3s ease-in-out; }

  .ph-noti { margin: 0 10px; max-height: 0; overflow: hidden; transition: max-height .6s ease, margin .6s; }
  .ph-noti.on { max-height: 120px; margin: 6px 10px 4px; }
  .ph-noti div { background: #f1f5fa; border-radius: 14px; padding: 10px 12px; font-size: 12.5px; line-height: 1.45; }
  .ph-noti b.app { display: block; font-size: 11px; color: var(--muted); margin-bottom: 2px; }
  `;
  document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
  document.body.classList.add('intro-mode', 'hide-map', 'hide-head', 'hide-panel', 'hide-cal');

  // ---------- 서울 윤곽 SVG (구 경계)
  function seoulSVG(stroke = '#fff', width = 1.2) {
    const pts = [];
    const rings = [];
    gus.features.forEach(f => {
      const g = f.geometry;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      polys.forEach(p => p.forEach(r => rings.push(r)));
    });
    const k = Math.cos(37.55 * Math.PI / 180);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    rings.forEach(r => r.forEach(([x, y]) => { x *= k; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
    const W = 400, s = W / (x1 - x0), H = (y1 - y0) * s;
    const d = rings.map(r => 'M' + r.map(([x, y]) => `${((x * k - x0) * s).toFixed(1)},${((y1 - y) * s).toFixed(1)}`).join('L') + 'Z').join('');
    return `<svg viewBox="0 0 ${W} ${H.toFixed(0)}"><path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/></svg>`;
  }

  // ---------- 한 달 데이터
  function monthInfo(m) {
    const days = index.filter(d => d.date.startsWith(m));
    const spikeDays = days.filter(d => d.spikes > 0);
    const top = spikeDays.filter(d => d.top).sort((a, b) => b.top.inc - a.top.inc);
    return {days, spikeDays: spikeDays.length, bigDays: days.filter(d => d.big).length,
            dongs: spikeDays.reduce((s, d) => s + d.spikes, 0), top3: top.slice(0, 3), star: top[0]?.date};
  }
  const md = ds => `${+ds.slice(5, 7)}/${+ds.slice(8)}`;

  function leftPage(m) {
    const mi = monthInfo(m), n = +m.slice(5);
    const tops = mi.top3.map((d, i) => `<li data-d="${d.date}"><span class="no">${i + 1}</span>
      <span class="dt">${md(d.date)} ${d.weekday}</span>
      <span class="nm">${esc(d.top.name)}${d.holiday ? ` <small>· ${esc(d.holiday)}</small>` : ''}</span>
      <span class="inc">+${fmt(d.top.inc)}</span></li>`).join('') || '<li style="cursor:default;color:#a49b88">이달은 크게 붐빈 날이 없습니다</li>';
    return `<div class="pg left">
      <div class="pg-year">2026 SEOUL RECAP</div>
      <div class="pg-mnum">${n}</div><div class="pg-men">${EN[n - 1]}</div>
      <div class="pg-stat">급증한 날 <b>${mi.spikeDays}</b>일 · 급증한 동 <b>${mi.dongs}</b>곳 · 대형 급증 <b>${mi.bigDays}</b>일</div>
      <div class="pg-sub">이달 가장 붐볐던 날</div>
      <ol class="pg-top">${tops}</ol>
      <div class="pg-seoul">${seoulSVG('#0b4f9c', 1.4)}</div>
      <div class="pg-foot">← → 키로 넘기기 · 날짜를 누르면 그날의 서울로 들어갑니다</div></div>`;
  }

  function rightPage(m) {
    const mi = monthInfo(m);
    const [y, mo] = m.split('-').map(Number);
    const first = new Date(y, mo - 1, 1).getDay(), last = new Date(y, mo, 0).getDate();
    let h = ['일', '월', '화', '수', '목', '금', '토'].map((w, i) => `<div class="wd ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('');
    for (let i = 0; i < first; i++) h += '<div></div>';
    for (let d = 1; d <= last; d++) {
      const ds = `${m}-${String(d).padStart(2, '0')}`, info = indexByDate[ds];
      const c = ['bd'];
      if ((first + d - 1) % 7 === 0) c.push('sun');
      if (info?.holiday) c.push('hol');
      if (info?.big) c.push('sp3'); else if (info?.spikes > 1) c.push('sp2'); else if (info?.spikes === 1) c.push('sp1');
      const x = info?.holiday ? info.holiday : info?.spikes ? `+${fmt(info.top.inc)}` : '';
      const stk = ds === mi.star ? `<span class="stk">이달의 날</span>` : '';
      h += `<button class="${c.join(' ')}" data-d="${ds}" ${info ? '' : 'disabled'}>${stk}<span class="n">${d}</span><span class="x">${esc(x)}</span></button>`;
    }
    return `<div class="pg right">
      <div class="pg-head"><b>${y}년 ${mo}월</b><span><i style="background:#cfe2f8"></i>급증 1곳<i style="background:#8dbcef"></i>여러 곳<i style="background:#0b4f9c"></i>대형 급증</span></div>
      <div class="bgrid">${h}</div>
      <div class="pg-hint">날짜를 누르면 그날의 서울로 들어갑니다</div></div>`;
  }

  // ---------- 책 만들기
  const wrap = document.createElement('div');
  wrap.id = 'intro';
  wrap.innerHTML = `<div class="book closed"><div class="slot l"></div><div class="slot r"></div><div class="spine"></div>
    <button class="navbtn prev" title="이전 달">‹</button><button class="navbtn next" title="다음 달">›</button></div>`;
  document.body.appendChild(wrap);
  const book = wrap.querySelector('.book'), L = wrap.querySelector('.slot.l'), R = wrap.querySelector('.slot.r');
  const prevBtn = wrap.querySelector('.navbtn.prev'), nextBtn = wrap.querySelector('.navbtn.next');
  let mIdx = 0, busy = false, mode = 'book';

  function bindPage() {
    wrap.querySelectorAll('.bd:not(:disabled), .pg-top li[data-d]').forEach(b => b.onclick = () => enterDate(b.dataset.d, b));
    prevBtn.disabled = mIdx <= 0; nextBtn.disabled = mIdx >= MONTHS.length - 1;
  }
  function setSpread(i) { mIdx = i; L.innerHTML = leftPage(MONTHS[i]); R.innerHTML = rightPage(MONTHS[i]); bindPage(); }

  function makeLeaf(front, back, startDeg) {
    const leaf = document.createElement('div');
    leaf.className = 'leaf';
    leaf.innerHTML = `<div class="face front">${front}</div><div class="face back">${back}</div>`;
    leaf.style.transform = `rotateY(${startDeg}deg)`;
    book.appendChild(leaf);
    return leaf;
  }
  const flipTo = (leaf, deg) => new Promise(r => { leaf.addEventListener('transitionend', r, {once: true}); leaf.style.transform = `rotateY(${deg}deg)`; });

  async function turn(dir) {
    const j = mIdx + dir;
    if (busy || mode !== 'book' || j < 0 || j >= MONTHS.length) return;
    busy = true;
    const a = MONTHS[mIdx], b = MONTHS[j];
    if (dir > 0) {                       // 오른쪽 장을 왼쪽으로 넘김
      const leaf = makeLeaf(rightPage(a), leftPage(b), 0);
      R.innerHTML = rightPage(b);
      await frame(); await flipTo(leaf, -180);
      L.innerHTML = leftPage(b); leaf.remove();
    } else {                             // 왼쪽 장을 오른쪽으로 되넘김
      const leaf = makeLeaf(rightPage(b), leftPage(a), -180);
      L.innerHTML = leftPage(b);
      await frame(); await flipTo(leaf, 0);
      R.innerHTML = rightPage(b); leaf.remove();
    }
    mIdx = j; bindPage(); busy = false;
  }
  prevBtn.onclick = () => turn(-1);
  nextBtn.onclick = () => turn(1);
  window.addEventListener('keydown', e => {
    if (mode !== 'book') return;
    if (e.key === 'ArrowRight') { e.stopImmediatePropagation(); e.preventDefault(); book.classList.contains('closed') ? openBook() : turn(1); }
    if (e.key === 'ArrowLeft') { e.stopImmediatePropagation(); e.preventDefault(); turn(-1); }
  }, true);

  async function openBook() {
    if (busy || !book.classList.contains('closed')) return;
    busy = true;
    const leaf = wrap.querySelector('.leaf');
    book.classList.remove('closed');
    await flipTo(leaf, -180);
    leaf.remove();
    busy = false;
  }

  // ---------- 날짜 → 지도 (핵심 전환)
  function topDownView() { return {...INITIAL_VIEW, pitch: 0, bearing: 0, zoom: 10.55}; }
  function inkOverlay() {
    const vp = deckgl.getViewports()[0];
    const mapEl = $('#map'), r = mapEl.getBoundingClientRect();
    const paths = [];
    gus.features.forEach(f => {
      const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      polys.forEach(p => p.forEach(ring => {
        paths.push('M' + ring.map(c => vp.project(c).map(v => v.toFixed(1)).join(',')).join('L') + 'Z');
      }));
    });
    const svg = document.createElement('div');
    svg.id = 'ink';
    Object.assign(svg.style, {left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px'});
    svg.innerHTML = `<svg width="${r.width}" height="${r.height}">${paths.map(d => `<path pathLength="1" d="${d}"/>`).join('')}</svg>`;
    $('#app').appendChild(svg);
    return svg;
  }
  function countUp(el, to, prefix = '') {
    const t0 = performance.now();
    const tick = now => { const t = Math.min((now - t0) / 900, 1); el.textContent = prefix + fmt(to * ease(t)); if (t < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  function growPillars(ms) {
    return new Promise(res => {
      const n = items.filter(it => it.kind === 'dong').length, end = 1 + n * 0.06, t0 = performance.now();
      const tick = now => {
        const t = Math.min((now - t0) / ms, 1);
        window.__growT = end * t; render();
        if (t < 1) requestAnimationFrame(tick); else { window.__growT = null; render(); res(); }
      };
      requestAnimationFrame(tick);
    });
  }
  function notify(day) {
    let box = $('.ph-noti');
    if (!box) { $('.screen .status').insertAdjacentHTML('afterend', '<div class="ph-noti"></div>'); box = $('.ph-noti'); }
    const t = day.dongs[0];
    const when = `${+day.date.slice(5, 7)}월 ${+day.date.slice(8)}일${day.holiday ? ' ' + day.holiday : ''}`;
    box.innerHTML = `<div><b class="app">🔔 2026 SEOUL RECAP</b>${t
      ? `${esc(when)}, <b>${esc(t.name)}</b>에 평소보다 <b>${fmt(t.inc)}명</b>이 더 모였어요.`
      : `${esc(when)}에는 평소보다 크게 붐빈 동이 없었어요.`}</div>`;
    box.classList.add('on');
    setTimeout(() => box.classList.remove('on'), 5200);
  }

  async function enterDate(ds, btn) {
    if (busy || mode !== 'book') return;
    busy = true; mode = 'map';
    // 1) 고른 날짜가 떠오름
    if (btn && btn.classList.contains('bd')) { btn.classList.add('pick'); book.classList.add('picking'); }
    window.__growT = 0;
    deckgl.setProps({initialViewState: topDownView()});
    await Promise.all([showDate(ds), sleep(550)]);
    // 2) 달력이 왼쪽 위로 작아지며 이동 (FLIP), 책은 사라짐
    const cal = $('#cal'), from = R.getBoundingClientRect();
    document.body.classList.remove('hide-cal');
    const to = cal.getBoundingClientRect();
    const sc = from.width / to.width;
    cal.style.transition = 'none';
    cal.style.transformOrigin = 'top left';
    cal.style.transform = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${sc})`;
    await frame();
    cal.style.transition = 'transform 1s cubic-bezier(.6,.05,.25,1)';
    cal.style.transform = '';
    wrap.classList.add('gone');
    await sleep(700);
    // 3) 종이 위에 서울 윤곽이 펜으로 그려짐
    const ink = inkOverlay();
    await frame();
    ink.querySelectorAll('path').forEach(p => { p.style.strokeDashoffset = 0; });
    await sleep(1250);
    document.body.classList.remove('hide-map');
    ink.style.opacity = 0;
    await sleep(500);
    ink.remove();
    // 4) 지도가 일어섬
    deckgl.setProps({initialViewState: {...INITIAL_VIEW, transitionDuration: 1500,
      transitionInterpolator: new LinearInterpolator(['pitch', 'bearing', 'zoom', 'longitude', 'latitude'])}});
    document.body.classList.remove('hide-head');
    await sleep(1100);
    // 5) 기둥이 순위 순서대로 솟음
    await growPillars(1500);
    // 6) 폰이 들어오고 알림
    document.body.classList.remove('hide-panel');
    const day = current, top = day.dongs[0];
    countUp($('#kSpikes'), day.dongs.length);
    if (top) countUp($('#kTop'), top.inc, '+');
    setTimeout(() => notify(day), 450);
    await sleep(1300);
    // 7) 1위 동으로 카메라 이동
    if (items[0]) select(items[0].key, false);
    busy = false;
  }

  // ---------- 지도 → 책으로 돌아가기
  async function backToBook() {
    if (busy || mode !== 'map') return;
    busy = true;
    select(null);
    document.body.classList.add('hide-panel', 'hide-head');
    deckgl.setProps({initialViewState: {...topDownView(), transitionDuration: 900,
      transitionInterpolator: new LinearInterpolator(['pitch', 'bearing', 'zoom', 'longitude', 'latitude'])}});
    await sleep(700);
    document.body.classList.add('hide-map');
    const i = Math.max(MONTHS.indexOf(current.date.slice(0, 7)), 0);
    setSpread(i);
    book.classList.remove('picking');
    const cal = $('#cal'), from = cal.getBoundingClientRect();
    wrap.classList.remove('gone');
    await frame();
    const to = R.getBoundingClientRect();
    cal.style.transformOrigin = 'top left';
    cal.style.transition = 'transform .9s cubic-bezier(.6,.05,.25,1), opacity .9s';
    cal.style.transform = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})`;
    cal.style.opacity = 0;
    await sleep(900);
    document.body.classList.add('hide-cal');
    cal.style.transition = 'none'; cal.style.transform = ''; cal.style.opacity = '';
    mode = 'book'; busy = false;
  }

  // ---------- 시작
  appReady.then(() => {
    if (!(deckgl instanceof Deck)) {     // WebGL 없는 곳에서는 연출 없이 바로 지도
      document.body.classList.remove('hide-map', 'hide-head', 'hide-panel', 'hide-cal');
      wrap.remove(); return;
    }
    const b = document.createElement('button');
    b.className = 'tobook'; b.textContent = '📖 달력책으로 돌아가기';
    b.onclick = backToBook;
    $('#cal').appendChild(b);
    setSpread(0);
    const leaf = makeLeaf(`<div class="cover">
        <div class="c-year">2026</div>
        <div class="c-title">SEOUL<br>RECAP</div>
        <div class="c-sub">서울이 평소보다 붐볐던 날들</div>
        ${seoulSVG('#ffffff', 1.1)}
        <button>펼쳐 보기 →</button></div>`, leftPage(MONTHS[0]), 0);
    leaf.querySelector('.cover button').onclick = openBook;
  });
})();
