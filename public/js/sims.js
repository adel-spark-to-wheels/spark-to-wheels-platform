// Interactive simulations. Each factory mounts into a container and returns a cleanup function.
const NS = 'http://www.w3.org/2000/svg';
const h = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };
const raf = (fn) => { let id, last = performance.now(), on = true; const loop = (t) => { if (!on) return; fn(Math.min(0.05, (t - last) / 1000)); last = t; id = requestAnimationFrame(loop); }; id = requestAnimationFrame(loop); return () => { on = false; cancelAnimationFrame(id); }; };
const $ = (el, s) => el.querySelector(s);

/* ---------- 4-stroke engine ---------- */
function engine(root) {
  const R = 35, L = 110, CX = 260, CY = 250;
  root.innerHTML = `<h4>محاكاة المحرك رباعي الأشواط (أسطوانة واحدة)</h4>
  <svg viewBox="0 0 520 330" role="img" aria-label="مكبس وأسطوانة وصمامات وعمود مرفق">
   <rect x="190" y="62" width="140" height="160" fill="#d8d1bf" stroke="#121a2b" stroke-width="5" rx="6"/>
   <rect id="gas" x="195" y="80" width="130" height="60" fill="#8fc7e8" opacity=".55"/>
   <rect x="170" y="40" width="180" height="40" fill="#9da8b4" stroke="#121a2b" stroke-width="5" rx="8"/>
   <g id="vi"><rect x="215" y="14" width="10" height="44" fill="#4a8f4a"/><rect x="200" y="56" width="40" height="8" rx="3" fill="#4a8f4a"/></g>
   <g id="ve"><rect x="295" y="14" width="10" height="44" fill="#b03a2e"/><rect x="280" y="56" width="40" height="8" rx="3" fill="#b03a2e"/></g>
   <text x="220" y="10" text-anchor="middle" font-size="12" fill="#4a8f4a">سحب</text><text x="300" y="10" text-anchor="middle" font-size="12" fill="#b03a2e">عادم</text>
   <g id="spark" opacity="0"><path d="M260 60 l-8 14 l10 0 l-6 16" stroke="#f4b400" stroke-width="4" fill="none"/></g>
   <rect id="plug" x="255" y="22" width="10" height="38" fill="#e6e1d3" stroke="#121a2b"/>
   <line id="rod" stroke="#d4a24a" stroke-width="11" stroke-linecap="round"/>
   <rect id="piston" x="196" width="128" height="32" rx="7" fill="#aab4c2" stroke="#182238" stroke-width="4"/>
   <circle cx="${CX}" cy="${CY}" r="${R + 14}" fill="#2d3550" opacity=".12"/>
   <circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="#182238" stroke-width="3" stroke-dasharray="4 4"/>
   <line id="crank" x1="${CX}" y1="${CY}" stroke="#182238" stroke-width="9" stroke-linecap="round"/>
   <circle cx="${CX}" cy="${CY}" r="9" fill="#182238"/><circle id="pin" r="8" fill="#d4a24a" stroke="#182238" stroke-width="3"/>
   <text x="260" y="320" text-anchor="middle" font-size="14" fill="currentColor">المكبس · ذراع التوصيل · عمود المرفق</text>
  </svg>
  <div class="sim-read"><div>الشوط: <b id="sn">-</b></div><div>زاوية المرفق: <b id="sa">0°</b></div></div>
  <p class="muted" id="sd" style="text-align:center;min-height:44px"></p>
  <div class="sim-ctrl"><button class="btn" id="play">إيقاف مؤقت ⏸</button>
   <label>السرعة <input type="range" id="spd" min="5" max="120" value="30"> <span id="spv">30</span> د/د</label></div>
  <div class="sim-ctrl"><button class="btn sm" data-s="0">1 · السحب</button><button class="btn sm" data-s="1">2 · الضغط</button><button class="btn sm" data-s="2">3 · القدرة</button><button class="btn sm" data-s="3">4 · العادم</button></div>`;
  const names = ['السحب', 'الضغط', 'القدرة', 'العادم'];
  const desc = ['ينزل المكبس ويفتح صمام السحب فيدخل خليط الهواء والوقود.', 'يُغلق الصمامان ويصعد المكبس فيضغط الخليط.', 'تقدح الشمعة شرارة فيحترق الخليط ويدفع المكبس إلى أسفل.', 'يفتح صمام العادم ويصعد المكبس فيدفع الغازات المحترقة للخارج.'];
  const colors = ['#8fc7e8', '#e9c46a', '#f08a4b', '#9a9a9a'];
  let th = 0, playing = true, rpm = 30;
  const piston = $(root, '#piston'), rod = $(root, '#rod'), crank = $(root, '#crank'), pin = $(root, '#pin'), gas = $(root, '#gas');
  function draw() {
    const r = th * Math.PI / 180;
    const px = CX + R * Math.sin(r), py = CY - R * Math.cos(r);
    const hgt = R * Math.cos(r) + Math.sqrt(L * L - (R * Math.sin(r)) ** 2);
    const top = CY - hgt - 15;
    piston.setAttribute('y', top); rod.setAttribute('x1', CX); rod.setAttribute('y1', CY - hgt); rod.setAttribute('x2', px); rod.setAttribute('y2', py);
    crank.setAttribute('x2', px); crank.setAttribute('y2', py); pin.setAttribute('cx', px); pin.setAttribute('cy', py);
    gas.setAttribute('y', 80); gas.setAttribute('height', Math.max(0, top - 80));
    const s = Math.floor(th / 180) % 4; gas.setAttribute('fill', colors[s]);
    gas.setAttribute('opacity', s === 2 && th < 540 && th > 360 ? 0.85 : 0.55);
    $(root, '#vi').setAttribute('transform', `translate(0 ${s === 0 ? 10 : 0})`);
    $(root, '#ve').setAttribute('transform', `translate(0 ${s === 3 ? 10 : 0})`);
    $(root, '#spark').setAttribute('opacity', th > 345 && th < 385 ? 1 : 0);
    $(root, '#sn').textContent = `${s + 1} · ${names[s]}`; $(root, '#sd').textContent = desc[s]; $(root, '#sa').textContent = Math.round(th) + '°';
  }
  const stop = raf((dt) => { if (playing) { th = (th + rpm * 6 * dt * 0.5) % 720; } draw(); });
  $(root, '#play').onclick = (e) => { playing = !playing; e.target.textContent = playing ? 'إيقاف مؤقت ⏸' : 'تشغيل ▶'; };
  $(root, '#spd').oninput = (e) => { rpm = +e.target.value; $(root, '#spv').textContent = rpm; };
  root.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { th = +b.dataset.s * 180 + 2; playing = false; $(root, '#play').textContent = 'تشغيل ▶'; draw(); });
  draw();
  return stop;
}

