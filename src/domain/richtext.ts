import { formatSan, speakSan, type Notacion } from './notation.ts';

/**
 * Marcas dentro de los textos:
 *   {m:Nf3}            jugada en SAN; se muestra en la notación del perfil
 *   {t:columna}        término del glosario
 *   {t:columna|columnas} término con otro texto visible
 */
export type Segmento =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'jugada'; san: string }
  | { tipo: 'termino'; id: string; texto: string };

const MARCA = /\{(m|t):([^}|]+)(?:\|([^}]+))?\}/g;

export function parseTexto(entrada: string): Segmento[] {
  const salida: Segmento[] = [];
  let fin = 0;
  for (const m of entrada.matchAll(MARCA)) {
    if (m.index > fin) salida.push({ tipo: 'texto', texto: entrada.slice(fin, m.index) });
    const valor = m[2] ?? '';
    if (m[1] === 'm') salida.push({ tipo: 'jugada', san: valor });
    else salida.push({ tipo: 'termino', id: valor, texto: m[3] ?? valor });
    fin = m.index + m[0].length;
  }
  if (fin < entrada.length) salida.push({ tipo: 'texto', texto: entrada.slice(fin) });
  return salida;
}

export function textoPlano(entrada: string, notacion: Notacion): string {
  return parseTexto(entrada)
    .map((s) => (s.tipo === 'jugada' ? formatSan(s.san, notacion) : s.texto))
    .join('');
}

export function textoVoz(entrada: string): string {
  return parseTexto(entrada)
    .map((s) => (s.tipo === 'jugada' ? speakSan(s.san) : s.texto))
    .join('')
    .replace(/\b([a-h])([1-8])\b/g, '$1 $2');
}

export function contarPalabras(entrada: string): number {
  return textoPlano(entrada, 'es').split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
}
