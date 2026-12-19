/* نظام إدارة مكتب المحاماة — البوابة (Supabase) */
'use strict';
const CFG = {
  url: 'https://siqkjzszcrkinvjngwhg.supabase.co',
  key: 'sb_publishable_XTrYXPPrbKhG_E78ZhA9ig_a2z35PEr',
  demo: true,
  demoPass: 'Demo@2026',
  demoUsers: [
    ['gm@demo-law.com', 'المدير العام'], ['coord@demo-law.com', 'المساعد الإداري'], ['mgr@demo-law.com', 'مدير المحامين'],
    ['lawyer1@demo-law.com', 'محامٍ — خالد'], ['lawyer2@demo-law.com', 'محامية — سارة'], ['lawyer3@demo-law.com', 'محامٍ — فهد']
  ]
};
const sb = supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true } });

/* ---------- state ---------- */
const S = { me: null, set: null, team: [], unread: 0, route: '', calMonth: null, calSel: null, calWho: '', caseFilter: 'open', caseQ: '', taskTab: 'mine' };
const ROLE = { gm: 'المدير العام', coord: 'المساعد الإداري', mgr: 'مدير المحامين', lawyer: 'محامٍ' };
const ST = { awaiting_sign: ['بانتظار التوقيع', 'b-sign'], awaiting_assign: ['بانتظار الإسناد', 'b-assign'], active: ['سارية', 'b-active'], closed: ['مغلقة', 'b-closed'] };
const PLAN = { monthly: 'أقساط شهرية', judgment: 'الباقي عند الحكم', single: 'دفعة واحدة' };
const isOffice = () => ['gm', 'coord', 'mgr'].includes(S.me?.role);
const isFin = () => ['gm', 'coord'].includes(S.me?.role);
const isGM = () => S.me?.role === 'gm';

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TZ = 'Asia/Riyadh';
const dkey = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d ? new Date(d) : new Date());
const today = () => dkey();
const addDays = (k, n) => { const d = new Date(k + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fmt = (d, o) => new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { timeZone: TZ, ...o }).format(new Date(d));
const fDate = d => d ? fmt(String(d).length === 10 ? d + 'T12:00:00Z' : d, { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
const fShort = d => d ? fmt(String(d).length === 10 ? d + 'T12:00:00Z' : d, { weekday: 'short', day: 'numeric', month: 'short' }) : '—';
const fTime = d => fmt(d, { hour: 'numeric', minute: '2-digit' });
const fDT = d => d ? fShort(d) + ' · ' + fTime(d) : '—';
const ago = d => { const m = Math.round((Date.now() - new Date(d)) / 60000); if (m < 1) return 'الآن'; if (m < 60) return 'قبل ' + m + ' د'; const h = Math.round(m / 60); if (h < 24) return 'قبل ' + h + ' س'; const dd = Math.round(h / 24); return dd < 30 ? 'قبل ' + dd + ' يوم' : fDate(d); };
const money = n => (Number(n) || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
const SAR = n => money(n) + ' <small class="muted">ريال</small>';
const days = k => Math.round((new Date(k + 'T12:00:00Z') - new Date(today() + 'T12:00:00Z')) / 864e5);
const person = id => { const p = S.team.find(x => x.id === id); return p ? (p.title ? p.title + ' ' : '') + p.full_name : '—'; };
const short = id => { const p = S.team.find(x => x.id === id); return p ? p.full_name.split(' ')[0] : '—'; };
const initials = n => (n || '؟').replace(/^(د\.|أ\.)\s*/, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join(' ');
const toISO = v => v ? v + ':00+03:00' : null; // datetime-local بتوقيت الرياض
const badge = s => `<span class="badge ${ST[s]?.[1] || ''}">${ST[s]?.[0] || s}</span>`;
const label = c => `\u2066${c.file_no || ''}\u2069 — ${c.clients?.name || ''}`;

async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(cleanErr(error));
  return data;
}
function cleanErr(e) {
  const m = e?.message || String(e);
  if (/Invalid login/i.test(m)) return 'البريد أو كلمة المرور غير صحيحة';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'تعذّر الاتصال بالخادم، تحقق من الإنترنت';
  if (/JWT|session/i.test(m)) return 'انتهت الجلسة، سجّل الدخول من جديد';
  return m.replace(/^.*?ERROR:\s*/, '');
}
function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(t._t); t._t = setTimeout(() => t.className = '', 2600); }

/* ---------- sheet (نافذة) ---------- */
function sheet({ title, body, ok, okText = 'حفظ', danger, wide }) {
  const el = $('#sheet'), card = $('.sheet-card', el);
  card.style.width = wide ? 'min(820px,96vw)' : '';
  card.innerHTML = `<div class="sh"><h3>${title}</h3><button class="iconbtn" data-close aria-label="إغلاق">✕</button></div>
    <form class="sb" novalidate>${body}<div class="err" hidden></div></form>
    ${ok ? `<div class="sf"><button class="btn ghost" type="button" data-close>إلغاء</button><button class="btn ${danger ? 'danger' : ''}" data-ok>${okText}</button></div>` : ''}`;
  el.hidden = false; document.body.style.overflow = 'hidden';
  const form = $('form', card), err = $('.err', card);
  const first = $('input:not([type=hidden]),select,textarea', form); if (first && matchMedia('(min-width:701px)').matches) setTimeout(() => first.focus(), 60);
  const run = async e => {
    e?.preventDefault(); if (!ok) return;
    const b = $('[data-ok]', card); err.hidden = true;
    const fd = Object.fromEntries(new FormData(form));
    try { b.disabled = true; b.textContent = '...'; await ok(fd, form); closeSheet(); }
    catch (x) { err.textContent = cleanErr(x); err.hidden = false; b.disabled = false; b.textContent = okText; }
  };
  form.onsubmit = run; const okb = $('[data-ok]', card); if (okb) okb.onclick = run;
  return card;
}
function closeSheet() { $('#sheet').hidden = true; document.body.style.overflow = ''; }
document.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
const need = (v, m) => { if (!String(v ?? '').trim()) throw new Error(m); return v; };

/* ---------- boot ---------- */
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showLogin();
  try { await loadMe(session.user.id); } catch (e) { await sb.auth.signOut(); return showLogin(cleanErr(e)); }
  showApp();
}
async function loadMe(uid) {
  const [me, set, team] = await Promise.all([
    q(sb.from('profiles').select('*').eq('id', uid).single()),
    q(sb.from('settings').select('*').eq('id', 1).single()),
    q(sb.from('profiles').select('*').order('role').order('full_name'))
  ]);
  if (!me.active) throw new Error('هذا الحساب موقوف');
  S.me = me; S.set = set; S.team = team;
}
function hideSplash() { const s = $('#splash'); if (!s) return; s.classList.add('out'); setTimeout(() => s.remove(), 400); }

/* ---------- login ---------- */
function showLogin(msg) {
  hideSplash(); document.title = 'تسجيل الدخول — نظام إدارة المكتب';
  $('#root').innerHTML = `<div class="login">
    <section class="login-hero">
      <div class="brand"><img src="mark.png" alt=""><div><b>مكتب النموذج</b><span>للمحاماة والاستشارات القانونية</span></div></div>
      <div><h1>مكتبك كله<br>في <em>مكان واحد</em></h1>
        <p>القضايا والجلسات والمهام والمالية والتقارير — كل موظف يرى ما يخصه، والتنبيهات تصل تلقائياً.</p>
        <div class="feats"><div>⚖️ متابعة القضايا والجلسات</div><div>📅 تقويم لكل محامٍ</div><div>🔔 تنبيهات فورية</div><div>📨 تقارير يومية بالبريد</div></div></div>
      <small style="opacity:.6">نظام إدارة مكاتب المحاماة</small>
    </section>
    <section class="login-side"><form class="login-box" id="lf" novalidate>
      <img class="mlogo" src="logo.png" alt="مكتب النموذج">
      <h2>تسجيل الدخول</h2><p class="sub">أهلاً بك، ادخل ببريدك وكلمة المرور</p>
      ${CFG.demo ? `<div class="demo-pick"><div class="t">🎯 نسخة تجريبية — اختر دوراً للدخول السريع</div><div class="chips">${CFG.demoUsers.map(([e, l]) => `<button type="button" data-e="${e}">${l}</button>`).join('')}</div></div>` : ''}
      <label class="f"><span>البريد الإلكتروني</span><input class="in" type="email" name="email" autocomplete="username" inputmode="email" required></label>
      <label class="f"><span>كلمة المرور</span><input class="in" type="password" name="pass" autocomplete="current-password" required></label>
      <div class="err" ${msg ? '' : 'hidden'}>${esc(msg || '')}</div>
      <button class="btn wide" id="lb">دخول</button>
      <div class="credit">تصميم وإعداد: محمد أبو فراس - للتواصل: <span class="ltr">0564824329</span></div>
    </form></section></div>`;
  const f = $('#lf');
  $$('.demo-pick button').forEach(b => b.onclick = () => {
    $$('.demo-pick button').forEach(x => x.classList.remove('on')); b.classList.add('on');
    f.email.value = b.dataset.e; f.pass.value = CFG.demoPass; f.requestSubmit();
  });
  f.onsubmit = async e => {
    e.preventDefault(); const err = $('.err', f), b = $('#lb'); err.hidden = true;
    if (!f.email.value || !f.pass.value) { err.textContent = 'اكتب البريد وكلمة المرور'; err.hidden = false; return; }
    b.disabled = true; b.textContent = 'جارٍ الدخول...';
    const { data, error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.pass.value });
    if (error) { err.textContent = cleanErr(error); err.hidden = false; b.disabled = false; b.textContent = 'دخول'; return; }
    try { await loadMe(data.user.id); history.replaceState(null, '', '#/home'); showApp(); }
    catch (x) { err.textContent = cleanErr(x); err.hidden = false; b.disabled = false; b.textContent = 'دخول'; await sb.auth.signOut(); }
  };
}

/* ---------- navigation ---------- */
function navItems() {
  const r = S.me.role, all = [
    ['home', '🏠', 'الرئيسية'],
    ['cases', '📁', r === 'lawyer' ? 'قضاياي' : 'القضايا'],
    ['calendar', '📅', 'التقويم'],
    ['tasks', '✅', 'المهام'],
    ['money', '💰', 'المالية', isFin()],
    ['team', '👥', 'الفريق', isOffice()],
    ['mail', '📨', 'البريد'],
    ['settings', '⚙️', 'الإعدادات', isGM()],
  ];
  return all.filter(x => x[3] !== false);
}
function bottomItems() {
  const ids = isFin() ? ['home', 'cases', 'calendar', 'money'] : ['home', 'cases', 'calendar', 'tasks'];
  return [...navItems().filter(x => ids.includes(x[0])), ['more', '☰', 'المزيد']];
}
function showApp() {
  hideSplash();
  const me = S.me;
  $('#root').innerHTML = `<div class="app">
    <aside class="side"><div class="brand"><img src="mark.png" alt=""><div><b>${esc(S.set.office_short)}</b><span>نظام إدارة المكتب</span></div></div>
      <nav class="nav">${navItems().map(([id, ic, t]) => `<a href="#/${id}" data-r="${id}"><span class="ic">${ic}</span>${t}${id === 'tasks' ? '<span class="cnt" id="ntask" hidden></span>' : ''}</a>`).join('')}</nav>
      <div class="me"><div class="av">${esc(initials(me.full_name))}</div><div style="flex:1;min-width:0"><b>${esc(person(me.id))}</b><span>${ROLE[me.role]}</span></div>
      <button class="iconbtn" style="background:transparent;border-color:rgba(255,255,255,.2);color:#fff" id="lo" title="خروج">⎋</button></div>
    </aside>
    <div class="main">
      ${S.set.demo_mode ? '<div class="demo-bar">🎯 نسخة تجريبية ببيانات وهمية<span class="dl"> — جرّب بحرية، والبريد يظهر في صفحة «البريد»</span></div>' : ''}
      <header class="top" id="top"><button class="iconbtn back" id="back" aria-label="رجوع">→</button><img class="mlogo" src="mark.png" alt="">
        <h1 id="ttl"></h1><button class="iconbtn" id="bell" aria-label="التنبيهات">🔔<span class="dot" id="bdot" hidden></span></button></header>
      <main class="page" id="pg"></main>
    </div>
    <nav class="bnav">${bottomItems().map(([id, ic, t]) => `<a href="#/${id}" data-r="${id}"><span class="ic">${ic}</span>${t}${id === 'more' ? '<span class="cnt" id="nmore" hidden></span>' : ''}</a>`).join('')}</nav>
  </div>`;
  $('#lo').onclick = logout;
  $('#bell').onclick = openNotifs;
  $('#back').onclick = () => history.length > 1 ? history.back() : (location.hash = '#/home');
  addEventListener('scroll', () => $('#top')?.classList.toggle('scrolled', scrollY > 4), { passive: true });
  route(); refreshBell();
  clearInterval(S.poll); S.poll = setInterval(refreshBell, 45000);
}
async function logout() { await sb.auth.signOut(); S.me = null; clearInterval(S.poll); location.hash = ''; showLogin(); }
addEventListener('hashchange', () => S.me && route());

const PAGES = {};
async function route() {
  if (!$('#pg')) return;
  const h = location.hash.replace(/^#\//, '') || 'home';
  const [name, id] = h.split('/');
  const page = PAGES[name] ? name : 'home';
  S.route = page;
  $$('[data-r]').forEach(a => a.classList.toggle('on', a.dataset.r === page || (page === 'case' && a.dataset.r === 'cases') || (['team', 'mail', 'settings'].includes(page) && a.dataset.r === 'more' && !$('.bnav [data-r=' + page + ']'))));
  $('#top').classList.toggle('sub', page === 'case');
  const pg = $('#pg'); pg.innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel" style="height:160px"></div>';
  try { await PAGES[page](pg, id); pg.classList.remove('fadein'); void pg.offsetWidth; pg.classList.add('fadein'); }
  catch (e) { console.error(e); pg.innerHTML = `<div class="card"><div class="empty"><b>⚠️</b>${esc(cleanErr(e))}<div class="mt"><button class="btn soft" onclick="route()">إعادة المحاولة</button></div></div></div>`; if (/الجلسة/.test(cleanErr(e))) logout(); }
  if (page !== 'case') scrollTo(0, 0);
}
const title = t => { $('#ttl').textContent = t; document.title = t + ' — ' + S.set.office_short; };
const reload = () => route();

/* ---------- data ---------- */
const CASE_SEL = 'id,file_no,case_type,subject,court,najiz_no,status,lawyer_id,assistant_id,contract_date,signed_at,agency_no,agency_exp,closed_at,next_session_at,created_at,client_id,clients(name,kind,phone,email,nid)';
async function loadCases(all) {
  let qq = sb.from('cases').select(CASE_SEL).order('created_at', { ascending: false });
  if (!all) qq = qq.neq('status', 'closed');
  return q(qq);
}
async function loadMoney() { return isFin() ? q(sb.from('v_case_money').select('*')) : []; }

/* ---------- notifications ---------- */
async function refreshBell() {
  try {
    const [{ count }, tasks] = await Promise.all([
      sb.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null),
      q(sb.from('tasks').select('id').eq('status', 'open').eq('assignee_id', S.me.id).lte('due_date', today()))
    ]);
    S.unread = count || 0;
    const d = $('#bdot'); if (d) { d.hidden = !S.unread; d.textContent = S.unread > 9 ? '9+' : S.unread; }
    const nt = $('#ntask'); if (nt) { nt.hidden = !tasks.length; nt.textContent = tasks.length; }
  } catch (e) { }
}
async function openNotifs() {
  const card = sheet({ title: 'التنبيهات', body: '<div class="drawer" id="nl"><div class="skel"></div></div>' });
  const list = await q(sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(40));
  const ic = { case: '📁', assign: '👤', session: '⚖️', result: '📝', task: '📌', payment: '💰', client: '📞', agency: '📄', info: 'ℹ️' };
  $('#nl', card).innerHTML = (list.length ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><span class="muted">${S.unread ? S.unread + ' غير مقروءة' : 'كلها مقروءة'}</span>${S.unread ? '<button class="btn sm soft" id="mr">تعليم الكل كمقروء</button>' : ''}</div>` : '')
    + (list.map(n => `<div class="n ${n.read_at ? '' : 'unread'}" data-c="${n.case_id || ''}" data-id="${n.id}"><div class="ico" style="width:38px;height:38px;border-radius:11px;display:grid;place-items:center;background:var(--g3);flex:none">${ic[n.kind] || '🔔'}</div><div style="flex:1;min-width:0"><b>${esc(n.title)}</b>${n.body ? `<small>${esc(n.body)}</small>` : ''}<small>${ago(n.created_at)}</small></div></div>`).join('') || '<div class="empty"><b>🔕</b>لا توجد تنبيهات</div>');
  const mr = $('#mr', card); if (mr) mr.onclick = async () => { await rpc('mark_all_read'); closeSheet(); refreshBell(); toast('تم ✓'); };
  $$('.n', card).forEach(n => n.onclick = async () => {
    if (n.classList.contains('unread')) { await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.dataset.id); refreshBell(); }
    closeSheet(); if (n.dataset.c) location.hash = '#/case/' + n.dataset.c;
  });
}

/* ============ الرئيسية ============ */
PAGES.home = async pg => {
  title('الرئيسية');
  const r = S.me.role, t = today(), wk = addDays(t, 7);
  const [cases, sess, tasks, mon] = await Promise.all([
    loadCases(false),
    q(sb.from('sessions').select('id,case_id,starts_at,court,status,client_notified').gte('starts_at', addDays(t, -30) + 'T00:00:00+03:00').lte('starts_at', wk + 'T23:59:59+03:00').order('starts_at')),
    q(sb.from('tasks').select('id,case_id,title,due_date,assignee_id,status').eq('status', 'open').order('due_date')),
    loadMoney()
  ]);
  const C = Object.fromEntries(cases.map(c => [c.id, c]));
  const mine = c => c.lawyer_id === S.me.id || c.assistant_id === S.me.id;
  const myTasks = tasks.filter(x => x.assignee_id === S.me.id);
  const visTasks = r === 'lawyer' || r === 'coord' ? myTasks : tasks;
  const late = visTasks.filter(x => x.due_date < t);
  const up = sess.filter(s => s.status === 'scheduled' && new Date(s.starts_at) >= new Date(Date.now() - 3 * 3600e3));
  const todayS = up.filter(s => dkey(s.starts_at) === t);
  const noResult = sess.filter(s => s.status === 'scheduled' && new Date(s.starts_at) < new Date(Date.now() - 3 * 3600e3) && C[s.case_id] && (r !== 'lawyer' || mine(C[s.case_id])) && r !== 'coord');
  const overdue = mon.filter(m => m.overdue > 0);
  const agencies = cases.filter(c => c.status === 'active' && c.agency_exp && days(c.agency_exp) <= 14 && (r !== 'lawyer' || c.lawyer_id === S.me.id));
  const noAgency = cases.filter(c => c.status === 'active' && !c.agency_no && (r !== 'lawyer' || c.lawyer_id === S.me.id));
  const awSign = cases.filter(c => c.status === 'awaiting_sign'), awAssign = cases.filter(c => c.status === 'awaiting_assign');
  const toNotify = r === 'coord' || r === 'gm' ? up.filter(s => !s.client_notified && C[s.case_id]) : [];

  // تنبيهات تحتاج تصرف
  const A = [];
  if (isFin()) awSign.forEach(c => A.push(['gold', '✍️', 'بانتظار توقيع العقد: ' + label(c), 'بعد التوقيع ينتقل الملف للإسناد', '#/case/' + c.id]));
  if (r === 'gm' || r === 'mgr') awAssign.forEach(c => A.push(['blue', '👤', 'أسند القضية لمحامٍ: ' + label(c), c.case_type, '#/case/' + c.id]));
  noResult.forEach(s => A.push(['red', '📝', 'سجّل نتيجة الجلسة: ' + label(C[s.case_id]), 'كانت ' + fDT(s.starts_at), '#/case/' + s.case_id]));
  toNotify.forEach(s => A.push(['blue', '📞', 'أبلغ العميل بموعد الجلسة: ' + label(C[s.case_id]), fDT(s.starts_at), '#/case/' + s.case_id]));
  agencies.forEach(c => A.push([days(c.agency_exp) < 0 ? 'red' : 'amb', '📄', (days(c.agency_exp) < 0 ? 'وكالة منتهية: ' : 'وكالة تنتهي قريباً: ') + label(c), days(c.agency_exp) < 0 ? 'انتهت ' + fDate(c.agency_exp) : 'بعد ' + days(c.agency_exp) + ' يوم — ' + fDate(c.agency_exp), '#/case/' + c.id]));
  if (r === 'lawyer' || r === 'mgr') noAgency.forEach(c => A.push(['amb', '📄', 'سجّل الوكالة: ' + label(c), 'القضية سارية بدون رقم وكالة', '#/case/' + c.id]));
  late.slice(0, 6).forEach(x => A.push(['red', '⏰', 'مهمة متأخرة: ' + x.title, (C[x.case_id] ? label(C[x.case_id]) + ' · ' : '') + 'كانت ' + fDate(x.due_date), '#/case/' + x.case_id]));
  overdue.forEach(m => C[m.case_id] && A.push(['red', '💰', 'دفعة متأخرة: ' + label(C[m.case_id]), money(m.overdue) + ' ريال مستحقة', '#/case/' + m.case_id]));

  const K = r === 'lawyer' ? [
    ['قضاياي السارية', cases.filter(c => mine(c) && c.status === 'active').length, '#/cases'],
    ['جلسات هذا الأسبوع', up.length, '#/calendar'],
    ['مهامي المفتوحة', myTasks.length, '#/tasks'],
    ['مهام متأخرة', late.length, '#/tasks', late.length ? 'bad' : '']
  ] : r === 'mgr' ? [
    ['قضايا سارية', cases.filter(c => c.status === 'active').length, '#/cases'],
    ['بانتظار الإسناد', awAssign.length, '#/cases', awAssign.length ? 'warn' : ''],
    ['جلسات هذا الأسبوع', up.length, '#/calendar'],
    ['مهام متأخرة', late.length, '#/tasks', late.length ? 'bad' : '']
  ] : [
    ['قضايا مفتوحة', cases.length, '#/cases'],
    ['جلسات اليوم', todayS.length, '#/calendar'],
    ['مهام متأخرة', late.length, '#/tasks', late.length ? 'bad' : ''],
    ['متأخرات العملاء', money(overdue.reduce((a, m) => a + Number(m.overdue), 0)), '#/money', overdue.length ? 'warn' : '']
  ];
  const hr = +new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hour12: false }).format(new Date());
  pg.innerHTML = `
    <section class="hero"><div class="d">${fmt(new Date(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
      <h2>${hr < 12 ? 'صباح الخير' : 'مساء الخير'}، ${esc(S.me.full_name.split(' ')[0])} 👋</h2>
      <p>${A.length ? `لديك <b style="color:var(--gold)">${A.length}</b> ${A.length > 2 && A.length < 11 ? 'أمور تحتاج' : 'أمر يحتاج'} انتباهك` : 'كل شيء تحت السيطرة اليوم'}${todayS.length ? ` · ${todayS.length} جلسة اليوم` : ''}</p>
      <div class="acts">${isFin() ? '<button class="btn gold" id="qnew">＋ ملف جديد</button><button class="btn" id="qquote">عرض سعر</button>' : ''}
      <a class="btn" href="#/calendar">📅 التقويم</a><a class="btn" href="#/tasks">✅ المهام</a></div></section>
    <div class="kpis">${K.map(([l, n, h, c]) => `<a class="kpi ${c || ''}" href="${h}"><div class="n">${n}</div><div class="l">${l}</div></a>`).join('')}</div>
    <div class="grid2">
      <div class="card"><div class="hd"><h3>يحتاج انتباهك</h3></div><div class="bd">
        ${A.length ? A.slice(0, 12).map(([c, i, b, s, h]) => `<a class="alert ${c}" href="${h}"><span style="font-size:20px">${i}</span><div class="tx"><b>${esc(b)}</b><small>${esc(s)}</small></div><span class="go">‹</span></a>`).join('') : '<div class="allgood">✓ لا يوجد ما يحتاج تصرفاً الآن</div>'}
      </div></div>
      <div>
        <div class="card"><div class="hd"><h3>الجلسات القادمة</h3><a class="more" href="#/calendar">التقويم ‹</a></div><div class="bd">
          ${up.length ? up.slice(0, 6).map(s => { const c = C[s.case_id]; return c ? `<a class="item" href="#/case/${c.id}"><div class="ico ${dkey(s.starts_at) === t ? 'gold' : ''}">⚖️</div><div class="tx"><b>${esc(label(c))}</b><small>${fDT(s.starts_at)}${s.court ? ' · ' + esc(s.court) : ''}</small></div>${r !== 'lawyer' ? `<div class="end"><span class="badge b-gold">${esc(short(c.lawyer_id))}</span></div>` : ''}</a>` : ''; }).join('') : '<div class="empty"><b>📅</b>لا توجد جلسات خلال الأسبوع</div>'}
        </div></div>
        <div class="card"><div class="hd"><h3>${r === 'lawyer' || r === 'coord' ? 'مهامي' : 'المهام المفتوحة'}</h3><a class="more" href="#/tasks">الكل ‹</a></div><div class="bd">
          ${visTasks.length ? visTasks.slice(0, 6).map(x => taskRow(x, C[x.case_id])).join('') : '<div class="empty"><b>👌</b>لا توجد مهام مفتوحة</div>'}
        </div></div>
      </div>
    </div>`;
  bindTaskRows(pg);
  const qn = $('#qnew', pg); if (qn) qn.onclick = newCase;
  const qq = $('#qquote', pg); if (qq) qq.onclick = newQuote;
};

function taskRow(x, c) {
  const d = days(x.due_date), cls = x.status === 'done' ? 'ok' : d < 0 ? 'red' : d === 0 ? 'amb' : '';
  const when = x.status === 'done' ? 'أُنجزت' : d < 0 ? 'متأخرة ' + (-d) + ' يوم' : d === 0 ? 'اليوم' : d === 1 ? 'غداً' : fShort(x.due_date);
  const can = x.status === 'open' && (x.assignee_id === S.me.id || isOffice() || (c && (c.lawyer_id === S.me.id)));
  return `<div class="item" data-case="${x.case_id}"><div class="ico ${cls}">${x.status === 'done' ? '✓' : '📌'}</div>
    <div class="tx"><b style="${x.status === 'done' ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(x.title)}</b><small>${c ? esc(label(c)) + ' · ' : ''}${when}${x.assignee_id && x.assignee_id !== S.me.id ? ' · ' + esc(short(x.assignee_id)) : ''}</small></div>
    ${can ? `<button class="btn sm soft" data-done="${x.id}" title="إنجاز">✓ تم</button>` : ''}</div>`;
}
function bindTaskRows(el) {
  $$('[data-done]', el).forEach(b => b.onclick = async e => {
    e.stopPropagation(); b.disabled = true;
    try { await rpc('complete_task', { tid: b.dataset.done }); toast('أحسنت! تم إنجاز المهمة ✓'); refreshBell(); reload(); }
    catch (x) { toast(x.message, 1); b.disabled = false; }
  });
  $$('.item[data-case]', el).forEach(i => i.onclick = () => location.hash = '#/case/' + i.dataset.case);
}

/* ============ القضايا ============ */
PAGES.cases = async pg => {
  title(S.me.role === 'lawyer' ? 'قضاياي' : 'القضايا');
  const [cases, mon] = await Promise.all([loadCases(true), loadMoney()]);
  const M = Object.fromEntries(mon.map(m => [m.case_id, m]));
  const F = [['open', 'المفتوحة', c => c.status !== 'closed'], ['awaiting_sign', 'بانتظار التوقيع'], ['awaiting_assign', 'بانتظار الإسناد'], ['active', 'سارية'], ['closed', 'مغلقة']]
    .map(([k, l, fn]) => [k, l, fn || (c => c.status === k)]);
  const draw = () => {
    const f = F.find(x => x[0] === S.caseFilter) || F[0], qv = S.caseQ.trim();
    const list = cases.filter(f[2]).filter(c => !qv || [c.file_no, c.clients?.name, c.case_type, c.subject, c.najiz_no, person(c.lawyer_id)].join(' ').includes(qv));
    $('#cl', pg).innerHTML = list.length ? list.map(c => {
      const m = M[c.id]; const ag = c.agency_exp && c.status === 'active' ? days(c.agency_exp) : null;
      return `<a class="ccard" href="#/case/${c.id}"><div class="t"><span class="no ltr">${esc(c.file_no)}</span>${badge(c.status)}</div>
        <h4>${esc(c.clients?.name)}</h4>
        <div class="meta"><span>📂 ${esc(c.case_type)}</span>${c.lawyer_id ? `<span>👤 ${esc(person(c.lawyer_id))}</span>` : ''}${c.court ? `<span>🏛️ ${esc(c.court)}</span>` : ''}</div>
        ${(c.next_session_at || m || ag !== null) ? `<div class="foot">${c.next_session_at && c.status !== 'closed' ? `<span>⚖️ ${fDT(c.next_session_at)}</span>` : ''}
          ${ag !== null && ag <= 14 ? `<span class="badge ${ag < 0 ? 'b-red' : 'b-sign'}">📄 الوكالة ${ag < 0 ? 'منتهية' : 'بعد ' + ag + ' يوم'}</span>` : ''}
          ${m ? (m.overdue > 0 ? `<span class="badge b-red">متأخر ${money(m.overdue)}</span>` : `<span class="muted">المتبقي ${money(m.remaining)}</span>`) : ''}</div>` : ''}</a>`;
    }).join('') : `<div class="card" style="grid-column:1/-1"><div class="empty"><b>📂</b>${qv ? 'لا توجد نتائج للبحث' : 'لا توجد قضايا هنا'}</div></div>`;
    $$('.chip', pg).forEach(ch => ch.classList.toggle('on', ch.dataset.f === S.caseFilter));
  };
  pg.innerHTML = `<div class="toolbar"><label class="search"><input class="in" id="cq" placeholder="ابحث برقم الملف أو اسم العميل أو المحامي" value="${esc(S.caseQ)}"></label>${isFin() ? '<button class="btn" id="nc">＋ ملف جديد</button>' : ''}</div>
    <div class="chips" style="margin-bottom:12px">${F.map(([k, l, fn]) => `<button class="chip" data-f="${k}">${l}<span class="c">${cases.filter(fn).length}</span></button>`).join('')}</div>
    <div class="cases" id="cl"></div>`;
  $('#cq', pg).oninput = e => { S.caseQ = e.target.value; draw(); };
  $$('.chip', pg).forEach(ch => ch.onclick = () => { S.caseFilter = ch.dataset.f; draw(); });
  const nc = $('#nc', pg); if (nc) nc.onclick = newCase;
  draw();
};

function lawyerOpts(sel, withNone) {
  return (withNone ? '<option value="">— بدون —</option>' : '<option value="">اختر...</option>') + S.team.filter(p => p.active && p.handles_cases).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(person(p.id))}</option>`).join('');
}
const PLAN_FIELDS = (v = {}) => `
  <div class="row2"><label class="f"><span>الأتعاب (ريال)</span><input class="in" type="number" name="fees" min="0" step="100" value="${v.fees ?? ''}" required></label>
  <label class="f"><span>الدفعة الأولى</span><input class="in" type="number" name="first_pay" min="0" step="100" value="${v.first_pay ?? ''}"></label></div>
  <label class="f"><span>طريقة سداد الباقي</span><div class="seg">${Object.entries(PLAN).map(([k, l], i) => `<label><input type="radio" name="plan_type" value="${k}" ${(v.plan_type || 'monthly') === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></label>
  <label class="f" data-rest><span>عدد الأقساط الباقية</span><input class="in" type="number" name="rest_count" min="0" max="24" value="${v.rest_count ?? 2}"></label>`;
function planToggle(card) {
  const upd = () => { const p = $('input[name=plan_type]:checked', card)?.value; $('[data-rest]', card).hidden = p !== 'monthly'; };
  $$('input[name=plan_type]', card).forEach(r => r.onchange = upd); upd();
}

function newCase() {
  const card = sheet({
    title: '📁 ملف قضية جديد', okText: 'إنشاء الملف', body: `
    <label class="f"><span>اسم العميل</span><input class="in" name="client_name" required placeholder="فرد أو منشأة"></label>
    <div class="row2"><label class="f"><span>نوع العميل</span><select class="in" name="client_kind"><option>فرد</option><option>منشأة</option></select></label>
    <label class="f"><span>الجوال</span><input class="in" type="tel" name="phone" placeholder="05xxxxxxxx"></label></div>
    <div class="row2"><label class="f"><span>نوع القضية</span><select class="in" name="case_type">${['عمالية', 'تجارية', 'أحوال شخصية', 'جزائية', 'إدارية', 'عقارية', 'تنفيذ', 'استشارة'].map(x => `<option>${x}</option>`).join('')}</select></label>
    <label class="f"><span>المحكمة</span><input class="in" name="court"></label></div>
    <label class="f"><span>موضوع القضية</span><input class="in" name="subject" placeholder="وصف مختصر"></label>
    ${PLAN_FIELDS()}
    <small class="muted">بعد الإنشاء: يوقّع العميل العقد ← يُسند لمحامٍ ← تبدأ المتابعة. وتصل التنبيهات تلقائياً.</small>`,
    ok: async d => {
      need(d.client_name, 'اكتب اسم العميل'); need(d.fees, 'اكتب الأتعاب');
      if (+d.first_pay > +d.fees) throw new Error('الدفعة الأولى أكبر من الأتعاب');
      const id = await rpc('create_case', { p: d });
      toast('تم إنشاء الملف ✓'); location.hash = '#/case/' + id;
    }
  });
  planToggle(card);
}

/* ============ صفحة القضية ============ */
PAGES.case = async (pg, id) => {
  const c = await q(sb.from('cases').select(CASE_SEL).eq('id', id).maybeSingle());
  if (!c) { title('القضية'); pg.innerHTML = '<div class="card"><div class="empty"><b>🔒</b>القضية غير موجودة أو ليست ضمن صلاحياتك</div></div>'; return; }
  title(label(c));
  const fin = isFin();
  const [sess, tasks, ev, f, inst, pays, mon] = await Promise.all([
    q(sb.from('sessions').select('*').eq('case_id', id).order('starts_at', { ascending: false })),
    q(sb.from('tasks').select('*').eq('case_id', id).order('status').order('due_date')),
    q(sb.from('case_events').select('*').eq('case_id', id).order('created_at', { ascending: false })),
    fin ? q(sb.from('case_finance').select('*').eq('case_id', id).maybeSingle()) : null,
    fin ? q(sb.from('installments').select('*').eq('case_id', id).order('seq')) : [],
    fin ? q(sb.from('payments').select('*').eq('case_id', id).order('paid_on', { ascending: false })) : [],
    fin ? q(sb.from('v_case_money').select('*').eq('case_id', id).maybeSingle()) : null
  ]);
  const r = S.me.role, mineC = c.lawyer_id === S.me.id || c.assistant_id === S.me.id;
  const canWork = isOffice() || mineC, open = c.status !== 'closed';
  const ag = c.agency_exp ? days(c.agency_exp) : null;
  const pending = sess.filter(s => s.status === 'scheduled' && new Date(s.starts_at) < new Date());
  // أزرار حسب الدور والحالة — الخطوة التالية أولاً
  const B = [];
  if (c.status === 'awaiting_sign' && fin) B.push(['sign', '✍️ تم توقيع العقد', 'gold']);
  if ((r === 'gm' || r === 'mgr') && open && c.status !== 'awaiting_sign') B.push(['assign', c.lawyer_id ? '🔄 تحويل لمحامٍ آخر' : '👤 إسناد لمحامٍ', c.lawyer_id ? 'ghost' : 'gold']);
  if (canWork && open && c.lawyer_id) { B.push(['sess', '⚖️ موعد جلسة', '']); B.push(['task', '📌 مهمة', 'soft']); B.push(['agency', '📄 الوكالة', 'soft']); }
  if (fin && open) B.push(['pay', '💰 تسجيل سداد', 'soft']);
  if (isOffice() && c.status === 'active') B.push(['close', 'إغلاق القضية', 'ghost']);

  pg.innerHTML = `
  <section class="chead"><div class="t"><span class="badge b-gold ltr">${esc(c.file_no)}</span>${badge(c.status)}<span class="sp"></span><span class="muted" style="font-size:13px">${esc(c.case_type)}</span></div>
    <h2>${esc(c.clients.name)}</h2><div class="sub">${esc(c.subject || 'بدون وصف')}</div>
    <div class="facts">
      <div><small>المحامي</small><b>${c.lawyer_id ? esc(person(c.lawyer_id)) : '<span style="color:var(--blue)">لم يُسند بعد</span>'}</b>${c.assistant_id ? `<small>مساعد: ${esc(person(c.assistant_id))}</small>` : ''}</div>
      <div><small>الجلسة القادمة</small><b>${c.next_session_at && open ? fDT(c.next_session_at) : '—'}</b></div>
      <div><small>الوكالة</small><b>${c.agency_no ? `<span class="ltr">${esc(c.agency_no)}</span>` : '<span style="color:var(--amb)">غير مسجلة</span>'}</b>${ag !== null ? `<small style="color:${ag < 0 ? 'var(--red)' : ag <= 14 ? 'var(--amb)' : 'inherit'}">${ag < 0 ? 'منتهية' : 'تنتهي'} ${fDate(c.agency_exp)}</small>` : ''}</div>
      <div><small>العميل</small><b>${c.clients.phone ? `<a class="ltr" href="tel:${esc(c.clients.phone)}" style="color:var(--g)">${esc(c.clients.phone)}</a>` : '—'}</b><small>${esc(c.clients.kind)}${c.court ? ' · ' + esc(c.court) : ''}</small></div>
    </div>
    ${B.length ? `<div class="acts">${B.map(([k, l, cl]) => `<button class="btn ${cl}" data-a="${k}">${l}</button>`).join('')}</div>` : ''}
  </section>
  ${pending.length && canWork ? `<a class="alert red" data-res="${pending[0].id}"><span style="font-size:20px">📝</span><div class="tx"><b>سجّل نتيجة جلسة ${fDT(pending[0].starts_at)}</b><small>بعد التسجيل يُبلَّغ مدير المحامين والمساعد تلقائياً</small></div><span class="go">‹</span></a>` : ''}
  <div class="grid2">
    <div>
      <div class="card"><div class="hd"><h3>الجلسات</h3>${canWork && open && c.lawyer_id ? '<button class="btn sm soft" data-a="sess">＋ موعد</button>' : ''}</div><div class="bd">
        ${sess.length ? sess.map(s => `<div class="item" style="cursor:default"><div class="ico ${s.status === 'done' ? 'ok' : new Date(s.starts_at) < new Date() ? 'red' : 'gold'}">${s.status === 'done' ? '✓' : '⚖️'}</div>
          <div class="tx"><b>${fDT(s.starts_at)}${s.result ? ' — ' + esc(s.result) : ''}</b><small>${esc(s.court || '')}${s.internal ? ' · ' + esc(s.internal) : ''}</small>
          ${s.to_client ? `<small>للعميل: ${esc(s.to_client)}</small>` : ''}${s.client_notified ? `<small style="color:var(--ok)">✓ أُبلغ العميل (${esc(s.client_notified)})</small>` : ''}</div>
          <div class="end" style="display:flex;flex-direction:column;gap:4px">${s.status === 'scheduled' && canWork && new Date(s.starts_at) < new Date(Date.now() + 864e5) ? `<button class="btn sm" data-res="${s.id}">النتيجة</button>` : ''}
          ${s.status === 'scheduled' && fin && !s.client_notified ? `<button class="btn sm soft" data-ntf="${s.id}">📞 أُبلغ</button>` : ''}</div></div>`).join('') : '<div class="empty"><b>⚖️</b>لا توجد جلسات بعد</div>'}
      </div></div>
      <div class="card"><div class="hd"><h3>المهام</h3>${canWork && open && c.lawyer_id ? '<button class="btn sm soft" data-a="task">＋ مهمة</button>' : ''}</div><div class="bd" id="tk">
        ${tasks.length ? tasks.map(x => taskRow(x, c)).join('') : '<div class="empty"><b>📌</b>لا توجد مهام</div>'}
      </div></div>
    </div>
    <div>
      ${fin && f ? `<div class="card"><div class="hd"><h3>المالية</h3>${open ? '<button class="btn sm soft" data-a="pay">＋ سداد</button>' : ''}</div><div class="bd">
        <div class="money"><div><b>${money(mon?.fees)}</b><small>الأتعاب</small></div><div><b style="color:var(--ok)">${money(mon?.paid)}</b><small>المدفوع</small></div><div><b>${money(mon?.remaining)}</b><small>المتبقي</small></div><div><b style="color:${mon?.overdue > 0 ? 'var(--red)' : 'inherit'}">${money(mon?.overdue)}</b><small>متأخر</small></div></div>
        <div class="bar"><i style="width:${mon?.fees ? Math.min(100, mon.paid / mon.fees * 100) : 0}%"></i></div>
        <table class="t"><tr><th>الدفعة</th><th>المبلغ</th><th>الاستحقاق</th></tr>${inst.map(i => `<tr><td>${esc(i.label || 'دفعة ' + i.seq)}</td><td>${money(i.amount)}</td><td>${i.due_date ? fDate(i.due_date) : 'عند الحكم'}</td></tr>`).join('')}</table>
        ${pays.length ? `<div class="mt fw" style="font-size:14px">السدادات</div><table class="t">${pays.map(p => `<tr><td>${fDate(p.paid_on)}</td><td class="fw" style="color:var(--ok)">${money(p.amount)}</td><td>${esc(p.method)}${p.note ? ' · ' + esc(p.note) : ''}</td></tr>`).join('')}</table>` : ''}
        <small class="muted">${PLAN[f.plan_type]}</small>
      </div></div>` : ''}
      <div class="card"><div class="hd"><h3>سجل القضية</h3></div><div class="bd"><div class="tl">
        ${ev.map(e => `<div class="e"><b>${esc(e.text)}</b><small>${fDT(e.created_at)}${e.by_user ? ' · ' + esc(person(e.by_user)) : ''}</small></div>`).join('') || '<div class="muted">لا يوجد</div>'}
      </div></div></div>
    </div>
  </div>`;
  bindTaskRows($('#tk', pg));
  $$('.item[data-case]', pg).forEach(i => i.onclick = null);
  const A = {
    sign: () => sheet({ title: 'تأكيد توقيع العقد', okText: 'نعم، تم التوقيع', body: `<p>هل وقّع <b>${esc(c.clients.name)}</b> عقد الأتعاب؟</p><p class="muted">سيُنقل الملف إلى «بانتظار الإسناد» ويُبلَّغ مدير المحامين.</p>`, ok: async () => { await rpc('mark_signed', { cid: id }); toast('تم ✓ أُرسل لمدير المحامين'); reload(); } }),
    assign: () => sheet({
      title: c.lawyer_id ? 'تحويل القضية' : 'إسناد القضية', okText: c.lawyer_id ? 'تحويل' : 'إسناد', body: `
      <label class="f"><span>المحامي المسؤول</span><select class="in" name="lawyer">${lawyerOpts(c.lawyer_id)}</select></label>
      <label class="f"><span>محامٍ مساعد (اختياري)</span><select class="in" name="assistant">${lawyerOpts(c.assistant_id, true)}</select></label>
      <small class="muted">${c.lawyer_id ? 'المهام المفتوحة تنتقل للمحامي الجديد، ويُطلب من المساعد إبلاغ العميل.' : 'يصل للمحامي تنبيه ومهمة تسجيل الوكالة خلال 3 أيام.'}</small>`,
      ok: async d => { need(d.lawyer, 'اختر المحامي'); if (d.lawyer === d.assistant) throw new Error('المساعد نفس المحامي'); await rpc('assign_case', { cid: id, lawyer: d.lawyer, assistant: d.assistant || null }); toast('تم ✓'); reload(); }
    }),
    sess: () => sheet({
      title: 'موعد جلسة', okText: 'حفظ الموعد', body: `
      <label class="f"><span>التاريخ والوقت</span><input class="in" type="datetime-local" name="at" required></label>
      <label class="f"><span>المحكمة / الدائرة</span><input class="in" name="court" value="${esc(c.court || '')}"></label>
      <small class="muted">يظهر الموعد في التقويم ويُطلب من المساعد إبلاغ العميل.</small>`,
      ok: async d => { need(d.at, 'حدد الموعد'); await rpc('add_session', { cid: id, at_time: toISO(d.at), court_name: d.court || null, src: 'من البوابة' }); toast('تمت إضافة الجلسة ✓'); reload(); }
    }),
    task: () => sheet({
      title: 'مهمة جديدة', okText: 'إضافة', body: `
      <label class="f"><span>المطلوب</span><input class="in" name="t" required placeholder="مثال: تقديم مذكرة رد"></label>
      <div class="row2"><label class="f"><span>الموعد</span><input class="in" type="date" name="due" value="${addDays(today(), 3)}" required></label>
      <label class="f"><span>المسؤول</span><select class="in" name="who" ${r === 'lawyer' ? 'disabled' : ''}>${S.team.filter(p => p.active).map(p => `<option value="${p.id}" ${p.id === (r === 'lawyer' ? S.me.id : c.lawyer_id) ? 'selected' : ''}>${esc(person(p.id))}</option>`).join('')}</select></label></div>`,
      ok: async d => { need(d.t, 'اكتب المهمة'); await rpc('add_task', { cid: id, title_txt: d.t, due: d.due, assignee: r === 'lawyer' ? S.me.id : d.who, sid: null }); toast('تمت إضافة المهمة ✓'); reload(); }
    }),
    agency: () => sheet({
      title: 'بيانات الوكالة', okText: 'حفظ', body: `
      <label class="f"><span>رقم الوكالة</span><input class="in ltr" style="width:100%" name="no" value="${esc(c.agency_no || '')}" inputmode="numeric" required></label>
      <label class="f"><span>تاريخ الانتهاء</span><input class="in" type="date" name="exp" value="${c.agency_exp || ''}" required></label>
      <small class="muted">ينبّهك النظام قبل انتهائها بـ 14 يوماً.</small>`,
      ok: async d => { need(d.no, 'اكتب رقم الوكالة'); need(d.exp, 'حدد تاريخ الانتهاء'); await rpc('set_agency', { cid: id, ag_no: d.no, ag_exp: d.exp }); toast('تم ✓'); reload(); }
    }),
    pay: () => sheet({
      title: 'تسجيل سداد', okText: 'تسجيل', body: `
      ${mon ? `<div class="alert gold" style="cursor:default"><div class="tx"><b>المتبقي ${money(mon.remaining)} ريال</b><small>${mon.overdue > 0 ? 'منها متأخر ' + money(mon.overdue) : 'لا توجد متأخرات'}</small></div></div>` : ''}
      <div class="row2"><label class="f"><span>المبلغ</span><input class="in" type="number" name="amt" min="1" value="${mon?.overdue > 0 ? mon.overdue : ''}" required></label>
      <label class="f"><span>التاريخ</span><input class="in" type="date" name="d" value="${today()}"></label></div>
      <label class="f"><span>الطريقة</span><div class="seg">${['تحويل', 'نقدي', 'شبكة', 'أخرى'].map((m, i) => `<label><input type="radio" name="m" value="${m}" ${i ? '' : 'checked'}><span>${m}</span></label>`).join('')}</div></label>
      <label class="f"><span>ملاحظة</span><input class="in" name="n"></label>`,
      ok: async d => { if (!(+d.amt > 0)) throw new Error('اكتب المبلغ'); await rpc('add_payment', { cid: id, amt: +d.amt, paid: d.d, meth: d.m, note_txt: d.n || null }); toast('تم تسجيل السداد ✓'); reload(); }
    }),
    close: () => sheet({ title: 'إغلاق القضية', okText: 'إغلاق', danger: true, body: `<p>إغلاق قضية <b>${esc(label(c))}</b>؟</p><p class="muted">تبقى محفوظة في «مغلقة» ويمكن الرجوع لها.</p>`, ok: async () => { await rpc('close_case', { cid: id }); toast('أُغلقت القضية'); reload(); } })
  };
  $$('[data-a]', pg).forEach(b => b.onclick = () => A[b.dataset.a]());
  $$('[data-res]', pg).forEach(b => b.onclick = () => sessionResult(sess.find(s => s.id === b.dataset.res), c));
  $$('[data-ntf]', pg).forEach(b => b.onclick = () => sheet({
    title: 'إبلاغ العميل', okText: 'تم الإبلاغ', body: `<p>كيف أبلغت <b>${esc(c.clients.name)}</b> بموعد الجلسة؟</p><div class="seg">${['اتصال', 'واتساب', 'رسالة نصية'].map((m, i) => `<label><input type="radio" name="how" value="${m}" ${i ? '' : 'checked'}><span>${m}</span></label>`).join('')}</div>`,
    ok: async d => { await rpc('mark_client_notified', { sid: b.dataset.ntf, how: d.how }); toast('تم ✓'); reload(); }
  }));
};

function sessionResult(s, c) {
  const card = sheet({
    title: 'نتيجة الجلسة', okText: 'حفظ وإبلاغ', body: `
    <div class="muted" style="margin-bottom:10px">${esc(label(c))} · ${fDT(s.starts_at)}</div>
    <label class="f"><span>النتيجة</span><div class="seg">${['تأجيل', 'حكم', 'شطب', 'صلح', 'أخرى'].map((m, i) => `<label><input type="radio" name="res" value="${m}" ${i ? '' : 'checked'}><span>${m}</span></label>`).join('')}</div></label>
    <label class="f"><span>ما حدث (داخلي)</span><textarea class="in" name="internal" placeholder="ملخص للإدارة"></textarea></label>
    <label class="f"><span>ما يُبلَّغ به العميل</span><textarea class="in" name="client" placeholder="بصيغة مناسبة للعميل" style="min-height:64px"></textarea></label>
    <label class="f" data-next><span>الجلسة القادمة (إن وجدت)</span><input class="in" type="datetime-local" name="next"></label>
    <label class="f"><span>مهمة مطلوبة قبل الجلسة القادمة (اختياري)</span><input class="in" name="task" placeholder="مثال: تقديم مذكرة"></label>
    <label class="f"><span>موعد المهمة</span><input class="in" type="date" name="due" value="${addDays(today(), 7)}"></label>`,
    ok: async d => {
      await rpc('session_result', { sid: s.id, res: d.res, internal_note: d.internal || null, client_note: d.client || null, next_at: toISO(d.next), task_title: d.task || null, task_due: d.task ? d.due : null });
      toast('تم ✓ أُبلغ مدير المحامين والمساعد'); reload();
    }
  });
}

/* ============ التقويم ============ */
PAGES.calendar = async pg => {
  title('التقويم');
  if (!S.calMonth) S.calMonth = today().slice(0, 7);
  if (!S.calSel) S.calSel = today();
  const [y, m] = S.calMonth.split('-').map(Number);
  const first = `${S.calMonth}-01`, startDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=الأحد
  const gridStart = addDays(first, -startDow), gridEnd = addDays(gridStart, 41);
  const [sess, tasks, cases] = await Promise.all([
    q(sb.from('sessions').select('id,case_id,starts_at,court,status,result').gte('starts_at', gridStart + 'T00:00:00+03:00').lte('starts_at', gridEnd + 'T23:59:59+03:00').order('starts_at')),
    q(sb.from('tasks').select('id,case_id,title,due_date,status,assignee_id').gte('due_date', gridStart).lte('due_date', gridEnd).order('due_date')),
    loadCases(true)
  ]);
  const C = Object.fromEntries(cases.map(c => [c.id, c]));
  const who = S.calWho;
  const okCase = id => !who || C[id]?.lawyer_id === who || C[id]?.assistant_id === who;
  const S2 = sess.filter(s => C[s.case_id] && okCase(s.case_id));
  const T2 = tasks.filter(t => C[t.case_id] && (S.me.role === 'lawyer' || S.me.role === 'coord' ? t.assignee_id === S.me.id : (!who || t.assignee_id === who)));
  const by = {}; S2.forEach(s => (by[dkey(s.starts_at)] ||= { s: [], t: [] }).s.push(s)); T2.forEach(t => (by[t.due_date] ||= { s: [], t: [] }).t.push(t));
  const monthName = fmt(first + 'T12:00:00Z', { month: 'long', year: 'numeric' });
  const wd = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const k = addDays(gridStart, i), e = by[k] || { s: [], t: [] }, items = [...e.s.map(s => ['s', s]), ...e.t.map(t => ['t', t])];
    cells += `<div class="d ${k.slice(0, 7) !== S.calMonth ? 'out' : ''} ${k === today() ? 'today' : ''} ${k === S.calSel ? 'sel' : ''}" data-k="${k}"><span class="n">${+k.slice(8)}</span>
      ${items.slice(0, 3).map(([ty, x]) => ty === 's' ? `<span class="ev ${x.status === 'done' ? 'done' : ''}">${fTime(x.starts_at)} ${esc(C[x.case_id].clients.name.split(' ')[0])}</span>` : `<span class="ev task ${x.status === 'done' ? 'done' : ''}">📌 ${esc(x.title)}</span>`).join('')}
      ${items.length > 3 ? `<span class="more">+${items.length - 3}</span>` : ''}
      <span class="dots">${e.s.map(() => '<i></i>').join('')}${e.t.map(() => '<i class="task"></i>').join('')}</span></div>`;
  }
  const sel = by[S.calSel] || { s: [], t: [] };
  pg.innerHTML = `
    <div class="toolbar">${isOffice() ? `<select class="in" id="cw" style="max-width:260px"><option value="">كل المحامين</option>${S.team.filter(p => p.handles_cases && p.active).map(p => `<option value="${p.id}" ${p.id === who ? 'selected' : ''}>${esc(person(p.id))}</option>`).join('')}</select>` : `<span class="muted">جلساتك ومهامك فقط</span>`}
      <span class="sp"></span><span class="badge b-active">⚖️ جلسة</span><span class="badge b-gold">📌 مهمة</span></div>
    <div class="card"><div class="bd" style="padding-top:12px">
      <div class="cal-h"><button class="iconbtn" id="pm" aria-label="السابق">→</button><h3>${monthName}</h3><button class="iconbtn" id="nm" aria-label="التالي">←</button><button class="btn sm soft" id="tm">اليوم</button></div>
      <div class="cal">${wd.map(w => `<div class="wd">${matchMedia('(max-width:700px)').matches ? w.slice(0, 2).replace('ال', '') : w}</div>`).join('')}${cells}</div>
    </div></div>
    <div class="card"><div class="hd"><h3>${fmt(S.calSel + 'T12:00:00Z', { weekday: 'long', day: 'numeric', month: 'long' })}</h3></div><div class="bd" id="dl">
      ${sel.s.map(s => { const c = C[s.case_id]; return `<a class="item" href="#/case/${c.id}"><div class="ico ${s.status === 'done' ? 'ok' : 'gold'}">⚖️</div><div class="tx"><b>${fTime(s.starts_at)} — ${esc(label(c))}</b><small>${esc(s.court || '')}${s.result ? ' · ' + esc(s.result) : ''}</small></div><div class="end"><span class="badge b-gold">${esc(short(c.lawyer_id))}</span></div></a>`; }).join('')}
      ${sel.t.map(t => taskRow(t, C[t.case_id])).join('')}
      ${!sel.s.length && !sel.t.length ? '<div class="empty"><b>☕</b>لا شيء في هذا اليوم</div>' : ''}
    </div></div>`;
  const mv = n => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); S.calMonth = d.toISOString().slice(0, 7); reload(); };
  $('#pm', pg).onclick = () => mv(-1); $('#nm', pg).onclick = () => mv(1);
  $('#tm', pg).onclick = () => { S.calMonth = today().slice(0, 7); S.calSel = today(); reload(); };
  const cw = $('#cw', pg); if (cw) cw.onchange = () => { S.calWho = cw.value; reload(); };
  $$('.cal .d', pg).forEach(d => d.onclick = () => { S.calSel = d.dataset.k; if (d.dataset.k.slice(0, 7) !== S.calMonth) S.calMonth = d.dataset.k.slice(0, 7); reload(); });
  bindTaskRows($('#dl', pg));
};

/* ============ المهام ============ */
PAGES.tasks = async pg => {
  title('المهام');
  const [tasks, cases] = await Promise.all([
    q(sb.from('tasks').select('*').or(`status.eq.open,done_at.gte.${addDays(today(), -14)}`).order('due_date')),
    loadCases(true)
  ]);
  const C = Object.fromEntries(cases.map(c => [c.id, c]));
  const tabs = isOffice() && S.me.role !== 'coord' ? [['mine', 'مهامي'], ['all', 'كل المهام']] : [['mine', 'مهامي']];
  if (!tabs.find(t => t[0] === S.taskTab)) S.taskTab = 'mine';
  const list = tasks.filter(t => S.taskTab === 'all' || t.assignee_id === S.me.id);
  const t0 = today(), open = list.filter(t => t.status === 'open');
  const G = [['متأخرة', open.filter(t => t.due_date < t0)], ['اليوم', open.filter(t => t.due_date === t0)], ['هذا الأسبوع', open.filter(t => t.due_date > t0 && t.due_date <= addDays(t0, 7))], ['لاحقاً', open.filter(t => t.due_date > addDays(t0, 7))], ['أُنجزت مؤخراً', list.filter(t => t.status === 'done').reverse()]];
  pg.innerHTML = `${tabs.length > 1 ? `<div class="chips" style="margin:6px 0 12px">${tabs.map(([k, l]) => `<button class="chip ${k === S.taskTab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>` : ''}
    ${open.length ? '' : '<div class="allgood" style="margin:6px 0 16px">🎉 لا توجد مهام مفتوحة</div>'}
    ${G.filter(g => g[1].length).map(([h, l]) => `<div class="card"><div class="hd"><h3>${h} <span class="muted" style="font-weight:500">(${l.length})</span></h3></div><div class="bd">${l.map(t => taskRow(t, C[t.case_id])).join('')}</div></div>`).join('')}
    <p class="muted" style="font-size:13px">لإضافة مهمة افتح القضية واضغط «＋ مهمة».</p>`;
  $$('[data-t]', pg).forEach(b => b.onclick = () => { S.taskTab = b.dataset.t; reload(); });
  bindTaskRows(pg);
};

/* ============ المالية ============ */
PAGES.money = async pg => {
  title('المالية');
  if (!isFin()) { pg.innerHTML = '<div class="card"><div class="empty"><b>🔒</b>هذه الصفحة للمدير العام والمساعد الإداري</div></div>'; return; }
  const [mon, cases, pays, quotes] = await Promise.all([
    loadMoney(), loadCases(true),
    q(sb.from('payments').select('*').order('paid_on', { ascending: false }).limit(15)),
    q(sb.from('quotes').select('*').order('created_at', { ascending: false }).limit(30))
  ]);
  const C = Object.fromEntries(cases.map(c => [c.id, c]));
  const sum = k => mon.reduce((a, m) => a + Number(m[k] || 0), 0);
  const month = today().slice(0, 7), thisM = pays.filter(p => p.paid_on.startsWith(month)).reduce((a, p) => a + +p.amount, 0);
  const overdue = mon.filter(m => m.overdue > 0).sort((a, b) => b.overdue - a.overdue);
  const QS = { pending: ['معلّق', 'b-sign'], accepted: ['مقبول', 'b-active'], rejected: ['مرفوض', 'b-closed'] };
  pg.innerHTML = `
    <div class="kpis">
      <div class="kpi"><div class="n">${money(sum('fees'))}</div><div class="l">إجمالي الأتعاب</div></div>
      <div class="kpi"><div class="n" style="color:var(--ok)">${money(sum('paid'))}</div><div class="l">المحصّل</div></div>
      <div class="kpi"><div class="n">${money(sum('remaining'))}</div><div class="l">المتبقي على العملاء</div></div>
      <div class="kpi ${overdue.length ? 'bad' : ''}"><div class="n">${money(sum('overdue'))}</div><div class="l">متأخرات</div></div>
    </div>
    <div class="grid2">
      <div>
        <div class="card"><div class="hd"><h3>دفعات متأخرة</h3></div><div class="bd">
          ${overdue.length ? overdue.map(m => { const c = C[m.case_id]; return c ? `<a class="item" href="#/case/${c.id}"><div class="ico red">💰</div><div class="tx"><b>${esc(label(c))}</b><small>المتبقي ${money(m.remaining)} · الجوال <span class="ltr">${esc(c.clients.phone || '—')}</span></small></div><div class="end fw" style="color:var(--red)">${money(m.overdue)}</div></a>` : ''; }).join('') : '<div class="allgood">✓ لا توجد متأخرات</div>'}
        </div></div>
        <div class="card"><div class="hd"><h3>آخر السدادات</h3><span class="muted" style="font-size:13px">هذا الشهر: <b style="color:var(--ok)">${money(thisM)}</b></span></div><div class="bd">
          ${pays.length ? pays.map(p => { const c = C[p.case_id]; return `<a class="item" href="#/case/${p.case_id}"><div class="ico ok">✓</div><div class="tx"><b>${c ? esc(label(c)) : ''}</b><small>${fDate(p.paid_on)} · ${esc(p.method)}</small></div><div class="end fw" style="color:var(--ok)">${money(p.amount)}</div></a>`; }).join('') : '<div class="empty">لا توجد سدادات</div>'}
        </div></div>
      </div>
      <div class="card"><div class="hd"><h3>عروض الأسعار</h3><button class="btn sm" id="nq">＋ عرض سعر</button></div><div class="bd">
        ${quotes.length ? quotes.map(x => `<div class="item" style="cursor:default"><div class="ico gold">📄</div><div class="tx"><b>${esc(x.client_name)} <span class="badge ${QS[x.status][1]}">${QS[x.status][0]}</span></b><small><span class="ltr">${esc(x.quote_no)}</span> · ${esc(x.case_type)} · ${money(x.fees)} ريال</small></div>
          <div class="end" style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end"><button class="btn sm ghost" data-pq="${x.id}" title="طباعة">🖨️</button>${x.status === 'pending' ? `<button class="btn sm" data-acc="${x.id}">قبول</button><button class="btn sm danger" data-rej="${x.id}">رفض</button>` : x.case_id ? `<a class="btn sm soft" href="#/case/${x.case_id}">الملف</a>` : ''}</div></div>`).join('') : '<div class="empty"><b>📄</b>لا توجد عروض</div>'}
      </div></div>
    </div>`;
  $('#nq', pg).onclick = newQuote;
  $$('[data-acc]', pg).forEach(b => b.onclick = () => sheet({ title: 'قبول عرض السعر', okText: 'قبول وإنشاء ملف', body: '<p>سيُنشأ ملف قضية جديد ببيانات العرض ويُرسل للتوقيع.</p>', ok: async () => { const id = await rpc('decide_quote', { qid: b.dataset.acc, accept: true }); toast('تم إنشاء الملف ✓'); location.hash = '#/case/' + id; } }));
  $$('[data-rej]', pg).forEach(b => b.onclick = () => sheet({ title: 'رفض العرض', okText: 'رفض', danger: true, body: '<p>تأكيد رفض العميل للعرض؟</p>', ok: async () => { await rpc('decide_quote', { qid: b.dataset.rej, accept: false }); toast('تم'); reload(); } }));
  $$('[data-pq]', pg).forEach(b => b.onclick = () => printQuote(quotes.find(x => x.id === b.dataset.pq)));
};
function newQuote() {
  const card = sheet({
    title: '📄 عرض سعر جديد', okText: 'حفظ العرض', body: `
    <label class="f"><span>اسم العميل</span><input class="in" name="client_name" required></label>
    <div class="row2"><label class="f"><span>الجوال</span><input class="in" type="tel" name="phone"></label>
    <label class="f"><span>نوع القضية</span><select class="in" name="case_type">${['عمالية', 'تجارية', 'أحوال شخصية', 'جزائية', 'إدارية', 'عقارية', 'تنفيذ', 'استشارة'].map(x => `<option>${x}</option>`).join('')}</select></label></div>
    <label class="f"><span>الموضوع</span><input class="in" name="subject"></label>${PLAN_FIELDS()}`,
    ok: async d => { need(d.client_name, 'اكتب اسم العميل'); need(d.fees, 'اكتب الأتعاب'); await rpc('create_quote', { p: d }); toast('تم حفظ العرض ✓ — يمكنك طباعته'); if (S.route === 'money') reload(); else location.hash = '#/money'; }
  });
  planToggle(card);
}
function printQuote(x) {
  const s = S.set, rest = x.fees - x.first_pay;
  const w = open('', '_blank');
  w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(x.quote_no)}</title><link rel="stylesheet" href="${location.href.split('#')[0].replace(/[^/]*$/, '')}style.css"><style>
    body{background:#fff;padding:0}.pg{max-width:760px;margin:auto;padding:36px 40px}.hd{display:flex;align-items:center;gap:16px;border-bottom:3px solid ${s.brand_color};padding-bottom:16px}
    .hd img{width:70px}.hd b{font-size:22px;color:${s.brand_color};display:block}.hd span{color:${s.accent_color}}h1{color:${s.brand_color};font-size:24px;margin:26px 0 8px}
    table{width:100%;border-collapse:collapse;margin:14px 0}td{border:1px solid #e5dfd2;padding:10px 12px}td:first-child{background:#f8f5ee;width:34%;font-weight:700}.ft{margin-top:40px;color:#888;font-size:12px;border-top:1px solid #eee;padding-top:10px}
    @media print{.np{display:none}}</style></head><body><div class="pg">
    <div class="hd"><img src="mark.png"><div><b>${esc(s.office_name)}</b><span>${esc(s.city || '')}</span></div><span style="margin-right:auto;color:#888" class="ltr">${esc(x.quote_no)}</span></div>
    <h1>عرض سعر أتعاب محاماة</h1><p>التاريخ: ${fDate(x.created_at)}</p>
    <table><tr><td>العميل</td><td>${esc(x.client_name)}</td></tr><tr><td>نوع القضية</td><td>${esc(x.case_type)}</td></tr><tr><td>الموضوع</td><td>${esc(x.subject || '—')}</td></tr>
    <tr><td>إجمالي الأتعاب</td><td><b>${money(x.fees)} ريال</b></td></tr><tr><td>الدفعة الأولى</td><td>${money(x.first_pay)} ريال</td></tr>
    <tr><td>الباقي</td><td>${money(rest)} ريال — ${PLAN[x.plan_type]}${x.plan_type === 'monthly' && x.rest_count ? ' (' + x.rest_count + ' أقساط × ' + money(rest / x.rest_count) + ')' : ''}</td></tr></table>
    <p>هذا العرض صالح لمدة 15 يوماً من تاريخه.</p><div class="ft">${esc(s.credit || '')}</div>
    <p class="np" style="text-align:center"><button class="btn" onclick="print()">🖨️ طباعة / حفظ PDF</button></p></div></body></html>`);
  w.document.close();
}

/* ============ الفريق ============ */
PAGES.team = async pg => {
  title('الفريق');
  const cases = await loadCases(false);
  const cnt = id => cases.filter(c => c.lawyer_id === id).length;
  const team = await q(sb.from('profiles').select('*').order('role').order('full_name')); S.team = team;
  pg.innerHTML = `<div class="toolbar"><span class="muted">${team.filter(p => p.active).length} موظف نشط</span><span class="sp"></span>${isGM() ? '<button class="btn" id="ns">＋ موظف جديد</button>' : ''}</div>
    <div class="card"><div class="bd" style="padding-top:8px">${team.map(p => `<div class="item" style="cursor:default;${p.active ? '' : 'opacity:.5'}"><div class="av">${esc(initials(p.full_name))}</div>
      <div class="tx"><b>${esc(person(p.id))} ${p.active ? '' : '<span class="badge b-closed">موقوف</span>'}</b><small>${ROLE[p.role]} · <span class="ltr">${esc(p.email || '')}</span></small></div>
      <div class="end" style="display:flex;gap:6px;align-items:center">${p.handles_cases ? `<span class="badge b-active">${cnt(p.id)} قضية</span>` : ''}${isGM() && p.id !== S.me.id ? `<button class="btn sm ghost" data-tg="${p.id}" data-on="${p.active ? 0 : 1}">${p.active ? 'إيقاف' : 'تفعيل'}</button>` : ''}</div></div>`).join('')}</div></div>`;
  const ns = $('#ns', pg); if (ns) ns.onclick = () => sheet({
    title: 'موظف جديد', okText: 'إنشاء الحساب', body: `
    <div class="row2"><label class="f"><span>اللقب</span><select class="in" name="t"><option>أ.</option><option>د.</option><option value="">بدون</option></select></label>
    <label class="f"><span>الدور</span><select class="in" name="role">${Object.entries(ROLE).map(([k, l]) => `<option value="${k}" ${k === 'lawyer' ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <label class="f"><span>الاسم الكامل</span><input class="in" name="n" required></label>
    <label class="f"><span>البريد الإلكتروني</span><input class="in" type="email" name="e" required></label>
    <label class="f"><span>كلمة مرور مؤقتة</span><input class="in ltr" style="width:100%" name="p" value="${'Law@' + Math.floor(1000 + Math.random() * 9000)}" required><small>أرسلها للموظف، ويمكنه تغييرها من «حسابي».</small></label>`,
    ok: async d => { need(d.n, 'اكتب الاسم'); need(d.e, 'اكتب البريد'); await rpc('add_staff', { p_email: d.e, p_name: d.n, p_title: d.t, p_role: d.role, p_password: d.p }); toast('تم إنشاء الحساب ✓'); reload(); }
  });
  $$('[data-tg]', pg).forEach(b => b.onclick = async () => { try { await rpc('set_staff_active', { uid: b.dataset.tg, on_off: b.dataset.on === '1' }); toast('تم ✓'); reload(); } catch (e) { toast(e.message, 1); } });
};

/* ============ البريد ============ */
PAGES.mail = async pg => {
  title('البريد');
  const list = await q(sb.from('outbox').select('id,to_label,to_user,subject,kind,status,error,created_at,sent_at').order('id', { ascending: false }).limit(80));
  const SS = { sent: ['وصل للبريد', 'b-active'], logged: ['في البوابة', 'b-gold'], queued: ['قيد الإرسال', 'b-assign'], failed: ['تعذّر', 'b-red'] };
  const K = { notice: '🔔', morning: '🌅', evening: '🌙', monthly: '📊' };
  pg.innerHTML = `${S.set.demo_mode ? `<div class="alert gold" style="cursor:default;margin-top:6px"><span style="font-size:20px">ℹ️</span><div class="tx"><b>كل رسالة يرسلها النظام تُحفظ هنا</b><small>في النسخة التجريبية: التنبيهات تبقى داخل البوابة، وتقرير المدير العام يصل فعلياً لبريد المطوّر. عند التشغيل الفعلي تصل لكل موظف على بريده.</small></div></div>` : ''}
    <div class="card mt"><div class="hd"><h3>${isGM() ? 'كل رسائل المكتب' : 'رسائلي'}</h3><span class="muted" style="font-size:13px">${list.length}</span></div><div class="bd">
    ${list.length ? list.map(m => `<div class="item" data-m="${m.id}"><div class="ico ${m.status === 'failed' ? 'red' : m.status === 'sent' ? 'ok' : ''}">${K[m.kind] || '✉️'}</div><div class="tx"><b>${esc(m.subject)}</b><small>إلى: ${esc(m.to_label || '')} · ${ago(m.created_at)}</small></div><div class="end"><span class="badge ${SS[m.status]?.[1]}">${SS[m.status]?.[0] || m.status}</span></div></div>`).join('') : '<div class="empty"><b>📭</b>لا توجد رسائل</div>'}
    </div></div>`;
  $$('[data-m]', pg).forEach(i => i.onclick = async () => {
    const m = await q(sb.from('outbox').select('*').eq('id', i.dataset.m).single());
    const card = sheet({ title: esc(m.subject), wide: true, body: `<div class="muted" style="margin-bottom:8px;font-size:13px">إلى: ${esc(m.to_label || '')} · ${fDT(m.created_at)}${m.error ? ` · <span style="color:var(--red)">${esc(m.error)}</span>` : ''}</div><iframe class="mailf" sandbox></iframe>` });
    $('iframe', card).srcdoc = m.html;
  });
};

/* ============ الإعدادات ============ */
PAGES.settings = async pg => {
  title('الإعدادات');
  if (!isGM()) { pg.innerHTML = '<div class="card"><div class="empty"><b>🔒</b>للمدير العام فقط</div></div>'; return; }
  const s = await q(sb.from('settings').select('*').eq('id', 1).single());
  pg.innerHTML = `<div class="grid2"><form class="card" id="sf"><div class="hd"><h3>بيانات المكتب</h3></div><div class="bd">
    <label class="f"><span>اسم المكتب</span><input class="in" name="office_name" value="${esc(s.office_name)}"></label>
    <div class="row2"><label class="f"><span>الاسم المختصر</span><input class="in" name="office_short" value="${esc(s.office_short)}"></label>
    <label class="f"><span>المدينة</span><input class="in" name="city" value="${esc(s.city || '')}"></label></div>
    <div class="row2"><label class="f"><span>الهاتف</span><input class="in" type="tel" name="phone" value="${esc(s.phone || '')}"></label>
    <label class="f"><span>رقم الترخيص</span><input class="in" name="license_no" value="${esc(s.license_no || '')}"></label></div>
    <label class="f"><span>العنوان</span><input class="in" name="address" value="${esc(s.address || '')}"></label>
    <div class="row2"><label class="f"><span>اللون الأساسي</span><input class="in" type="color" name="brand_color" value="${esc(s.brand_color)}" style="padding:4px"></label>
    <label class="f"><span>اللون الثانوي</span><input class="in" type="color" name="accent_color" value="${esc(s.accent_color)}" style="padding:4px"></label></div>
    <label class="f"><span>رابط البوابة</span><input class="in ltr" style="width:100%" name="portal_url" value="${esc(s.portal_url || location.href.split('#')[0])}"><small>يظهر زر «افتح البوابة» في التقارير</small></label>
    <button class="btn">حفظ</button></div></form>
    <div class="card"><div class="hd"><h3>الأتمتة</h3></div><div class="bd">
      <div class="item" style="cursor:default"><div class="ico">🌅</div><div class="tx"><b>تقرير الصباح</b><small>8:00 ص — جلسات ومهام اليوم لكل موظف (عدا الجمعة والسبت)</small></div></div>
      <div class="item" style="cursor:default"><div class="ico">🌙</div><div class="tx"><b>تقرير المساء</b><small>6:00 م — جلسات الغد والمهام المستحقة</small></div></div>
      <div class="item" style="cursor:default"><div class="ico">📊</div><div class="tx"><b>التقرير الشهري</b><small>يوم 1 من كل شهر — للمدير العام والمساعد</small></div></div>
      <div class="item" style="cursor:default"><div class="ico">🔔</div><div class="tx"><b>التنبيهات الفورية</b><small>إسناد، جلسات، نتائج، سداد، وكالات — داخل البوابة وبالبريد</small></div></div>
      ${s.demo_mode ? `<div class="alert gold mt" style="cursor:default"><div class="tx"><b>وضع العرض مفعّل</b><small>البريد الفعلي يذهب لبريد المطوّر فقط: <span class="ltr">${esc(s.demo_email || '')}</span></small></div></div>` : ''}
    </div></div></div>`;
  $('#sf', pg).onsubmit = async e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); d.updated_at = new Date().toISOString();
    try { await q(sb.from('settings').update(d).eq('id', 1)); S.set = { ...S.set, ...d }; toast('تم الحفظ ✓'); } catch (x) { toast(cleanErr(x), 1); }
  };
};

/* ============ المزيد / حسابي ============ */
PAGES.more = async pg => {
  title('المزيد');
  const inBottom = bottomItems().map(x => x[0]);
  const D = { tasks: 'مهامك والمتأخرة', money: 'الأتعاب والسداد والعروض', team: 'الموظفون والأدوار', mail: 'كل ما أرسله النظام', settings: 'بيانات المكتب والأتمتة', calendar: 'الجلسات والمهام', cases: 'كل الملفات', home: '' };
  pg.innerHTML = `<section class="hero" style="margin-top:6px"><div style="display:flex;align-items:center;gap:12px"><div class="av" style="width:52px;height:52px;background:var(--gold);color:var(--g);font-size:18px">${esc(initials(S.me.full_name))}</div>
    <div><h2 style="font-size:20px;margin:0">${esc(person(S.me.id))}</h2><p>${ROLE[S.me.role]} · <span class="ltr">${esc(S.me.email)}</span></p></div></div></section>
    <div class="morel">${navItems().filter(x => !inBottom.includes(x[0])).map(([id, ic, t]) => `<a href="#/${id}"><div class="ico">${ic}</div><div><b>${t}</b><small>${D[id] || ''}</small></div></a>`).join('')}
      <a href="javascript:void 0" id="pw"><div class="ico">🔑</div><div><b>تغيير كلمة المرور</b><small>${S.set.demo_mode ? 'معطّل في النسخة التجريبية' : 'لحسابك'}</small></div></a>
      <a href="javascript:void 0" id="lo2"><div class="ico" style="background:var(--red2)">⎋</div><div><b>تسجيل الخروج</b><small>من هذا الجهاز</small></div></a></div>
    <p class="muted" style="text-align:center;font-size:12.5px;margin-top:26px">${esc(S.set.credit || '')}</p>`;
  $('#lo2', pg).onclick = logout;
  $('#pw', pg).onclick = () => S.set.demo_mode ? toast('معطّل في النسخة التجريبية حتى لا يتأثر بقية الزوار') : sheet({
    title: 'تغيير كلمة المرور', okText: 'تغيير', body: `<label class="f"><span>كلمة المرور الجديدة</span><input class="in" type="password" name="p" autocomplete="new-password"></label><label class="f"><span>تأكيدها</span><input class="in" type="password" name="p2" autocomplete="new-password"></label>`,
    ok: async d => { if ((d.p || '').length < 8) throw new Error('8 أحرف على الأقل'); if (d.p !== d.p2) throw new Error('غير متطابقة'); const { error } = await sb.auth.updateUser({ password: d.p }); if (error) throw error; toast('تم التغيير ✓'); }
  });
};

sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && S.me) { S.me = null; showLogin(); } });
boot().catch(e => { console.error(e); showLogin(cleanErr(e)); });