/* ---------- gears ---------- */
function gearPath(cx, cy, teeth, rad) {
  const inner = rad * 0.82, outer = rad;
  let d = '';
  const step = (2 * Math.PI) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [[a, inner], [a + step * 0.2, outer], [a + step * 0.5, outer], [a + step * 0.7, inner]];
    pts.forEach(([ang, r], k) => { d += (i === 0 && k === 0 ? 'M' : 'L') + (cx + r * Math.cos(ang)).toFixed(1) + ' ' + (cy + r * Math.sin(ang)).toFixed(1); });
  }
  return d + 'Z';
}
function gears(root) {
  root.innerHTML = `<h4>محاكاة نسبة التروس</h4>
  <svg viewBox="0 0 520 260"><g id="g1"><path fill="#aab4c2" stroke="#182238" stroke-width="3"/><circle r="8" fill="#182238"/></g><g id="g2"><path fill="#d4a24a" stroke="#182238" stroke-width="3"/><circle r="8" fill="#182238"/></g>
  <text id="t1" font-size="13" fill="currentColor" text-anchor="middle"></text><text id="t2" font-size="13" fill="currentColor" text-anchor="middle"></text></svg>
  <div class="sim-ctrl">
   <label>أسنان الترس القائد (المحرك) <input type="number" id="z1" min="8" max="60" value="20"></label>
   <label>أسنان الترس المقود <input type="number" id="z2" min="8" max="90" value="60"></label></div>
  <div class="sim-ctrl"><label>سرعة المحرك <input type="range" id="rpm" min="500" max="6000" step="100" value="3000"> <span id="rpmv">3000</span> د/د</label>
   <label>عزم المحرك <input type="number" id="tq" min="10" max="800" value="150"> نيوتن.م</label></div>
  <div class="sim-read"><div>النسبة <b id="ratio"></b></div><div>سرعة الخرج <b id="orpm"></b> د/د</div><div>عزم الخرج <b id="otq"></b> نيوتن.م</div></div>
  <p class="muted" style="text-align:center">عزم الخرج المحسوب نظري بدون فاقد الاحتكاك (الفاقد الحقيقي نحو 2 إلى 5% لكل ترس).</p>`;
  let a1 = 0, rpm = 3000;
  const read = () => ({ z1: Math.max(8, Math.min(60, +$(root, '#z1').value || 20)), z2: Math.max(8, Math.min(90, +$(root, '#z2').value || 60)), tq: Math.max(1, +$(root, '#tq').value || 1) });
  const stop = raf((dt) => {
    const { z1, z2, tq } = read();
    const m = 3.4; const r1 = z1 * m / 2, r2 = z2 * m / 2; const total = r1 + r2; const k = Math.min(1, 470 / total);
    const R1 = r1 * k, R2 = r2 * k; const x1 = 25 + R1 + 10, x2 = x1 + R1 + R2, y = 130;
    a1 += rpm / 60 * 360 * dt * 0.02; const a2 = -a1 * z1 / z2 + 180 / z2;
    const g1 = $(root, '#g1'), g2 = $(root, '#g2');
    g1.firstElementChild.setAttribute('d', gearPath(0, 0, z1, R1)); g2.firstElementChild.setAttribute('d', gearPath(0, 0, z2, R2));
    g1.setAttribute('transform', `translate(${x1} ${y}) rotate(${a1})`); g2.setAttribute('transform', `translate(${x2} ${y}) rotate(${a2})`);
    const t1 = $(root, '#t1'), t2 = $(root, '#t2'); t1.setAttribute('x', x1); t1.setAttribute('y', y + R1 + 22); t1.textContent = `قائد ${z1}`; t2.setAttribute('x', x2); t2.setAttribute('y', y + R2 + 22); t2.textContent = `مقود ${z2}`;
    const ratio = z2 / z1;
    $(root, '#ratio').textContent = ratio.toFixed(2) + ' : 1'; $(root, '#orpm').textContent = Math.round(rpm / ratio); $(root, '#otq').textContent = Math.round(tq * ratio);
  });
  $(root, '#rpm').oninput = (e) => { rpm = +e.target.value; $(root, '#rpmv').textContent = rpm; };
  return stop;
}

