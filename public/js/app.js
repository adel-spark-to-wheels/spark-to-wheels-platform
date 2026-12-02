import { mountSim, SIMS } from './sims.js';

const app = document.getElementById('app');
let me = null, cleanups = [];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl = (s) => esc(s).replace(/\n/g, '<br>');
const $ = (s, r = document) => r.querySelector(s);

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, { method: opts.method || 'GET', headers: opts.body ? { 'Content-Type': 'application/json' } : {}, body: opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
  let data = {}; try { data = await res.json(); } catch {}
  if (!res.ok) { const e = new Error(data.error || 'حدث خطأ'); e.status = res.status; throw e; }
  return data;
}
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 3500); }
const go = (h) => { location.hash = h; };

let curHash = null;
function shell(inner) {
  if (curHash !== null && location.hash !== curHash) throw new Error("stale-route");
  const nav = `<nav><a class="navbtn" href="#/">الرئيسية</a><a class="navbtn" href="#/lessons">الدروس</a><a class="navbtn" href="#/lab/engine">المعمل 3D</a><a class="navbtn" href="#/workshop">الورشة</a>${me ? '<a class="navbtn" href="#/me">تقدمي</a>' : ''}${me && me.role === 'admin' ? '<a class="navbtn" href="#/admin">لوحة الإدارة</a>' : ''}</nav>`;
  const user = me ? `<div class="userbox"><span>${esc(me.name)}</span><button class="btn sm" id="logout">خروج</button></div>` : `<div class="userbox"><a class="btn sm" href="#/login">دخول</a><a class="btn sm primary" href="#/register" style="box-shadow:none">حساب جديد</a></div>`;
  app.innerHTML = `<header class="top"><a class="brand" href="#/"><span class="brand-mark">ϟ</span><span>ADEL <i>AUTO</i> ACADEMY</span></a>${nav}${user}</header><main>${inner}</main><footer><b>ADEL AUTO ACADEMY</b><span>تعلّم · افهم · طبّق</span><small>منصة تعليم ميكانيكا السيارات بالعربية</small></footer>`;
  $('#logout')?.addEventListener('click', async () => { await api('/auth/logout', { method: 'POST', body: {} }); me = null; toast('تم تسجيل الخروج'); go('#/'); route(); });
}
const style = document.createElement('style');
style.textContent = '.navbtn{padding:9px 13px;border-radius:12px;text-decoration:none;color:inherit;font-weight:600}.navbtn:hover{background:#efe2c8}a.btn{text-decoration:none;display:inline-block;color:inherit}';
document.head.appendChild(style);

