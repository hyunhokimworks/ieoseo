'use strict';
const $ = s => document.querySelector(s), B = window.Brain, MIN = 6e4, DAY = 864e5;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const KIND = { now: '하는 중', place: '둔 곳', plan: '할 일', did: '한 일', note: '메모' };
const SVG = {
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  key: '<svg viewBox="0 0 24 24"><path d="M4 20h16M5 15.5 15.5 5l3 3L8 18.5l-4 .5z"/></svg>'
};

/* ---------- 저장: 전부 이 기기의 IndexedDB ---------- */
let S = { v: 1, recs: [], people: [], checks: [], places: [], me: {}, easy: false, setup: false };
let db;
const openDB = () => new Promise((ok, no) => {
  const r = indexedDB.open('ieoseo', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const get = k => new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
// entries: {키: 값}. 트랜잭션이 끝나야 성공으로 본다. 저장 안 된 것을 "기억했다"고 하지 않기 위해서다.
const put = entries => new Promise((ok, no) => {
  const tx = db.transaction('kv', 'readwrite'), st = tx.objectStore('kv');
  for (const k in entries) entries[k] === null ? st.delete(k) : st.put(entries[k], k);
  tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error);
});
async function save(extra) {
  try { await put({ ...(extra || {}), state: S }); return true; }
  catch (e) { console.error(e); alert('저장하지 못했어요. 방금 내용은 종이에 적어 두세요.\n(' + (e && e.name) + ')'); return false; }
}

/* ---------- 시간 표시 ---------- */
const part = h => h < 5 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : h < 21 ? '저녁' : '밤';
const clock = t => { const d = new Date(t), h = d.getHours(); return `${part(h)} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dayName = t => ['일', '월', '화', '수', '목', '금', '토'][new Date(t).getDay()] + '요일';
const md = t => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
function dayLabel(t) {
  const n = Math.round((B.startOfDay(t) - B.startOfDay(Date.now())) / DAY);
  return ({ '-2': '그저께', '-1': '어제', 0: '오늘', 1: '내일', 2: '모레' })[n] || `${md(t)} ${dayName(t)}`;
}
const full = t => `${dayLabel(t)} ${clock(t)}`;
const planWhen = r => !r.at ? '시간 안 정함' : r.allDay ? dayLabel(r.at) : full(r.at);
function ago(t) {
  const m = Math.floor((Date.now() - t) / MIN);
  return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : Math.floor(m / 1440) + '일 전';
}
const spent = t => { const m = Math.floor((Date.now() - t) / MIN); return m < 1 ? '방금 시작했어요' : m < 60 ? m + '분째' : `${Math.floor(m / 60)}시간 ${m % 60}분째`; };
const localInput = t => { const d = new Date(t - new Date(t).getTimezoneOffset() * MIN); return d.toISOString().slice(0, 16); };

/* ---------- 기록 ---------- */
const live = () => S.recs.filter(r => !r.del);
const doing = () => live().filter(r => r.kind === 'now' && !r.done).sort((a, b) => b.focus - a.focus);
const plans = () => live().filter(r => r.kind === 'plan' && !r.done).sort((a, b) => (a.at || 9e15) - (b.at || 9e15));
// 챙길 것의 하루는 새벽 4시에 바뀐다. 자정 넘어 먹은 저녁 약이 다음 날 몫으로 잡히지 않게 하려는 것
const checkDay = () => B.startOfDay(Date.now() - 4 * 36e5) + 4 * 36e5;
const checkRec = c => live().find(r => r.check === c.id && r.t >= checkDay());
let here = null; // {name} 저장된 장소 근처면 이름, 아니면 {name:''}

async function remember(text, opt = {}) {
  const now = Date.now(), c = B.classify(text || '', now);
  const r = { id: uid(), t: now, text: (text || '').trim(), kind: opt.kind || c.kind };
  if (r.kind === 'plan') { r.at = c.at; r.allDay = c.allDay; if (r.at) { r.raw = r.text; r.text = B.stripTime(r.text); } }
  if (r.kind === 'now') { r.focus = now; r.hazard = B.isHazard(r.text); }
  if (here && here.name) r.where = here.name;
  const extra = {};
  if (opt.img) { r.img = 1; extra['img:' + r.id] = opt.img; }
  if (opt.aud) { r.aud = 1; extra['aud:' + r.id] = opt.aud; }
  if (opt.check) r.check = opt.check;
  S.recs.push(r);
  if (!await save(extra)) { S.recs.pop(); return null; }
  return r;
}

/* ---------- 화면 ---------- */
let tab = 'now', query = '', filter = '';
function render() {
  document.body.classList.toggle('easy', S.easy);
  $('#main').innerHTML = { now: vNow, mem: vMem, people: vPeople, me: vMe }[tab]();
  const tabs = S.easy ? [['now', '지금'], ['me', '도움']] : [['now', '지금'], ['mem', '기억'], ['people', '사람'], ['me', '도움']];
  $('#dock').innerHTML = `<div class="in"><div class="talk"><button class="ic" data-a="photo" aria-label="사진으로 기억">${SVG.cam}</button><button class="mic" data-a="talk">${SVG.mic}말하기</button><button class="ic" data-a="write" aria-label="글로 적기">${SVG.key}</button></div><nav>${tabs.map(([k, n]) => `<button data-a="tab" data-id="${k}" class="${tab === k ? 'on' : ''}" ${tab === k ? 'aria-current="page"' : ''}>${n}</button>`).join('')}</nav></div>`;
  if (tab === 'mem') drawList();
  fillMedia($('#main'));
}
async function fillMedia(el) {
  for (const n of el.querySelectorAll('[data-src]')) { const v = await get(n.dataset.src); if (v) n.src = v; n.removeAttribute('data-src'); }
}
function vNow() {
  const now = Date.now(), [cur, ...rest] = doing(), end = B.addDays(B.startOfDay(now), 2);
  const all = plans(), soon = all.filter(r => r.at && r.at < end), loose = all.filter(r => !soon.includes(r));
  const last = live().filter(r => r.kind !== 'plan').sort((a, b) => b.t - a.t)[0];
  const place = S.places.length ? `<p class="place">${here ? here.name ? esc(here.name) + '에 있어요' : '저장한 장소가 아니에요' : '장소 확인 중'}</p>` : '';
  let h = `<h1>${dayName(now)}</h1><p class="when">${md(now)} ${clock(now)}</p>${place}`;
  h += `<section><div class="head"><h2>지금 하는 일</h2><button data-a="read">읽어 주기</button></div>`;
  if (cur) h += `<button class="doing" data-a="open" data-id="${cur.id}">${esc(cur.text)}</button><p class="sub">${spent(cur.t)}, ${clock(cur.t)}에 시작</p>${cur.hazard ? '<p class="warn">불이나 물을 켜 두셨어요. 확인하세요.</p>' : ''}<div class="btns"><button class="btn on" data-a="finish" data-id="${cur.id}">다 했어요</button><button class="btn" data-a="switch">딴 일 생김</button></div>`;
  else h += `<p class="doing">없어요</p>${last ? `<p class="sub">마지막 기록 ${ago(last.t)}: ${esc(last.text || '사진')}</p>` : '<p class="sub">아래 말하기를 누르고 하려는 일을 말해 보세요.</p>'}<div class="btns"><button class="btn" data-a="switch">지금 할 일 적기</button></div>`;
  h += '</section>';
  if (rest.length) h += `<section><h2>멈춰 둔 일</h2>${rest.map(r => `<div class="row"><div class="t"><b>${esc(r.text)}</b><span class="sub ${r.hazard ? 'warn' : ''}">${r.hazard ? '불이나 물 확인, ' : ''}${ago(r.t)} 시작</span></div><button class="btn" style="flex:none" data-a="resume" data-id="${r.id}">이어서</button></div>`).join('')}</section>`;
  if (soon.length || loose.length) h += `<section><h2>다음 할 일</h2>${[...soon, ...loose].slice(0, S.easy ? 3 : 6).map(planRow).join('')}</section>`;
  h += `<section><div class="head"><h2>매일 챙길 것</h2><button data-a="checks">${S.checks.length ? '고치기' : '추가'}</button></div>`;
  h += S.checks.length ? S.checks.map(c => { const r = checkRec(c); return `<button class="row ${r ? 'done' : ''}" data-a="check" data-id="${c.id}" aria-pressed="${!!r}"><div class="t"><b>${esc(c.name)}</b><span class="sub">${r ? clock(r.t) + '에 했어요' : '아직 표시 안 함'}</span></div><span class="ck ${r ? 'on' : ''}">${r ? '✓' : ''}</span></button>`; }).join('') : '<p class="sub" style="margin-top:8px">약, 문단속, 가스처럼 했는지 헷갈리는 것을 넣어 두세요.</p>';
  return h + '</section>';
}
const planRow = r => { const late = r.at && !r.allDay && r.at < Date.now(); return `<div class="row"><button class="t" data-a="open" data-id="${r.id}"><b>${esc(r.text || '사진')}</b><span class="sub ${late ? 'warn' : ''}">${planWhen(r)}${late ? ' (지났어요)' : ''}</span></button><button class="hit" data-a="finish" data-id="${r.id}" aria-label="다 했어요"><span class="ck"></span></button></div>`; };
const recRow = r => `<button class="row" data-a="open" data-id="${r.id}"><span class="tm">${clock(r.t)}</span><div class="t"><b>${esc(r.text || (r.aud ? '목소리 메모' : '사진'))}</b><span class="sub">${KIND[r.kind]}${r.kind === 'plan' ? ', ' + planWhen(r) : ''}${r.done ? ', 끝냄' : ''}${r.where ? ', ' + esc(r.where) : ''}</span></div>${r.img ? `<img class="sq" data-src="img:${r.id}" alt="">` : ''}</button>`;

function vMem() {
  return `<h1>기억</h1><input id="q" type="search" placeholder="찾을 말" aria-label="기록 찾기" value="${esc(query)}" style="margin-top:16px"><div class="kinds">${[['', '전체'], ...Object.entries(KIND)].map(([k, n]) => `<button data-a="filter" data-id="${k}" class="${filter === k ? 'on' : ''}">${n}</button>`).join('')}</div><div id="list"></div>`;
}
function drawList() {
  const q = query.replace(/\s/g, ''), list = live().filter(r => (!filter || r.kind === filter) && (!q || (r.text + (r.where || '')).replace(/\s/g, '').includes(q))).sort((a, b) => b.t - a.t).slice(0, 300);
  let day = '', h = '';
  for (const r of list) { const d = dayLabel(r.t); if (d !== day) { h += `<h2 class="day" style="color:#fff">${day = d}</h2>`; } h += recRow(r); }
  if (list.length) h += `<button class="btn full" style="margin-top:28px" data-a="shareday">오늘 기록 가족에게 보내기</button>`;
  $('#list').innerHTML = h || `<p class="dim" style="margin-top:28px">${live().length ? '맞는 기록이 없어요.' : '아직 기록이 없어요. 말하기를 눌러 첫 기록을 남겨 보세요.'}</p>`;
  fillMedia($('#list'));
}
function personRow(p) {
  return `<button class="row" data-a="person" data-id="${p.id}">${p.img ? `<img data-src="img:${p.id}" alt="">` : `<span class="ph">${esc([...p.name][0])}</span>`}<div class="t"><b>${esc(p.name)}</b><span class="sub">${esc([p.rel, p.note].filter(Boolean).join(', '))}</span></div></button>`;
}
const vPeople = () => `<h1>사람</h1><p class="dim" style="margin-top:10px">얼굴과 이름, 나와 어떤 사이인지 적어 두세요.</p><section>${S.people.map(personRow).join('')}<button class="btn full" data-a="person">사람 추가</button></section>`;
const tel = p => 'tel:' + String(p || '').replace(/[^\d+]/g, '');
function vMe() {
  const m = S.me;
  return `<h1>도움</h1><section>${m.phone ? `<h2>길을 잃었거나 헷갈릴 때</h2><a class="btn on full" style="text-decoration:none;display:grid;place-items:center" href="${tel(m.phone)}">${esc(m.guard || '보호자')}에게 전화</a><button class="btn full" data-a="card">주변 사람에게 보여주기</button>` : '<h2>길을 잃었거나 헷갈릴 때</h2><p style="margin-top:8px">보호자 전화번호를 넣으면 여기서 바로 전화할 수 있어요.</p>'}<button class="btn full ${m.phone ? 'quiet' : 'on'}" data-a="me">${m.phone ? '내 정보 고치기' : '내 정보 넣기'}</button></section>
  <section><h2>자주 가는 장소</h2>${S.places.map(p => `<div class="row"><div class="t"><b>${esc(p.name)}</b></div><a class="btn" style="flex:none;text-decoration:none;color:#fff;display:grid;place-items:center" target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=${p.lat},${p.lng}&dirflg=w">길 찾기</a><button class="sub hit" data-a="delplace" data-id="${p.id}">삭제</button></div>`).join('')}<button class="btn full" data-a="addplace">지금 있는 곳 저장</button></section>
  <section><h2>설정</h2><button class="row" data-a="easy" aria-pressed="${S.easy}"><div class="t"><b>쉬운 화면</b><span class="sub">글자를 키우고 메뉴를 줄여요</span></div><span class="ck ${S.easy ? 'on' : ''}">${S.easy ? '✓' : ''}</span></button><button class="row" data-a="backup"><div class="t"><b>백업 파일 만들기</b><span class="sub">폰을 바꾸거나 잃어버릴 때를 위해</span></div></button><button class="row" data-a="restore"><div class="t"><b>백업 불러오기</b></div></button></section>
  <p class="sub" style="margin-top:22px">기록은 이 폰에만 저장돼요. 말하기를 쓰면 목소리를 글로 바꾸는 동안 폰 제조사의 음성 인식 서버를 거칠 수 있어요. 이 앱은 의료기기가 아니며, 약과 안전은 꼭 한 번 더 확인하세요.</p>`;
}

/* ---------- 시트 ---------- */
let onClose = null;
function sheet(html, close) { onClose = close || null; clearTimeout(tt); $('#toast').innerHTML = ''; const s = $('#sheet'); s.innerHTML = `<div>${html}</div>`; s.hidden = false; s.scrollTop = 0; document.body.style.overflow = 'hidden'; fillMedia(s); }
function closeSheet() { const f = onClose; onClose = null; $('#sheet').hidden = true; $('#sheet').innerHTML = ''; document.body.style.overflow = ''; if (f) f(); render(); }
let tt, undo;
function toast(msg, fn) { undo = fn; $('#toast').innerHTML = `<div><span>${esc(msg)}</span>${fn ? '<button data-a="undo">되돌리기</button>' : ''}</div>`; clearTimeout(tt); tt = setTimeout(() => { $('#toast').innerHTML = ''; undo = null; }, fn ? 8000 : 4000); }
function speak(t) { if (!window.speechSynthesis) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'ko-KR'; u.rate = .95; speechSynthesis.speak(u); }

/* ---------- 말하기 ---------- */
let rec = null, forced = null;
function talk(kind) {
  forced = kind || null;
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) return write('', '이 폰에서는 키보드의 마이크를 눌러 말하시면 돼요.');
  let text = '', over = false;
  const r = rec = new R(); r.lang = 'ko-KR'; r.interimResults = true; r.continuous = false;
  sheet(`<h2><span class="pulse"></span>듣고 있어요</h2><p class="big live dim" id="live">${kind === 'now' ? '지금 하려는 일을 말하세요' : '기억할 것을 말하거나, 궁금한 것을 물어보세요'}</p><p class="sub">${kind === 'now' ? '예: 창고에 망치 가지러 가는 중' : '예: 열쇠 서랍에 뒀어<br>예: 내일 3시에 병원<br>예: 약 먹었나?'}</p><div class="grow"></div><button class="btn on full" data-a="stoptalk">다 말했어요</button><button class="btn full" data-a="write">글로 적기</button><button class="btn quiet full" data-a="close">취소</button>`, () => { over = true; r.abort(); });
  const finish = err => {
    if (over) return; over = true; rec = null; onClose = null;
    if (text.trim()) return take(text);
    write('', err === 'not-allowed' || err === 'service-not-allowed' ? '마이크를 쓸 수 없어요. 글로 적거나 키보드의 마이크를 눌러 말하세요.' : '잘 듣지 못했어요. 글로 적거나 다시 말해 주세요.');
  };
  r.onresult = e => { text = [...e.results].map(x => x[0].transcript).join(' '); const l = $('#live'); if (l) { l.textContent = text; l.classList.remove('dim'); } };
  r.onerror = e => finish(e.error); r.onend = () => finish();
  try { r.start(); } catch (e) { finish('start'); }
}
function write(v = '', msg = '') {
  sheet(`<h2>${forced === 'now' ? '지금 하려는 일' : '기억할 것이나 궁금한 것'}</h2>${msg ? `<p style="margin-top:8px">${esc(msg)}</p>` : ''}<textarea id="txt" aria-label="내용" placeholder="${forced === 'now' ? '예: 세탁기 돌리는 중' : '예: 열쇠 서랍에 뒀어'}">${esc(v)}</textarea><button class="btn on full" data-a="keep">확인</button><button class="btn full" data-a="voice">목소리 그대로 녹음</button><button class="btn quiet full" data-a="close">취소</button>`);
  $('#txt').focus();
}
async function take(text) {
  text = text.trim(); if (!text) return;
  if (!forced && B.isQuestion(text)) return showAnswer(text);
  const kind = forced; forced = null;
  const r = await remember(text, { kind }); if (r) saved(r);
}
function saved(r) {
  const prev = r.kind === 'now' ? doing()[1] : null;
  if (navigator.vibrate) navigator.vibrate(40);
  sheet(`<h2>기억했어요</h2><p class="big">${esc(r.text || (r.aud ? '목소리 메모' : '사진'))}</p>${r.kind === 'plan' ? `<p class="when">${planWhen(r)}</p>` : ''}${r.hazard && r.kind === 'now' ? '<p class="warn">끝날 때까지 지금 화면에 띄워 둘게요. 자리를 비울 때는 먼저 꺼 주세요.</p>' : ''}${prev ? `<p class="dim">‘${esc(prev.text)}’은 멈춰 둔 일로 남겨 뒀어요.</p>` : ''}${r.img ? `<img class="shot" data-src="img:${r.id}" alt="남긴 사진">` : ''}<label>분류가 다르면 눌러서 바꾸세요</label>${kindBtns(r)}<div class="grow"></div>${r.kind === 'plan' && r.at ? `<button class="btn full" data-a="ics" data-id="${r.id}">폰 캘린더 알림에 넣기</button>` : ''}${r.kind === 'plan' ? `<button class="btn full" data-a="open" data-id="${r.id}">시간 고치기</button>` : ''}<button class="btn on full" data-a="close">확인</button><button class="btn quiet full" data-a="del" data-id="${r.id}">지우기</button>`);
}
const kindBtns = r => `<div class="kinds">${Object.entries(KIND).map(([k, n]) => `<button data-a="kind" data-id="${r.id}" data-k="${k}" class="${r.kind === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
async function showAnswer(q) {
  const a = B.answer(q, S, Date.now()); let title = a.title, body = '', say = '';
  if (a.type === 'date') { title = `${md(Date.now())} ${dayName(Date.now())}`; body = `<p class="when">${clock(Date.now())}</p>`; say = title + ' ' + clock(Date.now()); }
  else if (a.type === 'where') { await locate(); title = here && here.name ? here.name + '이에요' : here ? '저장한 장소가 아니에요' : '위치를 알 수 없어요'; body = '<p class="dim">도움 화면에서 길 찾기나 전화를 할 수 있어요.</p>'; say = title; }
  else if (a.type === 'people') { body = a.people.map(personRow).join(''); say = a.people.map(p => `${p.name}. ${p.rel || ''}`).join(' '); }
  else { body = a.items.map(r => `<button class="row" data-a="open" data-id="${r.id}"><div class="t"><b>${esc(r.text || '사진')}</b><span class="sub">${r.kind === 'plan' ? '할 일, ' + planWhen(r) + (r.done ? ', 끝냄' : '') : `${full(r.t)}에 기록 (${ago(r.t)})`}</span></div>${r.img ? `<img class="sq" data-src="img:${r.id}" alt="">` : ''}</button>`).join(''); say = title + '. ' + a.items.slice(0, 3).map(r => `${r.kind === 'plan' ? planWhen(r) : full(r.t)}. ${r.text}`).join('. ') + '. ' + (a.note || ''); }
  sheet(`<h2>${esc(q)}</h2><p class="big">${esc(title)}</p>${a.note ? `<p class="${/약통|직접/.test(a.note) ? 'warn' : 'dim'}" style="margin-bottom:10px">${esc(a.note)}</p>` : ''}${body}<div class="grow"></div><button class="btn full" data-a="forcekeep" data-id="${esc(q)}">질문이 아니라 기억할 말이에요</button><button class="btn on full" data-a="close">확인</button>`, () => window.speechSynthesis && speechSynthesis.cancel());
  speak(say);
}

/* 목소리 녹음: 글로 바꾸지 못할 때 원본 그대로 남긴다 */
async function voice() {
  let st; try { st = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return toast('마이크를 쓸 수 없어요. 폰 설정에서 허용해 주세요.'); }
  const kind = forced; forced = null;
  const mr = new MediaRecorder(st), ch = []; let keep = false;
  const off = () => { if (mr.state !== 'inactive') mr.stop(); st.getTracks().forEach(t => t.stop()); };
  mr.ondataavailable = e => e.data.size && ch.push(e.data);
  mr.onstop = async () => { st.getTracks().forEach(t => t.stop()); if (!keep) return; const aud = await toURL(new Blob(ch, { type: mr.mimeType })); const r = await remember('목소리 메모', { aud, kind: kind || 'note' }); if (r) saved(r); };
  sheet(`<h2><span class="pulse"></span>녹음하고 있어요</h2><p class="big live">편하게 말하세요</p><div class="grow"></div><button class="btn on full" id="stopv">저장</button><button class="btn quiet full" data-a="close">취소</button>`, off);
  $('#stopv').onclick = () => { keep = true; onClose = null; mr.stop(); };
  mr.start();
}
const toURL = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); });
async function shrink(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = url; });
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = im.naturalWidth * k; c.height = im.naturalHeight * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .8);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- 상세·편집 ---------- */
function detail(id) {
  const r = S.recs.find(x => x.id === id); if (!r) return;
  sheet(`<h2>${full(r.t)}에 기록${r.where ? ', ' + esc(r.where) : ''}</h2><textarea id="etext" aria-label="내용">${esc(r.text)}</textarea>${r.img ? `<img class="shot" data-src="img:${r.id}" alt="남긴 사진">` : ''}${r.aud ? `<audio controls data-src="aud:${r.id}"></audio>` : ''}${r.kind === 'plan' ? `<label for="eat">언제</label><input id="eat" type="datetime-local" value="${r.at ? localInput(r.at) : ''}">` : ''}${kindBtns(r)}<div class="grow"></div>${r.kind === 'plan' && r.at ? `<button class="btn full" data-a="ics" data-id="${id}">폰 캘린더 알림에 넣기</button>` : ''}${(r.kind === 'plan' || r.kind === 'now') && r.done ? `<button class="btn full" data-a="reopen" data-id="${id}">아직 안 끝났어요</button>` : ''}<button class="btn on full" data-a="saverec" data-id="${id}">저장</button><button class="btn quiet full" data-a="del" data-id="${id}">지우기</button><button class="btn quiet full" data-a="close">닫기</button>`);
}
function readForm(r) {
  const t = $('#etext'), a = $('#eat');
  if (t) { r.text = t.value.trim(); if (r.kind === 'now') r.hazard = B.isHazard(r.text); }
  if (a && a.value !== (r.at ? localInput(r.at) : '')) { r.at = a.value ? +new Date(a.value) : undefined; r.allDay = false; r.rang = false; }
}
let pimg = null, picFor = null;
function personForm(id) {
  const p = S.people.find(x => x.id === id) || { name: '' }; pimg = null;
  sheet(`<h2>${id ? '사람 정보' : '사람 추가'}</h2>${p.img ? `<img class="shot" id="face" data-src="img:${p.id}" alt="${esc(p.name)}">` : '<img class="shot" id="face" alt="" hidden>'}<button class="btn full" data-a="facepic">얼굴 사진 고르기</button><label for="pn">이름</label><input id="pn" value="${esc(p.name)}" autocomplete="off"><label for="pr">나와의 사이</label><input id="pr" value="${esc(p.rel)}" placeholder="예: 큰딸"><label for="pt">기억할 것</label><input id="pt" value="${esc(p.note)}" placeholder="예: 일요일마다 와요"><label for="pp">전화번호</label><input id="pp" type="tel" value="${esc(p.phone)}"><div class="grow"></div>${p.phone ? `<a class="btn full" style="text-decoration:none;color:#fff;display:grid;place-items:center" href="${tel(p.phone)}">전화하기</a>` : ''}<button class="btn on full" data-a="saveperson" data-id="${id || ''}">저장</button>${id ? `<button class="btn quiet full" data-a="delperson" data-id="${id}">지우기</button>` : ''}<button class="btn quiet full" data-a="close">닫기</button>`);
}
function checksForm() {
  sheet(`<h2>매일 챙길 것</h2><p class="dim" style="margin-top:6px">누른 시각이 남아서, 했는지 헷갈릴 때 확인할 수 있어요. 매일 새벽 4시에 새로 시작해요.</p>${S.checks.map(c => `<div class="row"><div class="t"><b>${esc(c.name)}</b></div><button class="hit dim" data-a="delcheck" data-id="${c.id}">삭제</button></div>`).join('')}<label for="cn">새로 추가</label><input id="cn" placeholder="예: 혈압약 먹기" autocomplete="off"><div class="kinds">${['아침 약 먹기', '저녁 약 먹기', '가스 잠그기', '현관문 잠그기'].filter(n => !S.checks.some(c => c.name === n)).map(n => `<button data-a="addcheck" data-id="${n}">${n}</button>`).join('')}</div><button class="btn full" data-a="addcheck" style="margin-top:20px">추가</button><div class="grow"></div><button class="btn on full" data-a="close">다 했어요</button>`);
}
const checkText = n => /먹기$/.test(n) ? n.replace(/먹기$/, '먹었어요') : /잠그기$/.test(n) ? n.replace(/잠그기$/, '잠갔어요') : /끄기$/.test(n) ? n.replace(/끄기$/, '껐어요') : /약$|영양제$/.test(n) ? n + ' 먹었어요' : n + ' 했어요';
function meForm() {
  const m = S.me, f = [['name', '내 이름', ''], ['guard', '보호자', '예: 딸 지수'], ['phone', '보호자 전화번호', ''], ['addr', '집 주소', ''], ['memo', '알려야 할 것', '예: 기억이 자주 끊겨요. 당뇨약을 먹어요']];
  sheet(`<h2>내 정보</h2><p class="dim" style="margin-top:6px">이 폰에만 저장돼요.</p>${f.map(([k, n, p]) => `<label for="m-${k}">${n}</label><input id="m-${k}" ${k === 'phone' ? 'type="tel"' : ''} value="${esc(m[k])}" placeholder="${p}" autocomplete="off">`).join('')}<div class="grow"></div><button class="btn on full" data-a="saveme">저장</button><button class="btn quiet full" data-a="close">닫기</button>`);
}
function ring(r) {
  sheet(`<h2>지금 할 시간이에요</h2><p class="big">${esc(r.text)}</p><p class="when">${planWhen(r)}</p><div class="grow"></div><button class="btn on full" data-a="startplan" data-id="${r.id}">지금 할게요</button><button class="btn full" data-a="finish" data-id="${r.id}">이미 했어요</button><button class="btn full" data-a="snooze" data-id="${r.id}">10분 뒤에 다시</button>`);
  if (navigator.vibrate) navigator.vibrate([300, 150, 300]); speak('지금 할 시간이에요. ' + r.text);
}
function ics(r) {
  const z = t => new Date(t).toISOString().replace(/[-:]|\.\d+/g, ''), tx = s => s.replace(/([\;,])/g, '\\$1').replace(/\n/g, '\\n');
  const al = m => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + tx(r.text), 'TRIGGER:' + m, 'END:VALARM'];
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ieoseo//KO', 'BEGIN:VEVENT', 'UID:' + r.id + '@ieoseo', 'DTSTAMP:' + z(Date.now()), 'DTSTART:' + z(r.at), 'DTEND:' + z(r.at + 30 * MIN), 'SUMMARY:' + tx(r.text), ...(r.at - Date.now() > 35 * MIN ? al('-PT30M') : []), ...al('PT0M'), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
async function sendFile(name, type, body) {
  const f = new File([body], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4);
}

/* ---------- 위치: 저장한 장소와 폰 안에서만 비교 ---------- */
const position = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok(p.coords), no, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }) : no());
async function locate() {
  if (!S.places.length) { here = null; return; }
  try {
    const c = await position(), dist = p => Math.hypot((p.lat - c.latitude) * 111320, (p.lng - c.longitude) * 111320 * Math.cos(c.latitude * Math.PI / 180));
    const n = [...S.places].sort((a, b) => dist(a) - dist(b))[0];
    here = { name: dist(n) < Math.max(120, Math.min(c.accuracy, 300)) ? n.name : '' };
  } catch (e) { here = null; }
}

/* ---------- 동작 ---------- */
const byId = id => S.recs.find(r => r.id === id);
const ACT = {
  tab: d => { tab = d.id; render(); scrollTo(0, 0); },
  talk: () => talk(), switch: () => talk('now'), stoptalk: () => rec && rec.stop(),
  write: () => { const t = $('#live') && !$('#live').classList.contains('dim') ? $('#live').textContent : ''; const f = onClose; onClose = null; if (f) f(); if (!rec) forced = null; rec = null; write(t); },
  keep: () => take($('#txt').value), voice,
  close: () => { forced = null; closeSheet(); },
  forcekeep: async d => { const r = await remember(d.id); if (r) saved(r); },
  open: d => detail(d.id),
  photo: () => $('#cam').click(),
  read: () => { const [c, ...o] = doing(), p = plans().filter(r => r.at && r.at > Date.now())[0]; speak(`오늘은 ${md(Date.now())} ${dayName(Date.now())}, ${clock(Date.now())}이에요. ` + (here && here.name ? `${here.name}에 있어요. ` : '') + (c ? `지금 하는 일은, ${c.text}. ${c.hazard ? '불이나 물을 확인하세요. ' : ''}` : '지금 하는 일은 없어요. ') + (o.length ? `멈춰 둔 일이 ${o.length}개 있어요. ` : '') + (p ? `다음은 ${planWhen(p)}, ${p.text}.` : '')); },
  finish: async d => {
    const r = byId(d.id); r.done = Date.now(); if (!await save()) return;
    if (!$('#sheet').hidden) closeSheet(); else render();
    const n = r.kind === 'now' && doing()[0];
    toast(n ? `끝냈어요. 하던 일: ${n.text}` : '끝냈어요', async () => { delete r.done; await save(); render(); });
  },
  resume: async d => { byId(d.id).focus = Date.now(); await save(); render(); scrollTo(0, 0); },
  reopen: async d => { delete byId(d.id).done; await save(); closeSheet(); },
  startplan: async d => { const p = byId(d.id); p.done = Date.now(); const r = await remember(p.text, { kind: 'now' }); if (r) closeSheet(); },
  snooze: async d => { const r = byId(d.id); r.at = Date.now() + 10 * MIN; r.allDay = false; r.rang = false; await save(); closeSheet(); toast('10분 뒤에 다시 알려 드릴게요. 앱을 켜 두세요.'); },
  kind: async d => {
    const r = byId(d.id), inDetail = !!$('#etext'); readForm(r); r.kind = d.k;
    if (d.k === 'now') { r.focus = Date.now(); r.hazard = B.isHazard(r.text); delete r.done; }
    if (d.k === 'plan' && !r.at) { const t = B.parseTime(r.text, r.t); if (t) { r.at = t.at; r.allDay = t.allDay; r.raw = r.text; r.text = B.stripTime(r.text); } }
    if (await save()) inDetail ? detail(r.id) : saved(r);
  },
  saverec: async d => { readForm(byId(d.id)); if (await save()) { closeSheet(); toast('저장했어요'); } },
  del: async d => { const r = byId(d.id); r.del = Date.now(); if (!await save()) return; closeSheet(); toast('지웠어요', async () => { delete r.del; await save(); render(); }); },
  undo: () => { const f = undo; $('#toast').innerHTML = ''; undo = null; if (f) f(); },
  check: async d => {
    const c = S.checks.find(x => x.id === d.id), old = checkRec(c);
    if (old) return sheet(`<h2>${esc(c.name)}</h2><p class="big">${full(old.t)}에 이미 하셨어요</p><p class="dim">${ago(old.t)} 표시했어요.</p><div class="grow"></div><button class="btn on full" data-a="close">확인</button><button class="btn quiet full" data-a="del" data-id="${old.id}">잘못 눌렀어요. 표시 지우기</button>`);
    const r = await remember(checkText(c.name), { kind: 'did', check: c.id }); if (!r) return; render();
    toast(`${clock(r.t)}에 했다고 기억했어요`, async () => { r.del = Date.now(); await save(); render(); });
  },
  checks: checksForm,
  addcheck: async d => { const n = (d.id || $('#cn').value).trim(); if (!n) return $('#cn').focus(); S.checks.push({ id: uid(), name: n }); if (await save()) checksForm(); },
  delcheck: async d => { S.checks = S.checks.filter(c => c.id !== d.id); if (await save()) checksForm(); },
  filter: d => { filter = d.id; render(); },
  shareday: async () => {
    const t = live().filter(r => r.t >= B.startOfDay(Date.now())).sort((a, b) => a.t - b.t).map(r => `${clock(r.t)}  ${r.text || '사진'}`).join('\n');
    if (!t) return toast('오늘 기록이 아직 없어요');
    const text = `${md(Date.now())} 기록\n${t}`;
    if (navigator.share) navigator.share({ text }).catch(() => {}); else { await navigator.clipboard.writeText(text); toast('복사했어요. 메시지에 붙여 넣으세요.'); }
  },
  person: d => personForm(d.id), facepic: () => { picFor = 'face'; $('#pic').click(); },
  saveperson: async d => {
    const name = $('#pn').value.trim(); if (!name) { toast('이름을 넣어 주세요'); return $('#pn').focus(); }
    let p = S.people.find(x => x.id === d.id); if (!p) S.people.push(p = { id: uid() });
    Object.assign(p, { name, rel: $('#pr').value.trim(), note: $('#pt').value.trim(), phone: $('#pp').value.trim() }); if (pimg) p.img = 1;
    if (await save(pimg ? { ['img:' + p.id]: pimg } : null)) closeSheet();
  },
  delperson: async d => { const i = S.people.findIndex(p => p.id === d.id), [p] = S.people.splice(i, 1); await save(); closeSheet(); toast('지웠어요', async () => { S.people.splice(i, 0, p); await save(); render(); }); },
  me: meForm, saveme: async () => { for (const k of ['name', 'guard', 'phone', 'addr', 'memo']) S.me[k] = $('#m-' + k).value.trim(); if (await save()) closeSheet(); },
  card: () => { const m = S.me; sheet(`<h2>도와주세요</h2><p class="big">${m.name ? `저는 ${esc(m.name)}입니다. ` : ''}기억이 잘 나지 않아 도움이 필요합니다.</p><p class="when">아래 번호로 전화해 주세요.</p><p class="big">${esc(m.guard || '보호자')}<br>${esc(m.phone)}</p>${m.addr ? `<p>집: ${esc(m.addr)}</p>` : ''}${m.memo ? `<p style="margin-top:8px">${esc(m.memo)}</p>` : ''}<div class="grow"></div><a class="btn on full" style="text-decoration:none;display:grid;place-items:center" href="${tel(m.phone)}">전화하기</a><button class="btn quiet full" data-a="close">닫기</button>`); },
  addplace: () => { sheet(`<h2>지금 있는 곳 저장</h2><label for="plname">장소 이름</label><input id="plname" placeholder="예: 집" autocomplete="off"><div class="kinds">${['집', '병원', '회사', '딸네 집'].map(n => `<button data-a="plpick" data-id="${n}">${n}</button>`).join('')}</div><p class="sub" style="margin-top:20px">위치는 폰 안에서만 비교하고 밖으로 보내지 않아요.</p><div class="grow"></div><button class="btn on full" data-a="saveplace">저장</button><button class="btn quiet full" data-a="close">닫기</button>`); },
  plpick: d => { $('#plname').value = d.id; },
  saveplace: async () => {
    const name = $('#plname').value.trim(); if (!name) return $('#plname').focus(); toast('위치를 확인하고 있어요');
    let c; try { c = await position(); } catch (e) { return toast('위치를 알 수 없어요. 폰 설정에서 위치를 허용해 주세요.'); }
    S.places.push({ id: uid(), name, lat: c.latitude, lng: c.longitude }); here = { name }; if (await save()) { closeSheet(); toast('저장했어요'); }
  },
  delplace: async d => { const p = S.places.find(x => x.id === d.id); S.places = S.places.filter(x => x !== p); await save(); render(); toast('지웠어요', async () => { S.places.push(p); await save(); render(); }); },
  easy: async () => { S.easy = !S.easy; await save(); render(); },
  setup: async d => { S.easy = d.id === 'easy'; S.setup = true; if (await save()) closeSheet(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); },
  ics: d => sendFile('이어서-할일.ics', 'text/calendar', ics(byId(d.id))),
  backup: async () => { const media = {}; for (const r of S.recs) { if (r.img) media['img:' + r.id] = await get('img:' + r.id); if (r.aud) media['aud:' + r.id] = await get('aud:' + r.id); } for (const p of S.people) if (p.img) media['img:' + p.id] = await get('img:' + p.id); sendFile(`이어서-백업-${localInput(Date.now()).slice(0, 10)}.json`, 'application/json', JSON.stringify({ app: 'ieoseo', state: S, media })); },
  restore: () => $('#restore').click()
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) ACT[b.dataset.a](b.dataset); });
document.addEventListener('input', e => { if (e.target.id === 'q') { query = e.target.value; drawList(); } });
$('#cam').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const r = await remember('', { img: await shrink(f, 1100), kind: 'note' }); if (r) photoNote(r); } catch (x) { toast('사진을 읽지 못했어요. 다시 찍어 주세요.'); } };
function photoNote(r) { // 사진은 이미 저장됨. 설명은 선택
  sheet(`<h2>사진을 기억했어요</h2><img class="shot" data-src="img:${r.id}" alt="남긴 사진"><label for="etext">무슨 사진인지 적어 두면 나중에 찾기 쉬워요</label><input id="etext" placeholder="예: 지하 2층에 주차했어" autocomplete="off"><div class="grow"></div><button class="btn on full" data-a="savephoto" data-id="${r.id}">확인</button><button class="btn quiet full" data-a="del" data-id="${r.id}">지우기</button>`);
}
ACT.savephoto = async d => { const r = byId(d.id), t = $('#etext').value.trim(); if (t) { const c = B.classify(t, Date.now()); Object.assign(r, { text: c.at ? B.stripTime(t) : t, kind: c.kind, at: c.at, allDay: c.allDay }); if (c.kind === 'now') { r.focus = r.t; r.hazard = c.hazard; } if (!await save()) return; } closeSheet(); };
$('#pic').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { pimg = await shrink(f, 700); const i = $('#face'); if (i) { i.hidden = false; i.src = pimg; } } catch (x) { toast('사진을 읽지 못했어요'); } };
$('#restore').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let j; try { j = JSON.parse(await f.text()); if (j.app !== 'ieoseo' || !Array.isArray(j.state.recs)) throw 0; } catch (x) { return alert('이 앱의 백업 파일이 아니에요.'); }
  const old = S, merge = k => { const m = new Map((j.state[k] || []).map(x => [x.id, x])); for (const x of old[k]) m.set(x.id, x); return [...m.values()]; };
  S = { ...old, setup: true, me: { ...j.state.me, ...Object.fromEntries(Object.entries(old.me).filter(x => x[1])) } };
  for (const k of ['recs', 'people', 'checks', 'places']) S[k] = merge(k);
  if (await save(j.media)) { render(); alert(`불러왔어요. 기록 ${live().length}개가 있어요.`); } else S = old;
};

/* ---------- 시작 ---------- */
function tick() {
  if (!$('#sheet').hidden) return;
  const r = live().find(r => r.kind === 'plan' && !r.done && !r.rang && r.at && !r.allDay && r.at <= Date.now() && r.at > Date.now() - 60 * MIN);
  if (r) { r.rang = true; save(); return ring(r); }
  if (tab === 'now') render();
}
(async () => {
  try { db = await openDB(); const s = await get('state'); if (s) S = { ...S, ...s }; }
  catch (e) { $('#main').innerHTML = '<h1>열 수 없어요</h1><p>이 브라우저에서 저장 공간을 쓸 수 없어요. 사생활 보호 모드라면 끄고 다시 열어 주세요.</p>'; return; }
  render();
  if (!S.setup) sheet(`<h2>이어서</h2><p class="big">잊어도 괜찮아요. 여기서 이어서 하면 돼요.</p><p class="dim">말하면 기억해 두고, 물어보면 찾아 드려요. 기록은 이 폰에만 남아요.</p><div class="grow"></div><p style="margin-bottom:6px">어떤 화면이 편하세요?</p><button class="btn on full" data-a="setup" data-id="easy">큰 글씨, 간단한 화면</button><button class="btn full" data-a="setup" data-id="all">모든 기능이 있는 화면</button><p class="sub" style="text-align:center;margin-top:14px">나중에 도움 화면에서 바꿀 수 있어요.</p>`);
  else locate().then(() => $('#sheet').hidden && render());
  tick(); setInterval(tick, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tab = $('#sheet').hidden ? 'now' : tab; tick(); locate().then(() => $('#sheet').hidden && render()); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
