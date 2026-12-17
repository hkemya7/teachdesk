// Default parent-message templates. Editable in Settings → Parent message templates.
// Placeholders are filled from the student's record:
//   {parent} {name} {class} {teacher} {strength} {weakness} {overall}
//   {absences} {lates} {positives} {concerns} {date}
import type { Template } from './types';

export const PLACEHOLDERS = ['parent', 'name', 'class', 'teacher', 'strength', 'weakness', 'overall', 'absences', 'lates', 'positives', 'concerns', 'date'] as const;

export const DEFAULT_TEMPLATES: Omit<Template, 'id'>[] = [
  // ── English ──
  { kind: 'parent-msg', lang: 'en', title: 'Positive update',
    body: 'Dear {parent},\n\nI am happy to share that {name} has been doing very well in English class ({class}). {name} is especially strong in {strength} and has received {positives} positive notes recently. Thank you for your support at home.\n\nKind regards,\n{teacher}' },
  { kind: 'parent-msg', lang: 'en', title: 'Academic support needed',
    body: 'Dear {parent},\n\nI would like to update you on {name}\'s progress in English ({class}). {name}\'s overall test result is {overall}, and {name} needs more practice in {weakness}. I am giving extra support in class; reading together for 15 minutes a day at home would help a lot.\n\nPlease contact me if you have any questions.\n\nKind regards,\n{teacher}' },
  { kind: 'parent-msg', lang: 'en', title: 'Homework / behavior concern',
    body: 'Dear {parent},\n\nI am writing about {name} in English class ({class}). Recently I have recorded {concerns} concerns (for example missing homework or being unprepared). I am sure that with your help {name} can improve quickly. Could you please check {name}\'s homework each evening?\n\nThank you,\n{teacher}' },
  { kind: 'parent-msg', lang: 'en', title: 'Attendance',
    body: 'Dear {parent},\n\nThis is a note about {name}\'s attendance in English class ({class}): {absences} absences and {lates} late arrivals so far. Regular attendance is important for {name}\'s progress. Please let me know if there is anything I should be aware of.\n\nKind regards,\n{teacher}' },
  { kind: 'parent-msg', lang: 'en', title: 'Meeting request',
    body: 'Dear {parent},\n\nI would like to invite you to a short meeting to discuss {name}\'s progress in English ({class}). Please let me know a day and time that suits you.\n\nKind regards,\n{teacher}' },
  // ── Arabic ──
  { kind: 'parent-msg', lang: 'ar', title: 'تحديث إيجابي',
    body: 'حضرة {parent} المحترم،\n\nيسعدني أن أشارككم أن {name} يقدم أداءً مميزًا في مادة اللغة الإنجليزية ({class})، وخاصة في {strength}، وقد حصل مؤخرًا على {positives} ملاحظات إيجابية. شكرًا لدعمكم المستمر.\n\nمع خالص التحية،\n{teacher}' },
  { kind: 'parent-msg', lang: 'ar', title: 'حاجة إلى دعم أكاديمي',
    body: 'حضرة {parent} المحترم،\n\nأود أن أطلعكم على مستوى {name} في مادة اللغة الإنجليزية ({class}). نتيجة {name} الإجمالية في الاختبارات هي {overall}، ويحتاج إلى مزيد من التدريب في {weakness}. أقدّم له دعمًا إضافيًا في الصف، والقراءة معه في المنزل 15 دقيقة يوميًا ستساعده كثيرًا.\n\nلا تترددوا في التواصل معي لأي استفسار.\n\nمع خالص التحية،\n{teacher}' },
  { kind: 'parent-msg', lang: 'ar', title: 'ملاحظة حول الواجبات والسلوك',
    body: 'حضرة {parent} المحترم،\n\nأكتب إليكم بخصوص {name} في مادة اللغة الإنجليزية ({class}). سجّلت مؤخرًا {concerns} ملاحظات (مثل عدم حل الواجب أو عدم الاستعداد). أنا واثق أنه بمساعدتكم سيتحسن {name} بسرعة. أرجو متابعة واجباته كل مساء.\n\nشكرًا لتعاونكم،\n{teacher}' },
  { kind: 'parent-msg', lang: 'ar', title: 'الحضور',
    body: 'حضرة {parent} المحترم،\n\nهذه ملاحظة حول حضور {name} في حصة اللغة الإنجليزية ({class}): {absences} غياب و{lates} تأخير حتى الآن. الانتظام في الحضور مهم لتقدم {name}. أرجو إعلامي إن كان هناك ما يجب أن أعرفه.\n\nمع خالص التحية،\n{teacher}' },
  { kind: 'parent-msg', lang: 'ar', title: 'طلب اجتماع',
    body: 'حضرة {parent} المحترم،\n\nأود دعوتكم إلى اجتماع قصير لمناقشة مستوى {name} في مادة اللغة الإنجليزية ({class}). أرجو إعلامي باليوم والوقت المناسبين لكم.\n\nمع خالص التحية،\n{teacher}' },
];

/** Replace {placeholders}; unknown ones are left as they are so they are easy to spot. */
export function fillTemplate(body: string, values: Partial<Record<(typeof PLACEHOLDERS)[number], string>>) {
  return body.replace(/\{(\w+)\}/g, (m, k: string) => (values as Record<string, string | undefined>)[k] ?? m);
}
