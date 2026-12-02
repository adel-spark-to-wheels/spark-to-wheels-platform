// End-to-end API test. Usage: BASE=http://localhost:8788 node tests/e2e.mjs
const BASE = process.env.BASE || 'http://localhost:8788';
let pass = 0, failN = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m); } else { failN++; console.log('FAIL', m); } };
function client() {
  let cookie = '';
  return async (path, method = 'GET', body) => {
    const r = await fetch(BASE + '/api' + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    let j = {}; try { j = await r.json(); } catch {}
    return { s: r.status, j };
  };
}
const a = client(), s = client(), anon = client();
const rnd = Math.random().toString(36).slice(2, 8);
let r = await anon('/lessons'); ok(r.s === 200 && r.j.lessons.length >= 6, 'public lessons list has seeded real lessons: ' + r.j.lessons.length);
r = await anon('/admin/stats'); ok(r.s === 401, 'admin stats requires login');
r = await a('/auth/register', 'POST', { email: `admin${rnd}@t.io`, name: 'Admin', password: 'short' }); ok(r.s === 400, 'short password rejected');
r = await a('/auth/register', 'POST', { email: `admin${rnd}@t.io`, name: 'Admin', password: 'longenough123' }); ok(r.s === 201, 'register ok'); const firstRole = r.j.user.role;
console.log('first user role (empty DB => admin):', firstRole);
r = await a('/auth/register', 'POST', { email: `admin${rnd}@t.io`, name: 'Dup', password: 'longenough123' }); ok(r.s === 409, 'duplicate email rejected');
r = await s('/auth/register', 'POST', { email: `stud${rnd}@t.io`, name: 'Student', password: 'studentpass1' }); ok(r.s === 201 && r.j.user.role === 'student', 'second user is student');
r = await s('/auth/me'); ok(r.j.user?.email === `stud${rnd}@t.io`, 'session persists');
r = await s('/admin/stats'); ok(r.s === 403, 'student cannot access admin');
r = await s('/admin/lessons', 'POST', { title: 'x' }); ok(r.s === 403, 'student cannot create lesson');
r = await anon('/auth/login', 'POST', { email: `stud${rnd}@t.io`, password: 'wrong' }); ok(r.s === 401, 'wrong password rejected');
const s2 = client(); r = await s2('/auth/login', 'POST', { email: `stud${rnd}@t.io`, password: 'studentpass1' }); ok(r.s === 200, 'login ok');
// lesson read + quiz
r = await s('/lessons'); const L = r.j.lessons[0];
r = await s('/lessons/' + L.slug); ok(r.s === 200 && r.j.questions.length > 0 && r.j.questions[0].correct === undefined, 'student lesson has quiz, correct answers hidden');
const qs = r.j.questions;
r = await s(`/lessons/${L.id}/quiz`, 'POST', { answers: Object.fromEntries(qs.map((q) => [q.id, 0])) }); ok(r.s === 200 && r.j.total === qs.length, `quiz graded server-side: ${r.j.score}/${r.j.total}`);
const rv = r.j.review; const perfect = Object.fromEntries(rv.map((x) => [x.id, x.correct]));
r = await s(`/lessons/${L.id}/quiz`, 'POST', { answers: perfect }); ok(r.j.score === r.j.total, 'perfect score recognised');
r = await s('/lessons'); ok(r.j.lessons[0].completed === true, 'perfect score auto-completes lesson (progress saved)');
r = await s(`/lessons/${r.j.lessons[1].id}/complete`, 'POST', {}); ok(r.j.completed, 'manual complete');
r = await s('/me/progress'); ok(r.j.done === 2 && r.j.attempts.length === 2, `progress saved: ${r.j.done}/${r.j.total}, attempts ${r.j.attempts.length}`);
const s3 = client(); await s3('/auth/login', 'POST', { email: `stud${rnd}@t.io`, password: 'studentpass1' }); r = await s3('/me/progress'); ok(r.j.done === 2, 'progress persists across sessions (database)');
// admin CRUD (only valid if first user)
if (firstRole === 'admin') {
  r = await a('/admin/stats'); ok(r.s === 200, 'admin stats: ' + JSON.stringify(r.j));
  const lesson = { title: 'نظام التبريد', slug: 'cooling', summary: 'اختبار', icon: '🌡️', level: 'متوسط', minutes: 9, published: true, blocks: [{ t: 'p', x: 'نص' }, { t: 'sim', key: 'engine' }], quiz: [{ q: 'س؟', o: ['أ', 'ب'], c: 1, why: 'ب' }] };
  r = await a('/admin/lessons', 'POST', lesson); ok(r.s === 201, 'admin create lesson'); const id = r.j.id;
  r = await a('/admin/lessons', 'POST', lesson); ok(r.s === 409, 'duplicate slug rejected');
  r = await a('/admin/lessons', 'POST', { ...lesson, slug: 'bad', blocks: [{ t: 'script' }] }); ok(r.s === 400, 'invalid block type rejected');
  r = await a('/admin/lessons', 'POST', { ...lesson, slug: 'bad2', quiz: [{ q: 'x', o: ['a', 'b'], c: 5 }] }); ok(r.s === 400, 'invalid quiz answer index rejected');
  r = await anon('/lessons/cooling'); ok(r.s === 200 && r.j.lesson.title === 'نظام التبريد', 'new lesson visible publicly');
  r = await a('/admin/lessons/' + id, 'PUT', { ...lesson, title: 'نظام التبريد (معدّل)', published: false }); ok(r.s === 200, 'admin edit lesson');
  r = await anon('/lessons/cooling'); ok(r.s === 404, 'unpublished lesson hidden from public');
  r = await a('/lessons/cooling'); ok(r.s === 200 && r.j.lesson.title.includes('معدّل'), 'admin sees draft with edit applied');
  r = await a('/admin/lessons/order', 'POST', { ids: [id] }); ok(r.s === 200, 'reorder');
  r = await a('/admin/lessons/' + id, 'DELETE'); ok(r.j.deleted === true, 'admin delete lesson (status ' + r.s + ')'); r = await a('/lessons/cooling'); ok(r.s === 404, 'deleted lesson 404 even for admin');
  r = await anon('/lessons'); ok(!r.j.lessons.some((x) => x.slug === 'cooling'), 'deleted lesson gone');
  r = await a('/admin/ai/lesson', 'POST', { topic: 'نظام التبريد' }); console.log('AI endpoint status (expected 500 locally without AI binding):', r.s, r.j.error || 'ok');
}
let lim; for (let i = 0; i < 10; i++) lim = await anon('/auth/login', 'POST', { email: 'nobody@x.io', password: 'x' }); ok(lim.s === 429, 'login rate-limited after repeated failures');
console.log(`\n${pass} passed, ${failN} failed`); process.exit(failN ? 1 : 0);
