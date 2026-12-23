import { textoVoz } from '../domain/richtext.ts';

/** Narración con la voz del dispositivo: no necesita conexión si la voz está instalada. */
const PREFERIDAS = ['es-mx', 'es-us', 'es-419', 'es-co', 'es-ar', 'es-cl', 'es-pe'];

function voz(): SpeechSynthesisVoice | null {
  const es = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('es'));
  for (const p of PREFERIDAS) {
    const v = es.find((x) => x.lang.toLowerCase().replace('_', '-') === p);
    if (v) return v;
  }
  return es[0] ?? null;
}

export const hayVoz = () => typeof speechSynthesis !== 'undefined';
export const callar = () => { if (hayVoz()) speechSynthesis.cancel(); };

export function narrar(texto: string): void {
  if (!hayVoz()) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(textoVoz(texto));
  const v = voz();
  if (v) u.voice = v;
  u.lang = v?.lang ?? 'es-MX';
  u.rate = 0.95;
  speechSynthesis.speak(u);
}
