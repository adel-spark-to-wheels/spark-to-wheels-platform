import { chromium, devices } from 'playwright';
import fs from 'fs';
const BASE = process.env.BASE, OUT = process.env.OUT || '/tmp/lab2', STAGE = process.env.STAGE || 'A', DEV = process.env.DEV || 'desktop'; fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext(DEV === 'mobile' ? { ...devices['iPhone 13'] } : { viewport: { width: 820, height: 640 } });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const ev = (f, a) => p.evaluate(f, a); const wait = (ms) => p.waitForTimeout(ms);
const shot = async (n) => { try { await p.screenshot({ path: `${OUT}/${DEV}-${n}.png`, timeout: 70000 }); console.log('shot', n); } catch (e) { console.log('shot failed', n); } };
await p.goto(BASE + '/#/lab/engine'); await p.waitForFunction(() => window.__e3d, null, { timeout: 30000 }); await wait(800);
const tx = (sel) => p.textContent(sel);
if (STAGE === 'A') {
  ok((await p.title()).includes('Adel Auto Academy'), 'title is Adel Auto Academy');
  ok((await tx('.brand')).includes('ADEL') && !(await tx('body')).includes('SPARK TO WHEELS'), 'header logo/footer rebranded');
  ok(/ADEL AUTO ACADEMY/.test(await tx('footer')), 'footer rebranded');
  ok((await ev(() => window.__e3d.on)) === false, 'engine starts stopped');
  await p.click('#e3run'); await wait(2500); const t1 = await ev(() => window.__e3d.theta); await wait(2500); const t2 = await ev(() => window.__e3d.theta);
  ok((await ev(() => window.__e3d.on)) === true && t2 !== t1 && (await ev(() => window.__e3d.omega)) > 5, 'Start runs the engine (theta ' + Math.round(t1) + ' -> ' + Math.round(t2) + ')');
  ok((await tx('#e3run')).includes('Stop'), 'button switches to Stop');
  await p.click('#e3run'); await wait(4000); const o = await ev(() => window.__e3d.omega); const ta = await ev(() => window.__e3d.theta); await wait(1500); const tb = await ev(() => window.__e3d.theta);
  ok((await ev(() => window.__e3d.on)) === false && Math.abs(tb - ta) < 3, 'Stop halts the engine (omega ' + o.toFixed(1) + ')');
  for (const [k, name] of [['flywheel', 'الحدافة'], ['pulley', 'بكرة المرفق']]) { await ev(() => document.querySelector('canvas').scrollIntoView({block:'center'})); await wait(600); const pt = await ev((k) => window.__e3d.screenOf(k), k); await p.mouse.click(pt.x, pt.y); await wait(1500); const t = await p.locator('.e3d-info').isVisible() ? await tx('.e3d-info') : ''; ok(t.includes(name), 'tap on ' + k + ' shows its Arabic/English info card: ' + t.slice(0, 40).replace(/\s+/g, ' ')); }
}
if (STAGE === 'B') {
  await p.check('input[name=e3mode][value=dis]'); await wait(600);
  const dis = async (k) => { await ev((k) => document.querySelector(`#e3dis [data-k=${k}]`).click(), k); await wait(300); };
  ok(await p.locator('#e3dis [data-k=head]').isDisabled(), 'head cannot be removed first (rules enforced)');
  for (const k of ['plug', 'imani', 'emani', 'cams']) await dis(k);
  ok(await p.locator('#e3dis [data-k=head]').isDisabled(), 'head still locked while valves are on');
  await dis('valves'); ok(await p.locator('#e3dis [data-k=head]').isEnabled(), 'head unlocked after plugs, manifolds, cams, valves are off');
  await dis('head'); await wait(3500);
  ok(await ev(() => window.__e3d.removed.head && window.__e3d.rem.head > 0.95), 'head removed and animated away (rem=' + (await ev(() => window.__e3d.rem.head)).toFixed(2) + ')');
  await shot('disassembled');
  await p.click('#e3run'); await wait(500); ok((await ev(() => window.__e3d.on)) === false, 'engine refuses to start with parts removed');
  await ev(() => document.querySelector('canvas').scrollIntoView({block:'center'})); await wait(600); const pt = await ev(() => window.__e3d.screenOf('flywheel')); await p.mouse.click(pt.x, pt.y); await wait(2500); ok((await tx('.e3d-info')).includes('أزل أولًا'), 'tapping the flywheel in disassembly mode enforces order: ' + (await tx('.e3d-info')).slice(0, 50));
  await dis('pist'); await dis('pan'); await dis('crank'); await wait(3500);
  ok(await ev(() => Object.keys(window.__e3d.removed).every((k) => window.__e3d.removed[k])), 'all 9 assemblies removed down to the bare block'); await shot('bare-block');
  ok(await p.locator('#e3dis [data-k=pist]').isDisabled(), 'pistons cannot be reinstalled before the crankshaft (order enforced on install too)' );
  await dis('crank'); await dis('pan'); await dis('pist'); await dis('head'); ok(!(await ev(() => window.__e3d.removed.head)), 'reinstall in reverse order works');
  await ev(() => document.querySelector('#e3all').click()); await wait(4000); ok(await ev(() => Object.keys(window.__e3d.removed).every((k) => !window.__e3d.removed[k]) && Object.keys(window.__e3d.rem).every((k) => window.__e3d.rem[k] < 0.05)), 'reassemble-all restores every part to its place');
  await p.uncheck('input[name=e3mode][value=dis]').catch(() => {}); await p.check('input[name=e3mode][value=info]'); await p.click('#e3run'); await wait(2500); ok(await ev(() => window.__e3d.on && window.__e3d.omega > 5), 'engine runs again after full reassembly');
}
if (STAGE === 'C') {
  await p.check('input[name=e3mode][value=train]'); await wait(500); await p.click('#e3tstart'); await wait(1500);
  const f = await ev(() => window.__e3d.fault); ok(!!f && (await tx('.e3d-sym')).length > 40 && (await ev(() => window.__e3d.on)), 'training starts: engine running + symptoms shown (' + (f && f.id) + ')');
  await ev(() => document.querySelector('canvas').scrollIntoView({block:'center'})); await wait(800);
  const pt = await ev(() => window.__e3d.screenOf('flywheel')); await p.mouse.click(pt.x, pt.y); await wait(3000); console.log('dbg', JSON.stringify(pt), JSON.stringify(await ev((q) => ({pk: window.__e3d.pickAt(q.x,q.y), el: (document.elementFromPoint(q.x,q.y)||{}).className, sy: scrollY, cr: document.querySelector('canvas').getBoundingClientRect().top}), pt)), (await tx('.e3d-train')).slice(0,200));
  ok((await tx('.e3d-fb')).includes('لا،') && /الخاطئة: 1/.test(await tx('.e3d-score')), 'real tap on a wrong part is rejected and counted');
  await shot('fault-wrong');
  await ev((f) => window.__e3d.choose(f.ok[0], f.cyl), f); await wait(600);
  ok((await tx('.e3d-fb')).includes('صحيح') && (await tx('.e3d-fb')).includes('كيف تفحصه') && /الصحيح: 1/.test(await tx('.e3d-score')), 'correct part is graded correct with inspect/repair steps and score 1');
  await shot('fault-correct');
  await p.click('#e3fix'); await wait(500); ok((await ev(() => window.__e3d.fault)) === null, 'repair clears the fault');
  await p.click('#e3next'); await wait(800); ok((await ev(() => window.__e3d.fault)) !== null, 'next fault starts');
  const eff = await ev(async () => { const E = window.__e3d; const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const out = {};
    const sample = async (fn, n) => { const a = []; for (let i = 0; i < n; i++) { a.push(fn()); await sleep(500); } return a; };
    const rng = (a) => Math.max(...a) - Math.min(...a);
    document.querySelector('#e3end').click(); await sleep(800); const t0 = E.theta;
    out.camNormal = rng(await sample(() => E.camShafts[0].rotation.x % 6.2832, 8)); out.valveNormal = rng(await sample(() => E.valves.reduce((s, v) => s + v.g.position.y, 0), 8));
    E.forceFault('belt'); await sleep(800);
    out.camBelt = rng(await sample(() => E.camShafts[0].rotation.x, 8)); out.valveBelt = rng(await sample(() => E.valves.reduce((s, v) => s + v.g.position.y, 0), 8));
    out.crankMoves = Math.abs(E.theta - t0) > 1;
    return out; });
  console.log(JSON.stringify(eff));
  ok(eff.camNormal > 0.05 && eff.camBelt < 0.001 && eff.crankMoves, 'timing-belt fault: camshafts frozen while crank turns (normal cam range ' + eff.camNormal.toFixed(2) + ', fault ' + eff.camBelt.toFixed(4) + ')');
  ok(eff.valveNormal > 0.01 && eff.valveBelt < eff.valveNormal * 0.2, 'timing-belt fault: valves stop moving (normal ' + eff.valveNormal.toFixed(3) + ', fault ' + eff.valveBelt.toFixed(3) + ')');
}
if (STAGE === 'E') {
  await p.check('input[name=e3mode][value=train]'); await p.click('#e3tstart'); await wait(500);
  const r = await ev(async () => { const E = window.__e3d; const sl = (ms) => new Promise((r) => setTimeout(r, ms)); const o = {};
    document.querySelector('#e3run') && 0; 
    const sweep = async (type, cyl) => { const a = []; for (let t = 0; t < 720; t += 30) { E.theta = t; await sl(250); const v = E.valves.find((x) => x.type === type && x.cyl === cyl); a.push(v.g.position.y); } return a; };
    E.forceFault('belt'); E.forceFault('plug3'); // no-op baseline
    const keys = Object.keys(E.FAULTS ? E.FAULTS : {}); o.k = keys.length;
    { const b = document.querySelector('#e3end'); b && b.click(); } await sl(500);
    const run = async (id) => { E.forceFault(id); await sl(300); return id; };
    { const b = document.querySelector('#e3end'); b && b.click(); } await sl(300);
    o.exNormal = await sweep('exhaust', 1); await run('exv2'); o.exFault = await sweep('exhaust', 1); { const b = document.querySelector('#e3end'); b && b.click(); } await sl(300);
    o.inNormal = await sweep('intake', 3); await run('spr4'); o.inFault = await sweep('intake', 3); { const b = document.querySelector('#e3end'); b && b.click(); } await sl(300);
    const jit = async () => { const a = []; for (let i = 0; i < 10; i++) { E.theta = 90; await sl(1300); a.push(E.rods[1].position.z + 10 * E.rods[1].rotation.x); } return Math.max(...a) - Math.min(...a); };
    o.rodNormal = await jit(); await run('rod2'); o.rodFault = await jit(); return o; });
  const mn = (a) => Math.min(...a), rg = (a) => Math.max(...a) - Math.min(...a), df = (a, b) => a.some((x, i) => Math.abs(x - b[i]) > 0.05);
  console.log(JSON.stringify({ exN: rg(r.exNormal), exF: rg(r.exFault), inN: rg(r.inNormal), inF: rg(r.inFault), rodN: r.rodNormal, rodF: r.rodFault }));
  ok(df(r.exNormal, r.exFault), 'exhaust-valve fault: cyl-2 exhaust valve stays partly open (profile differs from healthy)');
  ok(df(r.inNormal, r.inFault), 'valve-spring fault: cyl-4 intake valve floats/opens late (profile differs from healthy)');
  ok(r.rodFault > r.rodNormal * 3 + 0.05, 'rod-bearing fault: cyl-2 rod vibrates (jitter ' + r.rodFault.toFixed(2) + ' vs ' + r.rodNormal.toFixed(2) + ')');
}
if (STAGE === 'D') {
  await p.check('input[name=e3mode][value=train]'); await p.click('#e3tstart'); await wait(2500); await shot('fault-symptom');
}
ok(errs.length === 0, 'no JS/console errors ' + errs.slice(0, 3).join(' | '));
await b.close(); console.log(fails ? 'FAILS ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
