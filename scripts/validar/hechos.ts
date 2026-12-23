import { abrir, conTurno, deUci, inicioDe, intentar } from '../../src/domain/board.ts';
import { esDeJugada } from '../../src/domain/judge.ts';
import { parseTexto } from '../../src/domain/richtext.ts';
import type { Ejercicio, Posicion } from '../../src/domain/schema.ts';

const TIPO: Record<string, string> = { peón: 'p', peones: 'p', caballo: 'n', caballos: 'n', alfil: 'b', alfiles: 'b', torre: 'r', torres: 'r', dama: 'q', damas: 'q', rey: 'k', reyes: 'k' };
const PIEZA_EN = /(?<!\p{L})(peón|peones|caballo|caballos|alfil|alfiles|torre|torres|dama|damas|rey|reyes)(?: (?:blanc|negr)[oa]s?)? (?:de|está en|están en) ((?:[a-h][1-8](?:, | y )?)+)/giu;

/** Todas las posiciones por las que pasa un ejercicio al resolverlo. */
export function recorridoDe(ej: Ejercicio, pos: Posicion): string[] {
  const { fen } = inicioDe(pos);
  const o = ej.objetivo;
  const fens = [pos.fen, fen];
  if (o.tipo === 'linea') {
    const c = abrir(fen);
    for (const j of o.jugadas) if (intentar(c, deUci(j))) fens.push(c.fen());
  } else if (o.tipo === 'opcion' && o.regla.tipo === 'tras') {
    const c = abrir(fen);
    for (const j of o.regla.jugadas) if (intentar(c, deUci(j))) fens.push(c.fen());
  } else if (esDeJugada(o)) for (const m of abrir(fen).moves({ verbose: true })) if (o.soluciones.includes(m.san)) fens.push(m.after);
  return fens;
}

/** Lo que un texto afirma y el tablero desmiente: "la torre de e8" sin torre en e8, o una jugada imposible. */
export function afirmacionesFalsas(texto: string, fens: string[], jugadas = true): string[] {
  const falsas: string[] = [];
  const partes = parseTexto(texto);
  const plano = partes.map((s) => (s.tipo === 'jugada' ? '' : s.texto)).join('');
  for (const m of plano.matchAll(PIEZA_EN)) {
    const tipo = TIPO[m[1]!.toLowerCase()]!;
    for (const casilla of m[2]!.match(/[a-h][1-8]/g) ?? [])
      if (!fens.some((f) => abrir(f).get(casilla as never)?.type === tipo)) falsas.push(`dice "${m[1]} de ${casilla}", pero no hay esa pieza ahí`);
  }
  // Una explicación puede citar jugadas de ejemplo; un ejercicio solo habla de su posición.
  for (const s of jugadas ? partes : [])
    if (s.tipo === 'jugada' && !fens.some((f) => (['w', 'b'] as const).some((c) => legalesDe(conTurno(f, c)).includes(s.san) || legalesDe(f).includes(s.san)))) falsas.push(`menciona {m:${s.san}}, que no se puede jugar aquí`);
  return falsas;
}
const memoria = new Map<string, string[]>();
function legalesDe(fen: string): string[] {
  let l = memoria.get(fen);
  if (!l) memoria.set(fen, (l = abrir(fen).moves()));
  return l;
}

const hayMate = (fen: string) => abrir(fen).moves().some((s) => s.endsWith('#'));
/** ¿Esta jugada fuerza mate en dos? Toda respuesta del rival debe permitir mate en la siguiente. */
function fuerzaMate(fenTras: string): boolean {
  const r = abrir(fenTras).moves({ verbose: true });
  return r.length > 0 && r.every((x) => hayMate(x.after));
}
/** ¿Toda respuesta del rival a esta jugada permite mate en dos o antes? Con la primera jugada en jaque hay pocas y se comprueban todas. */
export function fuerzaMateEnTres(fenTras: string): boolean {
  const r = abrir(fenTras).moves({ verbose: true });
  return r.length > 0 && r.every((x) => hayMate(x.after) || abrir(x.after).moves({ verbose: true }).sort((a, b) => Number(b.san.includes('+')) - Number(a.san.includes('+'))).some((m) => fuerzaMate(m.after)));
}
/** Primeras jugadas que dan mate en dos; vacío si ya hay mate en una. */
export function primerasDeMateEnDos(fen: string): string[] {
  if (hayMate(fen)) return [];
  return abrir(fen).moves({ verbose: true }).filter((m) => fuerzaMate(m.after)).map((m) => m.san);
}
