const BASE = process.env.BASE; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
let cookie = '';
const call = async (p, method = 'GET', body) => { const r = await fetch(BASE + '/api' + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; let j = {}; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const rnd = Math.random().toString(36).slice(2, 7);
await call('/auth/register', 'POST', { email: `wsex${rnd}@test.io`, name: 'Exam Tester', password: 'longenough123' });
const CAR = +(process.env.CAR || 1); const plans = { 1: [['بيهتز', 'coil_c2'], ['بيرجّ', 'intake_hose'], ['بيبقى تقيل', 'alternator'], ['عداد السرعة واقف', 'can_harness']], 2: [['قوتها بتقل', 'fuel_filter'], ['تقيلة جدًا', 'boost_hose']] }; const plan = plans[CAR];
const seen = new Set(); let certs = [];
for (let n = 0; n < plan.length; n++) {
  const o = (await call('/workshop/orders', 'POST', { car_id: CAR, mode: 'exam' })).j.order; const id = o.id;
  const a = (t, arg, e) => call(`/workshop/orders/${id}/act`, 'POST', { type: t, arg, ...e });
  // read dashboard values like a trainee would (from the order view) and type them
  await a('intake', '', { odometer: o.odometer_shown, plate: o.plate_shown.replace(/\s+/g, '') });
  const cmp = (await a('complaint')).j.result.complaint; const pl = plan.find((p) => cmp.includes(p[0])); seen.add(pl[1]);
  await a('safety', '', { items: ['handbrake', 'chocks', 'keyoff', 'ppe'] });
  await a('inspect', 'plug_all'); await a('inspect', 'coil_wiring'); await a('inspect', 'battery_terms'); await a('scan_dtc'); await a('start'); await a('live', 'idle');
  if (pl[1] === 'coil_c2') { await a('actuator', 'cut2'); await a('test', 'swap_coil'); } else if (pl[1] === 'intake_hose') { await a('inspect', 'intake_hose_flex'); await a('test', 'smoke'); } else if (pl[1] === 'alternator') { await a('test', 'charging'); } else if (pl[1] === 'can_harness') { await a('can_scan'); await a('inspect', 'harness_sill'); await a('test', 'can_res'); } else if (pl[1] === 'fuel_filter') { await a('live', 'cruise'); await a('test', 'fuel_restr'); } else if (pl[1] === 'boost_hose') { await a('live', 'cruise'); await a('inspect', 'intercooler'); await a('test', 'boost_leak'); }
  await a('stop'); await a('safety', '', { items: ['battery'] }); await a('diagnose', '', { cause: pl[1] }); await a('replace', '', { part: pl[1] }); await a('reconnect_battery'); await a('start'); await a('clear_dtc');
  const ft = await a('final_test'); const d = await a('deliver'); const rep = d.j.result.report;
  console.log('  exam', n + 1, pl[1], 'score', rep.score, 'passed', rep.passed, 'cert', rep.cert);
  ok(ft.j.result.ok && rep.passed && /^AAA-[A-Z0-9]{6}$/.test(rep.cert), `exam ${n + 1} (${pl[1]}): correct diagnosis+repair passes and issues a certificate`);
  certs.push(rep.cert);
  const v = await call('/workshop/certs/' + rep.cert); ok(v.s === 200 && v.j.cert.name === 'Exam Tester' && v.j.cert.score === rep.score, 'certificate verifies publicly');
}
ok(seen.size === plan.length, `exam drew ${plan.length} different fresh scenarios (no repeats): ` + [...seen]);
const bad = await call('/workshop/certs/AAA-ZZZZZZ'); ok(bad.s === 404, 'unknown certificate code returns 404');
console.log(fails ? 'FAILS ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
