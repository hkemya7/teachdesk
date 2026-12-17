import { useRef, useState } from 'react';
import { Icon } from './Icon';
import { useT } from '../i18n/useT';
import { toast } from './ui';

// Minimal typing for the browser speech API (not in TypeScript's DOM types).
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
function getRecognition(): (new () => Recognition) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as (new () => Recognition) | null;
}

/**
 * Dictation button. Uses the Web Speech API when the device supports it.
 * Inside iOS home-screen apps this is often unavailable, so we show a tip
 * to use the keyboard's own 🎤 dictation key, which works very well.
 */
export function MicButton({ onText }: { onText: (text: string) => void }) {
  const { t, lang: uiLang } = useT();
  const [lang, setLang] = useState<'en' | 'ar'>(uiLang);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);

  const toggle = () => {
    const R = getRecognition();
    if (!R) { toast(t('voice.tip')); return; }
    if (listening) { rec.current?.stop(); return; }
    try {
      const r = new R();
      r.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
      r.interimResults = false;
      r.continuous = false;
      r.onresult = (e) => {
        const text = Array.from(e.results).map((res) => res[0].transcript).join(' ');
        if (text) onText(text);
      };
      r.onerror = () => { setListening(false); toast(t('voice.tip')); };
      r.onend = () => setListening(false);
      r.start();
      rec.current = r;
      setListening(true);
    } catch {
      toast(t('voice.tip'));
    }
  };

  return (
    <div className="inline-flex items-center gap-1">
      <button type="button" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
        className="h-9 min-w-[36px] rounded-full px-2 text-xs font-bold text-slate-500 ring-1 ring-slate-300 dark:ring-slate-700"
        aria-label="Dictation language">{lang === 'en' ? 'EN' : 'ع'}</button>
      <button type="button" onClick={toggle} aria-label={t('voice.start')}
        className={`flex h-9 w-9 items-center justify-center rounded-full ${listening ? 'animate-pulse bg-rose-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
        <Icon name="mic" className="h-5 w-5" />
      </button>
      {listening && <span className="text-xs text-rose-600">{t('voice.listening')}</span>}
    </div>
  );
}

/** Append dictated text to existing text with a space. */
export const appendText = (prev: string, add: string) => (prev ? `${prev.trimEnd()} ${add}` : add);