/* ---------------- block renderer ---------------- */
function renderBlocks(blocks) {
  return blocks.map((b, i) => {
    switch (b.t) {
      case 'h': return `<h2>${esc(b.x)}</h2>`;
      case 'p': return `<p>${nl(b.x)}</p>`;
      case 'list': return `<ul>${(b.items || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      case 'ol': return `<ol>${(b.items || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
      case 'note': return `<div class="callout note"><b>ملاحظة</b>${nl(b.x)}</div>`;
      case 'warn': return `<div class="callout warn"><b>⚠ تنبيه سلامة</b>${nl(b.x)}</div>`;
      case 'terms': return `<div class="terms">${(b.items || []).map((t) => `<div><b>${esc(t[0])}</b><span>${esc(t[1])}</span></div>`).join('')}</div>`;
      case 'flow': return `<div class="flow">${b.title ? `<div class="flow-title">${esc(b.title)}</div>` : ''}${(b.steps || []).map((s, j) => (j ? '<span class="arr">←</span>' : '') + `<span class="step">${esc(s)}</span>`).join('')}</div>`;
      case 'sim': return `<div data-sim="${esc(b.key)}"></div>`;
      case 'image': return /^https?:\/\//.test(b.url || '') ? `<figure class="fig"><img src="${esc(b.url)}" alt="${esc(b.caption || '')}" loading="lazy">${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>` : '';
      default: return '';
    }
  }).join('');
}
function mountSims(root) { root.querySelectorAll('[data-sim]').forEach((el) => cleanups.push(mountSim(el.dataset.sim, el))); }

/* ---------------- pages ---------------- */
function lessonCard(l) {
  return `<article class="lesson-card ${l.completed ? 'done' : ''}"><div class="card-top"><span class="lesson-icon">${esc(l.icon)}</span><span>${l.completed ? '<span class="pill card-badge">✓ مكتمل</span> ' : ''}${!l.published ? '<span class="pill">مسودة</span> ' : ''}<span class="pill">${esc(l.level)}</span></span></div><h3>${esc(l.title)}</h3><p>${esc(l.summary)}</p><div class="card-foot"><span>◷ ${l.minutes} دقيقة · ${l.qcount} أسئلة</span><a href="#/lesson/${encodeURIComponent(l.slug)}" class="text-btn" style="text-decoration:none;color:#a3332e;font-weight:700">افتح الدرس ←</a></div></article>`;
}
async function pageHome() {
  const { lessons } = await api('/lessons');
  shell(`<section class="hero"><div><span class="eyebrow">من المعرفة إلى الخبرة العملية</span><h1>افهم سيارتك.<br><em>وافهم ما بداخلها.</em></h1><p>منصة عربية تفاعلية لتعلّم ميكانيكا السيارات: دروس مفصلة، رسوم توضيحية، محاكاة حيّة للمحرك والتروس والفرامل والتعليق، واختبارات يُحفظ تقدمك فيها.</p><div class="actions"><a class="primary" style="text-decoration:none" href="#/lessons">ابدأ التعلّم</a>${me ? '' : '<a class="ghost primary" style="text-decoration:none;background:#fff8e9;color:#202334;box-shadow:none;border:1px solid #c7b898" href="#/register">أنشئ حسابك المجاني</a>'}</div></div><div class="hero-card"><div class="hero-icon">ϟ</div><span>LEARN · EXPLORE · REPAIR</span><b>ميكانيكا السيارات<br>بطريقة تفاعلية</b><small>${lessons.length} دروس · محاكاة تفاعلية · اختبارات</small></div></section>
  <section class="section"><div class="section-head"><div><span class="eyebrow">مختبر تفاعلي</span><h2>شاهد كيف يعمل المحرك</h2></div><span class="pill">محاكاة حيّة</span></div><div id="homesim"></div></section>
  <section class="section"><div class="section-head"><div><span class="eyebrow">مسار التعلّم</span><h2>الدروس</h2></div><a class="text-btn" href="#/lessons" style="color:#a3332e;font-weight:700;text-decoration:none">كل الدروس ←</a></div><div class="lesson-grid">${lessons.slice(0, 6).map(lessonCard).join('')}</div></section>`);
  cleanups.push(mountSim('engine', $('#homesim')));
}
async function pageLessons() {
  const { lessons } = await api('/lessons');
  const done = lessons.filter((l) => l.completed).length;
  shell(`<section class="page-intro"><span class="eyebrow">المكتبة التعليمية</span><h1>دروس ميكانيكا السيارات</h1><p>محتوى تدريجي مع المصطلحات الفنية بالعربي والإنجليزي.</p>${me ? `<div class="progress-bar"><i style="width:${lessons.length ? (done / lessons.length) * 100 : 0}%"></i></div><p class="muted">أكملت ${done} من ${lessons.length} دروس</p>` : '<p class="muted">سجّل دخولك لحفظ تقدمك في الدروس والاختبارات.</p>'}</section><div class="lesson-grid">${lessons.map(lessonCard).join('') || '<p>لا توجد دروس بعد.</p>'}</div>`);
}
async function pageLesson(slug) {
  const d = await api('/lessons/' + encodeURIComponent(slug));
  const l = d.lesson;
  shell(`<a class="back" href="#/lessons" style="text-decoration:none">→ رجوع للدروس</a><section class="detail"><span class="eyebrow">${esc(l.level)} · ${l.minutes} دقيقة</span><h1>${esc(l.icon)} ${esc(l.title)}</h1><p>${esc(l.summary)}</p><div class="prose">${renderBlocks(l.blocks)}</div>
  <div class="actions" id="lact"></div></section>
  ${d.questions.length ? `<section class="detail" id="quiz"><span class="eyebrow">اختبر فهمك</span><h2>اختبار الدرس (${d.questions.length} أسئلة)</h2>${me ? '' : '<p class="muted">سجّل دخولك لتُحفظ نتيجتك.</p>'}${d.best ? `<p class="muted">أفضل نتيجة سابقة لك: ${d.best.score} من ${d.best.total}</p>` : ''}<form id="qf">${d.questions.map((q, i) => `<div class="q-block"><h3>${i + 1}. ${esc(q.q)}</h3>${q.options.map((o, j) => `<label class="opt" data-q="${q.id}" data-o="${j}"><input type="radio" name="q${q.id}" value="${j}"> ${esc(o)}</label>`).join('')}<div class="explain" hidden></div></div>`).join('')}<button class="primary" id="qsub" type="submit">أرسل الإجابات</button></form><div id="qres"></div></section>` : ''}`);
  mountSims($('main'));
  const act = $('#lact');
  const drawAct = (c) => { act.innerHTML = me ? `<button class="primary" id="cmp">${c ? '✓ مكتمل (اضغط للإلغاء)' : 'علّم الدرس كمكتمل'}</button>` : '<a class="primary" style="text-decoration:none" href="#/login">سجّل دخولك لحفظ تقدمك</a>'; $('#cmp')?.addEventListener('click', async () => { try { const r = await api(`/lessons/${l.id}/${c ? 'uncomplete' : 'complete'}`, { method: 'POST', body: {} }); toast(r.completed ? 'تم حفظ تقدمك' : 'تم إلغاء الإكمال'); drawAct(r.completed); } catch (e) { toast(e.message, 1); } }); };
  drawAct(d.completed);
  $('#qf')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!me) { toast('سجّل دخولك أولًا', 1); return go('#/login'); }
    const answers = {};
    for (const q of d.questions) { const c = $(`input[name=q${q.id}]:checked`); if (c) answers[q.id] = +c.value; }
    if (Object.keys(answers).length < d.questions.length && !confirm('لم تجب على كل الأسئلة. هل تريد الإرسال؟')) return;
    try {
      const r = await api(`/lessons/${l.id}/quiz`, { method: 'POST', body: { answers } });
      r.review.forEach((rv) => { const box = $(`[data-q="${rv.id}"][data-o="${rv.correct}"]`); box?.classList.add('ok'); if (!rv.ok && rv.chosen !== null) $(`[data-q="${rv.id}"][data-o="${rv.chosen}"]`)?.classList.add('bad'); const ex = box?.parentElement.querySelector('.explain'); if (ex && rv.why) { ex.hidden = false; ex.textContent = rv.why; } });
      $('#qres').innerHTML = `<div class="result-box">نتيجتك: ${r.score} من ${r.total} ${r.score === r.total ? '🎉 ممتاز، تم تعليم الدرس كمكتمل' : ''}</div><button class="btn" onclick="location.reload()">أعد المحاولة</button>`;
      $('#qsub').disabled = true; toast('تم حفظ نتيجتك');
    } catch (err) { toast(err.message, 1); }
  });
}
function authPage(mode) {
  const reg = mode === 'register';
  shell(`<div class="auth-card"><h1 style="margin-top:0">${reg ? 'إنشاء حساب' : 'تسجيل الدخول'}</h1><form id="af">${reg ? '<label>الاسم<input name="name" required maxlength="80" autocomplete="name"></label>' : ''}<label>البريد الإلكتروني<input name="email" type="email" required autocomplete="email" dir="ltr"></label><label>كلمة المرور${reg ? ' (8 أحرف على الأقل)' : ''}<input name="password" type="password" required minlength="${reg ? 8 : 1}" autocomplete="${reg ? 'new-password' : 'current-password'}" dir="ltr"></label><div class="err-msg" id="aerr"></div><button class="primary">${reg ? 'إنشاء الحساب' : 'دخول'}</button></form><p class="muted">${reg ? 'لديك حساب؟ <a href="#/login">سجّل دخولك</a>' : 'ليس لديك حساب؟ <a href="#/register">أنشئ حسابًا</a>'}</p></div>`);
  $('#af').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); $('#aerr').textContent = '';
    try { const r = await api('/auth/' + (reg ? 'register' : 'login'), { method: 'POST', body: f }); me = r.user; toast('أهلًا ' + me.name); go(me.role === 'admin' && reg ? '#/admin' : '#/lessons'); route(); } catch (err) { $('#aerr').textContent = err.message; }
  });
}
async function pageMe() {
  if (!me) return go('#/login');
  const p = await api('/me/progress');
  shell(`<section class="page-intro"><span class="eyebrow">حسابي</span><h1>تقدمي في التعلّم</h1></section><div class="stat-row"><div class="stat"><span>الدروس المكتملة</span><b>${p.done} / ${p.total}</b></div><div class="stat"><span>الاختبارات المنجزة</span><b>${p.attempts.length}</b></div></div><div class="progress-bar"><i style="width:${p.total ? (p.done / p.total) * 100 : 0}%"></i></div>
  <h2>آخر نتائج الاختبارات</h2>${p.attempts.length ? `<table><tr><th>الدرس</th><th>النتيجة</th><th>التاريخ</th></tr>${p.attempts.map((a) => `<tr><td><a href="#/lesson/${encodeURIComponent(a.slug)}">${esc(a.title)}</a></td><td>${a.score} / ${a.total}</td><td dir="ltr" style="text-align:right">${esc(a.created_at)}</td></tr>`).join('')}</table>` : '<p class="muted">لم تُجرِ أي اختبار بعد.</p>'}`);
}

