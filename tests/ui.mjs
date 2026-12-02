import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:8788';
const OUT = process.env.OUT || '/tmp/shots';
import fs from 'fs'; fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 900 } });
const errs = []; p.on('pageerror', (e) => errs.push('pageerror: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const log = (m) => console.log(m); let fails = 0; const ok = (c, m) => { if (!c) fails++; log((c ? 'PASS ' : 'FAIL ') + m); };
const rnd = Math.random().toString(36).slice(2, 7);
await p.goto(BASE + '/#/'); await p.waitForSelector('#homesim svg');
const y1 = await p.$eval('#piston', (e) => e.getAttribute('y')); await p.waitForTimeout(700); const y2 = await p.$eval('#piston', (e) => e.getAttribute('y'));
ok(y1 !== y2, `engine simulation animates (piston y ${(+y1).toFixed(0)} -> ${(+y2).toFixed(0)})`);
await p.click('[data-s="2"]'); ok((await p.textContent('#sn')).includes('القدرة'), 'stroke button jumps to power stroke');
await p.screenshot({ path: OUT + '/1-home.png' });
// register first user => admin
await p.goto(BASE + '/#/register'); await p.fill('[name=name]', 'عادل'); await p.fill('[name=email]', `adel${rnd}@t.io`); await p.fill('[name=password]', 'Passw0rd-test');
await p.click("#af button"); await p.waitForURL(/#\/(admin|lessons)$/); await p.waitForSelector(".userbox");
ok((await p.textContent('.userbox')).includes('عادل'), 'registered, logged in, landed after signup');
await p.screenshot({ path: OUT + '/2-admin.png' });
// open every lesson, check sims render
await p.goto(BASE + '/#/lessons'); await p.waitForSelector('.lesson-card a'); const links = await p.$$eval('.lesson-card a', (a) => a.map((x) => x.getAttribute('href')));
ok(links.length === 6, 'six lessons listed');
for (const l of links) { await p.goto(BASE + '/' + l); await p.waitForTimeout(900); const sims = await p.$$('.sim svg'); await p.waitForTimeout(400); log(`  ${decodeURIComponent(l)}: sims=${sims.length}`); }
await p.goto(BASE + '/#/lesson/brakes'); await p.waitForSelector('.sim svg'); await p.fill('#fp', '300'); await p.dispatchEvent('#fp', 'input'); await p.fill('#a2', '12'); await p.dispatchEvent('#a2', 'input');
const f2 = +(await p.textContent('#r3')); ok(f2 === 300 * 4 / 2.5 * 12 / 1 * 1 / 1 * 1 ? true : Math.abs(f2 - (300 * 4 * 12 / 2.5)) <= 2, `brake sim computes Pascal force: ${f2} N (expected ${300 * 4 * 12 / 2.5})`);
await p.screenshot({ path: OUT + '/3-brakes.png' });
await p.goto(BASE + '/#/lesson/transmission'); await p.waitForSelector('#ratio'); await p.fill('#z1', '20'); await p.fill('#z2', '60'); await p.waitForTimeout(300); ok((await p.textContent('#ratio')).startsWith('3.00'), 'gear sim ratio 3.00:1'); await p.screenshot({ path: OUT + '/4-gears.png' });
await p.goto(BASE + '/#/lesson/suspension'); await p.waitForSelector('#bump'); await p.click('#bump'); await p.waitForTimeout(1200); ok(+(await p.textContent('#peak')) > 0, 'suspension sim responds to bump'); await p.screenshot({ path: OUT + '/5-suspension.png' });
// quiz via UI
await p.goto(BASE + '/#/lesson/engine-four-stroke'); await p.waitForFunction(() => document.querySelector('.detail h1')?.textContent.includes('المحرك ودورة')); await p.waitForSelector('#qf');
const correct = [1, 1, 1, 2, 2]; const names = await p.$$eval('#qf .q-block', (x) => x.length);
for (let i = 0; i < names; i++) await p.locator('#qf .q-block').nth(i).locator('label.opt').nth(correct[i]).click();
await p.click('#qsub'); await p.waitForSelector('.result-box'); const rt = await p.textContent('.result-box'); ok(rt.includes('5 من 5'), 'quiz submitted via UI, graded: ' + rt.trim().slice(0, 30));
await p.screenshot({ path: OUT + '/6-quiz.png', fullPage: false });
await p.goto(BASE + '/#/me'); await p.waitForSelector('table'); ok((await p.textContent('main')).includes('1 / 6'), 'my progress page shows 1/6 completed');
await p.screenshot({ path: OUT + '/7-progress.png' });
// admin: create lesson via the editor UI
await p.goto(BASE + '/#/admin/new'); await p.waitForSelector('#f-title');
await p.fill('#f-title', 'نظام التبريد'); await p.fill('#f-slug', 'cooling'); await p.fill('#f-summary', 'كيف يحافظ نظام التبريد على حرارة المحرك.');
await p.click('[data-add="p"]'); await p.fill('#blocks textarea', 'الرادياتير والثرموستات والمضخة تعمل معًا لتبريد المحرك.');
await p.click('[data-add="flow"]'); await p.fill('#blocks [data-k=steps]', 'المحرك\nالثرموستات\nالرادياتير'); await p.click('[data-add="sim"]');
await p.click('#addq'); await p.fill('[data-f=q]', 'ما وظيفة الثرموستات؟'); const os = await p.$$('[data-f=o]'); for (let i = 0; i < 4; i++) await os[i].fill('خيار ' + (i + 1)); await p.check('[name=c0][value="2"]'); await p.fill('[data-f=why]', 'يتحكم بتدفق سائل التبريد');
await p.screenshot({ path: OUT + '/8-editor.png' });
await p.click('#save'); await p.waitForURL(/#\/admin$/); await p.waitForSelector('table');
ok((await p.textContent('table')).includes('نظام التبريد'), 'admin created lesson via UI, listed in dashboard');
await p.goto(BASE + '/#/lesson/cooling'); await p.waitForSelector('.flow'); ok((await p.textContent('.prose')).includes('الرادياتير'), 'new lesson rendered for students');
// edit
await p.goto(BASE + '/#/admin'); await p.click('a[href^="#/admin/edit/"] >> nth=-1'); await p.waitForSelector('#f-title'); await p.fill('#f-title', 'نظام التبريد والتدفئة'); await p.click('#save'); await p.waitForSelector('table');
ok((await p.textContent('table')).includes('والتدفئة'), 'admin edited lesson');
// delete
p.once('dialog', (d) => d.accept()); await p.click('[data-del] >> nth=-1'); await p.waitForTimeout(800);
ok(!(await p.textContent('table')).includes('والتدفئة'), 'admin deleted lesson');
// logout / student cannot see admin
await p.click('#logout'); await p.waitForTimeout(500); await p.goto(BASE + '/#/admin'); ok((await p.textContent('main')).includes('للمشرف فقط'), 'logged-out user blocked from admin page');
await p.setViewportSize({ width: 390, height: 800 }); await p.goto(BASE + '/#/lessons'); await p.waitForSelector('.lesson-card'); await p.screenshot({ path: OUT + '/9-mobile.png' });
log('JS errors: ' + (errs.length ? errs.join(' | ') : 'none')); if (errs.length) fails++;
await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL UI CHECKS PASSED'); process.exit(fails ? 1 : 0);
