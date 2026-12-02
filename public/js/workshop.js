// Virtual workshop: car database, work orders, diagnostic scanner, scoring, certificate.
const STAGES = [['intake', 'استلام'], ['complaint', 'شكوى'], ['inspection', 'فحص وتشخيص'], ['test', 'إصلاح واختبار'], ['delivered', 'تسليم']];
const DIFF = ['', 'مبتدئ', 'متوسط', 'متقدم'];

export async function pageWorkshop(c, h) {
  const { api, shell, esc, toast, go, me } = c;
  let m;
  if ((m = h.match(/^#\/cert\/([A-Z0-9-]+)$/))) return pageCert(c, m[1]);
  if ((m = h.match(/^#\/workshop\/order\/(\d+)$/))) return pageOrder(c, +m[1]);
  return pageHub(c);
}

async function pageHub(c) {
  const { api, shell, esc, toast, go, me } = c;
  const [{ cars }, sc, ords] = await Promise.all([api('/workshop/cars'), me ? api('/workshop/scenarios') : { scenarios: [] }, me ? api('/workshop/orders') : { orders: [] }]);
  const carCards = cars.map((car) => `<div class="card ws-car"><h3>${esc(car.make)} ${esc(car.model)}</h3><p class="muted">${car.year_from}–${car.year_to} · ${car.fuel === 'petrol' ? 'بنزين' : car.fuel === 'diesel' ? 'ديزل' : esc(car.fuel)} · ${esc(car.engine)}</p>
    <details><summary>المواصفات والأنظمة وأكواد الأعطال (${car.dtcs.length})</summary>
    <div class="terms">${Object.entries(car.specs).map(([k, v]) => `<div><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join('')}</div>
    <p><b>أنظمة التحكم:</b> ${car.systems.map(esc).join(' · ')}</p>
    <div class="terms">${car.dtcs.map((d) => `<div><b>${esc(d.code)}</b><span>${esc(d.ar)} · ${esc(d.system)}</span></div>`).join('')}</div>
    <p class="muted">${esc(car.note)}</p></details>
    <p class="muted">${car.scenarios} سيناريو أعطال مبني لهذه السيارة.</p>
    ${me ? `<div class="ws-start"><select id="ws-sc-${car.id}">${sc.scenarios.filter((s) => s.car === car.id).map((s) => `<option value="${esc(s.id)}">${esc(s.title)} (${DIFF[s.difficulty]})</option>`).join('')}</select>
      <button class="btn primary" data-train="${car.id}">ابدأ تدريب (يسمح بالتلميحات)</button>
      <button class="btn" data-exam="${car.id}">ابدأ امتحان فني (سيارة بعطل غير معلوم)</button></div>` : '<p><a class="btn primary" href="#/login">سجّل الدخول لتبدأ</a></p>'}</div>`).join('');
  const rows = ords.orders.map((o) => `<tr><td>#${o.id}</td><td>${o.mode === 'exam' ? 'امتحان' : 'تدريب'}</td><td>${esc(o.title || '')}</td><td>${o.stage === 'delivered' ? 'سُلّمت · ' + o.score + '/100' : 'مفتوح'}</td><td><a href="#/workshop/order/${o.id}">${o.stage === 'delivered' ? 'التقرير' : 'متابعة'}</a></td></tr>`).join('');
  shell(`<section class="page"><h1>🛠️ الورشة الافتراضية</h1>
    <p>استلم السيارة، اسمع شكوى العميل، افحصها، استخدم جهاز الفحص، شخّص السبب الحقيقي، نفّذ الإصلاح، اختبر وسلّم. كل خطوة تُسجَّل وتُقيَّم. السيناريوهات والقراءات تُحسب على الخادم ولا تُرسل إجابتها للمتصفح.</p>
    <div class="callout note"><b>حالة التطوير (المرحلة 2)</b>${cars.length} سيارتان مبنيتان بالكامل (بنزين وديزل) و${cars.reduce((a, x) => a + x.scenarios, 0)} سيناريوهات أعطال، منها عطل بدون كود، وعطل خفي، وعطل في شبكة CAN. باقي الشركات والموديلات ومحركات الهجين والكهرباء وبقية السيناريوهات تُضاف في المراحل التالية، ولم تُبنَ بعد.</div>
    <h2>قاعدة بيانات السيارات</h2><div class="ws-cars">${carCards}</div>
    ${me ? `<h2>أوامر الشغل الخاصة بي</h2>${rows ? `<table class="tbl"><tr><th>#</th><th>النوع</th><th>الحالة</th><th>النتيجة</th><th></th></tr>${rows}</table>` : '<p class="muted">لا توجد أوامر شغل بعد.</p>'}` : ''}</section>`);
  c.app.querySelectorAll('[data-train],[data-exam]').forEach((b) => b.addEventListener('click', async () => {
    const car = +(b.dataset.train || b.dataset.exam); const exam = !!b.dataset.exam;
    b.disabled = true;
    try { const r = await api('/workshop/orders', { method: 'POST', body: { car_id: car, mode: exam ? 'exam' : 'training', scenario_id: exam ? undefined : c.app.querySelector('#ws-sc-' + car).value } }); go('#/workshop/order/' + r.order.id); }
    catch (e) { toast(e.message, true); b.disabled = false; }
  }));
}

async function pageOrder(c, id) {
  const { api, shell, esc, toast, go, me } = c;
  if (!me) { shell('<div class="auth-card"><h2>سجّل الدخول أولًا</h2><a class="btn primary" href="#/login">دخول</a></div>'); return; }
  let o = (await api('/workshop/orders/' + id)).order;
  let tab = o.stage === 'intake' ? 'intake' : 'scan'; let live = null; let liveCond = 'idle'; let flash = null; let startedPage = Date.now();
  const hash = location.hash;
  async function act(type, arg, extra = {}) {
    try {
      const r = await api(`/workshop/orders/${id}/act`, { method: 'POST', body: { type, arg, ...extra } });
      o = r.order; flash = r.result; if (type === 'live') live = r.result; if (type === 'deliver') { render(); return r; }
      render(); return r;
    } catch (e) { toast(e.message, true); return null; }
  }
  const stageIdx = () => STAGES.findIndex((s) => s[0] === o.stage);
  function stepper() { return `<div class="ws-steps">${STAGES.map((s, i) => `<span class="${i < stageIdx() ? 'done' : i === stageIdx() ? 'cur' : ''}">${i + 1}. ${s[1]}</span>`).join('')}</div>`; }
  function logPanel() {
    const f = o.findings.slice().reverse();
    return `<div class="card"><h3>سجل أمر الشغل (${f.length})</h3>${f.length ? f.map((x, i) => `<div class="ws-log ${i === 0 ? 'new' : ''}"><b>${esc(x.title)}</b><div>${esc(x.res)}</div></div>`).join('') : '<p class="muted">لم تسجّل أي نتائج بعد.</p>'}</div>`;
  }
  function tabs() {
    const T = [['intake', 'الاستلام'], ['safety', 'السلامة والتشغيل'], ['inspect', 'الفحص البصري'], ['scan', 'جهاز الفحص'], ['tests', 'القياسات'], ['fix', 'التشخيص والإصلاح']];
    return `<div class="ws-tabs">${T.map((t) => `<button class="btn sm ${tab === t[0] ? 'primary' : ''}" data-tab="${t[0]}">${t[1]}</button>`).join('')}</div>`;
  }
  function pane() {
    const cat = o.catalog;
    if (tab === 'intake') return `<div class="card"><h3>استلام السيارة</h3>
      <div class="ws-dash"><div><small>قراءة العداد على لوحة العدادات</small><b>${o.odometer_shown} كم</b></div><div><small>لوحة السيارة</small><b class="plate">${esc(o.plate_shown)}</b></div></div>
      <p>العميل: <b>${esc(o.customer.name)}</b></p>
      <label>العداد (كم) <input id="in-odo" type="number" value="${o.intake_done ? '' : ''}" placeholder="اكتب قراءة العداد"></label>
      <label>رقم اللوحة <input id="in-plate" placeholder="كما هو مكتوب على اللوحة"></label>
      <button class="btn primary" id="do-intake">سجّل الاستلام</button>
      <hr><h3>شكوى العميل</h3><button class="btn" id="do-complaint" ${o.stage === 'intake' ? 'disabled' : ''}>استمع لشكوى العميل</button>${o.complaint ? `<blockquote class="ws-complaint">${esc(o.complaint)}</blockquote>` : '<p class="muted">سجّل الاستلام أولًا ثم استمع للعميل.</p>'}</div>`;
    if (tab === 'safety') return `<div class="card"><h3>إجراءات السلامة</h3><div class="ws-checks">${cat.safety.map((s) => `<label><input type="checkbox" value="${s.id}" ${o.safety.includes(s.id) ? 'checked disabled' : ''}> ${esc(s.ar)}</label>`).join('')}</div>
      <button class="btn" id="do-safety">طبّق المحدد</button>
      <hr><h3>المحرك</h3><p>الحالة: <b>${o.engineOn ? 'يعمل' : 'مطفأ'}</b></p>
      <button class="btn primary" id="do-eng">${o.engineOn ? '■ إطفاء المحرك' : '▶ تشغيل المحرك'}</button>
      <button class="btn" id="do-recon">توصيل البطارية (بعد الفك)</button>
      <p class="muted">فصل البطارية مطلوب قبل تغيير أي قطعة كهربائية. لا يعمل المحرك والبطارية مفصولة.</p></div>`;
    if (tab === 'inspect') return `<div class="card"><h3>الفحص البصري</h3><div class="ws-grid">${cat.inspect.map((i) => `<button class="btn" data-insp="${i.id}">${esc(i.ar)}</button>`).join('')}</div><p class="muted">النتيجة تظهر في سجل أمر الشغل.</p></div>`;
    if (tab === 'scan') return `<div class="card ws-scanner"><div class="ws-scr"><div class="ws-scr-h">SCANNER · OBD-II · ${esc(o.car)}</div>
      <div class="ws-grid"><button class="btn sm" id="sc-dtc">قراءة الأكواد DTC</button><button class="btn sm" id="sc-ff">Freeze Frame</button><button class="btn sm" id="sc-clr">مسح الأكواد</button><button class="btn sm" id="sc-ecu">معلومات ECU</button><button class="btn sm" id="sc-can">فحص شبكة CAN</button></div>
      <h4>البيانات الحية (Live Data)</h4>
      <div class="ws-grid">${cat.conds.map((cd) => `<button class="btn sm ${liveCond === cd.id ? 'primary' : ''}" data-cond="${cd.id}">${esc(cd.ar)}</button>`).join('')}<button class="btn sm primary" id="sc-live" ${o.engineOn ? '' : 'disabled title="شغّل المحرك أولًا"'}>قراءة الآن</button></div>
      ${!o.engineOn ? '<p class="muted">شغّل المحرك من تبويب السلامة والتشغيل لقراءة البيانات الحية.</p>' : ''}
      ${live ? `<p>آخر قراءة: <b>${esc(live.condAr)}</b></p><table class="tbl ws-pids"><tr><th>المعامل</th><th>القيمة</th><th>الوحدة</th>${live.pids[0].flag ? '<th>النطاق الطبيعي</th>' : ''}</tr>${live.pids.map((p) => `<tr class="${p.flag || ''}"><td>${esc(p.ar)}</td><td><b>${p.value}</b></td><td>${esc(p.unit)}</td>${p.flag ? `<td>${p.range[0]}–${p.range[1]} ${p.flag === 'high' ? '▲ مرتفع' : p.flag === 'low' ? '▼ منخفض' : '✓'}</td>` : ''}</tr>`).join('')}</table>` : ''}
      <h4>اختبارات المشغّلات (Actuator Tests)</h4>
      <div class="ws-grid">${[1, 2, 3, 4].map((n) => `<button class="btn sm" data-act="cut${n}" ${o.engineOn ? '' : 'disabled'}>فصل الأسطوانة ${n}</button>`).join('')}<button class="btn sm" data-act="fan" ${o.engineOn ? '' : 'disabled'}>مروحة التبريد</button><button class="btn sm" data-act="idle_up" ${o.engineOn ? '' : 'disabled'}>رفع الدوران</button></div>
      </div></div>`;
    if (tab === 'tests') return `<div class="card"><h3>القياسات والاختبارات</h3><div class="ws-grid">${cat.tests.map((t) => `<button class="btn" data-test="${t.id}">${esc(t.ar)}</button>`).join('')}</div><p class="muted">بعض الاختبارات تتطلب تشغيل المحرك. النتيجة تظهر في السجل.</p></div>`;
    if (tab === 'fix') return `<div class="card"><h3>1. سجّل تشخيصك</h3><p class="muted">اختر القطعة/السبب الذي تعتقد أنه أصل العطل. لن يُكشف صحته إلا بعد تسليم السيارة.</p>
      <select id="dg">${cat.parts.map((p) => `<option value="${p.id}" ${o.diagnosis && o.diagnosis.cause === p.id ? 'selected' : ''}>${esc(p.ar)}</option>`).join('')}</select> <button class="btn primary" id="do-dg">سجّل التشخيص</button>
      ${o.diagnosis ? '<p>✔ تم تسجيل التشخيص.</p>' : ''}
      <hr><h3>2. نفّذ الإصلاح</h3><p class="muted">يلزم إطفاء المحرك. تغيير قطع دون سبب يخصم درجات.</p>
      <select id="rp">${cat.parts.map((p) => `<option value="${p.id}">${esc(p.ar)}</option>`).join('')}</select> <button class="btn" id="do-rp">استبدل القطعة</button>
      ${o.replaced.length ? `<p>القطع المستبدلة: ${o.replaced.map((p) => esc((cat.parts.find((x) => x.id === p) || {}).ar || p)).join('، ')}</p>` : ''}
      <hr><h3>3. الاختبار النهائي والتسليم</h3><p class="muted">امسح الأكواد من جهاز الفحص، شغّل المحرك، ثم نفّذ الاختبار النهائي.</p>
      <button class="btn" id="do-ft">الاختبار النهائي</button>
      <button class="btn primary" id="do-del">تسليم السيارة للعميل</button>
      ${o.mode === 'training' ? '<button class="btn sm" id="do-hint">تلميح (-3 درجات)</button>' : '<p class="muted">وضع الامتحان: لا توجد تلميحات، ولا تظهر الإجابة قبل التسليم.</p>'}</div>`;
    return '';
  }
  function report() {
    const r = o.report;
    return `<section class="page"><h1>تقرير أمر الشغل #${o.id}</h1>
      <div class="callout ${r.passed ? 'note' : 'warn'}"><b>${r.passed ? '✅ اجتزت' : '❌ لم تجتز'}</b>الدرجة ${r.score}/100 (حد النجاح ${r.passMark}) · الوقت ${r.minutes} د${r.cert ? ` · <a href="#/cert/${r.cert}">عرض شهادة الإنجاز التدريبي ${r.cert}</a>` : o.mode !== 'exam' ? ' · شهادة الإنجاز التدريبي تُصدر في وضع الامتحان فقط' : ''}</div>
      <h3>السبب الحقيقي</h3><p><b>${esc(r.cause.ar)}</b></p><p>${esc(r.cause.why)}</p><p>تشخيصك: <b>${esc(r.yourDiagnosis || 'لم تسجل تشخيصًا')}</b> · القطعة الصحيحة: <b>${esc(r.cause.correctPart)}</b></p>
      <h3>تقييم كل خطوة</h3><table class="tbl"><tr><th>البند</th><th>الدرجة</th><th>ملاحظة</th></tr>${r.rows.map((x) => `<tr><td>${esc(x.label)}</td><td>${x.got}/${x.max}</td><td>${esc(x.note || '')}</td></tr>`).join('')}${r.penalties.map((x) => `<tr class="high"><td>${esc(x.label)}</td><td>${x.pts}</td><td></td></tr>`).join('')}</table>
      <h3>سجل ما نفّذته</h3>${o.findings.map((x) => `<div class="ws-log"><b>${esc(x.title)}</b><div>${esc(x.res)}</div></div>`).join('')}
      <p><a class="btn primary" href="#/workshop">العودة للورشة</a></p></section>`;
  }
  function render() {
    if (location.hash !== hash) return;
    if (o.stage === 'delivered') { shell(report()); return; }
    shell(`<section class="page"><a href="#/workshop">→ الورشة</a><h1>أمر شغل #${o.id} · ${esc(o.car)} <small>${o.mode === 'exam' ? '(امتحان)' : '(تدريب)'}</small></h1>${stepper()}${tabs()}<div class="ws-cols">${pane()}${logPanel()}</div></section>`);
    const A = c.app; const q = (s) => A.querySelector(s);
    A.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
    q('#do-intake')?.addEventListener('click', () => act('intake', '', { odometer: q('#in-odo').value, plate: q('#in-plate').value }));
    q('#do-complaint')?.addEventListener('click', () => act('complaint'));
    q('#do-safety')?.addEventListener('click', () => act('safety', '', { items: [...A.querySelectorAll('.ws-checks input:checked:not(:disabled)')].map((i) => i.value) }));
    q('#do-eng')?.addEventListener('click', () => act(o.engineOn ? 'stop' : 'start'));
    q('#do-recon')?.addEventListener('click', () => act('reconnect_battery'));
    A.querySelectorAll('[data-insp]').forEach((b) => b.addEventListener('click', () => act('inspect', b.dataset.insp)));
    A.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', () => act('test', b.dataset.test)));
    A.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act('actuator', b.dataset.act)));
    A.querySelectorAll('[data-cond]').forEach((b) => b.addEventListener('click', () => { liveCond = b.dataset.cond; render(); }));
    q('#sc-dtc')?.addEventListener('click', () => act('scan_dtc'));
    q('#sc-ff')?.addEventListener('click', () => act('freeze'));
    q('#sc-clr')?.addEventListener('click', () => { if (confirm('مسح الأكواد يمسح أيضًا بيانات Freeze Frame. متأكد؟')) act('clear_dtc'); });
    q('#sc-ecu')?.addEventListener('click', () => act('ecu'));
    q('#sc-can')?.addEventListener('click', () => act('can_scan'));
    q('#sc-live')?.addEventListener('click', () => act('live', liveCond));
    q('#do-dg')?.addEventListener('click', () => act('diagnose', '', { cause: q('#dg').value }));
    q('#do-rp')?.addEventListener('click', () => { const sel = q('#rp'); if (confirm('استبدال: ' + sel.options[sel.selectedIndex].text + ' ؟')) act('replace', '', { part: sel.value }); });
    q('#do-ft')?.addEventListener('click', () => act('final_test'));
    q('#do-hint')?.addEventListener('click', () => act('hint'));
    q('#do-del')?.addEventListener('click', async () => {
      const force = !o.replaced.length;
      if (!confirm(force ? 'لم تنفّذ أي إصلاح. تسليم السيارة الآن سينهي أمر الشغل بدرجة منخفضة. متأكد؟' : 'تسليم السيارة وإنهاء أمر الشغل وكشف النتيجة؟')) return;
      await act('deliver', '', { force });
    });
  }
  render();
}

async function pageCert(c, code) {
  const { api, shell, esc } = c;
  let cert; try { cert = (await api('/workshop/certs/' + code)).cert; } catch { shell('<div class="auth-card"><h2>الشهادة غير موجودة</h2><p>تحقق من الرمز.</p></div>'); return; }
  shell(`<section class="page"><div class="cert"><div class="cert-in"><small>ADEL AUTO ACADEMY · محاكي تدريب</small><h1>شهادة إنجاز تدريبي</h1><p>اجتاز/ت</p><h2>${esc(cert.name)}</h2><p>امتحان التشخيص والإصلاح التدريبي في المحاكي على سيارة <b>${esc(cert.car)}</b> بدرجة <b>${cert.score}/100</b></p><p class="muted">رمز التحقق: ${esc(cert.code)} · ${esc(cert.issued_at)} UTC</p><p class="muted" style="border-top:1px solid #d9c9a5;padding-top:10px"><b>تنبيه:</b> هذه شهادة إنجاز داخل محاكي تعليمي افتراضي. ليست مؤهلًا مهنيًا معتمدًا لميكانيكي أو ورشة، ولا تصدر عن جهة اعتماد رسمية.</p></div></div></section>`);
}
