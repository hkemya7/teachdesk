// Optional AI analysis with the teacher's own Anthropic API key.
// Calls the Messages API directly from the device (no server in between).
// Loaded only when AI is used, so the app stays small and fully works without it.
import Anthropic from '@anthropic-ai/sdk';

export interface AiPlan {
  summary: string;
  strengths: string[];
  weaknesses: string[];
  actionPlan: string[];
}

/** Models that support the server-side refusal fallback (route to another model if one declines). */
const FALLBACK_MODELS = new Set(['claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    strengths: { type: 'array', items: { type: 'string' } },
    weaknesses: { type: 'array', items: { type: 'string' } },
    actionPlan: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'strengths', 'weaknesses', 'actionPlan'],
  additionalProperties: false,
};

const SYSTEM = `You help a middle-school ESL English teacher (Grades 6–7, Common Core ELA) plan teaching.
You receive anonymized assessment data only: skill percentages, bands, trends and anonymous codes such as "S-04". Never ask for or guess names.
The four skill categories are Vocabulary; Reading & Literary Skills (selection reading comprehension and literary skills); Grammar; Writing.
A student is weak in a skill below the weak line given in the data and fails overall below the fail line.
Write for a busy teacher: short, concrete, classroom-ready. Prefer practical ESL strategies (sentence frames, visuals, graphic organizers, pair work, short daily practice).
"summary": 2–4 sentences. "strengths": up to 4 items. "weaknesses": up to 4 items, each naming the skill and the evidence (percent, trend).
"actionPlan": 3–6 numbered-style steps for the next 2–4 weeks, each starting with a verb; include how to check progress.`;

export type AiErrorKind = 'offline' | 'auth' | 'rate' | 'model' | 'refusal' | 'other';
export class AiError extends Error { constructor(public kind: AiErrorKind, message: string) { super(message); } }

export async function runAnalysis(opts: { apiKey: string; model: string; lang: 'en' | 'ar'; kind: 'student' | 'class'; data: unknown }): Promise<AiPlan> {
  if (!navigator.onLine) throw new AiError('offline', 'offline');
  // dangerouslyAllowBrowser sends the "anthropic-dangerous-direct-browser-access: true" header.
  // It is acceptable here because the key is the teacher's own and never leaves their device except to Anthropic.
  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90_000 });
  const language = opts.lang === 'ar' ? 'Write every value in clear Modern Standard Arabic.' : 'Write in clear, simple English.';
  const task = opts.kind === 'student'
    ? 'Analyze this one student and write a personalized strengths/weaknesses summary and an action plan.'
    : 'Analyze this class and write a class summary, the main strengths and weaknesses, and an action plan for differentiated reteaching using the Smart Groups.';
  const useFallback = FALLBACK_MODELS.has(opts.model);

  try {
    const response = await client.beta.messages.create({
      model: opts.model,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: 'user', content: `${task} ${language}\n\nData (JSON):\n${JSON.stringify(opts.data)}` }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: PLAN_SCHEMA } },
      ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    });
    if (response.stop_reason === 'refusal') throw new AiError('refusal', 'refusal');
    const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text ?? '';
    const plan = JSON.parse(text) as AiPlan;
    return { summary: plan.summary ?? '', strengths: plan.strengths ?? [], weaknesses: plan.weaknesses ?? [], actionPlan: plan.actionPlan ?? [] };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('auth', e.message);
    if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', e.message);
    if (e instanceof Anthropic.NotFoundError || e instanceof Anthropic.BadRequestError) throw new AiError('model', e.message);
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('offline', e.message);
    if (e instanceof Anthropic.APIError) throw new AiError('other', `${e.status ?? ''} ${e.message}`);
    throw new AiError('other', String((e as Error)?.message ?? e));
  }
}

/** Cheap check that the key and model work (used by Settings → Test connection). */
export async function testConnection(apiKey: string, model: string): Promise<void> {
  if (!navigator.onLine) throw new AiError('offline', 'offline');
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 0, timeout: 30_000 });
  try {
    await client.messages.create({ model, max_tokens: 16, messages: [{ role: 'user', content: 'Reply with OK.' }] });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('auth', e.message);
    if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', e.message);
    if (e instanceof Anthropic.NotFoundError || e instanceof Anthropic.BadRequestError) throw new AiError('model', e.message);
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('offline', e.message);
    throw new AiError('other', String((e as Error)?.message ?? e));
  }
}

