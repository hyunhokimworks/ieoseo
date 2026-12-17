/* 말 한마디를 분류하고, 질문이면 기록에서 답을 찾는다. 화면·저장과 무관한 순수 함수만 둔다. */
(function (root) {
  const MIN = 60e3, DAY = 864e5;
  const jong = c => { const n = c.charCodeAt(0) - 0xac00; return n >= 0 && n < 11172 ? n % 28 : -1; };
  const isSS = c => jong(c) === 20 && c !== '있' && c !== '겠';
  const isPast = t => [...t].some(isSS);
  const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return +d; };
  const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return +d; };

  /* ---------- 시각 읽기 ---------- */
  const NUM = { 한: 1, 하나: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };
  const N = '(\\d{1,3}|열두|열한|열|한|두|세|네|다섯|여섯|일곱|여덟|아홉)';
  const num = s => NUM[s] || +s;
  const WD = '일월화수목금토';

  // 반환: { at, allDay, dated } 또는 null. dated = 날짜나 "~뒤"를 분명히 말함
  function parseTime(text, now) {
    let m;
    const later = '\\s*(뒤|후|있다가|이따가?)';
    if ((m = text.match(new RegExp(N + '\\s*시간\\s*(반|(\\d{1,2})\\s*분)?' + later))))
      return { at: now + num(m[1]) * 60 * MIN + (m[2] === '반' ? 30 : +(m[3] || 0)) * MIN, dated: true };
    if ((m = text.match(new RegExp('(\\d{1,3})\\s*분' + later)))) return { at: now + m[1] * MIN, dated: true };

    let day = null;
    const today = startOfDay(now);
    if ((m = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) {
      const d = new Date(now); d.setHours(0, 0, 0, 0); d.setMonth(m[1] - 1, +m[2]);
      if (+d < today) d.setFullYear(d.getFullYear() + 1);
      day = +d;
    } else if ((m = text.match(/(\d{1,2})\s*일\s*(뒤|후)/))) day = addDays(today, +m[1]);
    else if (/글피/.test(text)) day = addDays(today, 3);
    else if (/모레/.test(text)) day = addDays(today, 2);
    else if (/내일/.test(text)) day = addDays(today, 1);
    else if ((m = text.match(/(다음\s*주|이번\s*주)?\s*([일월화수목금토])요일/))) {
      const wd = WD.indexOf(m[2]), cur = new Date(now).getDay();
      if (m[1] && m[1][0] === '다') day = addDays(today, 7 - ((cur + 6) % 7) + ((wd + 6) % 7));
      else day = addDays(today, (wd - cur + 7) % 7);
    } else if (/오늘/.test(text)) day = today;

    let h = null, mi = 0, ap = '';
    const AP = '(오전|오후|아침|점심|낮|저녁|밤|새벽)?\\s*(?:에\\s*)?';
    if ((m = text.match(new RegExp(AP + N + '\\s*시(?!간)\\s*(반|(\\d{1,2})\\s*분)?')))) {
      ap = m[1] || ''; h = num(m[2]); mi = m[3] === '반' ? 30 : +(m[4] || 0);
    } else if ((m = text.match(new RegExp(AP + '(\\d{1,2}):(\\d{2})')))) { ap = m[1] || ''; h = +m[2]; mi = +m[3]; }
    if (h !== null && (h > 24 || mi > 59)) h = null;

    if (h === null) return day === null ? null : { at: day + 9 * 60 * MIN, allDay: true, dated: day !== today };
    let bump = 0, vague = false;
    if (/오전|아침|새벽/.test(ap)) { if (h === 12) h = 0; }
    else if (ap === '밤') { if (h === 12) { h = 0; bump = 1; } else if (h >= 5 && h < 12) h += 12; else if (h < 5) bump = 1; }
    else if (ap) { if (h < 12 && !(/점심|낮/.test(ap) && h >= 10)) h += 12; }
    else if (h < 12) { vague = true; if (h < 8) h += 12; }
    const make = (base, hh) => { const d = new Date(base); d.setHours(hh, mi, 0, 0); return +d; };
    let at = make(addDays(day ?? today, bump), h);
    if (at <= now && (day === null || day === today)) {
      if (vague && h < 12 && make(today, h + 12) > now) at = make(today, h + 12);
      else if (day === null) at = make(addDays(today, 1 + bump), h);
    }
    return { at, dated: day !== null };
  }

  // "내일 3시에 병원" → "병원". 내일이 되어 다시 읽어도 헷갈리지 않게 상대적인 말을 뺀다
  function stripTime(text) {
    const J = '(?:까지는|까지|에는|에|은|는)?(?=\\s|$|,)';
    const res = [N + '\\s*시간\\s*(?:반|\\d{1,2}\\s*분)?\\s*(?:뒤|후|있다가|이따가?)' + J, '\\d{1,3}\\s*분\\s*(?:뒤|후|있다가|이따가?)' + J, '\\d{1,2}\\s*월\\s*\\d{1,2}\\s*일' + J, '\\d{1,2}\\s*일\\s*(?:뒤|후)' + J,
      '(?:(?:다음|이번)\\s*주\\s*)?[일월화수목금토]요일' + J, '(?:오늘|내일|모레|글피)' + J, '(?:(?:오전|오후|아침|점심|낮|저녁|밤|새벽)\\s*(?:에\\s*)?)?(?:' + N + '\\s*시(?!간)\\s*(?:반|\\d{1,2}\\s*분)?|\\d{1,2}:\\d{2})' + J];
    let s = text;
    for (const r of res) s = s.replace(new RegExp('(^|\\s)' + r, 'g'), ' ');
    s = s.replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
    return s.length > 1 ? s : text;
  }

  /* ---------- 분류 ---------- */
  const OFF = /껐|끄|꺼|잠갔|잠그|잠궜/;
  const isHazard = t => !OFF.test(t) &&
    ((/가스|불|인덕션|레인지|냄비|주전자|프라이팬|오븐|다리미|전기장판|욕조|수도|물/.test(t) && /켰|켜|올렸|올려|틀었|틀어|받는|받고/.test(t) && !/이불|불고기/.test(t)) || /끓이|굽는|굽고|튀기|삶는|삶고/.test(t));
  const ASK = /어디|언제|누구|누가|뭐|무엇|무슨|몇\s*시|며칠|왜/;

  function isQuestion(raw) {
    const t = raw.trim();
    if (/[?？]$/.test(t)) return true;
    if (ASK.test(t)) return true;
    if (isPast(t) && /(나|지|니|까|냐|나요|까요|지요|죠|던가|는가|가)$/.test(t)) return true;
    return /(있나|있니|있을까|인가|인가요|알려\s*줘|찾아\s*줘)$/.test(t);
  }

  function classify(raw, now) {
    const text = raw.trim(), past = isPast(text), time = parseTime(text, now);
    const hazard = isHazard(text);
    const out = (kind, extra) => Object.assign({ kind, text }, extra);
    const future = time && time.at > now;
    if (time && time.dated && future && !/어제|그제/.test(text)) return out('plan', { at: time.at, allDay: !!time.allDay });
    if (hazard && !/야\s*(해|돼|되|지|함)/.test(text)) return out('now', { hazard: true });
    if (/(에|에다|에다가|위|안|속|밑|옆|앞|뒤|층|번)\s*(.*)(뒀|두었|놨|놓았|놓고|넣었|넣어|맡겼|주차|세웠|세워|걸었|걸어|숨겼|꽂았)/.test(text) || /주차(했|해)/.test(text)) return out('place');
    if (/(는\s*중|중이야|중이에요|중입니다|중임|\s중|고\s*있어|고\s*있음|고\s*있다|고\s*있어요)\.?$/.test(text) || /(하러|가지러|사러|찾으러|보러|버리러)/.test(text) && !past || /(할게|갈게|시작한다|시작할게|시작)\.?$/.test(text) && !time) return out('now', { hazard });
    if (past) return out('did');
    if (time && future) return out('plan', { at: time.at, allDay: !!time.allDay });
    if (/야\s*(해|돼|되|지|함|한다|합니다|겠)|까지|약속|잊지|할\s*것|[가-힣]기\.?$/.test(text)) return out('plan', {});
    if (/(에|위에|안에)\s*(있어|있음|있다|있어요)\.?$/.test(text)) return out('place');
    return out('note');
  }

  /* ---------- 질문에 답하기 ---------- */
  const PART = '(?:을|를|은|는|이|가|도|만|에|의|로|으로|랑|이랑|하고|에서|에다|에다가|한테|부터|까지|이야|야)?';
  const STOP = new Set(['나', '내', '내가', '나는', '제가', '저', '혹시', '그거', '그', '좀', '오늘', '어제', '내일', '지금', '아까', '방금', '언제', '어디', '누구', '누가', '뭐', '무엇', '무슨', '몇', '몇시', '시', '왜', '마지막', '마지막으로', '알려줘', '찾아줘', '줘', '것', '거', '분', '사람', '이름', '있어', '있지', '있나', '있더라', '있었지', '아침', '점심', '저녁']);
  const SYN = { 드셔: '먹', 드시: '먹', 복용해: '먹', 마셔: '마셔', 놔: '두', 뒀: '두', 둬: '두', 두: '두', 놓: '두', 넣: '두', 잠궈: '잠가' };
  const noSS = c => String.fromCharCode(c.charCodeAt(0) - 20);

  function verbStem(w) { // 먹었나→먹, 갔어→가, 잠갔나→잠가
    const cs = [...w], i = cs.findIndex(isSS);
    if (i < 0) return null;
    let s = cs.slice(0, i).join('');
    if (!(i > 0 && /[었았였]/.test(cs[i]))) s += noSS(cs[i]);
    return SYN[s] || s;
  }
  function tokens(q) {
    const nouns = [], verbs = [];
    for (let w of q.replace(/[?？.,!~"']/g, ' ').split(/\s+/)) {
      if (!w || STOP.has(w)) continue;
      const v = verbStem(w);
      if (v) { verbs.push(v); continue; }
      if (/^(어디|언제|누구|뭐|무엇|며칠|몇)/.test(w) || /(있어|있지|있나|있더라|인가|이지|이야|이었지)$/.test(w) && w.length < 5) continue;
      if (w.length > 1) w = w.replace(/(에다가|에서|한테|이랑|으로|을|를|은|는|이|가|도|랑|의|에|야)$/, '') || w;
      if (w && !STOP.has(w)) nouns.push(w);
    }
    return { nouns, verbs };
  }
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function hasNoun(text, n) {
    if (/^(차|자동차|주차)$/.test(n) && /주차/.test(text)) return true;
    if (n.length > 1) return text.replace(/\s/g, '').includes(n);
    return text.split(/[\s,.]+/).some(w => new RegExp('^\\S*' + n + PART + '$').test(w) && !(n === '약' && /(예약|계약|청약|절약|치약)/.test(w)));
  }
  const verbsOf = text => text.split(/\s+/).map(verbStem).filter(Boolean);

  // state: { recs, people, checks }, checks의 완료 기록은 recs에 kind 'did', check id로 들어간다
  function answer(q, state, now) {
    const recs = state.recs.filter(r => !r.del).sort((a, b) => b.t - a.t);
    const today = startOfDay(now);
    const list = (title, items, note) => ({ type: 'list', title, items, note });
    if (/며칠|무슨\s*요일|몇\s*시(야|지|예요|에요|인가)?\s*[?？]?$/.test(q) && !isPast(q) && tokens(q).nouns.filter(n => !/요일|며칠/.test(n)).length === 0) return { type: 'date' };
    if (/여기.*어디|어디.*(지금|여기)|지금.*어디(야|지|예요|에요)?\s*[?？]?$/.test(q)) return { type: 'where' };
    if (/(지금|하던|하고\s*있었|하려고|하려던|왜\s*왔|뭐\s*하러)/.test(q) && /뭐|무엇|무슨|왜|일/.test(q)) {
      const n = recs.filter(r => r.kind === 'now' && !r.done);
      if (n.length) return list('하시던 일이에요', n.slice(0, 4));
      return list(recs.length ? '하던 일 기록은 없어요. 최근 기록이에요' : '아직 기록이 없어요', recs.slice(0, 3));
    }
    const who = (state.people || []).filter(p => q.includes(p.name) || (p.rel && p.rel.split(/[\s,]+/).some(w => w.length > 0 && hasNoun(q, w))));
    if (/누구|누군|이름|전화/.test(q) && who.length) return { type: 'people', title: who.length > 1 ? '이분들이에요' : '이분이에요', people: who };

    const tk = tokens(q);
    const dayOff = /그제/.test(q) ? -2 : /어제/.test(q) ? -1 : /모레/.test(q) ? 2 : /내일/.test(q) ? 1 : /오늘/.test(q) ? 0 : null;
    if (dayOff !== null && /뭐|무엇|무슨|일정|약속/.test(q) && tk.nouns.filter(n => !/일정|약속|일/.test(n)).length === 0) {
      const a = addDays(today, dayOff), b = addDays(today, dayOff + 1), nm = { '-2': '그저께', '-1': '어제', 0: '오늘', 1: '내일', 2: '모레' }[dayOff];
      const plan = dayOff > 0 || (/일정|약속|해야|있/.test(q) && !isPast(q));
      const hit = plan ? recs.filter(r => r.kind === 'plan' && !r.done && r.at >= a && r.at < b).sort((x, y) => x.at - y.at)
        : recs.filter(r => r.t >= a && r.t < b);
      return list(hit.length ? `${nm} ${plan ? '일정' : '기록'}이에요` : `${nm} ${plan ? '일정' : '기록'}이 없어요`, hit.slice(0, 30));
    }

    const med = tk.nouns.some(n => /약$|영양제|인슐린|주사/.test(n)) && !tk.nouns.some(n => /예약|약속/.test(n));
    const medNote = '기록이 없다고 안 드신 것은 아니에요. 다시 드시기 전에 약통을 먼저 확인하세요.';
    if (!tk.nouns.length && !tk.verbs.length) return list(recs.length ? '최근 기록이에요' : '아직 기록이 없어요', recs.slice(0, 5));
    const placeQ = /어디|어딨/.test(q);
    const noun = recs.map(r => ({ r, s: tk.nouns.filter(n => hasNoun(r.text, n)).length })).filter(x => tk.nouns.length ? x.s > 0 : true);
    const best = Math.max(0, ...noun.map(x => x.s));
    let hit = noun.filter(x => x.s === best).map(x => x.r);
    const askVerb = tk.verbs.filter(v => v !== '하' && v !== '해' && v !== '이');
    if (placeQ) {
      let p = hit.filter(r => r.kind === 'place');
      // "차 어디 있지"에 "차 열쇠 가방에"가 먼저 나오지 않게, 차만 물으면 주차 기록을 우선한다
      const car = p.filter(r => /주차|세웠|세워/.test(r.text));
      if (car.length && tk.nouns.every(n => /^(차|자동차|주차)$/.test(n))) p = car;
      if (p.length) return list('여기에 두셨어요', p.slice(0, 3), p.length > 1 ? '맨 위가 가장 최근 기록이에요.' : '');
      return hit.length ? list('둔 곳 기록은 없어요. 관련 기록이에요', hit.slice(0, 5)) : list('둔 곳 기록이 없어요', []);
    }
    if (askVerb.length) {
      const v = hit.filter(r => r.kind !== 'plan' && askVerb.some(x => verbsOf(r.text).includes(x)));
      const t = v.filter(r => r.t >= today);
      if (t.length) return list('오늘 기록이 있어요', t.slice(0, 5), med ? '아침·저녁 약이 따로라면 시각을 확인하세요.' : '');
      if (v.length) return list('오늘 기록은 없어요. 마지막 기록이에요', v.slice(0, 2), med ? medNote : '');
      if (!tk.nouns.length) hit = [];
      return list(hit.length ? '딱 맞는 기록은 없어요. 비슷한 기록이에요' : '기록이 없어요', hit.slice(0, 4), med ? medNote : '기록이 없다고 안 하신 것은 아니에요. 직접 확인해 보세요.');
    }
    if (who.length && !hit.length) return { type: 'people', title: '이분이에요', people: who };
    return list(hit.length ? '찾은 기록이에요' : '기록이 없어요', hit.slice(0, 6), med && !hit.some(r => r.t >= today) ? medNote : '');
  }

  root.Brain = { parseTime, stripTime, classify, isQuestion, isHazard, isPast, answer, startOfDay, addDays, hasNoun };
})(typeof window !== 'undefined' ? window : globalThis);
