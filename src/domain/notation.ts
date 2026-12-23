export type Notacion = 'es' | 'figurine' | 'en';

const ES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };
const FIG: Record<string, string> = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
const VOZ: Record<string, string> = { K: 'rey', Q: 'dama', R: 'torre', B: 'alfil', N: 'caballo' };

/** Traduce SAN interno (inglés) a la notación del perfil. Reemplazo simultáneo: R es torre en inglés y rey en español. */
export function formatSan(san: string, notacion: Notacion): string {
  if (notacion === 'en') return san;
  const mapa = notacion === 'es' ? ES : FIG;
  return san.replace(/[KQRBN]/g, (letra) => mapa[letra] ?? letra);
}

/** Jugada en palabras, para narración y lectores de pantalla. */
export function speakSan(san: string): string {
  const jaque = san.endsWith('#') ? ', jaque mate' : san.endsWith('+') ? ', jaque' : '';
  const base = san.replace(/[+#]$/, '');
  if (base === 'O-O') return `enroque corto${jaque}`;
  if (base === 'O-O-O') return `enroque largo${jaque}`;
  const [cuerpo = '', corona] = base.split('=');
  const pieza = VOZ[cuerpo[0] ?? ''];
  const resto = (pieza ? cuerpo.slice(1) : cuerpo)
    .replace('x', ' captura ')
    .replace(/([a-h])([1-8])/g, ' $1 $2 ');
  const texto = `${pieza ?? 'peón'} ${resto}${corona ? ` y corona ${VOZ[corona]}` : ''}`;
  return texto.replace(/\s+/g, ' ').trim() + jaque;
}