/* ---------- hydraulic brake ---------- */
function brake(root) {
  root.innerHTML = `<h4>محاكاة قانون باسكال في الفرامل</h4>
  <svg viewBox="0 0 520 240"><rect id="c1" x="40" y="90" width="140" rx="6" fill="#cfe0f0" stroke="#182238" stroke-width="4"/><rect id="c2" y="60" rx="6" fill="#cfe0f0" stroke="#182238" stroke-width="4"/>
  <rect x="180" y="140" width="110" height="14" fill="#cfe0f0" stroke="#182238" stroke-width="3"/><rect id="p1" y="86" height="68" width="14" fill="#aab4c2" stroke="#182238" stroke-width="3"/><rect id="p2" height="120" width="14" fill="#d4a24a" stroke="#182238" stroke-width="3"/>
  <text x="110" y="215" font-size="14" fill="currentColor" text-anchor="middle">الطلمبة الرئيسية</text><text x="370" y="215" font-size="14" fill="currentColor" text-anchor="middle">مكبس الكاليبر</text><text id="f1t" x="110" y="30" font-size="14" fill="currentColor" text-anchor="middle"></text><text id="f2t" x="370" y="30" font-size="14" fill="currentColor" text-anchor="middle"></text></svg>
  <div class="sim-ctrl"><label>قوة القدم (نيوتن) <input type="range" id="fp" min="20" max="500" value="150"> <span id="fpv">150</span></label>
   <label>نسبة ذراع الدواسة <input type="number" id="lv" min="1" max="8" step="0.5" value="4"></label></div>
  <div class="sim-ctrl"><label>مساحة مكبس الطلمبة (سم²) <input type="number" id="a1" min="1" max="10" step="0.5" value="2.5"></label>
   <label>مساحة مكبس الكاليبر (سم²) <input type="number" id="a2" min="1" max="40" step="0.5" value="10"></label></div>
  <div class="sim-read"><div>القوة على الطلمبة <b id="r1"></b> N</div><div>الضغط <b id="r2"></b> بار</div><div>قوة الكاليبر <b id="r3"></b> N</div><div>المسافة (حركة الكاليبر / الطلمبة) <b id="r4"></b></div></div>
  <p class="muted" style="text-align:center">الضغط = القوة ÷ المساحة. زيادة مساحة مكبس الكاليبر تضاعف القوة لكن حركته تقل بنفس النسبة (حفظ الحجم). في السيارة يضيف الهوستر مساعدة إضافية.</p>`;
  const v = (id) => +$(root, id).value || 0;
  const update = () => {
    const F = v('#fp'), lv = Math.max(1, v('#lv')), A1 = Math.max(0.5, v('#a1')), A2 = Math.max(0.5, v('#a2'));
    const f1 = F * lv, P = f1 / (A1 * 1e-4) / 1e5, f2 = P * 1e5 * A2 * 1e-4;
    $(root, '#r1').textContent = Math.round(f1); $(root, '#r2').textContent = P.toFixed(1); $(root, '#r3').textContent = Math.round(f2); $(root, '#r4').textContent = (A1 / A2).toFixed(2) + ' : 1';
    const h1 = 22 + A1 * 8, h2 = 22 + A2 * 3.2; // visual heights ~ areas (clamped)
    const w1 = 140, c1 = $(root, '#c1'); c1.setAttribute('height', Math.min(110, h1 * 1.6 + 30)); c1.setAttribute('y', 150 - Math.min(110, h1 * 1.6 + 30) / 2 - 3 + 0);
    const c2 = $(root, '#c2'), hh = Math.min(150, h2 * 1.4 + 30); c2.setAttribute('x', 300); c2.setAttribute('width', 140); c2.setAttribute('height', hh); c2.setAttribute('y', 147 - hh / 2);
    const push = F / 500; const mv1 = 30 * push; const mv2 = mv1 * A1 / A2;
    const p1 = $(root, '#p1'); p1.setAttribute('x', 60 + mv1); p1.setAttribute('height', parseFloat(c1.getAttribute('height')) - 8); p1.setAttribute('y', parseFloat(c1.getAttribute('y')) + 4);
    const p2 = $(root, '#p2'); p2.setAttribute('x', 420 - mv2); p2.setAttribute('height', hh - 8); p2.setAttribute('y', 147 - hh / 2 + 4);
    $(root, '#f1t').textContent = `قدم السائق: ${F} N`; $(root, '#f2t').textContent = `قوة الكبح: ${Math.round(f2)} N`; $(root, '#fpv').textContent = F;
  };
  root.querySelectorAll('input').forEach((i) => i.addEventListener('input', update)); update();
  return () => {};
}