// ── Test report (one test) ──

export interface AiTestReport {
  summary: string;
  levels: string;
  skillFindings: string[];
  actionPlan: string[];
  studentNotes: { student: string; note: string }[];
}

const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    levels: { type: 'string' },
    skillFindings: { type: 'array', items: { type: 'string' } },
    actionPlan: { type: 'array', items: { type: 'string' } },
    studentNotes: {
      type: 'array',
      items: { type: 'object', properties: { student: { type: 'string' }, note: { type: 'string' } }, required: ['student', 'note'], additionalProperties: false },
    },
  },
  required: ['summary', 'levels', 'skillFindings', 'actionPlan', 'studentNotes'],
  additionalProperties: false,
};

const REPORT_SYSTEM = `You write test-analysis reports for a middle-school ESL English teacher (Grades 6–7, Common Core ELA).
You receive anonymized results of ONE test: per-skill marks and anonymous student codes such as "S-04". Never invent names; always refer to students by their code exactly as given.
Levels: "above" = at or above the above-level line, "at" = at or above the weak line, "below" = under the weak line; "failing" = under the fail line.
Write for a coordinator and for the teacher's planning: clear, factual, encouraging, no jargon.
- "summary": 3–5 sentences on overall performance (average, pass rate, strongest and weakest skill).
- "levels": 2–4 sentences describing how many students are above, at and below level and what that means.
- "skillFindings": one item per skill with the evidence (class average, % mastered) and what it suggests.
- "actionPlan": 4–7 concrete steps for the below-level students for the next 2–3 weeks (small-group reteaching per weak skill with practical ESL strategies such as sentence frames, visuals, graphic organizers, pair work; parent contact for failing students; how and when to re-check).
- "studentNotes": exactly one note for EVERY student whose totalPercent is below the weak line OR who is below the weak line in any skill, and for no one else. Each note: 1–2 sentences naming the weak skills with their percent and one specific next step.`;

export async function runTestReport(opts: { apiKey: string; model: string; lang: 'en' | 'ar'; data: unknown }): Promise<AiTestReport> {
  if (!navigator.onLine) throw new AiError('offline', 'offline');
  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 120_000 });
  const language = opts.lang === 'ar' ? 'Write every value in clear Modern Standard Arabic (keep the student codes as given).' : 'Write in clear, simple English.';
  const useFallback = FALLBACK_MODELS.has(opts.model);
  try {
    const response = await client.beta.messages.create({
      model: opts.model,
      max_tokens: 16000,
      system: REPORT_SYSTEM,
      messages: [{ role: 'user', content: `Write the report for this test. ${language}\n\nData (JSON):\n${JSON.stringify(opts.data)}` }],
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: REPORT_SCHEMA } },
      ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    });
    if (response.stop_reason === 'refusal') throw new AiError('refusal', 'refusal');
    const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text ?? '';
    const r = JSON.parse(text) as AiTestReport;
    return { summary: r.summary ?? '', levels: r.levels ?? '', skillFindings: r.skillFindings ?? [], actionPlan: r.actionPlan ?? [], studentNotes: r.studentNotes ?? [] };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('auth', e.message);
    if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', e.message);
    if (e instanceof Anthropic.NotFoundError || e instanceof Anthropic.BadRequestError) throw new AiError('model', e.message);
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('offline', e.message);
    if (e instanceof Anthropic.APIError) throw new AiError('other', `${e.status ?? ''} ${e.message}`);
    throw new AiError('other', String((e as Error)?.message ?? e));
  }
}

// ── Word helper (vocabulary games) ──

export interface AiWordFill { word: string; pos: string; definition: string; example: string; arabic: string; synonym: string; antonym: string }

const WORDS_SCHEMA = {
  type: 'object',
  properties: {
    words: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          word: { type: 'string' }, pos: { type: 'string' }, definition: { type: 'string' }, example: { type: 'string' },
          arabic: { type: 'string' }, synonym: { type: 'string' }, antonym: { type: 'string' },
        },
        required: ['word', 'pos', 'definition', 'example', 'arabic', 'synonym', 'antonym'],
        additionalProperties: false,
      },
    },
  },
  required: ['words'],
  additionalProperties: false,
};

