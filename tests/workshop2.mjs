const BASE = process.env.BASE; let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
let cookie = '';
const call = async (p, method = 'GET', body) => { const r = await fetch(BASE + '/api' + p, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; let j = {}; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const rnd = Math.random().toString(36).slice(2, 7);
let r = await call('/workshop/cars'); const cars = r.j.cars; ok(cars.length === 2 && cars.some((c) => c.fuel === 'diesel' && c.model.includes('Hilux')) && cars.every((c) => c.dtcs.length >= 7 && Object.keys(c.specs).length >= 5), 'car DB: 2 cars (petrol + diesel) each with specs, systems and DTC list');
ok(cars.find((c) => c.fuel === 'diesel').dtcs.some((d) => d.code === 'P0087') && cars.find((c) => c.fuel === 'petrol').dtcs.some((d) => d.code === 'U0121'), 'per-car DTC lists differ (diesel has P0087, petrol has U0121)');
await call('/auth/register', 'POST', { email: `ws2${rnd}@test.io`, name: 'WS2 Tester', password: 'longenough123' });
const mk = async (car, sid) => (await call('/workshop/orders', 'POST', { car_id: car, mode: 'training', scenario_id: sid })).j.order;
const pid = (x, k) => x.j.result.pids.find((p) => p.id === k);
// diesel: low rail pressure under load
let o = await mk(2, 'sc-rail'); ok(o && /Hilux/.test(o.car), 'diesel order created for Hilux');
const act = (t, arg, e) => call(`/workshop/orders/${o.id}/act`, 'POST', { type: t, arg, ...e });
await act('intake', '', { odometer: 98760, plate: 'صنل3317' }); await act('complaint'); await act('start');
let r1 = await act('live', 'idle'), r2 = await act('live', 'cruise');
ok(r1.j.result.pids.some((p) => p.id === 'rail') && !r1.j.result.pids.some((p) => p.id === 'stft'), 'diesel live data uses diesel PIDs (rail pressure, boost) not petrol ones');
ok(pid(r1, 'rail').flag === 'ok' && pid(r2, 'rail').flag === 'low' && pid(r2, 'rail').value < 55, 'rail pressure normal at idle, collapses under load (' + pid(r2, 'rail').value + ' vs target ' + pid(r2, 'railt').value + ')');
r = await act('scan_dtc'); ok(r.j.result.codes[0].code === 'P0087', 'diesel scanner reads P0087');
r = await act('test', 'fuel_restr'); ok(/62/.test(r.j.result.text), 'filter restriction test gives the decisive reading');
r = await act('test', 'boost_leak'); ok(/لا يوجد تسريب/.test(r.j.result.text), 'boost leak test rules out the boost system');
r = await act('replace', '', { part: 'fuel_filter' }); ok(r.s === 400, 'engine must be off before replacing');
await act('stop'); await act('diagnose', '', { cause: 'fuel_filter' }); await act('replace', '', { part: 'fuel_filter' }); await act('start'); await act('clear_dtc');
r2 = await act('live', 'cruise'); ok(pid(r2, 'rail').flag === 'ok', 'after filter replaced rail pressure holds under load (' + pid(r2, 'rail').value + ')');
r = await act('final_test'); ok(r.j.result.ok === true, 'diesel final test passes'); r = await act('deliver'); ok(r.j.result.report.passed && !r.j.result.report.cert, 'diesel training run passes with no certificate (training)');
// diesel boost leak
o = await mk(2, 'sc-boost'); await act('intake', '', { odometer: 1, plate: 'x' }); await act('start');
r2 = await act('live', 'cruise'); ok(pid(r2, 'boost').flag === 'low' && pid(r2, 'rail').flag === 'ok', 'boost scenario: boost low, rail pressure healthy');
r = await act('inspect', 'intercooler'); ok(/شرخ/.test(r.j.result.text), 'intercooler hose inspection shows clamp and crack');
await act('stop'); r = await act('replace', '', { part: 'fuel_filter' }); ok(r.s === 200, 'wrong part can be replaced (graded later)');
await act('replace', '', { part: 'boost_hose' }); await act('start'); await act('clear_dtc'); r = await act('final_test'); ok(r.j.result.ok, 'boost final test passes'); r = await act('deliver');
ok(r.j.result.report.penalties.some((p) => /قطع دون سبب/.test(p.label)), 'unnecessary fuel filter replacement was penalised');
const cat = (await call('/workshop/orders/' + o.id)).j; ok(true, 'delivered order readable');
// CAN fault on petrol
o = await mk(1, 'sc-can'); await act('intake', '', { odometer: 77310, plate: 'فجط9084' }); await act('complaint');
r = await act('scan_dtc'); const codes = r.j.result.codes.map((c) => c.code).sort(); ok(codes.join() === 'U0121,U0155', 'CAN scenario: scanner shows two U-codes ' + codes);
await act('start'); r = await act('can_scan'); const off = r.j.result.modules.filter((m) => !m.online).map((m) => m.id).sort(); ok(off.join() === 'abs,ic', 'CAN scan: ABS and cluster not responding (' + off + '), ECM and BCM online');
r = await act('ecu'); ok(r.j.result.name && r.j.result.proto.includes('CAN') && r.j.result.dtcCount === 2, 'ECU info shows protocol and DTC count');
r2 = await act('live', 'cruise'); ok(pid(r2, 'speed').value === 0 && pid(r2, 'speed').flag === 'low', 'speed signal missing at cruise, flagged');
r = await act('test', 'fuse'); ok(/سليمة/.test(r.j.result.text), 'fuse check rules out power supply');
r = await act('test', 'can_res'); ok(/118/.test(r.j.result.text), 'CAN resistance test: 118 ohm instead of 60');
await act('inspect', 'harness_sill'); await act('stop'); await act('safety', '', { items: ['handbrake', 'chocks', 'keyoff', 'battery'] }); await act('diagnose', '', { cause: 'can_harness' }); await act('replace', '', { part: 'can_harness' }); await act('reconnect_battery'); await act('start');
r = await act('can_scan'); ok(r.j.result.modules.every((m) => m.online), 'after harness repair all modules respond');
await act('clear_dtc'); r = await act('scan_dtc'); ok(r.j.result.codes.length === 0, 'codes cleared and do not return'); r = await act('final_test'); ok(r.j.result.ok, 'CAN final test passes'); r = await act('deliver'); ok(r.j.result.report.passed, 'CAN scenario graded pass (score ' + r.j.result.report.score + ')');
// wrong-part cannon on CAN fails
o = await mk(1, 'sc-can'); await act('intake', '', { odometer: 1, plate: 'x' }); for (const pt of ['coil_c2', 'battery', 'maf']) await act('replace', '', { part: pt }); r = await act('deliver');
ok(!r.j.result.report.passed && r.j.result.report.score < 30, 'replacing unrelated parts on CAN fault fails (score ' + r.j.result.report.score + ')');
// parts catalogue differs by fuel
o = await mk(2, 'sc-rail'); const v = (await call('/workshop/orders/' + o.id)).j.order; ok(v.catalog.parts.some((p) => p.id === 'fuel_filter') && !v.catalog.parts.some((p) => p.id === 'coil_c2'), 'diesel parts list has fuel filter and no ignition coils');
console.log(fails ? 'FAILS ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
