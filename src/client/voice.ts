/** Writes what the doctor says into a text box. The browser itself turns the sound into text:
 *  Chrome sends it to Google, and Edge to Microsoft. Voxa never gets the sound. */
import { gapFor, insertAt } from '~/lib/words';
import { byId, lang, t, toast } from './dom';

interface Heard { isFinal: boolean; 0: { transcript: string } }
interface Listener {
  lang: string; continuous: boolean; interimResults: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<Heard> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Maker = new () => Listener;
const maker = () => (window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: Maker }).webkitSpeechRecognition;

const PROBLEMS: Record<string, string> = {
  'not-allowed': t('Allow the microphone for this site, then try again.', 'اسمح للموقع باستخدام الميكروفون، ثم حاول مرة أخرى.'),
  'audio-capture': t('No microphone was found.', 'لم نجد ميكروفونًا.'),
};
const OTHER = t('This browser cannot turn speech into text. Open Voxa in Chrome or Edge.', 'هذا المتصفح لا يحوّل الصوت إلى نص. افتح فوكسا في Chrome أو Edge.');

/** `root` is a Voice component, and `box` is the text it writes into. */
export function voice(root: HTMLElement, box: HTMLTextAreaElement): void {
  const [button, name, language, live] = ['mic', 'mic-name', 'mic-lang', 'mic-live'].map((id) => byId(root, id)) as [HTMLButtonElement, HTMLElement, HTMLButtonElement, HTMLElement];
  let speech: Listener | null = null;
  let spoken: 'ar' | 'en' = lang;
  let placed = false;
  for (const type of ['pointerup', 'keyup']) box.addEventListener(type, () => (placed = true));
  const drawLanguage = () => { language.textContent = spoken === 'ar' ? 'العربية' : 'English'; };
  const draw = () => {
    root.classList.toggle('is-on', Boolean(speech));
    button.setAttribute('aria-pressed', String(Boolean(speech)));
    name.textContent = speech ? t('Stop', 'أوقف') : t('Speak', 'تكلّم');
    if (!speech) live.textContent = '';
    else if (!live.textContent) live.textContent = t('Listening…', 'أسمعك…');
  };
  const stop = () => { const old = speech; speech = null; old?.stop(); draw(); };

  function start(): void {
    const Speech = maker();
    if (!Speech) return toast(OTHER);
    const gap = gapFor(box.value, box.selectionStart, box.selectionEnd, placed);
    if (gap) box.setSelectionRange(...gap);
    if (gap && gap[1] >= box.value.trimEnd().length) box.scrollIntoView({ block: 'end' }); // the end of the text is where the words appear
    if (matchMedia('(pointer: fine)').matches) box.focus({ preventScroll: true }); // shows the place. On a phone it would open the keyboard
    const mine = new Speech();
    mine.lang = spoken === 'ar' ? 'ar-SA' : 'en-US';
    mine.continuous = true;
    mine.interimResults = true;
    mine.onresult = (e) => {
      let waiting = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const heard = e.results[i]!;
        if (!heard.isFinal) { waiting += heard[0].transcript; continue; }
        const next = insertAt(box.value, box.selectionStart, box.selectionEnd, heard[0].transcript);
        box.value = next.text;
        box.setSelectionRange(next.at, next.at);
        box.dispatchEvent(new Event('input', { bubbles: true })); // so it is saved like typing
      }
      live.textContent = waiting || t('Listening…', 'أسمعك…');
    };
    mine.onerror = ({ error }) => {
      if (error === 'no-speech' || error === 'aborted') return;
      if (speech === mine) speech = null;
      toast(PROBLEMS[error] ?? OTHER);
      draw();
    };
    // Chrome stops by itself after a silence, so it is started again until the doctor presses Stop.
    mine.onend = () => { if (speech === mine) try { mine.start(); } catch { stop(); } };
    speech = mine;
    try { mine.start(); } catch { stop(); }
    draw();
  }

  button.addEventListener('click', () => (speech ? stop() : start()));
  language.addEventListener('click', () => {
    spoken = spoken === 'ar' ? 'en' : 'ar';
    drawLanguage();
    if (speech) { stop(); start(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && speech) stop(); });
  drawLanguage();
  draw();
}