const WORDS_SYSTEM = `You help a Grade 6–7 ESL English teacher in Kuwait prepare vocabulary games.
For each word you receive, give:
- "pos": noun, verb, adjective or adverb (the most common use; another short label only if none of these fit).
- "definition": a simple learner definition of at most 12 words, using easier words than the word itself. Do not use the word in its own definition.
- "example": one short, clear sentence (8–14 words) for 12-year-olds that contains the exact word (or a simple form of it), with context that shows the meaning.
- "arabic": the Arabic meaning (one or two words, Modern Standard Arabic).
- "synonym" and "antonym": one common single word each, or "" if there is no good one.
Keep any value the teacher already gave unchanged. Return the words in the same order and spelling.`;

/** Fill missing word details. Only the words (and what the teacher already typed) are sent; no student data. */
export async function fillWords(opts: { apiKey: string; model: string; words: Partial<AiWordFill>[] }): Promise<AiWordFill[]> {
  if (!navigator.onLine) throw new AiError('offline', 'offline');
  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 120_000 });
  const useFallback = FALLBACK_MODELS.has(opts.model);
  try {
    const response = await client.beta.messages.create({
      model: opts.model,
      max_tokens: 16000,
      system: WORDS_SYSTEM,
      messages: [{ role: 'user', content: `Words (JSON):\n${JSON.stringify(opts.words)}` }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: WORDS_SCHEMA } },
      ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    });
    if (response.stop_reason === 'refusal') throw new AiError('refusal', 'refusal');
    const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text ?? '';
    return (JSON.parse(text) as { words: AiWordFill[] }).words ?? [];
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('auth', e.message);
    if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', e.message);
    if (e instanceof Anthropic.NotFoundError || e instanceof Anthropic.BadRequestError) throw new AiError('model', e.message);
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('offline', e.message);
    if (e instanceof Anthropic.APIError) throw new AiError('other', `${e.status ?? ''} ${e.message}`);
    throw new AiError('other', String((e as Error)?.message ?? e));
  }
}

// ── Parent support report ──

export interface AiParentReport { en: string; ar: string }

const PARENT_SCHEMA = {
  type: 'object',
  properties: { en: { type: 'string' }, ar: { type: 'string' } },
  required: ['en', 'ar'],
  additionalProperties: false,
};

const PARENT_SYSTEM = `You write short, warm messages from a Grade 6–7 English teacher in a bilingual school in Kuwait to a student's parents, about the areas where the student needs support.
You receive ONLY anonymized data: the areas below the school's 70% line with their percentages, a few counts, and the teacher's preferred tone. You never receive names.
Write the student's name as the placeholder {name}, the parent as {parent}, the teacher's name as {teacher} and the class as {class}, exactly like that.
Structure (both languages): greeting to {parent}; one positive or neutral opening sentence; the areas that need support with their percent, in plain words a parent understands (no jargon, no "bands"); what the teacher does in class (small-group reteaching, extra practice); 2–4 concrete, realistic things the family can do at home for those exact areas (10–15 minutes a day); an encouraging closing and an invitation to contact the teacher; sign-off with {teacher}.
Be respectful, encouraging and specific. Never blame. 120–200 words each.
"en": clear, simple English. "ar": natural Modern Standard Arabic suitable for Kuwaiti parents (not a word-for-word translation).`;

/** Write the parent message in English and Arabic from anonymized support areas. */
export async function writeParentReport(opts: { apiKey: string; model: string; data: unknown }): Promise<AiParentReport> {
  if (!navigator.onLine) throw new AiError('offline', 'offline');
  const client = new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 120_000 });
  const useFallback = FALLBACK_MODELS.has(opts.model);
  try {
    const response = await client.beta.messages.create({
      model: opts.model,
      max_tokens: 8000,
      system: PARENT_SYSTEM,
      messages: [{ role: 'user', content: `Write the parent message for this student.\n\nData (JSON):\n${JSON.stringify(opts.data)}` }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: PARENT_SCHEMA } },
      ...(useFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    });
    if (response.stop_reason === 'refusal') throw new AiError('refusal', 'refusal');
    const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text ?? '';
    const r = JSON.parse(text) as AiParentReport;
    return { en: r.en ?? '', ar: r.ar ?? '' };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('auth', e.message);
    if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', e.message);
    if (e instanceof Anthropic.NotFoundError || e instanceof Anthropic.BadRequestError) throw new AiError('model', e.message);
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('offline', e.message);
    if (e instanceof Anthropic.APIError) throw new AiError('other', `${e.status ?? ''} ${e.message}`);
    throw new AiError('other', String((e as Error)?.message ?? e));
  }
}
