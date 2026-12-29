const C = Core, KEY = 'card-money-v2', $ = s => document.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app'), sheet = $('#sheet'), nav = $('#tabs'), toastEl = $('#toast');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ICONS['기타']}</svg>`;
const BASE_IC = { '카페·간식': '카페', '병원·약': '병원', '문화·여가': '문화' };
/* 분류: n 이름, i 아이콘, b 자동 분류가 알아보는 원래 이름 */
const defCats = () => C.CATS.map(n => ({ n, i: BASE_IC[n] || n, b: n }));
const names = () => S.cats.map(c => c.n);
const catIc = c => ic(!c ? 'unknown' : c === '취소·조정' ? 'sync' : (S.cats.find(x => x.n === c) || {}).i || '기타');
const guess = name => {
  const k = C.key(name);
  if (Object.prototype.hasOwnProperty.call(S.rules, k)) return S.rules[k];
  const b = C.guess(name); return b ? (S.cats.find(c => c.b === b) || {}).n ?? null : null;
};
const fmt = n => (n < 0 ? '−' : '') + Math.abs(Math.round(n)).toLocaleString('ko-KR');
const won = n => `<span class="num">${fmt(n)}원</span>`;
const mon = k => `${k % 12 + 1}월`;
const md = n => { const [, m, d] = C.parts(n); return `${m + 1}월 ${d}일`; };
const range = e => e.from === e.to ? md(e.from) : `${md(e.from)}~${md(e.to)}`;
const isoOf = n => new Date(n * 864e5).toISOString().slice(0, 10);
const fromIso = s => { const [y, m, d] = s.split('-').map(Number); return C.ymd(y, m - 1, d); };
const cyc = d => d === 1 ? '매달 1일~말일' : `${d}일~다음 달 ${d - 1}일`;
let seq = 0; const id = () => Date.now().toString(36) + (seq++).toString(36);
const newCard = (name, cyc) => ({ id: id(), name, cyc, start: C.today(), synced: C.today(), cur: null });
const blank = () => ({ v: 2, income: 0, savings: 0, payday: 25, fixed: [], cards: [newCard('카드 1', 4), newCard('카드 2', 9)], entries: [], rules: {}, cats: defCats(), ready: false, backup: null });
const UNKNOWN = '아직 모르는 돈';

let S, demo = false, tab = 'home', step = 0, look = 0, back = 0, peek = false, toastT, broken = false, real = null, shown = {};
try { S = JSON.parse(localStorage.getItem(KEY)) || blank(); } catch { S = blank(); broken = true; }
if (!Array.isArray(S.cats) || !S.cats.length) S.cats = defCats();
const save = () => { if (demo) return true; try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch { return false; } };
function commit(fn, msg) {
  const before = JSON.stringify(S), r = fn();
  if (!save()) { S = JSON.parse(before); render(); toast('저장하지 못했어요. 휴대폰 저장 공간을 확인해주세요.'); return null; }
  render();
  if (msg) toast(msg, () => { S = JSON.parse(before); save(); render(); });
  return r === undefined ? true : r;
}
function toast(msg, undo) {
  clearTimeout(toastT);
  toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>되돌리기</button>' : ''}`; toastEl.hidden = false;
  if (undo) toastEl.querySelector('button').onclick = () => { toastEl.hidden = true; undo(); };
  toastT = setTimeout(() => toastEl.hidden = true, 5000);
}

