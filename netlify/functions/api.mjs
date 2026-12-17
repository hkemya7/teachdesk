// TeachDesk backend (Netlify Functions).
// Real computation, no stored student data: /api/analyze receives marks,
// returns skill averages, the weakest skill, Smart Groups and a reteach plan.
// Student records themselves stay on the teacher's device (offline-first);
// accounts/cloud sync are Phase 5, only if teachers ask.
const VERSION = '0.13.0';
const DEMO_SKILLS = [
  { id: 'main-idea', name: 'Main idea', avg: 42 },
  { id: 'details', name: 'Supporting details', avg: 58 },
  { id: 'vocab', name: 'Vocabulary', avg: 76 },
  { id: 'summary', name: 'Summary writing', avg: 50 },
];
const MOVES = {
  'main idea': 'Evidence Court: verdict first, then prove it with details.',
  'supporting details': 'Evidence hunt: highlight only details that prove the verdict.',
  'topic vs main idea': 'Label or verdict? Name the case, then give the verdict.',
  vocabulary: 'Clue words before and after; guess, then check.',
  'summary writing': 'Who + did what + why it matters, in one sentence.',
  inference: 'Text evidence + what you already know.',
  theme: 'Lesson for life, proved with one event.',
};
const planFor = (skill) => [
  `Model (3 min): ${MOVES[String(skill).toLowerCase()] || `Work one ${skill} example aloud, step by step.`}`,
  'Pairs (7 min): Smart Groups practise at their level (B Build It, O Own It, A Advance It).',
  'Exit ticket (5 min): one question on the weakest skill; regroup from the result.',
];
const round = (n) => Math.round(n * 10) / 10;

export function analyze(students) {
  if (!Array.isArray(students) || students.length < 1 || students.length > 200) {
    return { error: 'students must be an array of 1-200 students' };
  }
  const clean = [];
  const skillTotals = new Map();
  for (const st of students) {
    const name = String(st?.name ?? '').trim().slice(0, 80);
    const scores = st?.scores;
    if (!name || !scores || typeof scores !== 'object' || Array.isArray(scores)) {
      return { error: 'each student needs a name and a scores object' };
    }
    const entries = Object.entries(scores);
    if (entries.length < 1 || entries.length > 20) return { error: 'each student needs 1-20 skill scores' };
    let sum = 0;
    for (const [skill, value] of entries) {
      const v = Number(value);
      if (!String(skill).trim() || !Number.isFinite(v) || v < 0 || v > 100) {
        return { error: `score for ${name} / ${skill} must be 0-100` };
      }
      const key = String(skill).trim().slice(0, 60);
      const t = skillTotals.get(key) || { name: key, sum: 0, count: 0 };
      t.sum += v; t.count += 1; skillTotals.set(key, t);
      sum += v;
    }
    clean.push({ name, avg: round(sum / entries.length) });
  }
  const skills = [...skillTotals.values()]
    .map((t) => ({ name: t.name, avg: round(t.sum / t.count), students: t.count }))
    .sort((a, b) => a.avg - b.avg);
  const weakest = skills[0];
  const groups = { B: [], O: [], A: [] };
  for (const st of clean) groups[st.avg < 55 ? 'B' : st.avg < 75 ? 'O' : 'A'].push(st);
  return { ok: true, version: VERSION, studentCount: clean.length, skills, weakest, groups, plan: planFor(weakest.name) };
}

export default async (req) => {
  const url = new URL(req.url);
  if (url.pathname.endsWith('/health')) {
    return Response.json({ ok: true, app: 'TeachDesk', version: VERSION, time: new Date().toISOString(), endpoints: ['GET /api/health', 'GET /api/skills (example)', 'GET /api/reteach?skill=', 'POST /api/analyze'] });
  }
  if (url.pathname.endsWith('/skills')) {
    return Response.json({ example: true, note: 'Example class only. POST real marks to /api/analyze.', skills: DEMO_SKILLS, weakest: DEMO_SKILLS.reduce((a, b) => (b.avg < a.avg ? b : a)) });
  }
  if (url.pathname.endsWith('/reteach')) {
    const skill = (url.searchParams.get('skill') || 'Main idea').slice(0, 60);
    return Response.json({ skill, plan: planFor(skill) });
  }
  if (url.pathname.endsWith('/analyze')) {
    if (req.method !== 'POST') return Response.json({ error: 'POST {students:[{name,scores:{skill:0-100}}]}' }, { status: 405 });
    let body;
    try { body = await req.json(); } catch { return Response.json({ error: 'body must be JSON' }, { status: 400 }); }
    const result = analyze(body?.students);
    return Response.json(result, { status: result.error ? 400 : 200 });
  }
  return Response.json({ error: 'not found' }, { status: 404 });
};
export const config = { path: ['/api/health', '/api/skills', '/api/reteach', '/api/analyze'] };
