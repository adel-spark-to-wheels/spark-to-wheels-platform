import { chromium, devices } from 'playwright';
import fs from 'fs';
const BASE = process.env.BASE || 'http://localhost:8788', OUT = process.env.OUT || '/tmp/lab'; fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle'];
const b = await chromium.launch({ args });
for (const [name, ctxOpts] of (process.env.ONLY === 'mobile' ? [['mobile', { ...devices['iPhone 13'] }]] : [['desktop', { viewport: { width: 1100, height: 800 } }]])) {
  const ctx = await b.newContext(ctxOpts); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(BASE + '/#/lab/engine'); await p.waitForSelector('.e3d-canvas', { timeout: 20000 }); await p.waitForFunction(() => window.__e3d, null, { timeout: 20000 });
  await p.waitForTimeout(1500); ok(true, name + ': 3D scene mounted');
  await p.click('#e3play'); await p.waitForTimeout(300);
  const at = async (th) => { await p.evaluate((t) => { window.__e3d.theta = t; }, th); await p.waitForTimeout(2000); return p.evaluate(() => window.__e3d.pistons.map((x) => x.position.y)); };
  let y = await at(0); ok(Math.abs(y[0] - 18.3) < 0.3 && Math.abs(y[3] - 18.3) < 0.3 && Math.abs(y[1] - 9.7) < 0.3 && Math.abs(y[2] - 9.7) < 0.3, name + ': crank 0 -> pistons 1,4 at TDC (18.3), 2,3 at BDC (9.7) ' + y.map((v) => v.toFixed(1)));
  y = await at(180); ok(Math.abs(y[0] - 9.7) < 0.3 && Math.abs(y[1] - 18.3) < 0.3, name + ': crank 180 -> cyl1 BDC, cyl2 TDC');
  for (const s of ['power', 'exhaust', 'intake', 'compression']) { await p.click(`[data-s=${s}]`); await p.waitForTimeout(1500); const t = await p.textContent('#e3cyl .e3d-c'); ok(t.includes({ power: 'القدرة', exhaust: 'العادم', intake: 'السحب', compression: 'الضغط' }[s]), name + ': stroke button -> ' + s); if (s === 'power') await p.locator('.e3d-stage').screenshot({ path: `${OUT}/${name}-${s}.png` }); }
  await p.check('[data-t=labels]'); await p.waitForTimeout(500); await p.locator('.e3d-stage').screenshot({ path: `${OUT}/${name}-labels.png` }); await p.uncheck('[data-t=labels]');
  await p.fill('#e3exp', '0.8'); await p.dispatchEvent('#e3exp', 'input'); await p.waitForTimeout(600); await p.locator('.e3d-stage').screenshot({ path: `${OUT}/${name}-explode.png` }); await p.fill('#e3exp', '0'); await p.dispatchEvent('#e3exp', 'input');
  await p.uncheck('[data-v=block]'); await p.uncheck('[data-v=head]'); await p.waitForTimeout(400); await p.locator('.e3d-stage').screenshot({ path: `${OUT}/${name}-hidden.png` }); await p.check('[data-v=block]'); await p.check('[data-v=head]');
  // tap a part
  const box = await p.locator('.e3d-canvas').boundingBox(); await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await p.waitForTimeout(400);
  const info = await p.locator('.e3d-info').isVisible(); console.log(name + ': info card after center tap visible =', info);
  ok(errs.length === 0, name + ': no JS/console errors ' + errs.slice(0, 3).join(' | ')); await ctx.close();
}
await b.close(); console.log(fails ? 'FAILS ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