/* ---------- 바텀시트와 숫자판 ---------- */
let padKey = null;
function open(title, html, tall) {
  padKey = null;
  sheet.className = tall ? 'tall' : '';
  sheet.innerHTML = `<div class="sh"><div class="top"><h1>${title}</h1><button type="button" class="ib" data-close aria-label="닫기">${ic('x')}</button></div>${html}</div>`;
  $('[data-close]').onclick = close;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
function close() { padKey = null; if (sheet.open) sheet.close(); }
sheet.addEventListener('click', e => { if (e.target === sheet && !sheet.classList.contains('tall')) close(); });
sheet.addEventListener('close', () => { padKey = null; });
const padHtml = `<div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '00', 0].map(n => `<button type="button" data-n="${n}">${n}</button>`).join('')}<button type="button" data-n="x" aria-label="지우기">${ic('back')}</button></div>`;
/* 숫자판을 붙인다. 값은 글자로 다뤄 '안 적음'과 0을 구분한다. */
function pad(root, get, set) {
  padKey = n => { const v = get(); set(n === 'x' ? v.slice(0, -1) : v.length >= 10 ? v : String(+(v + n))); };
  $$('[data-n]', root).forEach(b => b.onclick = () => padKey(b.dataset.n));
}
document.addEventListener('keydown', e => {
  if (!padKey || e.target.matches('input,select,textarea') || e.metaKey || e.ctrlKey) return;
  if (/^\d$/.test(e.key)) padKey(e.key); else if (e.key === 'Backspace') { e.preventDefault(); padKey('x'); }
});
function amount(el, v, ph = '0') { el.className = `amt num${v === '' ? ' ph' : ''}${(v || ph).length > 8 ? ' l' : ''}`; el.innerHTML = `${v === '' ? ph : fmt(+v)}<span>원</span>`; }

/* 글자를 쓰는 양식 */
const digits = s => +String(s).replace(/[^\d]/g, '');
document.addEventListener('input', e => { if (e.target.matches('[data-won]')) { const r = e.target.value.replace(/[^\d]/g, '').slice(0, 10); e.target.value = r ? (+r).toLocaleString('ko-KR') : ''; } });
const money = (n, v) => `<div class="won"><input id="${n}" name="${n}" data-won inputmode="numeric" autocomplete="off" placeholder="0" value="${v ? fmt(v) : ''}"></div>`;
const text = (n, v, ph) => `<input id="${n}" name="${n}" value="${esc(v)}" placeholder="${ph}" maxlength="40" autocomplete="off">`;
const label = (n, t, sub) => `<label class="f" for="${n}">${t}${sub ? `<span class="sub">${sub}</span>` : ''}</label>`;
const check = (n, t, on) => `<label class="chk" id="${n}w"><input type="checkbox" name="${n}" ${on ? 'checked' : ''}><span>${t}</span></label>`;
function form(title, html, done, del) {
  open(title, `<form novalidate>${html}<div class="stack"><button class="btn">저장</button>${del ? `<button type="button" class="btn d" id="del">${del[0]}</button>` : ''}</div></form>`, true);
  const f = sheet.querySelector('form');
  f.onsubmit = e => { e.preventDefault(); $$('.err', f).forEach(x => x.remove()); done(f.elements); };
  if (del) $('#del').onclick = del[1];
  return f;
}
function fail(el, msg) { const w = document.createElement('div'); w.className = 'err'; w.setAttribute('role', 'alert'); w.textContent = msg; (el.closest('.won') || el).after(w); el.focus(); }
const cardName = i => i === 'cash' ? '현금' : (S.cards.find(c => c.id === i) || {}).name || '카드';
const cardOpts = (sel, cash = true) => [...S.cards.map(c => [c.id, c.name]), ...(cash ? [['cash', '현금']] : [])].map(([i, n]) => `<option value="${esc(i)}" ${i === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');
const daySel = (n, v) => `<select id="${n}" name="${n}">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${i + 1 === v ? 'selected' : ''}>${i === 30 ? '말일' : i + 1 + '일'}</option>`).join('')}</select>`;
const dayGrid = v => `<div class="days">${Array.from({ length: 30 }, (_, i) => `<button type="button" data-day="${i + 1}" aria-pressed="${i + 1 === v}">${i + 1}</button>`).join('')}<button type="button" class="last" data-day="31" aria-pressed="${v === 31}">말일</button></div>`;

/* 금액 하나만 묻는 시트 */
function askAmount(title, sub, v, ok, check = () => '') {
  let val = v ? String(v) : '';
  open(title, `<p class="sub">${sub}</p><div id="amt" aria-live="polite"></div><div class="hint" id="hint"></div>${padHtml}<button class="btn" id="ok">저장</button>`);
  const draw = () => { amount($('#amt'), val); const m = check(+val); $('#hint').textContent = m; $('#hint').className = 'hint bad'; $('#ok').disabled = val === '' || !!m; };
  pad(sheet, () => val, x => { val = x; draw(); }); draw();
  $('#ok').onclick = () => { close(); ok(+val); };
}

/* ---------- 월급 그림 ---------- */
const layer = (key, cls, v, html, tag = 'button') => {
  const was = shown[key]; shown[key] = v;
  return v > 0 || cls === 'over' ? `<${tag} class="ly ${cls}" data-l="${key}" style="flex-grow:${was ?? 0}" data-g="${v}">${html}</${tag}>` : '';
};
const settle = () => requestAnimationFrame(() => requestAnimationFrame(() => $$('.ly').forEach(l => l.style.flexGrow = l.dataset.g)));

function home() {
  const now = C.today(), k = C.focus(S, now) + look, q = C.summary(S, k, now), over = Math.max(0, -q.left), kept = Math.max(0, S.savings - over);
  const stale = S.cards.length ? now - Math.min(...S.cards.map(c => c.synced)) : 0;
  /* 기준 날짜는 넘어갔지만 이전 월급에서 아직 나가고 있는 카드 */
  const open1 = S.cards.filter(c => C.cycleFor(c, k - 1).e >= now), openNow = q.cards.filter(c => c.e >= now).map(c => c.card.name);
  const top = over
    ? layer('left', 'left over', 1, `<p>쓸 돈을 넘겼어요</p><div class="big num">${fmt(over)}<span>원</span></div><div class="day">${mon(k)} 저축이 ${fmt(Math.min(over, S.savings))}원 줄어요</div>`, 'div')
    : layer('left', 'left', Math.max(1, q.left), `<p>${look > 0 ? '아직 정해지지 않은 돈' : '더 쓸 수 있는 돈'}</p><div class="big num" id="big">${fmt(q.left)}<span>원</span></div><div class="day">${look < 0 ? `${esc(openNow.join(', '))} 지출만 더해져요` : look ? '할부와 고정비는 미리 뺐어요' : `${md(q.end)}까지 하루 ${won(Math.floor(q.daily / 100) * 100)}`}</div>`, 'div');
  const spent = q.cards.map(c => layer(c.card.id, 'spent', !look && c.s > now ? Math.max(1, c.a) : c.a, `<span><b>${esc(c.card.name)}</b><small>${!look && c.s > now ? `${md(c.s - 1)}까지는 ${mon(k - 1)} 월급에서` : `${md(c.s)}~${md(c.e)}${c.e < now ? ' 마감' : ''}`}</small></span>${won(c.a)}`)).join('');
  app.innerHTML = `
    <header class="head"><button class="ib" id="pv" aria-label="이전 월급" ${look > 0 || (!look && open1.length) ? '' : 'disabled'}>${ic('left')}</button><div class="mid"><b>${mon(k)} 월급</b><div class="sub">${md(q.pay)}, ${won(S.income)}</div></div><button class="ib" id="nx" aria-label="다음 월급" ${look < 24 ? '' : 'disabled'}>${ic('right')}</button></header>
    <div class="pay ${demo ? 'd' : ''}">${top}${spent}${layer('cash', 'spent', q.cash, `<b>현금</b>${won(q.cash)}`)}${layer('fix', 'fix', q.fixed, `<b>고정비</b>${won(q.fixed)}`)}${layer('save', 'save', kept, `<span class="ic">${ic('lock')}<b>저축</b></span><span>${over ? `<s>${fmt(S.savings)}원</s>` : ''}${won(kept)}</span>`)}</div>
    <div class="cta">${look ? `<button class="btn q" id="now">이번 월급으로 돌아가기</button>` : !S.cards.length ? '<button class="btn" id="sync">카드 추가하기</button>' : stale ? `<button class="btn" id="sync">${ic('sync')}카드값 맞추기 (${stale}일 전)</button>` : `<button class="btn q" id="sync">${ic('check')}오늘 카드값까지 맞췄어요</button>`}</div>`;
  settle();
  $('#pv').onclick = () => { look--; render(); }; $('#nx').onclick = () => { look++; render(); };
  if ($('#now')) $('#now').onclick = () => { look = 0; render(); };
  if ($('#sync')) $('#sync').onclick = () => S.cards.length ? syncFlow() : cardForm();
  $$('button.ly').forEach(b => b.onclick = () => {
    const l = b.dataset.l;
    if (l === 'fix') return fixedSheet(); if (l === 'save') return editSavings();
    listSheet(cardName(l), C.items(S, k).filter(x => x.e.card === l));
  });
}

/* ---------- 적기 메뉴 ---------- */
function addMenu() {
  const it = (k, i, t, s) => `<button class="r" data-a="${k}"><span class="ico">${ic(i)}</span><span class="g"><b>${t}</b><span class="sub">${s}</span></span>${ic('right')}</button>`;
  open('무엇을 적을까요?', `${it('sync', 'sync', '카드값 맞추기', '카드 앱의 금액만 옮기면 끝나요')}${it('cash', 'cash', '현금', '현금으로 쓴 돈')}${it('inst', 'inst', '할부', '매달 낼 만큼 나눠서 빼요')}${it('one', 'pen', '한 건 적기', '기억해두고 싶은 카드 결제')}${it('paste', 'photo', '카드 내역 사진', '스크린샷을 읽어 어디에 썼는지 나눠요')}`);
  const go = { sync: () => S.cards.length ? syncFlow() : cardForm(), cash: () => quick('cash'), inst: () => S.cards.length ? instForm() : cardForm(), one: () => quick(S.cards[0]?.id || 'cash'), paste: pasteForm };
  $$('[data-a]', sheet).forEach(b => b.onclick = go[b.dataset.a]);
}

/* ---------- 카드값 맞추기 ---------- */
function syncFlow(only) {
  const now = C.today(), cards = only ? [only] : [...S.cards].sort((a, b) => a.synced - b.synced);
  const steps = cards.flatMap(card => C.syncCycles(S, card, now).map(row => ({ card, row, v: '', fx: new Set() })));
  let i = 0;
  const show = () => {
    const st = steps[i], r = st.row;
    open(esc(st.card.name), `<p class="sub">${md(r.s)}~${md(r.e)}${r.open ? '' : ', 끝난 이용기간이에요'}${steps.length > 1 ? ` (${i + 1}/${steps.length})` : ''}</p>
      <h2 style="margin-top:10px">${r.open ? '지금 결제예정금액이 얼마인가요?' : '최종 결제금액이 얼마였나요?'}</h2><div id="amt" aria-live="polite"></div><div class="hint" id="hint"></div>
      ${r.fixed.length ? `<p class="sub" style="margin-bottom:6px">새로 포함된 고정비가 있으면 눌러주세요</p><div class="chips">${r.fixed.map(f => `<button type="button" class="ch" data-f="${esc(f.id)}" aria-pressed="${st.fx.has(f.id)}">${esc(f.name)} ${fmt(f.a)}원</button>`).join('')}</div>` : ''}
      ${padHtml}<button class="btn" id="ok"></button>${i ? '<button class="btn t" id="prev">이전</button>' : ''}`);
    const draw = () => {
      amount($('#amt'), st.v, fmt(r.known));
      const d = (st.v === '' ? r.known : +st.v) - r.known - C.sum(r.fixed.filter(f => st.fx.has(f.id)), f => f.a), h = $('#hint');
      h.className = `hint${d < 0 && st.v !== '' ? ' bad' : ''}`;
      h.innerHTML = st.v === '' ? (r.inst ? `이번 할부 ${fmt(r.inst)}원이 들어 있어요` : '할부는 이번에 낼 만큼만 포함된 금액이에요') : d < 0 ? `적어둔 것보다 ${fmt(-d)}원 적어요. 금액을 한 번 더 확인해주세요.` : `새로 쓴 돈 <b>${fmt(d)}원</b>`;
      $('#ok').textContent = st.v === '' ? '금액이 그대로예요' : i < steps.length - 1 ? '다음' : '맞추기';
    };
    pad(sheet, () => st.v, x => { st.v = x; draw(); }); draw();
    $$('[data-f]', sheet).forEach(b => b.onclick = () => { st.fx.has(b.dataset.f) ? st.fx.delete(b.dataset.f) : st.fx.add(b.dataset.f); b.setAttribute('aria-pressed', st.fx.has(b.dataset.f)); draw(); });
    if ($('#prev')) $('#prev').onclick = () => { i--; show(); };
    $('#ok').onclick = () => { if (i < steps.length - 1) { i++; show(); } else finish(); };
  };
  const finish = () => {
    const before = JSON.stringify(S);
    close();
    const made = commit(() => cards.flatMap(card => C.applySync(S, card, steps.filter(s => s.card === card).map(s => ({ ...s.row, value: s.v === '' ? s.row.known : +s.v, fixedIds: [...s.fx] })), now, id)));
    if (!made) return;
    const t = C.sum(made, e => e.a), big = made.filter(e => e.a > 0).sort((a, b) => b.a - a.a), q = C.summary(S, C.focus(S, now), now);
    if (!big.length) return toast(t < 0 ? `지출이 ${fmt(-t)}원 줄었어요.` : '카드값을 확인했어요.', t ? () => { S = JSON.parse(before); save(); render(); } : null);
    open('다 맞췄어요', `<p class="sub">새로 쓴 돈</p><div class="sum">${fmt(t)}<span>원</span></div>
      <div class="panel" style="background:var(--soft);margin:14px 0 0"><div class="r"><span class="g"><b>${q.left < 0 ? '넘게 쓴 돈' : '더 쓸 수 있는 돈'}</b></span><span class="v">${won(Math.abs(q.left))}</span></div></div>
      <div class="stack"><button class="btn" id="where">어디에 썼는지 나누기</button><button class="btn q" id="later">나중에 할게요</button><button class="btn t" id="undo">방금 맞춘 것 되돌리기</button></div>`);
    $('#later').onclick = close; $('#where').onclick = () => splitQueue(big.map(e => e.id)); $('#undo').onclick = () => { close(); S = JSON.parse(before); save(); render(); };
  };
  show();
}

/* 뭉뚱그린 금액을 분류로 나누기 */
function splitQueue(ids) {
  const l = S.entries.find(e => e.id === ids[0]); if (!l) return ids.length > 1 ? splitQueue(ids.slice(1)) : close();
  const v = {}; let cur = names()[0];
  open('어디에 썼나요?', `<p class="sub">${esc(cardName(l.card))}, ${range(l)}에 쓴 ${won(l.a)}</p>
    <div class="tiles">${names().map(c => `<button type="button" data-c="${esc(c)}">${catIc(c)}<span></span></button>`).join('')}</div><div id="amt"></div><div class="hint" id="hint" style="min-height:26px"></div>${padHtml}<button class="btn" id="ok">저장</button>`);
  const used = () => C.sum(Object.values(v), x => +x || 0);
  const draw = () => {
    $$('[data-c]', sheet).forEach(b => { const c = b.dataset.c; b.setAttribute('aria-pressed', c === cur); b.classList.toggle('has', +v[c] > 0); b.querySelector('span').textContent = +v[c] ? fmt(+v[c]) : c; });
    amount($('#amt'), v[cur] || ''); const r = l.a - used(), h = $('#hint'); h.className = `hint${r < 0 ? ' bad' : ''}`; h.textContent = r < 0 ? `합계가 ${fmt(-r)}원 더 많아요` : `기억나는 것만 적어도 돼요. ${fmt(r)}원 남았어요.`; $('#ok').disabled = r < 0 || !used();
  };
  pad(sheet, () => v[cur] || '', x => { v[cur] = x; draw(); }); draw();
  $$('[data-c]', sheet).forEach(b => b.onclick = () => { cur = b.dataset.c; draw(); });
  $('#ok').onclick = () => {
    close();
    commit(() => {
      const e = S.entries.find(x => x.id === l.id); e.a -= used();
      Object.entries(v).forEach(([cat, a]) => { if (+a) S.entries.push({ ...e, id: id(), a: +a, cat }); });
      S.entries = S.entries.filter(x => x.a !== 0);
    }, '분류를 저장했어요.');
    if (ids.length > 1) splitQueue(ids.slice(1));
  };
}

/* ---------- 한 건 적기 ---------- */
function quick(card) {
  let v = '', cat = null, d = C.today(), inc = false, picked = false; const cash = card === 'cash';
  open(cash ? '현금으로 쓴 돈' : '한 건 적기', `<div id="amt" aria-live="polite"></div>
    <input id="memo" class="memo" aria-label="메모" placeholder="메모 (예: 친구랑 점심)" maxlength="40" autocomplete="off" enterkeyhint="done">
    ${cash ? '' : `<div class="chips">${S.cards.map(c => `<button type="button" class="ch" data-p="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>`}
    <div class="chips">${names().map(c => `<button type="button" class="ch" data-c="${esc(c)}" aria-pressed="false">${catIc(c)}${esc(c)}</button>`).join('')}</div>
    <div class="chips"><label class="ch"><span id="dt"></span><input type="date" id="date" aria-label="날짜" value="${isoOf(d)}" max="${isoOf(d)}"></label><button type="button" class="ch" id="inc" aria-pressed="false">맞춘 카드값에 이미 있어요</button></div>
    ${padHtml}<button class="btn" id="ok">저장</button>`);
  const draw = () => {
    amount($('#amt'), v); $('#ok').disabled = !+v; $('#dt').textContent = d === C.today() ? '오늘' : md(d);
    const c = S.cards.find(x => x.id === card);
    $$('[data-p]', sheet).forEach(b => b.setAttribute('aria-pressed', b.dataset.p === card)); $$('[data-c]', sheet).forEach(b => b.setAttribute('aria-pressed', b.dataset.c === cat));
    $('#inc').hidden = !c || d !== c.synced; $('#inc').setAttribute('aria-pressed', inc);
  };
  pad(sheet, () => v, x => { v = x; draw(); }); draw();
  $$('[data-p]', sheet).forEach(b => b.onclick = () => { card = b.dataset.p; draw(); });
  $$('[data-c]', sheet).forEach(b => b.onclick = () => { picked = true; cat = cat === b.dataset.c ? null : b.dataset.c; draw(); });
  $('#inc').onclick = () => { inc = !inc; draw(); };
  $('#date').onchange = e => { if (e.target.value) d = Math.min(C.today(), fromIso(e.target.value)); draw(); };
  /* 메모에 아는 가게나 전에 쓴 메모가 있으면 분류를 미리 골라준다. 직접 고른 분류는 건드리지 않는다. */
  $('#memo').oninput = e => {
    if (picked) return;
    const g = guess(e.target.value.trim()); if (g === cat) return;
    cat = g; draw();
    const b = $$('[data-c]', sheet).find(x => x.dataset.c === cat); if (b) b.parentElement.scrollLeft = b.offsetLeft - b.parentElement.offsetLeft - 20;
  };
  $('#memo').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.target.blur(); } };
  $('#ok').onclick = () => {
    const name = $('#memo').value.trim();
    close();
    commit(() => {
      const c = S.cards.find(x => x.id === card), it = { id: id(), kind: 'item', a: +v, from: d, to: d, card, cat, name, months: 1 };
      if (cat && name) S.rules[C.key(name)] = cat;
      if (c && (d < c.synced || (d === c.synced && inc))) C.carve(S, it);
      S.entries.push(it);
    }, `${fmt(+v)}원을 적었어요.`);
  };
}
function editForm(e) {
  const single = e.from === e.to, plain = e.kind === 'item' || e.kind === 'inst';
  const same = e.name ? S.entries.filter(x => x.id !== e.id && x.kind !== 'fixed' && x.name && C.key(x.name) === C.key(e.name)) : [];
  let cat = e.cat;
  const f = form('기록 수정', `${label('a', e.kind === 'inst' ? '할부 전체 금액' : '금액')}${e.a < 0 ? `<p>${won(e.a)}</p>` : money('a', e.a)}
    <label class="f">분류</label><div class="chips w">${names().map(c => `<button type="button" class="ch" data-c="${esc(c)}" aria-pressed="${c === cat}">${catIc(c)}${esc(c)}</button>`).join('')}</div>
    ${label('name', '메모')}${text('name', e.name, '안 적어도 돼요')}${label('card', '결제 수단')}<select id="card" name="card">${cardOpts(e.card)}</select>
    ${plain ? `${label('months', '할부')}<select id="months" name="months"><option value="1">일시불</option>${Array.from({ length: 59 }, (_, i) => `<option value="${i + 2}" ${e.kind === 'inst' && e.months === i + 2 ? 'selected' : ''}>${i + 2}개월</option>`).join('')}</select>` : ''}
    ${single ? `${label('date', '날짜')}<input type="date" id="date" name="date" value="${isoOf(e.from)}" max="${isoOf(C.today())}">` : `<p class="sub" style="margin-top:16px">${range(e)}에 쓴 돈이에요.</p>`}${same.length ? check('all', `이름이 같은 ${same.length}건의 분류도 함께 바꾸기`, true) : ''}`, v => {
    const a = e.a < 0 ? e.a : digits(v.a.value), d = single && v.date.value ? fromIso(v.date.value) : e.from;
    if (!a) return fail(v.a, '금액을 적어주세요.'); if (d > C.today()) return fail(v.date, '오늘까지의 날짜만 넣을 수 있어요.');
    close();
    commit(() => {
      const o = { a, cat, card: v.card.value, name: v.name.value.trim(), from: d, to: single ? d : e.to };
      if (plain) { const m = o.card === 'cash' ? 1 : +v.months.value; o.kind = m > 1 ? 'inst' : 'item'; o.months = m; }
      if (cat !== e.cat && v.all?.checked) same.forEach(x => { x.cat = cat; });
      Object.assign(S.entries.find(x => x.id === e.id), o); if (cat && o.name) S.rules[C.key(o.name)] = cat;
    }, '고쳤어요.');
  }, ['기록 삭제', () => { close(); commit(() => { S.entries = S.entries.filter(x => x.id !== e.id); }, '기록을 지웠어요.'); }]);
  $$('[data-c]', f).forEach(b => b.onclick = () => { cat = cat === b.dataset.c ? null : b.dataset.c; $$('[data-c]', f).forEach(x => x.setAttribute('aria-pressed', x.dataset.c === cat)); });
}
function instForm(card) {
  form('할부 적기', `<p class="sub">매달 한 번씩, 그 달 카드값으로 나눠서 빼드려요.</p>${label('name', '무엇을 샀나요?')}${text('name', '', '예: 노트북')}${label('a', '매달 내는 금액')}${money('a')}
    ${label('months', '남은 횟수', '이번에 낼 것까지 포함해서 세어주세요')}<input id="months" name="months" inputmode="numeric" maxlength="2" placeholder="예: 5" autocomplete="off">
    ${label('card', '카드')}<select id="card" name="card">${cardOpts(card || S.cards[0].id, false)}</select>${check('inc', '맞춘 카드값에 이미 들어 있어요', true)}`, v => {
    const a = digits(v.a.value), months = +v.months.value;
    if (!a) return fail(v.a, '금액을 적어주세요.'); if (!Number.isInteger(months) || months < 1 || months > 60) return fail(v.months, '1부터 60까지의 숫자로 적어주세요.');
    close();
    commit(() => {
      const c = S.cards.find(x => x.id === v.card.value), d = C.span(C.today(), c.cyc).s, name = v.name.value.trim() || '할부';
      const it = { id: id(), kind: 'inst', a: a * months, months, from: d, to: d, card: c.id, cat: guess(name), name };
      if (v.inc.checked) C.carve(S, it); S.entries.push(it);
    }, `${months}번으로 나눠 적었어요.`);
  });
}

/* ---------- 내역 붙여넣기 ---------- */
function pasteForm() {
  let card = S.cards[0]?.id || 'cash';
  open('카드 내역 불러오기', `<p class="sub">카드 앱의 이용내역을 스크린샷으로 찍어주세요. 가게 이름, 금액, 날짜가 보이면 돼요.</p>
    <label class="f">어느 카드 내역인가요?</label><div class="chips">${S.cards.map(c => `<button type="button" class="ch" data-p="${esc(c.id)}">${esc(c.name)}</button>`).join('')}<button type="button" class="ch" data-p="cash">현금</button></div>
    <div class="stack"><label class="btn file">${ic('photo')}사진 고르기<input type="file" id="pics" accept="image/*" multiple></label><button class="btn q" id="clip">${ic('paste')}복사한 내용 붙여넣기</button><button class="btn t" id="txt">글자로 직접 넣기</button></div>
    <div id="msg"></div><p class="sub" style="margin-top:8px">사진은 휴대폰 안에서만 읽고 저장하지 않아요. 처음 한 번은 글자 읽기 도구 약 6MB를 내려받아요.</p>`);
  const draw = () => $$('[data-p]', sheet).forEach(b => b.setAttribute('aria-pressed', b.dataset.p === card)); draw();
  $$('[data-p]', sheet).forEach(b => b.onclick = () => { card = b.dataset.p; draw(); });
  $('#pics').onchange = e => { if (e.target.files.length) readPhotos([...e.target.files], card); };
  $('#txt').onclick = () => textForm('', card);
  $('#clip').onclick = async () => {
    try {
      const pics = [];
      for (const it of await navigator.clipboard.read()) {
        const t = it.types.find(t => t.startsWith('image/'));
        if (t) pics.push(await it.getType(t));
        else if (it.types.includes('text/plain')) return textForm(await (await it.getType('text/plain')).text(), card);
      }
      if (pics.length) return readPhotos(pics, card);
      note('복사한 사진이나 글자가 없어요.');
    } catch { note('붙여넣지 못했어요. 사진 고르기를 눌러 직접 골라주세요.'); }
  };
}
const note = m => { if ($('#msg')) $('#msg').innerHTML = `<div class="err" role="alert">${esc(m)}</div>`; };
function textForm(t, card) {
  form('글자로 넣기', `<textarea id="text" name="text" aria-label="복사한 내역" placeholder="12월 24일&#10;스타벅스 강남점&#10;5,600원">${esc(t)}</textarea>${label('card', '어느 카드 내역인가요?')}<select id="card" name="card">${cardOpts(card)}</select>`, v => {
    const recs = C.parse(v.text.value, C.today());
    if (!recs.length) return fail(v.text, '금액을 찾지 못했어요. 가게 이름과 금액이 함께 있는지 확인해주세요.');
    reviewForm(recs, v.card.value);
  });
  sheet.querySelector('form .btn').textContent = '내역 읽기';
}
const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('load')); }; document.head.append(s); });
/* 글자가 너무 작거나 크지 않게 맞춘다. 아주 긴 스크롤 사진은 겹치게 잘라 읽는다. */
async function slices(file) {
  const url = URL.createObjectURL(file), img = new Image();
  try { img.src = url; await img.decode(); } finally { URL.revokeObjectURL(url); }
  const k = Math.min(3, Math.max(.3, 1170 / img.naturalWidth)), W = Math.round(img.naturalWidth * k), H = Math.round(img.naturalHeight * k), out = [];
  for (let y = 0; y < H; y += 2800) {
    const h = Math.min(3000, H - y); if (y && h <= 200) break;
    const c = document.createElement('canvas'); c.width = W; c.height = h;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, h); g.drawImage(img, 0, -y, W, H); out.push(c);
  }
  return out;
}
async function readPhotos(files, card) {
  open('사진을 읽고 있어요', '<p class="sub" id="st" aria-live="polite">준비하고 있어요</p><div class="prog" style="height:8px;margin:18px 0 12px"><i id="pg" style="width:3%"></i></div><div class="stack"><button class="btn q" id="stop">그만두기</button></div>');
  const bar = $('#pg'), st = $('#st'), alive = () => bar.isConnected && sheet.open;
  $('#stop').onclick = close;
  let w, n = 0, total = 1;
  try {
    const parts = []; for (const f of files) parts.push(...await slices(f)); total = parts.length;
    if (!window.Tesseract) await loadScript('ocr/tesseract.min.js');
    const base = new URL('ocr/', location.href).href;
    w = await Tesseract.createWorker('kor', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base, workerBlobURL: false, cacheMethod: 'none', gzip: true, logger: m => { if (m.status === 'recognizing text') bar.style.width = 10 + 90 * (n + m.progress) / total + '%'; } });
    await w.setParameters({ tessedit_pageseg_mode: '6' });
    const pages = [];
    for (; n < total; n++) {
      if (!alive()) return;
      st.textContent = total > 1 ? `${total}장 중 ${n + 1}장째` : '잠시만 기다려주세요';
      pages.push(C.parse(C.tidy((await w.recognize(parts[n])).data.text), C.today()));
    }
    if (!alive()) return;
    const recs = C.merge(pages);
    if (recs.length) return reviewForm(recs, card, true);
    pasteForm(); note('사진에서 금액을 찾지 못했어요. 이용내역 목록이 잘 보이는 스크린샷으로 다시 해주세요.');
  } catch (e) {
    console.warn(e); if (!alive()) return;
    pasteForm(); note(navigator.onLine === false ? '처음 한 번은 인터넷이 필요해요. 연결한 뒤 다시 해주세요.' : '사진을 읽지 못했어요. 다른 사진으로 다시 해주세요.');
  } finally { if (w) w.terminate(); }
}
function reviewForm(recs, card, photo) {
  const have = {}; S.entries.filter(e => e.card === card && e.kind !== 'lump').forEach(e => { const k = e.from + '|' + e.a; have[k] = (have[k] || 0) + 1; });
  recs.forEach(r => {
    r.date = r.date ?? null; r.cat = guess(r.name); r.fx = S.fixed.find(x => x.card === card && x.a === r.a);
    const k = r.date + '|' + r.a; r.dup = have[k] > 0; if (r.dup) have[k]--; r.on = !r.cancel && !r.dup && !r.overlap;
  });
  const f = form(`${recs.length}건을 찾았어요`, `<p class="sub">${photo ? '사진과 금액이 같은지 확인해주세요. 금액과 날짜는 눌러서 고칠 수 있어요.' : '잘못 읽은 건은 체크를 빼주세요.'} 분류를 고치면 다음부터 기억해요.</p>${recs.map((r, i) => `<div class="it"><label><input type="checkbox" name="on${i}" ${r.on ? 'checked' : ''}><span class="g">${esc(r.name)}${r.months && card !== 'cash' ? ` <span class="sub">${r.months}개월 할부</span>` : ''}</span></label>
    ${r.dup || r.cancel || r.overlap ? `<p class="sub" style="padding-left:36px">${r.cancel ? '취소된 결제예요' : r.dup ? '이미 있는 기록이에요' : '다른 사진과 겹쳐 보여요'}</p>` : ''}
    <div class="three"><span class="ch"><span data-dt="${i}"></span><input type="date" name="date${i}" aria-label="${esc(r.name)} 날짜" value="${isoOf(r.date ?? C.today())}" max="${isoOf(C.today())}"></span><div class="won"><input name="amt${i}" data-won inputmode="numeric" autocomplete="off" aria-label="${esc(r.name)} 금액" value="${fmt(r.a)}"></div></div>
    <select name="cat${i}" aria-label="${esc(r.name)} 분류"><option value="">분류 안 함</option>${names().map(c => `<option value="${esc(c)}" ${!r.fx && c === r.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}${r.fx ? '<option value="#fixed" selected>고정비</option>' : ''}</select></div>`).join('')}<div class="r tot"><span class="g"><b>고른 내역 합계</b></span><span class="v" id="tot"></span></div>`, v => {
    for (let i = 0; i < recs.length; i++) if (v['on' + i].checked) {
      if (!digits(v['amt' + i].value)) return fail(v['amt' + i], '금액을 적어주세요.');
      if (v['date' + i].value && fromIso(v['date' + i].value) > C.today()) return fail(v['amt' + i], '오늘까지의 날짜만 넣을 수 있어요.');
    }
    recs.forEach((r, i) => { r.a = digits(v['amt' + i].value); r.date = v['date' + i].value ? fromIso(v['date' + i].value) : C.today(); });
    if (!recs.some((r, i) => v['on' + i].checked)) return toastEl.hidden = true, close();
    close(); tab = 'where';
    /* 방금 넣은 내역이 보이는 달로 간다 */
    const c = S.cards.find(x => x.id === card), ds = recs.filter((r, i) => v['on' + i].checked).map(r => r.date ?? C.today());
    back = c ? Math.max(0, C.focus(S, C.today()) - C.mi(C.span(Math.max(...ds), c.cyc).s) - 1) : 0;
    commit(() => recs.forEach((r, i) => {
      if (!v['on' + i].checked) return;
      const cv = v['cat' + i].value, d = r.date ?? C.today(), inst = r.months && card !== 'cash', fx = cv === '#fixed' ? r.fx : null;
      const it = { id: id(), a: r.a, from: d, to: d, card, cat: fx ? null : cv || null, name: r.name, kind: fx ? 'fixed' : inst ? 'inst' : 'item', months: inst ? r.months : 1 };
      if (fx) it.fixedId = fx.id; if (cv && !fx && r.name !== '이름 없음') S.rules[C.key(r.name)] = cv;
      C.carve(S, it); S.entries.push(it);
    }), '내역을 저장했어요.');
  });
  const draw = () => {
    recs.forEach((r, i) => { const x = f.elements['date' + i].value, el = $(`[data-dt="${i}"]`); el.textContent = (x ? md(fromIso(x)) : '오늘') + (r.date == null || r.sure === false ? ' 확인' : ''); });
    $('#tot').innerHTML = won(C.sum(recs.map((r, i) => i).filter(i => f.elements['on' + i].checked), i => digits(f.elements['amt' + i].value)));
  };
  f.addEventListener('input', () => setTimeout(draw)); f.addEventListener('change', e => { const m = /^date(\d+)$/.exec(e.target.name); if (m) recs[m[1]].sure = true, recs[m[1]].date ??= 0; draw(); }); draw();
}

/* ---------- 지출 ---------- */
function where() {
  const now = C.today(), k = C.focus(S, now) - back, es = C.items(S, k).filter(x => x.e.kind !== 'fixed'), by = {};
  es.forEach(({ e, a }) => { const c = e.cat || UNKNOWN; by[c] = (by[c] || 0) + a; });
  const total = C.sum(es, x => x.a), unk = by[UNKNOWN] || 0, list = Object.entries(by).filter(x => x[0] !== UNKNOWN).sort((a, b) => b[1] - a[1]), max = Math.max(1, ...list.map(x => x[1]));
  const shops = {}; es.forEach(({ e, a }) => { if (e.kind === 'item' && e.name && a > 0) { const s = shops[e.name] = shops[e.name] || { n: 0, a: 0, c: e.cat }; s.n++; s.a += a; } });
  const often = Object.entries(shops).filter(x => x[1].n > 1).sort((a, b) => b[1].a - a[1].a).slice(0, 5), older = back < 24 && (S.entries.some(e => e.from < C.inMonth(k - 1, 1)) || S.cards.some(c => C.recorded(S, c, C.cycleFor(c, k - 1))));
  app.innerHTML = `<header class="head"><button class="ib" id="pv" aria-label="이전 월급" ${older ? '' : 'disabled'}>${ic('left')}</button><div class="mid"><b>${mon(k)} 월급에서 나갈 지출</b></div><button class="ib" id="nx" aria-label="다음 월급" ${back ? '' : 'disabled'}>${ic('right')}</button></header>
    <div class="page"><div class="sum">${fmt(total)}<span>원</span></div><p class="sub">고정비를 뺀 금액이에요</p></div>
    ${unk > 0 || !es.length ? `<div class="miss"><h2>${es.length ? `${fmt(unk)}원은 어디에 썼는지 몰라요` : '아직 기록이 없어요'}</h2><p class="sub">카드 이용내역 스크린샷을 넣으면 자동으로 나눠드려요.</p><div class="${unk > 0 ? 'two' : ''}" style="margin-top:14px"><button class="btn" id="paste">사진으로 넣기</button>${unk > 0 ? '<button class="btn q" id="unk">직접 나누기</button>' : ''}</div></div>` : ''}
    ${list.length ? `<div class="panel">${list.map(([c, a]) => `<button class="r" data-cat="${esc(c)}"><span class="ico">${catIc(c)}</span><span class="g"><span style="display:flex;justify-content:space-between;gap:8px"><b>${esc(c)}</b><span class="v">${won(a)}</span></span>${a > 0 ? `<span class="track"><i style="width:${a / max * 100}%"></i></span>` : ''}</span></button>`).join('')}</div>` : ''}
    <button class="btn t" id="cats" style="margin-bottom:12px">${ic('pen')}분류 편집</button>
    ${often.length ? `<div class="page" style="padding-bottom:8px"><h2>자주 간 곳</h2></div><div class="panel">${often.map(([n, s]) => `<div class="r"><span class="ico">${catIc(s.c)}</span><span class="g"><b>${esc(n)}</b><span class="sub">${s.n}번</span></span><span class="v">${won(s.a)}</span></div>`).join('')}</div>` : ''}`;
  $('#pv').onclick = () => { back++; render(); }; $('#nx').onclick = () => { back--; render(); };
  $('#cats').onclick = catSheet;
  if ($('#paste')) $('#paste').onclick = pasteForm;
  const show = c => listSheet(c, es.filter(x => (x.e.cat || UNKNOWN) === c));
  if ($('#unk')) $('#unk').onclick = () => show(UNKNOWN);
  $$('[data-cat]').forEach(b => b.onclick = () => show(b.dataset.cat));
}
function listSheet(title, xs) {
  open(esc(title), xs.sort((a, b) => b.e.to - a.e.to).map(({ e, a, base }) => {
    const g = `<span class="ico">${catIc(e.cat)}</span><span class="g"><b>${esc(base ? '처음 넣은 카드값' : e.name || (e.kind === 'lump' ? e.cat || '모아서 기록' : e.cat || '한 건'))}</b><span class="sub">${e.kind === 'inst' ? `${e.months}개월 할부의 한 달치` : range(e)}, ${esc(cardName(e.card))}</span></span><span class="v">${won(a)}</span>`;
    return `<button type="button" class="r" ${base ? `data-base="${esc(e.card)}"` : `data-e="${esc(e.id)}"`}>${g}${ic('right')}</button>`;
  }).join('') || '<p class="sub">기록이 없어요.</p>');
  $$('[data-e]', sheet).forEach(b => b.onclick = () => {
    const e = S.entries.find(x => x.id === b.dataset.e);
    if (e.kind === 'lump' && !e.cat && e.a > 0) splitQueue([e.id]);
    else if (e.kind === 'fixed') { open(esc(e.name), `<p>${md(e.to)} 카드값에 포함된 고정비로 표시했어요.</p><div class="stack"><button class="btn d" id="del">표시 지우기</button></div>`); $('#del').onclick = () => { close(); commit(() => { S.entries = S.entries.filter(x => x.id !== e.id); }, '표시를 지웠어요.'); }; }
    else editForm(e);
  });
  /* 처음 넣은 카드값도 나눌 수 있게, 같은 금액의 기록으로 바꾼 뒤 나눈다 */
  $$('[data-base]', sheet).forEach(b => b.onclick = () => {
    const c = S.cards.find(x => x.id === b.dataset.base), e = { id: id(), a: c.cur, from: C.span(c.start, c.cyc).s, to: c.start, card: c.id, cat: null, name: '', kind: 'lump' };
    commit(() => { S.entries.push(e); c.cur = 0; }); splitQueue([e.id]);
  });
}

/* ---------- 카드 ---------- */
function cards() {
  const now = C.today();
  app.innerHTML = `<div class="page"><h1>카드</h1></div>${S.cards.map((c, n) => {
    const cy = C.span(now, c.cyc), k = C.mi(cy.s) + 1, bf = C.cycleFor(c, k - 1), rec = C.recorded(S, c, bf);
    const ins = S.entries.filter(e => e.card === c.id && e.kind === 'inst').map(e => ({ e, i: C.mi(cy.s) - C.mi(C.span(e.from, c.cyc).s) })).filter(x => x.i >= 0 && x.i < x.e.months);
    const fx = C.sum(S.entries.filter(e => e.card === c.id && e.kind === 'fixed'), e => C.portion(e, c, cy));
    return `<section class="cd"><div class="t"><span class="chipcard c${n % 3}"></span><b style="flex:1">${esc(c.name)}</b><button class="ib" data-card="${esc(c.id)}" aria-label="${esc(c.name)} 수정">${ic('pen')}</button></div>
      <p class="sub" style="margin-top:8px">${mon(k)} 월급에서 나갈 돈</p><div class="sum">${fmt(C.recorded(S, c, cy))}<span>원</span></div><p class="sub">${md(cy.s)}~${md(cy.e)} 이용${fx ? `, 고정비 ${fmt(fx)}원 포함` : ''}</p>
      ${rec && C.inMonth(k - 1, S.payday) >= now ? `<div class="r" style="margin-top:8px;border-top:1px solid var(--line)"><span class="g"><b>${mon(k - 1)} 월급에서 나갈 돈</b><span class="sub">${md(bf.s)}~${md(bf.e)} 이용, 마감</span></span><span class="v">${won(rec)}</span></div>` : ''}
      ${ins.map(({ e, i }) => `<button class="r" data-inst="${esc(e.id)}" style="border-top:1px solid var(--line)"><span class="g"><b>${esc(e.name || '할부')}</b><span class="sub">할부 ${e.months - i}번 남음</span></span><span class="v">매달 ${won(Math.floor(e.a / e.months))}</span>${ic('right')}</button>`).join('')}
      <div class="two" style="margin-top:14px"><button class="btn" data-sync="${esc(c.id)}">카드값 맞추기</button><button class="btn q" data-in="${esc(c.id)}">할부 추가</button></div></section>`;
  }).join('')}<button class="btn q" id="addc">${ic('plus')}카드 추가</button>`;
  const of = i => S.cards.find(c => c.id === i);
  $$('[data-sync]').forEach(b => b.onclick = () => syncFlow(of(b.dataset.sync))); $$('[data-in]').forEach(b => b.onclick = () => instForm(b.dataset.in));
  $$('[data-inst]').forEach(b => b.onclick = () => editForm(S.entries.find(e => e.id === b.dataset.inst))); $$('[data-card]').forEach(b => b.onclick = () => cardForm(of(b.dataset.card)));
  $('#addc').onclick = () => cardForm();
}
function cardForm(card) {
  const n = !card, ask = n || !S.ready; card = card || { cyc: 1 };
  form(n ? '카드 추가' : '카드 수정', `${label('name', '카드 이름')}${text('name', card.name, '예: 현대카드')}${label('cyc', '이용기간이 시작되는 날', '예: 4일~다음 달 3일이면 4일')}${daySel('cyc', card.cyc)}
    ${ask ? `${label('cur', '지금 결제예정금액', '할부는 이번에 낼 만큼만 포함된 금액이에요')}${money('cur', card.cur)}` : ''}`, v => {
    const name = v.name.value.trim(); if (!name) return fail(v.name, '카드 이름을 적어주세요.');
    close();
    commit(() => {
      const o = { name, cyc: +v.cyc.value }; if (ask) Object.assign(o, { start: C.today(), synced: C.today(), cur: digits(v.cur.value) });
      n ? S.cards.push({ id: id(), ...o }) : Object.assign(S.cards.find(c => c.id === card.id), o);
    });
  }, n ? null : ['카드 삭제', () => { close(); commit(() => {
    S.cards = S.cards.filter(c => c.id !== card.id); S.entries = S.entries.filter(e => e.card !== card.id); S.fixed.forEach(x => { if (x.card === card.id) x.card = null; });
  }, '카드와 그 카드의 기록을 지웠어요.'); }]);
}

/* ---------- 고정비·저축 ---------- */
const PRESET = ['월세', '관리비', '통신비', '보험', '구독', '교통비', '대출이자', '용돈'];
const fixedRows = () => S.fixed.map(f => `<button type="button" class="r" data-fixed="${esc(f.id)}"><span class="g"><b>${esc(f.name)}</b><span class="sub">${f.card ? esc(cardName(f.card)) : '통장에서 바로'}</span></span><span class="v">${won(f.a)}</span>${ic('right')}</button>`).join('');
const bindFixed = r => $$('[data-fixed]', r).forEach(b => b.onclick = () => fixedForm(S.fixed.find(x => x.id === b.dataset.fixed)));
function fixedSheet() {
  open('고정비', `<div class="sum">${fmt(C.sum(S.fixed, f => f.a))}<span>원</span></div>${fixedRows() || '<p class="sub">월세, 통신비처럼 매달 나가는 돈을 넣어주세요.</p>'}<div class="stack"><button class="btn q" id="add">${ic('plus')}고정비 추가</button></div>`);
  bindFixed(sheet); $('#add').onclick = () => fixedForm();
}
function fixedForm(x) {
  const n = !x || !x.id; x = x || {};
  const f = form(n ? '고정비 추가' : '고정비 수정', `${label('name', '무엇인가요?')}${text('name', x.name, '예: 월세')}${n ? `<div class="chips w" style="margin-top:8px">${PRESET.map(p => `<button type="button" class="ch" data-p="${p}">${p}</button>`).join('')}</div>` : ''}${label('a', '매달 금액')}${money('a', x.a)}
    ${label('card', '어디서 나가나요?')}<select id="card" name="card"><option value="">통장에서 바로</option>${cardOpts(x.card, false)}</select>${n ? check('inc', '맞춘 카드값에 이미 들어 있어요', false) : ''}`, v => {
    const name = v.name.value.trim(), a = digits(v.a.value); if (!name) return fail(v.name, '이름을 적어주세요.'); if (!a) return fail(v.a, '금액을 적어주세요.');
    close();
    commit(() => {
      const o = { name, a, card: v.card.value || null }; if (!n) return void Object.assign(S.fixed.find(y => y.id === x.id), o);
      const fx = { id: id(), ...o }, c = S.cards.find(y => y.id === o.card); S.fixed.push(fx);
      if (c && v.inc.checked) { const it = { id: id(), a, from: c.synced, to: c.synced, card: c.id, cat: null, name, kind: 'fixed', fixedId: fx.id }; C.carve(S, it); S.entries.push(it); }
    });
  }, n ? null : ['고정비 삭제', () => { close(); commit(() => { S.fixed = S.fixed.filter(y => y.id !== x.id); }, '고정비를 지웠어요.'); }]);
  $$('[data-p]', f).forEach(b => b.onclick = () => { f.elements.name.value = b.dataset.p; f.elements.a.focus(); });
  if (n) { const g = () => $('#incw').hidden = !f.elements.card.value; f.elements.card.onchange = g; g(); }
}
const saveCheck = v => v >= S.income ? '저축은 월급보다 적어야 해요' : '';
const editSavings = () => askAmount('매달 저축할 돈', '월급에서 가장 먼저 떼어둘게요.', S.savings, v => commit(() => { S.savings = v; }, '저축을 바꿨어요.'), saveCheck);

/* ---------- 지출 분류 편집 ---------- */
const CAT_MAX = 20;
const CAT_IC = ['식비', '배달', '카페', '장보기', '교통', '쇼핑', '생활', '병원', '문화', '구독', 'gift', 'people', 'baby', 'paw', 'car', 'plane', 'gym', 'hair', 'book', 'game', 'wine', 'phone', 'shirt', 'plant', 'heart', 'school', 'cash', '기타'];
const CAT_LB = { gift: '선물', people: '모임', baby: '육아', paw: '반려동물', car: '자동차', plane: '여행', gym: '운동', hair: '미용', book: '책', game: '게임', wine: '술', phone: '통신', shirt: '옷', plant: '식물', heart: '하트', school: '교육', cash: '돈' };
function catSheet() {
  open('지출 분류', `<p class="sub">눌러서 바꾸거나 지울 수 있어요. 새 분류는 맨 아래에서 추가해요.</p>${S.cats.map((c, i) => `<div class="r"><button type="button" class="catb" data-k="${i}"><span class="ico">${ic(c.i)}</span><b>${esc(c.n)}</b></button><button type="button" class="ib" data-up="${i}" aria-label="${esc(c.n)} 위로" ${i ? '' : 'disabled'}>${ic('up')}</button><button type="button" class="ib" data-dn="${i}" aria-label="${esc(c.n)} 아래로" ${i < S.cats.length - 1 ? '' : 'disabled'}>${ic('down')}</button></div>`).join('')}
    <div class="stack">${S.cats.length < CAT_MAX ? `<button class="btn" id="add">${ic('plus')}분류 추가</button>` : '<p class="sub">분류는 20개까지 만들 수 있어요.</p>'}</div>`);
  const move = (i, d) => { const y = sheet.scrollTop; commit(() => { const [c] = S.cats.splice(i, 1); S.cats.splice(i + d, 0, c); }); catSheet(); sheet.scrollTop = y; };
  $$('[data-k]', sheet).forEach(b => b.onclick = () => catForm(S.cats[b.dataset.k]));
  $$('[data-up]', sheet).forEach(b => b.onclick = () => move(+b.dataset.up, -1)); $$('[data-dn]', sheet).forEach(b => b.onclick = () => move(+b.dataset.dn, 1));
  if ($('#add')) $('#add').onclick = () => catForm();
}
function catForm(c) {
  const n = !c, was = c && c.n; let i = c ? c.i : 'gift';
  const f = form(n ? '분류 추가' : '분류 수정', `${label('name', '이름')}<input id="name" name="name" value="${esc(was)}" placeholder="예: 데이트, 반려동물" maxlength="10" autocomplete="off">
    <label class="f">아이콘</label><div class="ics">${CAT_IC.map(k => `<button type="button" data-i="${k}" aria-label="${CAT_LB[k] || k}" aria-pressed="${k === i}">${ic(k)}</button>`).join('')}</div>`, v => {
    const name = v.name.value.trim().replace(/\s+/g, ' ');
    if (!name) return fail(v.name, '이름을 적어주세요.');
    if (S.cats.some(x => x !== c && x.n === name) || [UNKNOWN, '취소·조정'].includes(name)) return fail(v.name, '이미 쓰고 있는 이름이에요.');
    commit(() => {
      if (n) return void S.cats.push({ n: name, i, b: C.CATS.includes(name) && !S.cats.some(x => x.b === name) ? name : null });
      const o = S.cats.find(x => x.n === was); o.n = name; o.i = i; swapCat(was, name);
    });
    catSheet();
  }, n || S.cats.length < 2 ? null : ['분류 삭제', () => delCat(was)]);
  $$('[data-i]', f).forEach(b => b.onclick = () => { i = b.dataset.i; $$('[data-i]', f).forEach(x => x.setAttribute('aria-pressed', x === b)); });
}
/* 기록과 가게별로 기억한 분류를 함께 옮긴다. to가 null이면 모르는 돈으로 돌린다. */
function swapCat(from, to) {
  S.entries.forEach(e => { if (e.cat === from) e.cat = to; });
  for (const k of Object.keys(S.rules)) if (S.rules[k] === from) { if (to) S.rules[k] = to; else delete S.rules[k]; }
}
function delCat(name) {
  const cnt = S.entries.filter(e => e.cat === name).length;
  form(`${esc(name)} 삭제`, cnt ? `<p class="sub">이 분류로 적은 기록 ${cnt}건은 지워지지 않아요.</p>${label('to', '기록을 어디로 옮길까요?')}<select id="to" name="to">${names().filter(x => x !== name).map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('')}<option value="">${UNKNOWN}</option></select>` : '<p>이 분류로 적은 기록은 없어요.</p>', v => {
    const to = cnt ? v.to.value || null : null;
    close(); commit(() => { S.cats = S.cats.filter(c => c.n !== name); swapCat(name, to); }, '분류를 지웠어요.');
  });
  sheet.querySelector('form .btn').textContent = '삭제하기';
}

/* ---------- 설정 ---------- */
function settings() {
  const row = (i, t, v, k) => `<button class="r" data-s="${k}"><span class="ico">${ic(i)}</span><span class="g"><b>${t}</b></span><span class="sub">${v}</span>${ic('right')}</button>`;
  app.innerHTML = `<div class="page"><h1>설정</h1></div>
    <div class="panel">${row('cash', '월급', won(S.income), 'inc')}${row('inst', '월급날', `매달 ${S.payday === 31 ? '말일' : S.payday + '일'}`, 'day')}${row('lock', '저축', won(S.savings), 'sav')}${row('receipt', '고정비', `${S.fixed.length}개`, 'fix')}${row('where', '지출 분류', `${S.cats.length}개`, 'cat')}</div>
    <div class="panel">${row('bell', '매일 밤 9시 알림', pushKey() ? '켜짐' : '꺼짐', 'push')}</div>
    <div class="panel">${row('share', '백업 저장', S.backup ? md(S.backup) : '아직 안 함', 'exp')}${row('sync', '백업 불러오기', '', 'imp')}</div>
    <div class="page"><p class="sub">기록은 이 휴대폰에만 저장돼요. 앱을 지우면 함께 사라지니 가끔 백업해주세요.</p></div>`;
  const go = { inc: () => askAmount('월급', '통장에 실제로 들어오는 금액이에요.', S.income, v => commit(() => { S.income = v; }, '월급을 바꿨어요.'), v => v <= S.savings ? '월급은 저축보다 많아야 해요' : ''), sav: editSavings, fix: fixedSheet, cat: catSheet, push: pushSheet, exp: backup, imp: restore,
    day: () => { open('월급날', dayGrid(S.payday)); $$('[data-day]', sheet).forEach(b => b.onclick = () => { close(); commit(() => { S.payday = +b.dataset.day; }, '월급날을 바꿨어요.'); }); } };
  $$('[data-s]').forEach(b => b.onclick = go[b.dataset.s]);
}
/* ---------- 매일 알림 ----------
   열쇠는 이 휴대폰에서 만들어 GitHub의 비밀 칸(PUSH_KEY)에만 넣는다. 보내는 쪽은 scripts/push.mjs */
const PUSH = 'card-money-push';
const pushKey = () => { try { return localStorage.getItem(PUSH); } catch { return null; } };
const repoUrl = () => { const u = location.hostname.split('.')[0], p = location.pathname.split('/')[1]; return location.hostname.endsWith('.github.io') && p ? `https://github.com/${u}/${p}` : null; };
async function pushSheet() {
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!can) return open('매일 밤 9시 알림', '<p>홈 화면 아이콘으로 연 앱에서만 켤 수 있어요. iOS 16.4 이상인지도 확인해주세요.</p>');
  if (!pushKey()) {
    open('매일 밤 9시 알림', `<p class="sub">카드값 맞출 시간을 알려드려요. 알림을 누르면 바로 맞추기 화면이 열려요.</p><div class="stack"><button class="btn" id="on">${ic('bell')}알림 켜기</button></div><div id="msg"></div>`);
    $('#on').onclick = async () => {
      $('#on').disabled = true;
      try {
        if (await Notification.requestPermission() !== 'granted') { $('#on').disabled = false; return note('알림이 꺼져 있어요. 아이폰 설정의 알림에서 남은월급을 허용해주세요.'); }
        const reg = await navigator.serviceWorker.ready, old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe();
        const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) });
        const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
        localStorage.setItem(PUSH, btoa(JSON.stringify({ endpoint: sub.endpoint, jwk: { kty, crv, x, y, d } })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
        reg.showNotification('이 휴대폰에서 알림이 잘 보여요', { body: '이제 GitHub에 알림 키만 넣으면 돼요.', icon: 'icon-180.png' }).catch(() => {});
        render(); pushSheet();
      } catch (e) { console.warn(e); if ($('#on')) $('#on').disabled = false; note('알림을 켜지 못했어요. 인터넷 연결을 확인하고 다시 해주세요.'); }
    };
    return;
  }
  const url = repoUrl(), go = (p, t) => url ? `<a href="${url}${p}" target="_blank" rel="noopener">${t}</a>` : t;
  open('GitHub에 키 넣기', `<p class="sub">처음 한 번만 하면 돼요. 이 키는 비밀번호 같은 것이니 다른 곳에는 붙여넣지 마세요.</p>
    <div class="step"><span class="n">1</span><span>아래 버튼으로 알림 키를 복사해요</span></div><button class="btn" id="cp">${ic('paste')}알림 키 복사</button>
    <div class="step"><span class="n">2</span><span>${go('/settings/secrets/actions/new', 'GitHub 비밀 칸')}을 열고 Name에 <b>PUSH_KEY</b>, Secret에 복사한 키를 넣고 저장해요</span></div>
    <div class="step"><span class="n">3</span><span>${go('/actions/workflows/reminder.yml', '매일 알림')}에서 Run workflow를 눌러 시험해요</span></div><div id="msg"></div>
    <div class="stack"><button class="btn q" data-done>다 했어요</button><button class="btn d" id="off">알림 끄기</button></div>`);
  $('[data-done]').onclick = close;
  $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(pushKey()); $('#cp').innerHTML = `${ic('check')}복사했어요`; } catch { note('복사하지 못했어요. 다시 눌러주세요.'); } };
  $('#off').onclick = async () => { try { const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch {} localStorage.removeItem(PUSH); close(); render(); toast('알림을 껐어요.'); };
}
/* 알림을 눌러 들어왔을 때 */
const fromPush = () => { if (!S.ready || demo) return; tab = 'home'; look = 0; render(); S.cards.length && syncFlow(); };

async function backup() {
  const name = `남은월급-${isoOf(C.today())}.json`, file = new File([JSON.stringify(S)], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    commit(() => { S.backup = C.today(); });
  } catch (e) { if (e.name !== 'AbortError') toast('백업 파일을 만들지 못했어요.'); }
}
function restore() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
  i.onchange = async () => {
    try {
      const d = JSON.parse(await i.files[0].text()), num = Number.isFinite;
      if (d.v !== 2 || !num(d.income) || !num(d.savings) || !(d.payday >= 1 && d.payday <= 31) || !Array.isArray(d.cards) || !Array.isArray(d.fixed) || !Array.isArray(d.entries)
        || !d.cards.every(c => num(c.start) && num(c.synced) && num(c.cur) && c.cyc >= 1 && c.cyc <= 31) || !d.entries.every(e => num(e.a) && num(e.from) && num(e.to)) || !d.fixed.every(x => num(x.a)) || (d.cats && !(Array.isArray(d.cats) && d.cats.length && d.cats.every(c => c && typeof c.n === 'string' && c.n)))) throw 0;
      demo = false; commit(() => { S = { ...blank(), ...d, ready: true }; }, '백업을 불러왔어요.');
    } catch { toast('이 앱의 백업 파일이 아니에요.'); }
  };
  i.click();
}

/* ---------- 처음 시작 ---------- */
const intro = () => `<div class="pay" aria-hidden="true">${[['left', 'left', 42, '<p>더 쓸 수 있는 돈</p>'], ['s', 'spent', 26, '<b>이번 달 카드값</b>'], ['f', 'fix', 14, '<b>고정비</b>'], ['v', 'save', 18, `<span class="ic">${ic('lock')}<b>저축</b></span>`]].map(([k, c, v, h]) => layer('i' + k, c, v, h, 'div')).join('')}</div>`;
function onboard() {
  nav.hidden = true; app.className = 'on';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), alone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const go = n => { step = n; scrollTo(0, 0); render(); };
  if (step === 0) {
    const gate = ios && !alone;
    app.className = 'on intro';
    app.innerHTML = `${broken ? '<div class="warn">저장된 기록을 읽지 못했어요. 백업이 있다면 불러와주세요.</div>' : ''}<h1 style="margin-top:18px">카드로 쓴 돈,<br>다음 월급에서 미리 빼둘게요</h1>${intro()}
      ${gate ? `<div><p class="sub">홈 화면에 추가한 뒤 새 아이콘으로 열어주세요.</p><div class="step"><span class="n">1</span><span>Safari의 공유 버튼을 눌러요</span></div><div class="step"><span class="n">2</span><span>'홈 화면에 추가'를 골라요</span></div></div>` : '<button class="btn" id="go">시작하기</button>'}
      <button class="btn ${gate ? 'q' : 't'}" id="demo" ${gate ? 'style="margin-top:10px"' : ''}>예시로 먼저 둘러보기</button>${gate ? '' : '<button class="btn t" id="imp">백업 불러오기</button>'}`;
    settle(); $('#demo').onclick = startDemo; if (!gate) { $('#go').onclick = () => go(1); $('#imp').onclick = restore; }
    return;
  }
  const n = S.cards.length, last = 5 + n, frame = html => { app.innerHTML = `<header class="head"><button class="ib" id="prev" aria-label="이전">${ic('left')}</button><div class="prog"><i style="width:${step / (last - 1) * 100}%"></i></div></header><div class="page" style="flex:1;display:flex;flex-direction:column;padding-bottom:0">${html}</div>`; $('#prev').onclick = () => go(step - 1); };
  const ask = (h, sub, v, ok, chk = () => '', zero = false, extra = '') => {
    let val = v || v === 0 ? String(v) : '';
    frame(`<h1>${h}</h1><p class="sub" style="margin:6px 0 14px">${sub}</p>${extra}<div id="amt" aria-live="polite"></div><div class="hint bad" id="hint"></div><div class="grow"></div>${padHtml}<button class="btn" id="ok">다음</button>`);
    const draw = () => { amount($('#amt'), val); const m = val === '' ? '' : chk(+val); $('#hint').textContent = m; $('#ok').disabled = (val === '' || (!zero && !+val)) || !!m; };
    pad(app, () => val, x => { val = x; draw(); }); draw(); $('#ok').onclick = () => { ok(+val); padKey = null; go(step + 1); };
    return x => { val = String(x); draw(); };
  };
  if (step === 1) return void ask('월급이 얼마인가요?', '통장에 실제로 들어오는 금액으로 적어주세요.', S.income, v => { S.income = v; if (S.savings >= v) S.savings = 0; save(); });
  if (step === 2) {
    frame(`<h1>월급날이 언제인가요?</h1>${dayGrid(S.payday)}<div class="grow"></div><button class="btn" id="ok">다음</button>`);
    $$('[data-day]').forEach(b => b.onclick = () => { S.payday = +b.dataset.day; $$('[data-day]').forEach(x => x.setAttribute('aria-pressed', x === b)); }); $('#ok').onclick = () => { save(); go(3); }; return;
  }
  if (step === 3) {
    const set = ask('매달 얼마를 저축할까요?', '이만큼은 가장 먼저 떼어두고 남은 돈만 보여드려요.', S.savings || '', v => { S.savings = v; save(); }, saveCheck, true, `<div class="chips w">${[10, 20, 30, 40].map(p => `<button type="button" class="ch" data-pc="${p}">월급의 ${p}%</button>`).join('')}</div>`);
    $$('[data-pc]').forEach(b => b.onclick = () => set(Math.round(S.income * b.dataset.pc / 100 / 1e4) * 1e4)); return;
  }
  if (step < 4 + n) {
    const c = S.cards[step - 4], cy = C.span(C.today(), c.cyc);
    ask(`${esc(c.name)}, 지금 결제예정금액은요?`, `${md(cy.s)}~${md(cy.e)}에 쓴 돈이에요. 할부는 이번에 낼 만큼만 포함해주세요.`, c.cur, v => { Object.assign(c, { cur: v, start: C.today(), synced: C.today() }); save(); }, undefined, true, `<div class="chips w"><button type="button" class="ch" id="ed">${ic('pen')}이름·날짜 바꾸기</button><button type="button" class="ch" id="zero">쓴 게 없어요</button></div>`);
    $('#ed').onclick = () => cardForm(c); $('#zero').onclick = () => { Object.assign(c, { cur: 0, start: C.today(), synced: C.today() }); save(); go(step + 1); }; return;
  }
  const free = S.income - S.savings - C.sum(S.fixed, f => f.a);
  frame(`<h1>매달 꼭 나가는 돈이 있나요?</h1><p class="sub" style="margin:6px 0 14px">금액이 비슷한 것만 넣어주세요. 나중에 추가해도 돼요.</p><div class="chips w">${PRESET.filter(p => !S.fixed.some(f => f.name === p)).map(p => `<button type="button" class="ch" data-p="${p}">${ic('plus')}${p}</button>`).join('')}<button type="button" class="ch" id="etc">${ic('plus')}직접 입력</button></div>
    ${S.fixed.length ? `<div class="panel" style="margin-top:14px">${fixedRows()}</div>` : ''}<div class="grow"></div>${free < 0 ? '<div class="warn">저축과 고정비를 합치면 월급보다 많아요.</div>' : `<p style="margin:14px 0 10px;font-weight:650">자유롭게 쓸 돈은 한 달에 ${won(free)}이에요.</p>`}<button class="btn" id="ok">내 월급 보기</button>${n < 6 ? `<button class="btn t" id="more">카드가 더 있어요</button>` : ''}`);
  bindFixed(app); $$('[data-p]', app).forEach(b => b.onclick = () => fixedForm({ name: b.dataset.p })); $('#etc').onclick = () => fixedForm();
  if ($('#more')) $('#more').onclick = () => { step = 5 + n; cardForm(); };
  $('#ok').onclick = () => { navigator.storage?.persist?.().catch(() => {}); shown = {}; commit(() => { S.ready = true; }); scrollTo(0, 0); };
}
function startDemo() {
  real = JSON.stringify(S); demo = true; shown = {};
  const t = C.today(), a = { ...newCard('카드 1', 4), id: 'a', cur: 0 }, b = { ...newCard('카드 2', 9), id: 'b', cur: 0 };
  a.start = C.span(t, 4).s; b.start = C.span(t, 9).s; a.synced = Math.max(a.start, t - 3); b.synced = Math.max(b.start, t - 3);
  S = { ...blank(), ready: true, income: 3200000, savings: 900000, cards: [a, b], fixed: [{ id: 'r', name: '월세', a: 500000, card: null }, { id: 't', name: '통신비', a: 55000, card: 'a' }] };
  const add = (a, ago, cat, name, card = 'a', x = {}) => S.entries.push({ id: id(), a, from: t - ago, to: t - ago, card, cat, name, kind: name ? 'item' : 'lump', ...x });
  add(5600, 3, '카페·간식', '스타벅스'); add(23800, 3, '배달', '배달의민족'); add(5600, 4, '카페·간식', '스타벅스'); add(31000, 5, '배달', '배달의민족'); add(64000, 6, '식비', '', 'a'); add(182000, 7, null, '', 'a');
  add(68400, 4, '장보기', '이마트', 'b'); add(47900, 6, '쇼핑', '쿠팡', 'b'); add(38000, 8, '교통', '카카오T택시', 'b'); add(20000, 2, '식비', '', 'cash', { kind: 'item' }); add(600000, 9, '쇼핑', '청소기', 'b', { kind: 'inst', months: 6 });
  tab = 'home'; look = 0; render(); scrollTo(0, 0);
}
function render() {
  padKey = null; app.className = '';
  if (!S.ready) return onboard();
  ({ home, where, cards, settings })[tab]();
  if (demo) {
    app.insertAdjacentHTML('afterbegin', `<button class="demo" id="out"><span>예시 화면이에요</span><span>내 월급으로 시작 ›</span></button>`);
    $('#out').onclick = () => { S = JSON.parse(real); demo = false; step = 0; tab = 'home'; shown = {}; toastEl.hidden = true; render(); scrollTo(0, 0); };
  }
  nav.hidden = false;
  nav.innerHTML = [['home', '월급'], ['where', '지출'], ['plus'], ['cards', '카드'], ['settings', '설정']].map(([k, n]) => n ? `<button data-t="${k}" ${k === tab ? 'aria-current="page"' : ''}>${ic(k === 'cards' ? 'card' : k)}${n}</button>` : `<button class="plus" id="plus" aria-label="적기"><span>${ic('plus')}</span></button>`).join('');
  $('#plus').onclick = addMenu;
  $$('[data-t]', nav).forEach(b => b.onclick = () => { tab = b.dataset.t; back = 0; look = 0; render(); scrollTo(0, 0); });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open && S.ready) render(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'sync' && !sheet.open) fromPush(); });
render();
if (new URLSearchParams(location.search).has('sync')) { history.replaceState(null, '', './'); fromPush(); }