/* ---------- suspension ---------- */
function suspension(root) {
  root.innerHTML = `<h4>محاكاة النابض والمساعد</h4>
  <svg viewBox="0 0 520 300"><path id="road" fill="#8b8576" stroke="#3d3a31" stroke-width="2"/><circle id="wheel" r="26" fill="#252b3e" stroke="#0e1220" stroke-width="4"/><circle id="hub" r="10" fill="#9da8b4"/>
  <polyline id="spring" fill="none" stroke="#b03a2e" stroke-width="4"/><line id="damper" stroke="#4a8f4a" stroke-width="9"/><rect id="body" x="160" width="200" height="46" rx="10" fill="#ae302b" stroke="#79211e" stroke-width="3"/>
  <text x="260" y="22" font-size="13" fill="currentColor" text-anchor="middle">جسم السيارة</text><polyline id="trace" fill="none" stroke="#252b3e" stroke-width="2" /></svg>
  <div class="sim-ctrl"><button class="btn" id="bump">مطب</button><label>قوة المساعد (التخميد) <input type="range" id="c" min="0" max="100" value="45"> <span id="cv">45</span>%</label>
  <label>صلابة النابض <input type="range" id="k" min="20" max="100" value="50"> <span id="kv">50</span>%</label></div>
  <div class="sim-read"><div>أقصى ارتفاع للجسم <b id="peak">0</b> سم</div><div>عدد الارتدادات <b id="osc">0</b></div></div>
  <p class="muted" style="text-align:center">مع تخميد ضعيف (مساعد تالف) يستمر الجسم بالارتداد. مع تخميد مناسب يعود للاستقرار بسرعة. تخميد عالٍ جدًا يجعل التعليق قاسيًا.</p>`;
  let x = 0, v = 0, road = 0, rt = -1, peak = 0, osc = 0, prevSign = 0, trace = [];
  const el = (s) => $(root, s);
  const stop = raf((dt) => {
    const k = 40 + el('#k').value * 3, c = el('#c').value * 0.35;
    const n = Math.max(1, Math.ceil(dt / 0.004)), s = dt / n;
    for (let i = 0; i < n; i++) {
      if (rt >= 0) { rt += s; road = rt < 0.25 ? 40 * Math.sin(Math.PI * rt / 0.25) ** 1 : 0; if (rt >= 0.25) rt = -1; }
      const a = -k * (x - road) - c * (v) ; // wheel follows road, body is the mass
      v += a * s; x += v * s;
      if (rt < 0 && Math.abs(x) > 0.5) { const sg = Math.sign(x); if (prevSign && sg !== prevSign) osc++; prevSign = sg; }
      if (x > peak) peak = x;
    }
    trace.push(x); if (trace.length > 140) trace.shift();
    const ground = 250 - road * 0.5;
    const wy = ground - 26, by = 120 - x * 0.6;
    el('#road').setAttribute('d', `M0 270 L0 ${250} L200 250 Q260 ${250 - road * 0.9} 320 250 L520 250 L520 270Z`);
    el('#wheel').setAttribute('cx', 260); el('#wheel').setAttribute('cy', wy); el('#hub').setAttribute('cx', 260); el('#hub').setAttribute('cy', wy);
    el('#body').setAttribute('y', by);
    const top = by + 46, bot = wy - 26, pts = []; const n2 = 9;
    for (let i = 0; i <= n2; i++) pts.push(`${(i % 2 ? 235 : 215)},${top + (bot - top) * i / n2}`);
    el('#spring').setAttribute('points', pts.join(' ')); el('#damper').setAttribute('x1', 305); el('#damper').setAttribute('x2', 305); el('#damper').setAttribute('y1', top); el('#damper').setAttribute('y2', bot);
    el('#trace').setAttribute('points', trace.map((t, i) => `${380 + i},${70 - t * 0.5}`).join(' '));
    el('#peak').textContent = (peak / 4).toFixed(1); el('#osc').textContent = osc;
  });
  el('#bump').onclick = () => { rt = 0; peak = 0; osc = 0; prevSign = 0; trace = []; };
  el('#c').oninput = (e) => el('#cv').textContent = e.target.value; el('#k').oninput = (e) => el('#kv').textContent = e.target.value;
  return stop;
}

export const SIMS = { engine: ['محاكاة المحرك رباعي الأشواط', engine], gears: ['نسبة التروس', gears], brake: ['فرامل هيدروليكية', brake], suspension: ['النابض والمساعد', suspension] };
export function mountSim(key, container) {
  const f = SIMS[key]; if (!f) { container.textContent = 'محاكاة غير معروفة'; return () => {}; }
  container.className = 'sim'; return f[1](container);
}
