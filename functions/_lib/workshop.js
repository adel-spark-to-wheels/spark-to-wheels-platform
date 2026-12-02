import { CARS, DTC_DEFS, CAR_DTC, PIDSETS, ECU, COND_AR, PARTS, SCENARIOS } from './scenarios.js';

export const WS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS cars (id INTEGER PRIMARY KEY, make TEXT NOT NULL, model TEXT NOT NULL, year_from INTEGER NOT NULL, year_to INTEGER NOT NULL, fuel TEXT NOT NULL, engine TEXT NOT NULL, specs TEXT NOT NULL, systems TEXT NOT NULL, note TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS dtc_defs (code TEXT PRIMARY KEY, ar TEXT NOT NULL, en TEXT NOT NULL, system TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS car_dtcs (car_id INTEGER NOT NULL, code TEXT NOT NULL, PRIMARY KEY (car_id, code))`,
  `CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, car_id INTEGER NOT NULL, scenario_id TEXT NOT NULL, mode TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'intake', state TEXT NOT NULL DEFAULT '{}', log TEXT NOT NULL DEFAULT '[]', started_at INTEGER NOT NULL, finished_at INTEGER, score INTEGER, report TEXT)`,
  `CREATE TABLE IF NOT EXISTS certs (code TEXT PRIMARY KEY, user_id INTEGER NOT NULL, order_id INTEGER NOT NULL, name TEXT NOT NULL, car TEXT NOT NULL, score INTEGER NOT NULL, issued_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX IF NOT EXISTS idx_ord_user ON orders(user_id)`,
];
let seeded = false;
export async function seedWorkshop(db) {
  if (seeded) return;
  await db.batch(WS_SCHEMA.map((s) => db.prepare(s)));
  await db.batch([
    ...CARS.map((x) => db.prepare('INSERT OR REPLACE INTO cars (id,make,model,year_from,year_to,fuel,engine,specs,systems,note) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(x.id, x.make, x.model, x.year_from, x.year_to, x.fuel, x.engine, JSON.stringify(x.specs), JSON.stringify(x.systems), x.note)),
    ...DTC_DEFS.map((d) => db.prepare('INSERT OR REPLACE INTO dtc_defs (code,ar,en,system) VALUES (?,?,?,?)').bind(...d)),
    ...Object.entries(CAR_DTC).flatMap(([id, codes]) => codes.map((cd) => db.prepare('INSERT OR IGNORE INTO car_dtcs (car_id,code) VALUES (?,?)').bind(+id, cd))),
  ]);
  seeded = true;
}

const DEF = Object.fromEntries(DTC_DEFS.map((d) => [d[0], { code: d[0], ar: d[1], en: d[2], system: d[3] }]));
const fuelOf = (sc) => (CARS.find((c) => c.id === sc.car) || {}).fuel === 'diesel' ? 'diesel' : 'petrol';
const setOf = (sc) => PIDSETS[fuelOf(sc)];
const PIDX = (sc) => Object.fromEntries(setOf(sc).PIDS.map((p) => [p.id, p]));
const PETROL_ONLY = ['intake_hose', 'coil_c2', 'coil_c3', 'plugs', 'injector_c2', 'maf', 'o2', 'thermostat', 'air_filter', 'fuel_pump'];
const DIESEL_ONLY = ['fuel_filter', 'boost_hose', 'egr_valve', 'maf', 'air_filter', 'thermostat', 'fuel_pump', 'alternator', 'battery', 'can_harness'];
const PART = Object.fromEntries(PARTS.map((p) => [p.id, p]));
const SC = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));
const INSPECT_LABEL = { fuel_filter: 'فلتر الديزل (فحص خارجي)', intercooler: 'خراطيم وكلبسات الإنتركولر', harness_sill: 'ضفيرة الباب الأمامي عند عمود الباب', air_filter: 'فلتر الهواء', intake_hose: 'خراطيم السحب (نظرة عامة)', intake_hose_flex: 'خرطوم السحب بين MAF والخانق (ثني باليد)', plug_c2: 'شمعة الأسطوانة 2', plug_all: 'الشمعات الأربع', coil_wiring: 'فيشة وأسلاك الكويلات', battery_terms: 'أقطاب البطارية', oil_level: 'مستوى الزيت', coolant_level: 'مستوى سائل التبريد', belt: 'سير الدينامو' };
const TEST_LABEL_ORDER = ['fuel_restr', 'return_flow', 'boost_leak', 'can_res', 'can_volt', 'fuse', 'battery', 'coil_res', 'swap_coil', 'compression', 'fuel_press', 'inj_bal', 'smoke', 'charging', 'batt_static', 'batt_load', 'maf_test'];
const SAFETY = { handbrake: 'شد فرامل اليد ووضع الغيار في وضع الأمان', chocks: 'تثبيت العجلات بالمصدات', keyoff: 'إطفاء المحرك ونزع المفتاح قبل الفك', battery: 'فصل القطب السالب للبطارية قبل فك/تركيب أي قطعة كهربائية', ppe: 'ارتداء نظارة وقفازات الورشة' };
const PASS = 70;

// deterministic pseudo-noise from order id + counter
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const round = (v, d) => { const k = 10 ** d; return Math.round(v * k) / k; };

const DEC1 = ['adv', 'stft', 'ltft', 'rail', 'railt', 'maf'];
function livePids(sc, cond, repaired, seed, training) {
  const r = rng(seed);
  const PS = setOf(sc);
  const base = { ...PS.BASE[cond] };
  const fixed = repaired.some((p) => sc.fixes.includes(p));
  const ov = fixed ? {} : (sc.pid[cond] || {});
  const out = [];
  for (const p of PS.PIDS) {
    let v = base[p.id]; const o = ov[p.id];
    if (Array.isArray(o)) v = o[0] + (r() - 0.5) * 2 * o[1]; else if (o !== undefined) v = o;
    const dec = ['rpm', 'ect', 'iat', 'map', 'tps', 'load', 'speed', 'boost', 'egr', 'mis1', 'mis2', 'mis3', 'mis4'].includes(p.id) ? 0 : DEC1.includes(p.id) ? 1 : 2;
    if (!Array.isArray(o) && !p.id.startsWith('mis') && p.id !== 'speed') v += (r() - 0.5) * (dec === 0 ? 4 : dec === 1 ? (['rail', 'railt'].includes(p.id) ? 1.2 : 0.6) : 0.06);
    v = round(v, dec);
    const rng2 = (p.cond && p.cond[cond]) || p.ok;
    const row = { id: p.id, ar: p.ar, unit: p.unit, value: v };
    if (training) row.flag = v < rng2[0] ? 'low' : v > rng2[1] ? 'high' : 'ok';
    if (training) row.range = rng2;
    out.push(row);
  }
  return out;
}

const view = (o, sc, car, withLog = true) => {
  const st = JSON.parse(o.state || '{}');
  const log = JSON.parse(o.log || '[]');
  const v = {
    id: o.id, mode: o.mode, stage: o.stage, car: car ? `${car.make} ${car.model}` : '', car_id: o.car_id, started_at: o.started_at, finished_at: o.finished_at,
    customer: st.intake ? { name: sc.customer.name, plate: sc.customer.plate } : { name: sc.customer.name },
    odometer_shown: sc.odometer, plate_shown: sc.customer.plate,
    engineOn: !!st.engineOn, safety: st.safety || [], diagnosis: st.diagnosis || null, replaced: (st.replaced || []).map((p) => p),
    dtcsCleared: !!st.cleared, hints: st.hints || 0,
    findings: log.filter((l) => l.res).map((l) => ({ t: l.t, k: l.k, title: l.title, res: l.res })),
  };
  if (o.stage === 'delivered') { v.score = o.score; v.report = JSON.parse(o.report || 'null'); }
  if (st.complaintRead) v.complaint = sc.complaint;
  return v;
};

function scoreOrder(o, sc, st, log) {
  const acts = log.map((l) => l.k);
  const firstRepairIdx = log.findIndex((l) => l.k === 'replace');
  const before = (pred) => (firstRepairIdx < 0 ? log : log.slice(0, firstRepairIdx)).some(pred);
  const rows = []; let total = 0;
  const add = (label, max, got, note) => { rows.push({ label, max, got, note }); total += got; };
  add('تسجيل بيانات الاستلام (العداد ورقم اللوحة)', 5, st.intake && st.intake.ok ? 5 : st.intake ? 2 : 0, st.intake && st.intake.ok ? 'البيانات مطابقة' : 'بيانات الاستلام غير مطابقة للعداد/اللوحة الفعلية');
  add('الاستماع لشكوى العميل', 5, st.complaintRead ? 5 : 0, '');
  const nInsp = new Set(log.filter((l) => l.k === 'inspect' && (firstRepairIdx < 0 || log.indexOf(l) < firstRepairIdx)).map((l) => l.arg)).size;
  add('الفحص البصري قبل الإصلاح', 10, nInsp >= 3 ? 10 : nInsp >= 2 ? 7 : nInsp >= 1 ? 3 : 0, `${nInsp} عنصر تم فحصه`);
  const scanned = before((l) => l.k === 'scan_dtc');
  add('قراءة الأكواد بالجهاز قبل الإصلاح', 10, scanned ? 10 : 0, '');
  const keyUsed = log.some((l) => (l.k === 'test' && sc.key.includes(l.arg)) || (l.k === 'actuator' && sc.key.includes('cyl_cut') && String(l.arg).startsWith('cut')));
  const nTests = new Set(log.filter((l) => l.k === 'test' || l.k === 'actuator' || l.k === 'live').map((l) => l.k + ':' + l.arg)).size;
  add('اختبارات تأكيد التشخيص', 15, keyUsed ? (nTests >= 3 ? 15 : 12) : nTests >= 2 ? 5 : 0, keyUsed ? 'استخدمت اختبارًا حاسمًا' : 'لم تجرِ الاختبار الحاسم الذي يؤكد السبب');
  const dok = st.diagnosis && st.diagnosis.cause === sc.cause.id;
  add('تحديد السبب الحقيقي', 25, dok ? 25 : 0, dok ? '' : 'التشخيص المسجل غير صحيح أو غير مسجل');
  const fixed = (st.replaced || []).some((p) => sc.fixes.includes(p));
  add('تنفيذ الإصلاح الصحيح', 15, fixed ? 15 : 0, '');
  const final = log.some((l) => l.k === 'final_test' && l.ok);
  add('الاختبار النهائي بعد الإصلاح', 10, final ? 10 : 0, final ? '' : 'لم يُنفَّذ اختبار نهائي ناجح');
  const safeOk = !st.unsafe;
  add('السلامة وأسلوب العمل', 5, safeOk && (st.safety || []).length >= 3 ? 5 : safeOk ? 3 : 0, safeOk ? '' : 'لم تفصل البطارية قبل فك/تركيب قطعة كهربائية');
  // penalties
  const wrong = (st.replaced || []).filter((p) => !sc.fixes.includes(p));
  const pen = [];
  const addp = (label, v) => { if (v > 0) { pen.push({ label, pts: -v }); total -= v; } };
  addp(`تغيير قطع دون سبب (${wrong.length}): ${wrong.map((p) => (PART[p] || {}).ar || p).join('، ')}`, Math.min(30, wrong.length * 10));
  addp('البدء بتغيير القطع قبل تسجيل تشخيص', st.noDiagReplace ? 10 : 0);
  const ci = log.findIndex((l) => l.k === 'clear_dtc');
  const clearedFirst = ci >= 0 && !log.slice(0, ci).some((l) => l.k === 'scan_dtc' || l.k === 'freeze');
  addp('مسح الأكواد قبل قراءتها وتسجيل Freeze Frame (فقدان دليل)', clearedFirst ? 8 : 0);
  addp(`استخدام التلميحات (${st.hints || 0})`, Math.min(15, (st.hints || 0) * 3));
  const mins = ((o.finished_at || Date.now()) - o.started_at) / 60000;
  addp(`تجاوز الوقت المرجعي (${Math.round(mins)} د مقابل ${sc.parMin} د)`, mins > sc.parMin * 2 ? 10 : mins > sc.parMin * 1.5 ? 5 : 0);
  total = Math.max(0, Math.min(100, total));
  const passed = total >= PASS && dok && fixed && final;
  return { score: total, passed, rows, penalties: pen, minutes: Math.round(mins * 10) / 10, passMark: PASS };
}

const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const E = (m, s = 400) => J({ error: m }, s);

export async function handleWorkshop({ env, user, path, method, body }) {
  const db = env.DB;
  await seedWorkshop(db);
  if (method === 'GET' && path === '/workshop/cars') {
    const rows = (await db.prepare('SELECT * FROM cars ORDER BY make, model').all()).results;
    const dt = (await db.prepare('SELECT d.code,d.ar,d.en,d.system,c.car_id FROM car_dtcs c JOIN dtc_defs d ON d.code=c.code').all()).results;
    return J({ cars: rows.map((c) => ({ ...c, specs: JSON.parse(c.specs), systems: JSON.parse(c.systems), dtcs: dt.filter((d) => d.car_id === c.id).map(({ car_id, ...r }) => r), scenarios: SCENARIOS.filter((s) => s.car === c.id).length })) });
  }
  const certM = path.match(/^\/workshop\/certs\/([A-Z0-9-]+)$/);
  if (method === 'GET' && certM) {
    const c = await db.prepare('SELECT code,name,car,score,issued_at FROM certs WHERE code=?').bind(certM[1]).first();
    return c ? J({ cert: c }) : E('الشهادة غير موجودة', 404);
  }
  if (!user) return E('يلزم تسجيل الدخول', 401);
  if (method === 'GET' && path === '/workshop/scenarios') {
    return J({ scenarios: SCENARIOS.map((s) => ({ id: s.id, car: s.car, title: s.title, difficulty: s.difficulty })) });
  }
  if (method === 'GET' && path === '/workshop/orders') {
    const rows = (await db.prepare('SELECT id,car_id,scenario_id,mode,stage,started_at,finished_at,score FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 30').bind(user.id).all()).results;
    return J({ orders: rows.map((r) => ({ ...r, title: r.mode === 'exam' && r.stage !== 'delivered' ? 'سيارة امتحان' : (SC[r.scenario_id] || {}).title })) });
  }
  if (method === 'POST' && path === '/workshop/orders') {
    const carId = +body.car_id; const car = CARS.find((c) => c.id === carId); if (!car) return E('سيارة غير معروفة');
    const mode = body.mode === 'exam' ? 'exam' : 'training';
    const pool = SCENARIOS.filter((s) => s.car === carId);
    let sc;
    if (mode === 'exam') {
      const done = (await db.prepare("SELECT scenario_id FROM orders WHERE user_id=? AND mode='exam'").bind(user.id).all()).results.map((r) => r.scenario_id);
      const fresh = pool.filter((s) => !done.includes(s.id)); const from = fresh.length ? fresh : pool;
      sc = from[Math.floor(Math.random() * from.length)];
    } else { sc = pool.find((s) => s.id === body.scenario_id); if (!sc) return E('اختر سيناريو'); }
    const open = await db.prepare("SELECT COUNT(*) n FROM orders WHERE user_id=? AND stage!='delivered'").bind(user.id).first();
    if (open.n >= 5) return E('لديك 5 أوامر شغل مفتوحة. أنهِ بعضها أولًا.');
    const r = await db.prepare('INSERT INTO orders (user_id,car_id,scenario_id,mode,started_at) VALUES (?,?,?,?,?)').bind(user.id, carId, sc.id, mode, Date.now()).run();
    const o = await db.prepare('SELECT * FROM orders WHERE id=?').bind(r.meta.last_row_id).first();
    return J({ order: view(o, sc, car) }, 201);
  }
  const m = path.match(/^\/workshop\/orders\/(\d+)(\/act)?$/);
  if (!m) return E('غير موجود', 404);
  const o = await db.prepare('SELECT * FROM orders WHERE id=? AND user_id=?').bind(+m[1], user.id).first();
  if (!o) return E('أمر الشغل غير موجود', 404);
  const sc = SC[o.scenario_id]; const car = CARS.find((c) => c.id === o.car_id);
  if (method === 'GET' && !m[2]) {
    const v = view(o, sc, car);
    v.catalog = catalog(o, sc);
    return J({ order: v });
  }
  if (method !== 'POST' || !m[2]) return E('غير موجود', 404);
  if (o.stage === 'delivered') return E('تم تسليم السيارة وإغلاق أمر الشغل');
  const st = JSON.parse(o.state || '{}'); const log = JSON.parse(o.log || '[]');
  const training = o.mode === 'training';
  const type = String(body.type || ''); const arg = body.arg == null ? '' : String(body.arg).slice(0, 60);
  const rec = (k, title, res, extra = {}) => { log.push({ t: Date.now(), k, arg, title, res, ...extra }); };
  let result = null;
  const needIntake = () => (st.intake ? null : 'سجّل بيانات الاستلام أولًا');
  const needEngine = () => (st.engineOn ? null : 'شغّل المحرك أولًا');
  const repaired = st.replaced || [];
  const fixedNow = repaired.some((p) => sc.fixes.includes(p));
  let err = null;
  if (type === 'intake') {
    const odo = parseInt(body.odometer, 10); const plate = String(body.plate || '').replace(/\s+/g, '');
    const ok = odo === sc.odometer && plate === sc.customer.plate.replace(/\s+/g, '');
    st.intake = { ok, odometer: odo, plate: String(body.plate || '').slice(0, 30) };
    st.complaintRead = false; o.stage = 'complaint';
    rec('intake', 'استلام السيارة', `سُجّل: العداد ${isNaN(odo) ? '؟' : odo} كم، اللوحة ${st.intake.plate || '؟'}. ${ok ? 'مطابق للقراءة الفعلية.' : 'تنبيه: لا يطابق قراءة لوحة العدادات/رقم اللوحة الفعلي، راجع وصحح عند الحاجة.'}`);
    result = { ok };
  } else if ((err = needIntake())) { return E(err); }
  else if (type === 'complaint') {
    st.complaintRead = true; if (o.stage === 'complaint') o.stage = 'inspection';
    rec('complaint', 'شكوى العميل', sc.complaint); result = { complaint: sc.complaint };
  } else if (type === 'safety') {
    const items = Array.isArray(body.items) ? body.items.filter((x) => SAFETY[x]) : [];
    st.safety = [...new Set([...(st.safety || []), ...items])]; if (items.includes('battery')) st.batteryOff = true;
    rec('safety', 'إجراءات السلامة', 'تم: ' + st.safety.map((x) => SAFETY[x]).join(' · ')); result = { safety: st.safety };
  } else if (type === 'start') {
    if (st.engineOn) return E('المحرك يعمل بالفعل');
    if (st.batteryOff) return E('البطارية مفصولة. أعد توصيلها أولًا (إجراء سلامة: توصيل البطارية).');
    st.engineOn = true; rec('start', 'تشغيل المحرك', 'تم تشغيل المحرك' + (!fixedNow && sc.id === 'sc-alt' ? ' (الاستارت بطيء قليلًا)' : '') + '.'); result = { engineOn: true };
  } else if (type === 'stop') { st.engineOn = false; rec('stop', 'إطفاء المحرك', 'تم إطفاء المحرك.'); result = { engineOn: false }; }
  else if (type === 'reconnect_battery') { st.batteryOff = false; rec('reconnect', 'توصيل البطارية', 'تم توصيل القطب السالب.'); result = {}; }
  else if (type === 'inspect') {
    const txt = sc.inspect[arg]; if (!txt) return E('عنصر فحص غير معروف');
    rec('inspect', 'فحص بصري: ' + (INSPECT_LABEL[arg] || arg), txt); result = { text: txt };
  } else if (type === 'scan_dtc') {
    const codes = fixedNow && st.cleared ? [] : sc.dtcs.map((d) => ({ ...DEF[d.code], status: d.status }));
    st.scanned = true;
    rec('scan_dtc', 'قراءة الأكواد (DTC)', codes.length ? codes.map((c) => `${c.code} (${c.status === 'stored' ? 'مخزّن' : 'معلّق'}): ${c.ar}`).join(' | ') : 'لا توجد أكواد أعطال مخزّنة.'); result = { codes };
  } else if (type === 'freeze') {
    const ff = sc.freeze;
    rec('freeze', 'Freeze Frame', ff ? Object.entries(ff).map(([k, v]) => `${k}: ${v}`).join(' | ') : 'لا توجد لقطة مجمّدة (لا يوجد كود مخزّن).'); result = { freeze: ff };
  } else if (type === 'clear_dtc') {
    st.cleared = true; const stillFault = !fixedNow;
    st.returned = stillFault; // fault will come back after drive
    rec('clear_dtc', 'مسح الأكواد', 'تم مسح الأكواد وبيانات Freeze Frame من الذاكرة.' + (stillFault ? '' : ' (بعد الإصلاح)')); result = {};
  } else if (type === 'live') {
    const cond = ['idle', 'rpm2500', 'cruise'].includes(arg) ? arg : 'idle';
    if ((err = needEngine())) return E(err);
    const seed = (o.id * 7919 + log.length * 104729) >>> 0;
    const pids = livePids(sc, cond, repaired, seed, training);
    rec('live', 'البيانات الحية: ' + COND_AR[cond], pids.map((p) => `${p.ar}: ${p.value} ${p.unit}`).join(' | '), { cond }); result = { cond, condAr: COND_AR[cond], pids };
  } else if (type === 'ecu' || type === 'can_scan') {
    const E = ECU[sc.car]; const off = fixedNow ? [] : (sc.canOffline || []);
    const mods = E.modules.map(([id, ar]) => ({ id, ar, online: !off.includes(id) }));
    const nDtc = fixedNow && st.cleared ? 0 : sc.dtcs.length;
    const txt = (type === 'ecu' ? `${E.name} · البروتوكول: ${E.proto} · أكواد مخزّنة: ${nDtc} · حالة التشغيل: ${st.engineOn ? 'المحرك يعمل' : 'المفتاح على وضع التشغيل'}. ` : '') + 'وحدات الشبكة: ' + mods.map((x) => `${x.ar}: ${x.online ? 'متصلة' : 'لا تستجيب'}`).join(' | ');
    rec(type, type === 'ecu' ? 'معلومات ECU' : 'فحص شبكة CAN', txt); result = { modules: mods, proto: E.proto, name: E.name, dtcCount: nDtc };
  } else if (type === 'actuator') {
    if ((err = needEngine())) return E(err);
    if (arg.startsWith('cut')) {
      const n = +arg.replace('cut', ''); if (![1, 2, 3, 4].includes(n)) return E('أسطوانة غير صحيحة');
      const d = fixedNow ? (fuelOf(sc) === 'diesel' ? -80 : -105) : sc.cyl_cut[n];
      const idleRpm = setOf(sc).BASE.idle.rpm; const base = fixedNow ? idleRpm : (sc.pid.idle.rpm ? sc.pid.idle.rpm[0] : idleRpm);
      const txt = `فصل حقن/إشعال الأسطوانة ${n} على الدوران الخالي: السرعة من ${Math.round(base)} إلى ${Math.round(base + d)} د/د (تغيّر ${d} د/د).`;
      rec('actuator', 'اختبار فصل الأسطوانة ' + n, txt); result = { text: txt, delta: d };
    } else if (arg === 'fan') { const t = 'مروحة التبريد: عملت عند الأمر وبصوت طبيعي.'; rec('actuator', 'اختبار مروحة التبريد', t); result = { text: t }; }
    else if (arg === 'idle_up') { const t = 'رفع الدوران الخالي من الجهاز: استجاب المحرك إلى 1200 د/د بسلاسة.'; rec('actuator', 'اختبار رفع الدوران', t); result = { text: t }; }
    else return E('اختبار غير معروف');
  } else if (type === 'test') {
    const t = sc.tests[arg]; if (!t) return E('اختبار غير معروف');
    if ((arg === 'smoke' || arg === 'charging' || arg === 'inj_bal') && !st.engineOn && arg !== 'smoke') return E('شغّل المحرك لهذا الاختبار');
    let out = t.out; if (fixedNow && sc.id === 'sc-alt' && arg === 'charging') out = 'جهد الشحن 14.2 فولت على الدوران الخالي و14.3 عند 2500 د/د. طبيعي بعد الإصلاح.';
    if (fixedNow && sc.id === 'sc-vac' && arg === 'smoke') out = 'لا توجد تسريبات دخان بعد الإصلاح.';
    rec('test', t.ar, out, { dtcAfter: t.dtcAfter }); result = { text: out };
  } else if (type === 'diagnose') {
    const cause = String(body.cause || ''); if (!PART[cause]) return E('اختر سببًا من القائمة');
    st.diagnosis = { cause, at: Date.now() };
    rec('diagnose', 'تسجيل التشخيص', 'سُجّل السبب المحتمل: ' + PART[cause].ar + (training ? '' : ' (لن تظهر صحته إلا بعد التسليم)')); result = { recorded: true };
  } else if (type === 'replace') {
    const part = String(body.part || ''); if (!PART[part]) return E('قطعة غير معروفة');
    if (repaired.includes(part)) return E('تم تغيير هذه القطعة بالفعل');
    if (PART[part].electrical && !st.batteryOff) st.unsafe = true;
    if (st.engineOn) return E('أطفئ المحرك أولًا قبل فك/تركيب أي قطعة.');
    st.replaced = [...repaired, part];
    const fixedNow2 = st.replaced.some((p) => sc.fixes.includes(p));
    rec('replace', 'استبدال: ' + PART[part].ar, 'تم استبدال القطعة.' + (st.batteryOff ? '' : PART[part].electrical ? ' (تنبيه سلامة: لم تُفصل البطارية قبل العمل على قطعة كهربائية.)' : '')); result = { replaced: part };
    if (fixedNow2) st.fixedApplied = true;
    if (!st.diagnosis) st.noDiagReplace = true;
  } else if (type === 'final_test') {
    if (!st.replaced || !st.replaced.length) return E('لا يوجد إصلاح لاختباره بعد');
    if (!st.engineOn) return E('شغّل المحرك للاختبار النهائي');
    const fixedAll = st.replaced.some((p) => sc.fixes.includes(p));
    const dtcsNow = fixedAll ? [] : (st.cleared ? sc.dtcs.map((d) => d.code) : sc.dtcs.map((d) => d.code));
    const pids = livePids(sc, 'idle', st.replaced, o.id * 31 + log.length, training);
    const PX = PIDX(sc); const bad = pids.filter((p) => { const rg = (PX[p.id].cond && PX[p.id].cond.idle) || PX[p.id].ok; return p.value < rg[0] || p.value > rg[1]; });
    const ok = !!(fixedAll && st.cleared && bad.length === 0);
    const res = ok ? 'نجح الاختبار النهائي: لا أكواد، كل القراءات الحية ضمن النطاق، المحرك يدور بانتظام، لا اهتزاز ولا فقد قدرة.'
      : !fixedAll ? 'فشل الاختبار النهائي: العطل ما زال موجودًا' + (dtcsNow.length ? ' والكود عاد (' + dtcsNow.join(', ') + ').' : ' والأعراض مستمرة.')
        : !st.cleared ? 'لم تُمسح الأكواد القديمة بعد الإصلاح، امسحها ثم أعد الاختبار.' : 'بعض القراءات خارج النطاق: ' + bad.map((b) => b.ar).join('، ');
    rec('final_test', 'الاختبار النهائي', res, { ok }); result = { ok, text: res };
  } else if (type === 'hint') {
    if (!training) return E('التلميحات غير متاحة في وضع الامتحان');
    st.hints = (st.hints || 0) + 1;
    const hints = ['ابدأ بقراءة الأكواد وFreeze Frame، ثم قارن القراءات الحية بالنطاق الطبيعي.', 'الكود يشير إلى النظام المتأثر وليس دائمًا إلى القطعة التالفة. اختبر قبل أن تغيّر قطعة.', 'ابحث عن اختبار يفرّق بين سببين محتملين (مثل تبديل مكان قطعة أو قياس مباشر).'];
    const h = hints[Math.min(st.hints - 1, hints.length - 1)]; rec('hint', 'تلميح (خصم 3 درجات)', h); result = { hint: h };
  } else if (type === 'deliver') {
    if ((!st.replaced || !st.replaced.length) && !body.force) return E('لم يتم أي إصلاح بعد. يمكنك تسليم السيارة بدون إصلاح (تُحتسب النتيجة كما هي).');
    st.replaced = st.replaced || [];
    o.finished_at = Date.now(); o.stage = 'delivered';
    const rep = scoreOrder(o, sc, st, log);
    rep.cause = { ar: sc.cause.ar, why: sc.cause.why, correctPart: PART[sc.cause.id].ar };
    rep.yourDiagnosis = st.diagnosis ? PART[st.diagnosis.cause].ar : null;
    let cert = null;
    if (rep.passed && o.mode === 'exam') {
      const code = 'AAA-' + [...crypto.getRandomValues(new Uint8Array(6))].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
      await db.prepare('INSERT INTO certs (code,user_id,order_id,name,car,score) VALUES (?,?,?,?,?,?)').bind(code, user.id, o.id, user.name, `${car.make} ${car.model}`, rep.score).run();
      cert = code; rep.cert = code;
    }
    rec('deliver', 'تسليم السيارة', rep.passed ? 'تم التسليم بنجاح.' : 'تم التسليم.');
    await db.prepare('UPDATE orders SET stage=?,state=?,log=?,finished_at=?,score=?,report=? WHERE id=?').bind('delivered', JSON.stringify(st), JSON.stringify(log.slice(-300)), o.finished_at, rep.score, JSON.stringify(rep), o.id).run();
    const o2 = await db.prepare('SELECT * FROM orders WHERE id=?').bind(o.id).first();
    return J({ result: { report: rep }, order: view(o2, sc, car) });
  } else return E('إجراء غير معروف');
  // stage progression
  if (o.stage === 'complaint' && st.complaintRead) o.stage = 'inspection';
  if (['replace'].includes(type) && o.stage !== 'delivered') o.stage = 'test';
  await db.prepare('UPDATE orders SET stage=?,state=?,log=? WHERE id=?').bind(o.stage, JSON.stringify(st), JSON.stringify(log.slice(-300)), o.id).run();
  const o2 = await db.prepare('SELECT * FROM orders WHERE id=?').bind(o.id).first();
  const v = view(o2, sc, car); v.catalog = catalog(o2, sc);
  return J({ result, order: v });
}

function catalog(o, sc) {
  return {
    inspect: Object.keys(sc.inspect).map((k) => ({ id: k, ar: INSPECT_LABEL[k] || k })),
    tests: Object.keys(sc.tests).sort((a, b) => TEST_LABEL_ORDER.indexOf(a) - TEST_LABEL_ORDER.indexOf(b)).map((k) => ({ id: k, ar: sc.tests[k].ar })),
    parts: PARTS.filter((p) => (fuelOf(sc) === 'diesel' ? DIESEL_ONLY : [...PETROL_ONLY, 'alternator', 'battery', 'can_harness', 'air_filter']).includes(p.id)).map((p) => ({ id: p.id, ar: p.ar })),
    safety: Object.entries(SAFETY).map(([id, ar]) => ({ id, ar })),
    conds: Object.entries(COND_AR).map(([id, ar]) => ({ id, ar })),
    passMark: PASS, parMin: sc.parMin,
  };
}
