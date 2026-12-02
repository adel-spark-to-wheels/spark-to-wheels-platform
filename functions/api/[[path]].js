import { hashPassword, safeEqual, sha256, newToken, getCookie } from '../_lib/auth.js';
import { SEED } from '../_lib/seed.js';
import { handleWorkshop } from '../_lib/workshop.js';

const SCHEMA = [
 `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, pass_hash TEXT NOT NULL, salt TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'student', created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
 `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS lessons (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', icon TEXT NOT NULL DEFAULT '📘', level TEXT NOT NULL DEFAULT 'أساسي', minutes INTEGER NOT NULL DEFAULT 10, blocks TEXT NOT NULL DEFAULT '[]', published INTEGER NOT NULL DEFAULT 1, position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
 `CREATE TABLE IF NOT EXISTS questions (id INTEGER PRIMARY KEY AUTOINCREMENT, lesson_id INTEGER NOT NULL, q TEXT NOT NULL, options TEXT NOT NULL, correct INTEGER NOT NULL, why TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0)`,
 `CREATE TABLE IF NOT EXISTS progress (user_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL, completed_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (user_id, lesson_id))`,
 `CREATE TABLE IF NOT EXISTS attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, lesson_id INTEGER NOT NULL, score INTEGER NOT NULL, total INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
 `CREATE TABLE IF NOT EXISTS login_attempts (key TEXT NOT NULL, at INTEGER NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS idx_q_lesson ON questions(lesson_id)`,
 `CREATE INDEX IF NOT EXISTS idx_att_user ON attempts(user_id)`,
 `CREATE INDEX IF NOT EXISTS idx_la ON login_attempts(key, at)`,
];
let ready = false;
async function init(db) {
  if (ready) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  const c = await db.prepare('SELECT COUNT(*) n FROM lessons').first();
  if (!c.n) {
    for (let i = 0; i < SEED.length; i++) {
      const l = SEED[i];
      const r = await db.prepare('INSERT INTO lessons (slug,title,summary,icon,level,minutes,blocks,published,position) VALUES (?,?,?,?,?,?,?,1,?)')
        .bind(l.slug, l.title, l.summary, l.icon, l.level, l.minutes, JSON.stringify(l.blocks), i).run();
      const id = r.meta.last_row_id;
      await db.batch(l.quiz.map((q, j) => db.prepare('INSERT INTO questions (lesson_id,q,options,correct,why,position) VALUES (?,?,?,?,?,?)').bind(id, q.q, JSON.stringify(q.o), q.c, q.w, j)));
    }
  }
  ready = true;
}

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
const fail = (msg, status = 400) => json({ error: msg }, status);
const clean = (s, max) => String(s ?? '').trim().slice(0, max);

async function currentUser(env, req) {
  const tok = getCookie(req, 'sid');
  if (!tok) return null;
  const h = await sha256(tok);
  return await env.DB.prepare('SELECT u.id,u.email,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').bind(h, Date.now()).first();
}
async function startSession(env, userId, url) {
  const tok = newToken();
  const exp = Date.now() + 30 * 86400e3;
  await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)').bind(await sha256(tok), userId, exp).run();
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return { 'Set-Cookie': `sid=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${secure}` };
}

function validLesson(b) {
  const title = clean(b.title, 150);
  if (!title) return 'عنوان الدرس مطلوب';
  const slug = clean(b.slug, 80).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || ('lesson-' + Date.now().toString(36));
  const blocks = Array.isArray(b.blocks) ? b.blocks.slice(0, 80) : [];
  const OK = ['h', 'p', 'list', 'ol', 'note', 'warn', 'terms', 'flow', 'sim', 'image'];
  for (const k of blocks) if (!k || !OK.includes(k.t)) return 'نوع كتلة غير مدعوم';
  const qs = Array.isArray(b.quiz) ? b.quiz.slice(0, 40) : [];
  for (const q of qs) {
    if (!clean(q.q, 400) || !Array.isArray(q.o) || q.o.length < 2 || q.o.length > 6 || q.o.some((x) => !clean(x, 300))) return 'كل سؤال يحتاج نص وخيارين على الأقل';
    if (!Number.isInteger(q.c) || q.c < 0 || q.c >= q.o.length) return 'الإجابة الصحيحة غير صالحة';
  }
  const level = ['أساسي', 'متوسط', 'متقدم'].includes(b.level) ? b.level : 'أساسي';
  return { title, slug, blocks, qs, summary: clean(b.summary, 500), icon: clean(b.icon, 8) || '📘', level, minutes: Math.min(300, Math.max(1, parseInt(b.minutes) || 10)), published: b.published === false || b.published === 0 ? 0 : 1 };
}
async function saveQuiz(env, lessonId, qs) {
  const st = [env.DB.prepare('DELETE FROM questions WHERE lesson_id=?').bind(lessonId)];
  qs.forEach((q, j) => st.push(env.DB.prepare('INSERT INTO questions (lesson_id,q,options,correct,why,position) VALUES (?,?,?,?,?,?)').bind(lessonId, clean(q.q, 400), JSON.stringify(q.o.map((x) => clean(x, 300))), q.c, clean(q.why ?? q.w, 600), j)));
  await env.DB.batch(st);
}

async function aiJson(env, system, user) {
  if (!env.AI) throw new Error('خدمة الذكاء الاصطناعي غير مفعّلة');
  const out = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 3500, temperature: 0.4 });
  let raw = out.response ?? out.result?.response ?? out.choices?.[0]?.message?.content ?? '';
  if (raw && typeof raw === 'object') return raw;
  const text = String(raw);
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  if (a < 0 || z < 0) throw new Error('لم يُرجع النموذج بيانات صالحة، حاول مرة أخرى');
  try { return JSON.parse(text.slice(a, z + 1)); } catch { throw new Error('تعذّر قراءة رد النموذج، حاول مرة أخرى'); }
}
const SYS = 'أنت مدرّب ميكانيكا سيارات خبير تكتب بالعربية الفصحى المبسطة مع المصطلحات الإنجليزية بين قوسين عند الحاجة. تلتزم بالدقة الفنية ولا تخترع أرقامًا غير معروفة. ترد بـ JSON صالح فقط بدون أي نص خارجه. اكتب بالحروف العربية فقط، ولا تستخدم أي حروف صينية أو يابانية أو لاتينية إلا للمصطلح الإنجليزي بين قوسين.';

export async function onRequest({ request, env, params }) {
  const url = new URL(request.url);
  const path = '/' + (Array.isArray(params.path) ? params.path.join('/') : params.path || '');
  const method = request.method;
  try {
    if (!env.DB) return fail('قاعدة البيانات غير مربوطة', 500);
    await init(env.DB);
    if (method !== 'GET' && method !== 'HEAD') {
      if (method !== 'DELETE' && !(request.headers.get('Content-Type') || '').includes('application/json')) return fail('Content-Type غير مدعوم', 415);
      const origin = request.headers.get('Origin');
      if (origin && new URL(origin).host !== url.host) return fail('طلب غير مسموح', 403);
    }
    const body = method === 'GET' || method === 'DELETE' ? {} : await request.json().catch(() => ({}));
    const user = await currentUser(env, request);
    const need = () => (user ? null : fail('يلزم تسجيل الدخول', 401));
    const admin = () => (!user ? fail('يلزم تسجيل الدخول', 401) : user.role !== 'admin' ? fail('هذه الصفحة للمشرف فقط', 403) : null);

    // ---- auth
    if (path === '/auth/register' && method === 'POST') {
      const email = clean(body.email, 200).toLowerCase(), name = clean(body.name, 80), pw = String(body.password || '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('البريد الإلكتروني غير صالح');
      if (!name) return fail('الاسم مطلوب');
      if (pw.length < 8 || pw.length > 200) return fail('كلمة المرور يجب ألا تقل عن 8 أحرف');
      if (await env.DB.prepare('SELECT 1 x FROM users WHERE email=?').bind(email).first()) return fail('هذا البريد مسجل بالفعل', 409);
      const { hash, salt } = await hashPassword(pw);
      // the very first account becomes the admin (single atomic statement)
      const r = await env.DB.prepare("INSERT INTO users (email,name,pass_hash,salt,role) VALUES (?,?,?,?, CASE WHEN (SELECT COUNT(*) FROM users)=0 THEN 'admin' ELSE 'student' END)").bind(email, name, hash, salt).run();
      const id = r.meta.last_row_id;
      const u = await env.DB.prepare('SELECT id,email,name,role FROM users WHERE id=?').bind(id).first();
      return json({ user: u }, 201, await startSession(env, id, url));
    }
    if (path === '/auth/login' && method === 'POST') {
      const email = clean(body.email, 200).toLowerCase(), pw = String(body.password || '');
      const key = email + '|' + (request.headers.get('CF-Connecting-IP') || '');
      const since = Date.now() - 15 * 60e3;
      const n = await env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE key=? AND at>?').bind(key, since).first();
      if (n.n >= 8) return fail('محاولات كثيرة، انتظر 15 دقيقة ثم أعد المحاولة', 429);
      const row = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
      const calc = await hashPassword(pw, row ? row.salt : btoa('0123456789abcdef'));
      if (!row || !safeEqual(calc.hash, row.pass_hash)) {
        await env.DB.prepare('INSERT INTO login_attempts (key,at) VALUES (?,?)').bind(key, Date.now()).run();
        return fail('البريد أو كلمة المرور غير صحيحة', 401);
      }
      await env.DB.prepare('DELETE FROM login_attempts WHERE key=?').bind(key).run();
      return json({ user: { id: row.id, email: row.email, name: row.name, role: row.role } }, 200, await startSession(env, row.id, url));
    }
    if (path === '/auth/logout' && method === 'POST') {
      const tok = getCookie(request, 'sid');
      if (tok) await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha256(tok)).run();
      return json({ ok: true }, 200, { 'Set-Cookie': 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' });
    }
    if (path === '/auth/me') return json({ user });

    // ---- public/student
    if (path === '/lessons' && method === 'GET') {
      const showAll = user && user.role === 'admin' && url.searchParams.get('all') === '1';
      const rows = (await env.DB.prepare(`SELECT l.id,l.slug,l.title,l.summary,l.icon,l.level,l.minutes,l.published,l.position,(SELECT COUNT(*) FROM questions q WHERE q.lesson_id=l.id) qcount FROM lessons l ${showAll ? '' : 'WHERE l.published=1'} ORDER BY l.position,l.id`).all()).results;
      let done = [];
      if (user) done = (await env.DB.prepare('SELECT lesson_id FROM progress WHERE user_id=?').bind(user.id).all()).results.map((r) => r.lesson_id);
      return json({ lessons: rows.map((r) => ({ ...r, completed: done.includes(r.id) })) });
    }
    let m;
    if ((m = path.match(/^\/lessons\/([^/]+)$/)) && method === 'GET') {
      const l = await env.DB.prepare('SELECT * FROM lessons WHERE slug=?').bind(decodeURIComponent(m[1])).first();
      if (!l || (!l.published && !(user && user.role === 'admin'))) return fail('الدرس غير موجود', 404);
      const qs = (await env.DB.prepare('SELECT id,q,options,correct,why FROM questions WHERE lesson_id=? ORDER BY position,id').bind(l.id).all()).results;
      const isAdmin = user && user.role === 'admin';
      const lesson = { id: l.id, slug: l.slug, title: l.title, summary: l.summary, icon: l.icon, level: l.level, minutes: l.minutes, published: l.published, blocks: JSON.parse(l.blocks) };
      let completed = false, best = null;
      if (user) {
        completed = !!(await env.DB.prepare('SELECT 1 x FROM progress WHERE user_id=? AND lesson_id=?').bind(user.id, l.id).first());
        best = await env.DB.prepare('SELECT MAX(score) score, total FROM attempts WHERE user_id=? AND lesson_id=?').bind(user.id, l.id).first();
      }
      // correct answers are never sent to students; they are checked server-side
      return json({ lesson, completed, best: best && best.total ? best : null, questions: qs.map((q) => ({ id: q.id, q: q.q, options: JSON.parse(q.options), ...(isAdmin ? { correct: q.correct, why: q.why } : {}) })) });
    }
    if ((m = path.match(/^\/lessons\/(\d+)\/complete$/)) && method === 'POST') {
      const e = need(); if (e) return e;
      await env.DB.prepare('INSERT OR IGNORE INTO progress (user_id,lesson_id) VALUES (?,?)').bind(user.id, +m[1]).run();
      return json({ completed: true });
    }
    if ((m = path.match(/^\/lessons\/(\d+)\/uncomplete$/)) && method === 'POST') {
      const e = need(); if (e) return e;
      await env.DB.prepare('DELETE FROM progress WHERE user_id=? AND lesson_id=?').bind(user.id, +m[1]).run();
      return json({ completed: false });
    }
    if ((m = path.match(/^\/lessons\/(\d+)\/quiz$/)) && method === 'POST') {
      const e = need(); if (e) return e;
      const qs = (await env.DB.prepare('SELECT id,correct,why FROM questions WHERE lesson_id=? ORDER BY position,id').bind(+m[1]).all()).results;
      if (!qs.length) return fail('لا يوجد اختبار لهذا الدرس', 404);
      const ans = body.answers || {};
      let score = 0;
      const review = qs.map((q) => { const ok = ans[q.id] === q.correct; if (ok) score++; return { id: q.id, correct: q.correct, chosen: Number.isInteger(ans[q.id]) ? ans[q.id] : null, ok, why: q.why }; });
      await env.DB.prepare('INSERT INTO attempts (user_id,lesson_id,score,total) VALUES (?,?,?,?)').bind(user.id, +m[1], score, qs.length).run();
      if (score === qs.length) await env.DB.prepare('INSERT OR IGNORE INTO progress (user_id,lesson_id) VALUES (?,?)').bind(user.id, +m[1]).run();
      return json({ score, total: qs.length, review });
    }
    if (path === '/me/progress' && method === 'GET') {
      const e = need(); if (e) return e;
      const total = (await env.DB.prepare('SELECT COUNT(*) n FROM lessons WHERE published=1').first()).n;
      const done = (await env.DB.prepare('SELECT COUNT(*) n FROM progress p JOIN lessons l ON l.id=p.lesson_id WHERE p.user_id=? AND l.published=1').bind(user.id).first()).n;
      const attempts = (await env.DB.prepare('SELECT a.id,a.score,a.total,a.created_at,l.title,l.slug FROM attempts a JOIN lessons l ON l.id=a.lesson_id WHERE a.user_id=? ORDER BY a.id DESC LIMIT 20').bind(user.id).all()).results;
      return json({ total, done, attempts });
    }

    // ---- admin
    if (path === '/admin/stats' && method === 'GET') {
      const e = admin(); if (e) return e;
      const q = async (s) => (await env.DB.prepare(s).first()).n;
      return json({ users: await q('SELECT COUNT(*) n FROM users'), lessons: await q('SELECT COUNT(*) n FROM lessons'), questions: await q('SELECT COUNT(*) n FROM questions'), completions: await q('SELECT COUNT(*) n FROM progress'), attempts: await q('SELECT COUNT(*) n FROM attempts') });
    }
    if (path === '/admin/lessons' && method === 'POST') {
      const e = admin(); if (e) return e;
      const v = validLesson(body); if (typeof v === 'string') return fail(v);
      if (await env.DB.prepare('SELECT 1 x FROM lessons WHERE slug=?').bind(v.slug).first()) return fail('الرابط المختصر (slug) مستخدم بالفعل', 409);
      const pos = (await env.DB.prepare('SELECT COALESCE(MAX(position),-1)+1 n FROM lessons').first()).n;
      const r = await env.DB.prepare('INSERT INTO lessons (slug,title,summary,icon,level,minutes,blocks,published,position) VALUES (?,?,?,?,?,?,?,?,?)').bind(v.slug, v.title, v.summary, v.icon, v.level, v.minutes, JSON.stringify(v.blocks), v.published, pos).run();
      await saveQuiz(env, r.meta.last_row_id, v.qs);
      return json({ id: r.meta.last_row_id, slug: v.slug }, 201);
    }
    if ((m = path.match(/^\/admin\/lessons\/(\d+)$/))) {
      const e = admin(); if (e) return e;
      const id = +m[1];
      if (method === 'PUT') {
        const v = validLesson(body); if (typeof v === 'string') return fail(v);
        if (await env.DB.prepare('SELECT 1 x FROM lessons WHERE slug=? AND id<>?').bind(v.slug, id).first()) return fail('الرابط المختصر (slug) مستخدم بالفعل', 409);
        const r = await env.DB.prepare("UPDATE lessons SET slug=?,title=?,summary=?,icon=?,level=?,minutes=?,blocks=?,published=?,updated_at=datetime('now') WHERE id=?").bind(v.slug, v.title, v.summary, v.icon, v.level, v.minutes, JSON.stringify(v.blocks), v.published, id).run();
        if (!r.meta.changes) return fail('الدرس غير موجود', 404);
        await saveQuiz(env, id, v.qs);
        return json({ id, slug: v.slug });
      }
      if (method === 'DELETE') {
        await env.DB.batch([env.DB.prepare('DELETE FROM questions WHERE lesson_id=?').bind(id), env.DB.prepare('DELETE FROM progress WHERE lesson_id=?').bind(id), env.DB.prepare('DELETE FROM attempts WHERE lesson_id=?').bind(id), env.DB.prepare('DELETE FROM lessons WHERE id=?').bind(id)]);
        return json({ deleted: true });
      }
    }
    if (path === '/admin/lessons/order' && method === 'POST') {
      const e = admin(); if (e) return e;
      const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isInteger) : [];
      await env.DB.batch(ids.map((id, i) => env.DB.prepare('UPDATE lessons SET position=? WHERE id=?').bind(i, id)));
      return json({ ok: true });
    }

    // ---- AI assistant (admin only)
    if (path === '/admin/ai/lesson' && method === 'POST') {
      const e = admin(); if (e) return e;
      const topic = clean(body.topic, 300); if (!topic) return fail('اكتب موضوع الدرس');
      const level = clean(body.level, 20) || 'أساسي';
      const notes = clean(body.notes, 1500);
      const d = await aiJson(env, SYS, `اكتب درسًا تعليميًا عن: ${topic}\nالمستوى: ${level}\n${notes ? 'ملاحظات المدرّس: ' + notes + '\n' : ''}أرجع JSON بهذا الشكل بالضبط:
{"title":"...","summary":"جملتان","icon":"إيموجي واحد","minutes":10,
"blocks":[{"t":"p","x":"فقرة"},{"t":"h","x":"عنوان فرعي"},{"t":"list","items":["..."]},{"t":"ol","items":["خطوة"]},{"t":"terms","items":[["English term","المصطلح بالعربي"]]},{"t":"flow","title":"عنوان","steps":["خطوة 1","خطوة 2","خطوة 3"]},{"t":"note","x":"نصيحة"},{"t":"warn","x":"تحذير سلامة"}],
"quiz":[{"q":"سؤال","o":["خيار1","خيار2","خيار3","خيار4"],"c":0,"w":"شرح الإجابة"}]}
استخدم 7 إلى 10 كتل منوعة، وخمسة أسئلة اختيار من متعدد، حيث c رقم الإجابة الصحيحة بدءًا من 0.`);
      const blocks = (Array.isArray(d.blocks) ? d.blocks : []).filter((b) => b && ['h', 'p', 'list', 'ol', 'note', 'warn', 'terms', 'flow'].includes(b.t));
      const quiz = (Array.isArray(d.quiz) ? d.quiz : []).filter((q) => q && q.q && Array.isArray(q.o) && q.o.length >= 2 && Number.isInteger(q.c) && q.c >= 0 && q.c < q.o.length).map((q) => ({ q: q.q, o: q.o, c: q.c, why: q.w || q.why || '' }));
      if (!blocks.length) return fail('لم ينتج النموذج محتوى صالحًا، حاول مرة أخرى', 502);
      return json({ draft: { title: String(d.title || topic), summary: String(d.summary || ''), icon: String(d.icon || '📘'), level, minutes: parseInt(d.minutes) || 10, blocks, quiz } });
    }
    if (path === '/admin/ai/quiz' && method === 'POST') {
      const e = admin(); if (e) return e;
      const text = clean(body.text, 6000); if (!text) return fail('لا يوجد نص للدرس');
      const n = Math.min(10, Math.max(1, parseInt(body.count) || 5));
      const d = await aiJson(env, SYS, `من نص الدرس التالي أنشئ ${n} أسئلة اختيار من متعدد بأربعة خيارات لكل سؤال، دقيقة وتعتمد على النص فقط.\nالنص:\n${text}\n\nأرجع JSON: {"quiz":[{"q":"...","o":["...","...","...","..."],"c":0,"w":"شرح"}]} حيث c رقم الإجابة الصحيحة من 0.`);
      const quiz = (Array.isArray(d.quiz) ? d.quiz : []).filter((q) => q && q.q && Array.isArray(q.o) && q.o.length >= 2 && Number.isInteger(q.c) && q.c >= 0 && q.c < q.o.length).map((q) => ({ q: q.q, o: q.o, c: q.c, why: q.w || q.why || '' }));
      if (!quiz.length) return fail('لم ينتج النموذج أسئلة صالحة، حاول مرة أخرى', 502);
      return json({ quiz });
    }
    if (path === '/admin/ai/improve' && method === 'POST') {
      const e = admin(); if (e) return e;
      const text = clean(body.text, 4000); if (!text) return fail('لا يوجد نص');
      const instr = clean(body.instruction, 300) || 'حسّن الصياغة والوضوح مع الحفاظ على المعنى التقني';
      const d = await aiJson(env, SYS, `${instr}\nالنص:\n${text}\n\nأرجع JSON: {"text":"النص المحسّن"}`);
      return json({ text: String(d.text || '') });
    }
    if (path.startsWith('/workshop')) return await handleWorkshop({ env, user, path, method, body });
    return fail('غير موجود', 404);
  } catch (err) {
    return fail(String(err && err.message ? err.message : err), 500);
  }
}