/* ---------------- admin ---------------- */
async function pageAdmin() {
  if (!me || me.role !== 'admin') { shell('<div class="auth-card"><h2>هذه الصفحة للمشرف فقط</h2><p><a href="#/login">سجّل الدخول بحساب المشرف</a></p></div>'); return; }
  const [{ lessons }, s] = await Promise.all([api('/lessons?all=1'), api('/admin/stats')]);
  shell(`<section class="page-intro"><span class="eyebrow">إدارة المنصة</span><h1>لوحة الإدارة</h1></section>
  <div class="stat-row"><div class="stat"><span>المستخدمون</span><b>${s.users}</b></div><div class="stat"><span>الدروس</span><b>${s.lessons}</b></div><div class="stat"><span>الأسئلة</span><b>${s.questions}</b></div><div class="stat"><span>دروس مكتملة</span><b>${s.completions}</b></div><div class="stat"><span>محاولات الاختبار</span><b>${s.attempts}</b></div></div>
  <div class="section-head"><h2>الدروس</h2><a class="btn primary" style="text-decoration:none;color:#fff" href="#/admin/new">+ درس جديد</a></div>
  <table><tr><th>#</th><th>العنوان</th><th>المستوى</th><th>الحالة</th><th>أسئلة</th><th>إجراءات</th></tr>${lessons.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.icon)} ${esc(l.title)}</td><td>${esc(l.level)}</td><td>${l.published ? 'منشور' : 'مسودة'}</td><td>${l.qcount}</td><td><div class="row-actions"><button class="btn sm" data-up="${l.id}">↑</button><button class="btn sm" data-down="${l.id}">↓</button><a class="btn sm" href="#/admin/edit/${l.id}">تعديل</a><a class="btn sm" href="#/lesson/${encodeURIComponent(l.slug)}">عرض</a><button class="btn sm danger" data-del="${l.id}" data-t="${esc(l.title)}">حذف</button></div></td></tr>`).join('')}</table>`);
  const ids = lessons.map((l) => l.id);
  app.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => { if (!confirm(`حذف الدرس «${b.dataset.t}» نهائيًا مع أسئلته وتقدم الطلاب فيه؟`)) return; try { await api('/admin/lessons/' + b.dataset.del, { method: 'DELETE' }); toast('تم الحذف'); route(); } catch (e) { toast(e.message, 1); } });
  const mv = async (id, d) => { const i = ids.indexOf(+id), j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; try { await api('/admin/lessons/order', { method: 'POST', body: { ids } }); route(); } catch (e) { toast(e.message, 1); } };
  app.querySelectorAll('[data-up]').forEach((b) => b.onclick = () => mv(b.dataset.up, -1));
  app.querySelectorAll('[data-down]').forEach((b) => b.onclick = () => mv(b.dataset.down, 1));
}

const BT = { h: 'عنوان فرعي', p: 'فقرة', list: 'قائمة نقطية', ol: 'خطوات مرقمة', terms: 'مصطلحات (إنجليزي | عربي)', flow: 'مخطط تسلسلي', note: 'ملاحظة', warn: 'تنبيه سلامة', sim: 'محاكاة تفاعلية', image: 'صورة (رابط)' };
const blank = (t) => ({ h: { t, x: '' }, p: { t, x: '' }, note: { t, x: '' }, warn: { t, x: '' }, list: { t, items: [''] }, ol: { t, items: [''] }, terms: { t, items: [['', '']] }, flow: { t, title: '', steps: ['', ''] }, sim: { t, key: 'engine' }, image: { t, url: '', caption: '' } }[t]);

async function pageEditor(idStr) {
  if (!me || me.role !== 'admin') return pageAdmin();
  let ed = { title: '', slug: '', summary: '', icon: '📘', level: 'أساسي', minutes: 10, published: 1, blocks: [], quiz: [] };
  let id = null;
  if (idStr !== 'new') {
    id = +idStr;
    const { lessons } = await api('/lessons?all=1'); const li = lessons.find((x) => x.id === id);
    if (!li) { toast('الدرس غير موجود', 1); return go('#/admin'); }
    const d = await api('/lessons/' + encodeURIComponent(li.slug));
    ed = { ...d.lesson, quiz: d.questions.map((q) => ({ q: q.q, o: q.options, c: q.correct, why: q.why })) };
  }
  shell('<div class="editor" id="ed"></div>');
  const root = $('#ed');
  const lines = (a) => (a || []).join('\n'), unlines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  function draw() {
    root.innerHTML = `<section class="page-intro"><a class="back" href="#/admin" style="text-decoration:none">→ رجوع للوحة</a><h1>${id ? 'تعديل الدرس' : 'درس جديد'}</h1></section>
    <div class="ai-panel"><h3 style="margin-top:0">🤖 المساعد الذكي</h3><p style="margin:4px 0 12px;color:#e2d6bb">اكتب موضوع الدرس وسيُنشئ مسودة كاملة (شرح + مصطلحات + مخطط + أسئلة) تراجعها وتعدلها قبل الحفظ. راجع المعلومات الفنية دائمًا قبل النشر.</p>
      <div class="cols"><label class="f">الموضوع<input id="ai-topic" placeholder="مثال: نظام التبريد في السيارة"></label><label class="f">ملاحظات للمساعد (اختياري)<input id="ai-notes" placeholder="مثال: ركز على أعطال الرادياتير"></label></div>
      <div class="add-bar"><button class="btn" id="ai-gen">✨ أنشئ درسًا كاملًا</button><button class="btn" id="ai-quiz">❓ أنشئ أسئلة من نص الدرس الحالي</button></div><div id="ai-msg" class="muted" style="color:#e2d6bb"></div></div>
    <div class="admin-panel"><div class="form-grid">
      <div class="cols"><label class="f">عنوان الدرس<input id="f-title" value="${esc(ed.title)}" maxlength="150"></label><label class="f">الرابط المختصر (إنجليزي، اختياري)<input id="f-slug" dir="ltr" value="${esc(ed.slug)}" placeholder="cooling-system"></label></div>
      <label class="f">وصف مختصر<textarea id="f-summary" maxlength="500">${esc(ed.summary)}</textarea></label>
      <div class="cols"><label class="f">الأيقونة (إيموجي)<input id="f-icon" value="${esc(ed.icon)}" maxlength="8"></label><label class="f">المستوى<select id="f-level">${['أساسي', 'متوسط', 'متقدم'].map((x) => `<option ${ed.level === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
      <div class="cols"><label class="f">المدة (دقائق)<input id="f-min" type="number" min="1" max="300" value="${ed.minutes}"></label><label class="f">الحالة<select id="f-pub"><option value="1" ${ed.published ? 'selected' : ''}>منشور</option><option value="0" ${ed.published ? '' : 'selected'}>مسودة (مخفي عن الطلاب)</option></select></label></div></div>
    <h2>محتوى الدرس</h2><div id="blocks"></div>
    <div class="add-bar">${Object.entries(BT).map(([k, v]) => `<button class="btn sm" data-add="${k}">+ ${v}</button>`).join('')}</div>
    <h2>أسئلة الاختبار</h2><div id="qs"></div><div class="add-bar"><button class="btn sm" id="addq">+ سؤال</button></div>
    <div class="err-msg" id="ederr"></div><div class="actions"><button class="primary" id="save">حفظ الدرس</button><a class="btn" href="#/admin" style="text-decoration:none">إلغاء</a></div></div>`;
    drawBlocks(); drawQs();
    root.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => { ed.blocks.push(blank(b.dataset.add)); drawBlocks(); });
    $('#addq', root).onclick = () => { ed.quiz.push({ q: '', o: ['', '', '', ''], c: 0, why: '' }); drawQs(); };
    $('#save', root).onclick = save; $('#ai-gen', root).onclick = aiGen; $('#ai-quiz', root).onclick = aiQuiz;
  }
  function drawBlocks() {
    const box = $('#blocks', root);
    box.innerHTML = ed.blocks.map((b, i) => {
      let body = '';
      if (['h', 'p', 'note', 'warn'].includes(b.t)) body = `<textarea data-i="${i}" data-k="x" rows="${b.t === 'p' ? 5 : 2}">${esc(b.x)}</textarea>${b.t === 'p' ? `<button class="btn sm" data-imp="${i}">✨ حسّن الصياغة بالذكاء الاصطناعي</button>` : ''}`;
      else if (b.t === 'list' || b.t === 'ol') body = `<textarea data-i="${i}" data-k="items" rows="4" placeholder="بند في كل سطر">${esc(lines(b.items))}</textarea>`;
      else if (b.t === 'terms') body = `<textarea data-i="${i}" data-k="terms" rows="4" placeholder="Piston | المكبس">${esc((b.items || []).map((t) => t.join(' | ')).join('\n'))}</textarea>`;
      else if (b.t === 'flow') body = `<input data-i="${i}" data-k="title" placeholder="عنوان المخطط" value="${esc(b.title)}"><textarea data-i="${i}" data-k="steps" rows="3" placeholder="خطوة في كل سطر">${esc(lines(b.steps))}</textarea>`;
      else if (b.t === 'sim') body = `<select data-i="${i}" data-k="key">${Object.entries(SIMS).map(([k, v]) => `<option value="${k}" ${b.key === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>`;
      else if (b.t === 'image') body = `<input data-i="${i}" data-k="url" dir="ltr" placeholder="https://..." value="${esc(b.url)}"><input data-i="${i}" data-k="caption" placeholder="وصف الصورة" value="${esc(b.caption)}">`;
      return `<div class="blk"><div class="blk-head"><b>${BT[b.t]}</b><span class="row-actions"><button class="btn sm" data-mv="${i}" data-d="-1">↑</button><button class="btn sm" data-mv="${i}" data-d="1">↓</button><button class="btn sm danger" data-rm="${i}">حذف</button></span></div>${body}</div>`;
    }).join('') || '<p class="muted">لا توجد كتل بعد. أضف من الأزرار أدناه أو استخدم المساعد الذكي.</p>';
    box.querySelectorAll('[data-k]').forEach((el) => el.addEventListener('input', () => {
      const b = ed.blocks[+el.dataset.i], k = el.dataset.k;
      if (k === 'items' || k === 'steps') b[k] = unlines(el.value); else if (k === 'terms') b.items = unlines(el.value).map((l) => { const [a, ...r] = l.split('|'); return [a.trim(), r.join('|').trim()]; }); else b[k] = el.value;
    }));
    box.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { ed.blocks.splice(+b.dataset.rm, 1); drawBlocks(); });
    box.querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => { const i = +b.dataset.mv, j = i + +b.dataset.d; if (j < 0 || j >= ed.blocks.length) return; [ed.blocks[i], ed.blocks[j]] = [ed.blocks[j], ed.blocks[i]]; drawBlocks(); });
    box.querySelectorAll('[data-imp]').forEach((b) => b.onclick = async () => { const i = +b.dataset.imp; b.classList.add('loading'); try { const r = await api('/admin/ai/improve', { method: 'POST', body: { text: ed.blocks[i].x } }); if (r.text) { ed.blocks[i].x = r.text; drawBlocks(); toast('تم تحسين الفقرة، راجعها'); } } catch (e) { toast(e.message, 1); b.classList.remove('loading'); } });
  }
  function drawQs() {
    const box = $('#qs', root);
    box.innerHTML = ed.quiz.map((q, i) => `<div class="blk"><div class="blk-head"><b>سؤال ${i + 1}</b><button class="btn sm danger" data-rq="${i}">حذف</button></div><input data-qi="${i}" data-f="q" placeholder="نص السؤال" value="${esc(q.q)}">${q.o.map((o, j) => `<label class="opt"><input type="radio" name="c${i}" data-qi="${i}" data-f="c" value="${j}" ${q.c === j ? 'checked' : ''} style="width:auto"><input data-qi="${i}" data-f="o" data-j="${j}" placeholder="الخيار ${j + 1}" value="${esc(o)}"></label>`).join('')}<input data-qi="${i}" data-f="why" placeholder="شرح الإجابة الصحيحة" value="${esc(q.why)}"><p class="muted" style="margin:4px 0">الدائرة المحددة هي الإجابة الصحيحة.</p></div>`).join('') || '<p class="muted">لا توجد أسئلة.</p>';
    box.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('input', () => { const q = ed.quiz[+el.dataset.qi]; if (el.dataset.f === 'o') q.o[+el.dataset.j] = el.value; else if (el.dataset.f === 'c') q.c = +el.value; else q[el.dataset.f] = el.value; }));
    box.querySelectorAll('[data-rq]').forEach((b) => b.onclick = () => { ed.quiz.splice(+b.dataset.rq, 1); drawQs(); });
  }
  const sync = () => { ed.title = $('#f-title', root).value; ed.slug = $('#f-slug', root).value; ed.summary = $('#f-summary', root).value; ed.icon = $('#f-icon', root).value; ed.level = $('#f-level', root).value; ed.minutes = +$('#f-min', root).value; ed.published = +$('#f-pub', root).value; };
  async function save() {
    sync(); $('#ederr', root).textContent = '';
    const payload = { ...ed, published: !!ed.published, blocks: ed.blocks.filter((b) => !['h', 'p', 'note', 'warn'].includes(b.t) || b.x.trim()).map((b) => (b.t === 'terms' ? { ...b, items: b.items.filter((t) => t[0] || t[1]) } : b)) };
    try {
      const r = id ? await api('/admin/lessons/' + id, { method: 'PUT', body: payload }) : await api('/admin/lessons', { method: 'POST', body: payload });
      toast('تم حفظ الدرس'); go('#/admin');
    } catch (e) { $('#ederr', root).textContent = e.message; window.scrollTo(0, document.body.scrollHeight); }
  }
  async function aiGen() {
    const topic = $('#ai-topic', root).value.trim(); if (!topic) return toast('اكتب موضوع الدرس أولًا', 1);
    sync(); if ((ed.blocks.length || ed.title) && !confirm('سيُستبدل محتوى الدرس الحالي بالمسودة المولّدة. متابعة؟')) return;
    const m = $('#ai-msg', root), btn = $('#ai-gen', root); btn.disabled = true; m.textContent = 'جارٍ إنشاء المسودة... قد يستغرق حتى دقيقة.';
    try { const r = await api('/admin/ai/lesson', { method: 'POST', body: { topic, notes: $('#ai-notes', root).value, level: ed.level } }); Object.assign(ed, { title: r.draft.title, summary: r.draft.summary, icon: r.draft.icon, minutes: r.draft.minutes, blocks: r.draft.blocks, quiz: r.draft.quiz }); draw(); $('#ai-msg', root).textContent = 'تم إنشاء المسودة. راجعها وعدّلها ثم احفظ.'; toast('تم إنشاء المسودة'); } catch (e) { m.textContent = 'تعذّر الإنشاء: ' + e.message; btn.disabled = false; }
  }
  async function aiQuiz() {
    sync(); const text = ed.blocks.map((b) => b.x || (b.items || []).map((t) => (Array.isArray(t) ? t.join(' ') : t)).join('. ') || '').join('\n').trim();
    if (!text) return toast('أضف محتوى للدرس أولًا', 1);
    const m = $('#ai-msg', root); m.textContent = 'جارٍ إنشاء الأسئلة...';
    try { const r = await api('/admin/ai/quiz', { method: 'POST', body: { text, count: 5 } }); ed.quiz = ed.quiz.concat(r.quiz); drawQs(); m.textContent = `أُضيفت ${r.quiz.length} أسئلة، راجعها قبل الحفظ.`; } catch (e) { m.textContent = 'تعذّر الإنشاء: ' + e.message; }
  }
  draw();
}

async function pageLab() {
  shell(`<section class="page-intro"><span class="eyebrow">المعمل ثلاثي الأبعاد</span><h1>محرك رباعي الأسطوانات من الداخل</h1><p>محرك بنزين 16 صمامًا بعمودي كامات علويين، بترتيب إشعال 1-3-4-2. حركة المكابس والصمامات محسوبة هندسيًا وليست رسومًا ثابتة.</p></section><div id="lab3d"><p class="muted">جارٍ تحميل المشهد…</p></div>`);
  try {
    const mod = await import('/js/engine3d.js');
    if (curHash !== location.hash) return;
    const el = $('#lab3d'); el.innerHTML = '';
    cleanups.push(mod.mountEngine3D(el));
  } catch (e) { $('#lab3d').innerHTML = '<p class="muted">تعذّر تحميل المشهد ثلاثي الأبعاد.</p>'; console.error(e); }
}
/* ---------------- router ---------------- */
let busy = false, again = false;
async function route() {
  if (busy) { again = true; return; }
  busy = true;
  try { do { again = false; await doRoute(); } while (again); } finally { busy = false; }
}
async function doRoute() {
  cleanups.forEach((f) => { try { f(); } catch {} }); cleanups = [];
  const h = location.hash || '#/'; curHash = location.hash;
  try {
    let m;
    if (h === '#/' || h === '') await pageHome();
    else if (h === '#/lessons') await pageLessons();
    else if ((m = h.match(/^#\/lesson\/(.+)$/))) await pageLesson(decodeURIComponent(m[1]));
    else if (h === '#/lab/engine') await pageLab();
    else if (h.startsWith('#/workshop') || h.startsWith('#/cert/')) { const w = await import('./workshop.js'); await w.pageWorkshop({ api, shell, esc, toast, go, me, app, cleanups }, h); }
    else if (h === '#/login') authPage('login');
    else if (h === '#/register') authPage('register');
    else if (h === '#/me') await pageMe();
    else if (h === '#/admin') await pageAdmin();
    else if (h === '#/admin/new') await pageEditor('new');
    else if ((m = h.match(/^#\/admin\/edit\/(\d+)$/))) await pageEditor(m[1]);
    else shell('<div class="auth-card"><h2>الصفحة غير موجودة</h2><a href="#/">العودة للرئيسية</a></div>');
  } catch (e) { if (e.message === "stale-route") return; shell(`<div class="auth-card"><h2>${e.status === 404 ? 'غير موجود' : 'حدث خطأ'}</h2><p>${esc(e.message)}</p><a href="#/">العودة للرئيسية</a></div>`); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
(async () => { try { me = (await api('/auth/me')).user; } catch {} route(); })();
