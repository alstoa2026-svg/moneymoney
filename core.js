/* 계산 로직. 화면과 분리해 두어 node에서도 검사할 수 있다. 날짜는 모두 "일수" 정수로 다룬다. */
(function (root) {
  const DAY = 864e5;
  const ymd = (y, m, d) => Math.round(Date.UTC(y, m, d) / DAY);
  const parts = n => { const d = new Date(n * DAY); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCDay()]; };
  const today = () => { const d = new Date(); return ymd(d.getFullYear(), d.getMonth(), d.getDate()); };
  const lastDay = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const nth = (y, m, d) => { const f = parts(ymd(y, m, 1)); return ymd(f[0], f[1], Math.min(d, lastDay(f[0], f[1]))); };

  /* n이 속한, 매달 d일에 시작하는 한 달. off만큼 앞뒤 달로 옮긴다. */
  function span(n, d, off = 0) {
    const [y, m] = parts(n);
    const k = (nth(y, m, d) <= n ? 0 : -1) + off;
    return { s: nth(y, m + k, d), e: nth(y, m + k + 1, d) - 1 };
  }
  const sum = (xs, f) => xs.reduce((t, x) => t + f(x), 0);
  const mi = n => { const [y, m] = parts(n); return y * 12 + m; };
  const inMonth = (k, d) => nth(Math.floor(k / 12), k % 12, d);

  /* k월 월급에서 나가는 카드 이용기간: 앞 달에 시작한 한 달치 */
  const cycleFor = (card, k) => ({ s: inMonth(k - 1, card.cyc), e: inMonth(k, card.cyc) - 1 });
  /* 현금은 기준 카드와 같은 기간으로 센다. 카드가 없으면 월급날 사이로 센다. */
  const cashFor = (S, k) => S.cards.length ? cycleFor({ cyc: Math.min(...S.cards.map(c => c.cyc)) }, k) : { s: inMonth(k - 1, S.payday), e: inMonth(k, S.payday) - 1 };
  const cashMonth = (S, n) => mi(span(n, S.payday).e + 1);
  /* 지금 보는 월급. 이용기간이 가장 먼저 시작하는 카드(예: 4일~3일)를 기준으로 넘어간다 */
  const focus = (S, now) => S.cards.length ? Math.max(...S.cards.map(c => mi(span(now, c.cyc).s) + 1)) : cashMonth(S, now);

  /* 한 이용기간에 이 기록이 차지하는 금액. 할부는 산 달부터 매달 한 회분씩. */
  function portion(e, card, c) {
    if (e.kind !== 'inst') return e.to >= c.s && e.to <= c.e ? e.a : 0;
    const i = mi(c.s) - mi(span(e.from, card.cyc).s);
    if (i < 0 || i >= e.months) return 0;
    const each = Math.floor(e.a / e.months);
    return i === 0 ? e.a - each * (e.months - 1) : each;
  }
  const base = (card, c) => c.s === span(card.start, card.cyc).s ? card.cur || 0 : 0;
  const recorded = (S, card, c) => base(card, c) + sum(S.entries.filter(e => e.card === card.id), e => portion(e, card, c));

  /* k월 월급에서 나가는 모든 지출 */
  function items(S, k) {
    const out = [];
    for (const card of S.cards) {
      const c = cycleFor(card, k), b = base(card, c);
      if (b) out.push({ base: true, e: { from: c.s, to: Math.min(card.start, c.e), card: card.id, cat: null, name: '', kind: 'base', a: b }, a: b });
      for (const e of S.entries) if (e.card === card.id) { const a = portion(e, card, c); if (a) out.push({ e, a }); }
    }
    const c = cashFor(S, k);
    for (const e of S.entries) if (e.card === 'cash' && e.to >= c.s && e.to <= c.e) out.push({ e, a: e.a });
    return out;
  }
  function summary(S, k, now) {
    const xs = items(S, k).filter(x => x.e.kind !== 'fixed');
    const by = id => sum(xs.filter(x => x.e.card === id), x => x.a);
    const cards = S.cards.map(card => ({ card, ...cycleFor(card, k), a: by(card.id) }));
    const cash = by('cash'), spent = sum(cards, c => c.a) + cash, fixed = sum(S.fixed, f => f.a);
    const left = S.income - S.savings - fixed - spent;
    const end = cards.length ? Math.min(...cards.map(c => c.e)) : cashFor(S, k).e;
    const days = end - now + 1;
    return { k, pay: inMonth(k, S.payday), cards, cash, spent, fixed, left, end, days, daily: days > 0 ? Math.max(0, Math.floor(left / days)) : 0 };
  }

  /* 카드 누적액 맞추기: 마지막으로 맞춘 뒤 걸쳐 있는 이용기간들 */
  const charged = (S, f, c) => S.entries.some(e => e.fixedId === f.id && e.to >= c.s && e.to <= c.e);
  function syncCycles(S, card, now) {
    const out = [], end = span(now, card.cyc);
    for (let c = span(Math.min(card.synced, now), card.cyc); c.s <= end.s; c = span(c.e + 1, card.cyc))
      out.push({ ...c, open: c.s === end.s, known: recorded(S, card, c),
        inst: sum(S.entries.filter(e => e.card === card.id && e.kind === 'inst'), e => portion(e, card, c)),
        fixed: S.fixed.filter(f => f.card === card.id && !charged(S, f, c)) });
    return out;
  }
  function applySync(S, card, rows, now, id) {
    const made = [];
    for (const r of rows) {
      const to = Math.min(r.e, now), from = Math.min(to, Math.max(r.s, card.synced + 1));
      let delta = r.value - recorded(S, card, r);
      for (const f of S.fixed.filter(f => r.fixedIds.includes(f.id))) {
        S.entries.push({ id: id(), a: f.a, from: to, to, card: card.id, cat: null, name: f.name, kind: 'fixed', fixedId: f.id });
        delta -= f.a;
      }
      if (delta) {
        const e = { id: id(), a: delta, from, to, card: card.id, cat: delta < 0 ? '취소·조정' : null, name: '', kind: 'lump' };
        S.entries.push(e); made.push(e);
      }
    }
    card.synced = now;
    return made;
  }

  /* 이미 맞춘 카드값에 들어 있는 돈의 세부 내역이 오면, 뭉뚱그린 금액에서 그만큼 덜어낸다. */
  function carve(S, item) {
    const card = S.cards.find(c => c.id === item.card);
    if (!card || item.from > card.synced) return;
    const first = span(card.start, card.cyc);
    for (let c = first; c.s <= card.synced; c = span(c.e + 1, card.cyc)) {
      let rest = portion(item, card, c);
      for (const l of S.entries) {
        if (rest <= 0) break;
        if (l.kind !== 'lump' || l.cat || l.a <= 0 || l.card !== item.card || l.to < c.s || l.to > c.e) continue;
        if (item.kind !== 'inst' && !(l.from <= item.from && item.from <= l.to)) continue;
        const cut = Math.min(rest, l.a); l.a -= cut; rest -= cut;
      }
      if (rest > 0 && c.s === first.s && item.from <= card.start) card.cur -= Math.min(rest, Math.max(0, card.cur));
    }
    S.entries = S.entries.filter(e => e.a !== 0);
  }

  const CATS = ['식비', '배달', '카페·간식', '장보기', '교통', '쇼핑', '생활', '병원·약', '문화·여가', '구독', '기타'];
  const WORDS = {
    '배달': '배달의민족|배민|우아한형제|요기요|쿠팡이츠|땡겨요',
    '구독': '넷플릭스|netflix|유튜브|youtube|스포티파이|멜론|티빙|웨이브|디즈니|apple\\.com|애플|google|openai|anthropic|claude|멤버십|와우',
    '카페·간식': '스타벅스|투썸|이디야|메가엠지씨|메가커피|컴포즈|빽다방|커피|카페|coffee|베이커리|파리바게|뚜레쥬르|던킨|배스킨|공차|폴바셋|할리스|아이스크림|디저트',
    '장보기': '(?<!하)이마트(?!24)|홈플러스|롯데마트|코스트코|트레이더스|마켓컬리|컬리|하나로마트|슈퍼|(?<!하이)마트|정육|청과|오아시스',
    '교통': '택시|카카오t|카카오모빌|버스|지하철|교통|티머니|코레일|철도|srt|ktx|주유|칼텍스|s-oil|에쓰오일|오일뱅크|sk에너지|주차|하이패스|도로공사|쏘카|항공',
    '병원·약': '병원|의원|약국|치과|한의원|안과|피부과|내과|이비인후과|정형외과|메디',
    '문화·여가': 'cgv|메가박스|롯데시네마|교보문고|알라딘|yes24|예스24|서점|헬스|피트니스|필라테스|요가|노래|pc방|인터파크|야놀자|여기어때|호텔|펜션|스팀|닌텐도',
    '쇼핑': '쿠팡|하이마트|전자랜드|네이버페이|네이버파이낸셜|11번가|지마켓|옥션|무신사|29cm|지그재그|에이블리|오늘의집|올리브영|유니클로|자라|백화점|아울렛|신세계|현대백|ssg|알리|테무|나이키',
    '생활': '다이소|미용|헤어|세탁|통신|kt|skt|텔레콤|유플러스|보험|전기|가스|관리비|동물|펫',
    '식비': 'gs25|지에스25|씨유|cu\\b|세븐일레븐|이마트24|편의점|식당|김밥|치킨|피자|버거|맥도날드|롯데리아|맘스터치|서브웨이|국밥|갈비|고기|분식|반점|초밥|스시|국수|냉면|라멘|돈까스|돈카츠|족발|보쌈|푸드|주점|호프|포차|이자카야|술집|한식|곱창|횟집|떡볶이|본죽'
  };
  const RX = Object.entries(WORDS).map(([c, w]) => [c, new RegExp(w, 'i')]);
  const key = s => s.toLowerCase().replace(/\s+/g, '');
  function guess(name, rules = {}) {
    const k = key(name);
    if (Object.prototype.hasOwnProperty.call(rules, k)) return rules[k];
    for (const [c, r] of RX) if (r.test(k)) return c;
    return null;
  }

  /* 카드 앱 이용내역이나 스크린샷에서 복사한 글자를 읽는다. */
  function parse(text, now) {
    const a = scan(text, now, null);
    /* 날짜가 묶음 제목인 목록을 중간부터 찍으면 첫 건들에 날짜가 없다. 다음 날짜를 잘못 붙이지 않도록 다시 읽는다. */
    return a.first === false && a.dates < a.recs.length * .8 ? scan(text, now, true).recs : a.recs;
  }
  /* 사진에서 읽은 글자의 흔한 오류를 고친다 */
  function tidy(text) {
    return text.split(/\r?\n/).map(l => l
      .replace(/(\d)\s*[.,]\s*(\d{3})(?=\s*원)/g, '$1,$2')
      .replace(/(?<![\d,.])(\d{1,3})(\d{3})(?=\s*원)/g, '$1,$2')
      .replace(/([가-힣])\s+(?=[가-힣])/g, '$1').replace(/(\d)\s+(?=(개월|월|일|원|년)(?![가-힣]))/g, '$1')
      .replace(/(\d{4}\.\d{1,2}\.\d{2})(?=\d{2}:)/g, '$1 ')
      .replace(/(^|\s)[0-9ㅇGgCcO]\s*ㅇ?\s*[ㅇSs5]\s*25(?=\s*[가-힣])/g, '$1GS25').replace(/카카오\s*[7ㅜㅠTㅣ1]\s*택시/g, '카카오T택시')).join('\n');
  }
  /* 여러 사진의 결과를 합친다. 겹쳐 찍힌 건은 표시만 해 둔다. */
  function merge(pages) {
    const seen = [], out = [];
    let last = null;
    for (const p of pages) {
      const first = (p.find(r => r.date != null) || {}).date ?? null, used = new Set();
      for (const r of p) {
        const i = seen.findIndex((x, j) => !used.has(j) && x.a === r.a && (r.date == null || x.sure !== true || x.date === r.date) && key(x.name).slice(0, 3) === key(r.name).slice(0, 3));
        if (i >= 0) { used.add(i); r.overlap = true; if (r.date == null) r.date = seen[i].date; }
        r.sure = r.date != null; if (!r.sure) r.date = last ?? first;
        out.push(r);
      }
      p.forEach(r => { if (!r.overlap) seen.push(r); if (r.date != null) last = r.date; });
    }
    return out;
  }
  function scan(text, now, force) {
    const [Y] = parts(now), recs = [];
    let date = null, pend = [], waiting = [], firstAmt = false, dateFirst = force, orphan = null, dates = 0;
    const SKIP = /합계|총\s*\d|총액|누적|한도|결제\s*예정|잔액|이용금액|포인트|적립|할인|청구/;
    const NOISE = /본인|가족|신용|체크|일시불|할부|\d+\s*개월|국내|해외|승인|완료|전표매입|매입|정상|취소|이용|원화|[월화수목금토일]요일|\([월화수목금토일]\)/g;
    const validDate = (y, m, d) => {
      if (m < 1 || m > 12 || d < 1 || d > 31) return null;
      if (y != null) { if (y < 100) y += 2000; const n = ymd(y, m - 1, d); return n <= now && n > now - 1500 ? n : null; }
      let n = ymd(Y, m - 1, d); if (n > now) n = ymd(Y - 1, m - 1, d); return n;
    };
    for (let line of text.replace(/\u00a0/g, ' ').split(/\r?\n/)) {
      line = line.trim(); if (!line) continue;
      if (SKIP.test(line)) { pend = []; continue; }
      const cancel = /취소/.test(line), mm = line.match(/(\d{1,2})\s*개월/), months = mm && +mm[1] > 1 && +mm[1] <= 60 ? +mm[1] : 0;
      line = line.replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ').replace(/오전|오후/g, ' ');
      let d = null;
      const take = (re, f) => { if (d == null) { const m = line.match(re); if (m) { const v = f(m); if (v != null) { d = v; line = line.replace(m[0], ' '); } } } };
      take(/(?<!\d)(20\d{2}|\d{2})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})(?!\d)\s*[일.]?/, m => validDate(+m[1], +m[2], +m[3]));
      take(/(?<!\d)(\d{1,2})\s*월\s*(\d{1,2})\s*일/, m => validDate(null, +m[1], +m[2]));
      take(/(?<![\d,.])(\d{1,2})[.\/\-](\d{1,2})(?![\d,])\.?/, m => validDate(null, +m[1], +m[2]));
      const am = line.match(/(-?)\s*[₩\\]?\s*(\d{1,3}(?:,\d{3})+|\d+(?=\s*원))\s*원?/);
      let amt = null;
      if (am) { amt = +am[2].replace(/,/g, ''); line = line.replace(am[0], ' '); }
      if (d != null) {
        dates++;
        if (dateFirst == null) dateFirst = !firstAmt;
        if (!dateFirst) { waiting.forEach(r => r.date = d); waiting = []; }
        date = d;
      }
      const name = line.replace(NOISE, ' ').replace(/[|·•>〉]/g, ' ').replace(/\s+/g, ' ').trim();
      const useful = name.length > 1 && /[가-힣a-z]/i.test(name);
      if (amt != null && amt > 0) {
        const rec = { a: amt, name: useful ? name : (pend.pop() || ''), date: d != null ? d : (dateFirst ? date : null), cancel: cancel || am[1] === '-', months };
        firstAmt = true; pend = [];
        recs.push(rec);
        if (rec.date == null) waiting.push(rec);
        orphan = rec;
      } else {
        if (orphan && !useful) { if (cancel) orphan.cancel = true; if (months) orphan.months = months; }
        if (useful) pend.push(name);
      }
    }
    recs.forEach(r => { if (!r.name) r.name = '이름 없음'; });
    return { recs, dates, first: dateFirst };
  }

  root.Core = { ymd, parts, today, span, sum, mi, inMonth, cycleFor, cashFor, focus, portion, recorded, items, summary, charged, syncCycles, applySync, carve, CATS, guess, key, parse, tidy, merge };
})(typeof globalThis !== 'undefined' ? globalThis : this);
