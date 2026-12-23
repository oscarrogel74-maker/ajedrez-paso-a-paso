import type { Color, Move } from 'chess.js';
import { abrir, conTurno, deUci, intentar } from './board.ts';
import { conArticulo, otroColor } from './explain.ts';
import { pasosDe } from './juego.ts';
import { escapeDeMateEnDos } from './judge.ts';
import { atacadasPor, balance, causaDelError, mateEnUna, VALOR } from './material.ts';
import { MATE, mateEn } from './uci.ts';

/** Evaluación de una posición, desde el lado que juega. */
export interface Valor {
  valor: number;
  pv: string[];
}

/** Primera pasada por toda la partida, y segunda, más profunda, solo donde parece haber un error. */
export const NODOS = { pasada: 40_000, detalle: 250_000 };
export const MAXIMO = 3;
const CANDIDATOS = 5;
/** Un error cuenta si quita al menos 10 puntos de cada 100 de resultado esperado. */
const CAIDA = 0.1;
/** También si cuesta dos peones o más en una partida ya decidida, pero solo cuando la causa se puede enseñar. */
const COSTO = 200;
const TOPE = 1500;

const esMate = (v: number) => v > MATE - 1000;
/** Resultado esperado, de 0 a 1. Así perder un peón en una partida ya ganada no parece grave. Curva publicada por Lichess. */
export const esperanza = (v: number): number => (mateEn(v) !== null ? (v > 0 ? 1 : 0) : 1 / (1 + Math.exp(-0.00368208 * v)));

/** Valor de una posición en la que la partida ya terminó. null si sigue. */
export function valorFinal(fen: string): Valor | null {
  const c = abrir(fen);
  if (c.isCheckmate()) return { valor: -MATE, pv: [] };
  return c.isStalemate() || c.isInsufficientMaterial() ? { valor: 0, pv: [] } : null;
}

export type TipoMomento = 'mate-perdido' | 'permite-mate' | 'colgada' | 'gratis' | 'doble-permitido' | 'doble-perdido' | 'sin-causa';

export interface Momento {
  /** Media jugada, desde 0. */
  i: number;
  fen: string;
  san: string;
  tipo: TipoMomento;
  /** Concepto que lo enseña. null si no hay una causa comprobada. */
  tema: string | null;
  texto: string;
  /** Lo que pasó y lo que convenía, en UCI desde `fen`. */
  mala: string[];
  buena: string[];
  caida: number;
}

/** Recorta la línea a jugadas legales. */
function jugar(fen: string, linea: string[]): Move[] {
  const c = abrir(fen);
  const hechas: Move[] = [];
  for (const u of linea) {
    const m = intentar(c, deUci(u));
    if (!m) break;
    hechas.push(m);
  }
  return hechas;
}

/** "12. {m:Nf3} {m:Nc6}": una línea con sus números, desde cualquier posición. */
export function lineaTexto(fen: string, linea: string[]): string {
  let n = Number(fen.split(' ')[5]);
  return jugar(fen, linea).map((m, k) => {
    const numero = m.color === 'w' ? `${n}. ` : k === 0 ? `${n}… ` : '';
    if (m.color === 'b') n++;
    return `${numero}{m:${m.san}}`;
  }).join(' ');
}

/** Lo que gana quien juega al capturar en esa casilla, con la mejor pieza para hacerlo. */
const ganaEn = (fen: string, casilla: string): number =>
  Math.max(0, ...abrir(fen).moves({ verbose: true }).filter((m) => m.captured && m.to === casilla).map(balance));

/**
 * Las piezas que ataca a la vez la jugada, si es un ataque doble que funciona: ataca al menos dos piezas que valen
 * la pena, no la pueden capturar con ganancia y en la línea de Stockfish termina capturando una de ellas.
 */
export function ataqueDoble(m: Move, linea: string[]): string[] | null {
  if (ganaEn(m.after, m.to) > 0) return null;
  const rival = otroColor(m.color);
  const c = abrir(m.after);
  const propio = VALOR[m.promotion ?? m.piece];
  const blancos = atacadasPor(m.after, m.to).filter((s) => {
    const p = c.get(s as never)!;
    return p.type === 'k' || (m.piece !== 'k' && VALOR[p.type] > propio) || (VALOR[p.type] >= 3 && !c.isAttacked(s as never, rival));
  });
  if (blancos.length < 2) return null;
  const tercera = jugar(m.before, linea)[2];
  if (!tercera || tercera.from !== m.to || !blancos.includes(tercera.to)) return null;
  // El rey primero: es el que obliga a responder.
  const peso = (s: string) => { const t = c.get(s as never)!.type; return t === 'k' ? 100 : VALOR[t]; };
  return blancos.sort((a, b) => peso(b) - peso(a));
}

function nombrar(fen: string, casillas: string[]): string {
  const c = abrir(fen);
  const partes = casillas.slice(0, 3).map((s) => { const t = c.get(s as never)!.type; return t === 'k' ? conArticulo(t) : `${conArticulo(t)} de ${s}`; });
  // "a el" se contrae.
  return partes.map((p) => `a ${p}`.replace(/^a el /, 'al ')).join(partes.length === 2 ? ' y ' : ', ').replace(/, ([^,]*)$/, ' y $1');
}

const temaDoble = (m: Move) => (m.piece === 'n' ? 'doble-caballo' : 'doble');

type Causa = Pick<Momento, 'tipo' | 'tema' | 'texto'> & { hasta: { mala: number; buena: number } };

/**
 * Por qué falló una jugada, solo con causas que se comprueban en el tablero. La causa debe coincidir además con
 * la línea de Stockfish. Si ninguna se cumple, no se inventa un motivo.
 */
export function explicar(m: Move, antes: Valor, despues: Valor): Causa {
  const fen = m.before;
  const mejor = jugar(fen, antes.pv)[0];
  const replica = jugar(m.after, despues.pv)[0];
  const n = mateEn(antes.valor);
  if (n === 1) {
    const mate = mejor?.san.endsWith('#') ? mejor : mateEnUna(fen);
    if (mate) return { tipo: 'mate-perdido', tema: 'mate-1', texto: `Tenías jaque mate en una jugada: {m:${mate.san}}.`, hasta: { mala: 1, buena: 1 } };
  }
  if (n === 2 && mejor && escapeDeMateEnDos(mejor.after) === null)
    return { tipo: 'mate-perdido', tema: 'mate-2', texto: `Tenías jaque mate en dos jugadas. Empezaba con {m:${mejor.san}}.`, hasta: { mala: 1, buena: 3 } };

  const causa = causaDelError(m);
  if (causa?.respuesta.san.endsWith('#')) return { tipo: 'permite-mate', tema: 'mate-1', texto: causa.texto, hasta: { mala: 2, buena: 3 } };
  if (causa && replica?.captured && replica.to === causa.respuesta.to) {
    const s = replica.to;
    const rival = otroColor(m.color);
    const enPeligro = m.from !== s && m.to !== s && !abrir(fen).isCheck() && ganaEn(conTurno(fen, rival), s) > 0;
    const p = abrir(fen).get(s)?.type;
    if (enPeligro && p)
      return { tipo: 'colgada', tema: 'salvar', texto: `Tu ${conArticulo(p).split(' ')[1]} de ${s} ya estaba en peligro y {m:${m.san}} no lo resolvió: ${conArticulo(replica.piece)} de ${replica.from} captura y gana material.`, hasta: { mala: 2, buena: 3 } };
    return { tipo: 'colgada', tema: s === m.to ? 'segura' : 'colgadas', texto: causa.texto, hasta: { mala: 2, buena: 3 } };
  }
  if (mejor?.captured && !mejor.promotion && mejor.to !== m.to && balance(mejor) > 0) {
    const pieza = conArticulo(mejor.captured);
    const sola = !abrir(fen).isAttacked(mejor.to, otroColor(m.color));
    return { tipo: 'gratis', tema: 'colgadas', texto: sola ? `{m:${mejor.san}} ganaba ${pieza} de ${mejor.to}, que estaba sin defensa.` : `{m:${mejor.san}} ganaba material: capturaba ${pieza} de ${mejor.to}.`, hasta: { mala: 2, buena: 1 } };
  }
  const recibe = replica && ataqueDoble(replica, despues.pv);
  if (recibe) return { tipo: 'doble-permitido', tema: temaDoble(replica), texto: `Después de {m:${m.san}}, el rival tiene un ataque doble: {m:${replica.san}} ataca ${nombrar(replica.after, recibe)}.`, hasta: { mala: 4, buena: 3 } };
  const hace = mejor && ataqueDoble(mejor, antes.pv);
  if (hace) return { tipo: 'doble-perdido', tema: temaDoble(mejor), texto: `Había un ataque doble: {m:${mejor.san}} atacaba ${nombrar(mejor.after, hace)}.`, hasta: { mala: 2, buena: 3 } };
  return { tipo: 'sin-causa', tema: null, texto: mejor ? `Stockfish prefería {m:${mejor.san}}. La app no puede comprobar un motivo concreto; mira cómo seguía.` : '', hasta: { mala: 3, buena: 5 } };
}

/* ---------- revisión por partes, para poder salir y volver ---------- */

export interface RevisionRun {
  id: string;
  /** Primera pasada: una evaluación por posición, en orden. */
  valores: Valor[];
  /** Segunda pasada: antes y después de cada jugada sospechosa. */
  detalle: Record<number, Valor[]>;
  indice: number;
}
export type AccionRevision = { tipo: 'valor'; valor: Valor } | { tipo: 'detalle'; i: number; valor: Valor } | { tipo: 'ir'; indice: number };

export const iniciarRevision = (id: string): RevisionRun => ({ id, valores: [], detalle: {}, indice: 0 });

export function avanzarRevision(r: RevisionRun, a: AccionRevision): RevisionRun {
  if (a.tipo === 'valor') return { ...r, valores: [...r.valores, a.valor] };
  if (a.tipo === 'detalle') return { ...r, detalle: { ...r.detalle, [a.i]: [...(r.detalle[a.i] ?? []), a.valor] } };
  return a.indice < 0 ? r : { ...r, indice: a.indice };
}

interface Juicio {
  i: number;
  caida: number;
  /** Centipeones perdidos, sin contar más allá de una ventaja total. */
  costo: number;
  /** Mate en una o en dos que no se dio. */
  mate: boolean;
}

function juzgar(i: number, antes: Valor, despues: Valor): Juicio {
  const n = mateEn(antes.valor);
  const mate = n !== null && n >= 1 && n <= 2 && !esMate(-despues.valor);
  const corto = (v: number) => Math.max(-TOPE, Math.min(TOPE, v));
  return { i, mate, caida: Math.max(0, esperanza(antes.valor) - esperanza(-despues.valor)), costo: Math.max(0, corto(antes.valor) - corto(-despues.valor)) };
}
const grave = (j: Juicio) => j.caida >= CAIDA || j.mate;
const cuenta = (j: Juicio) => grave(j) || j.costo >= COSTO;
const peso = (j: Juicio) => j.caida + (j.mate ? 0.2 : 0) + (0.15 * Math.min(j.costo, 900)) / 900;

/** Jugadas propias que merecen una segunda mirada, de más a menos grave. */
export function sospechosas(jugadas: string[], color: Color, valores: Valor[]): number[] {
  return jugadas.map((_, i) => i).filter((i) => (i % 2 === 0 ? 'w' : 'b') === color)
    .map((i) => juzgar(i, valores[i]!, valores[i + 1]!)).filter(cuenta)
    .sort((a, b) => peso(b) - peso(a) || a.i - b.i).slice(0, CANDIDATOS).map((j) => j.i);
}

export type Tarea = { fen: string; nodos: number; accion: (v: Valor) => AccionRevision; avance: number };

/** Lo siguiente que hay que analizar. null cuando ya se puede mostrar. */
export function siguienteTarea(r: RevisionRun, jugadas: string[], color: Color): Tarea | null {
  const pasos = pasosDe(jugadas);
  const total = pasos.length + 1;
  const fenDe = (i: number) => (i < pasos.length ? pasos[i]!.antes : pasos.at(-1)!.despues);
  if (r.valores.length < total)
    return { fen: fenDe(r.valores.length), nodos: NODOS.pasada, avance: (r.valores.length / total) * 0.6, accion: (valor) => ({ tipo: 'valor', valor }) };
  const lista = sospechosas(jugadas, color, r.valores);
  for (const [k, i] of lista.entries()) {
    const hechas = r.detalle[i]?.length ?? 0;
    if (hechas < 2) return { fen: fenDe(i + hechas), nodos: NODOS.detalle, avance: 0.6 + (0.4 * (k + hechas / 2)) / lista.length, accion: (valor) => ({ tipo: 'detalle', i, valor }) };
  }
  return null;
}

/** Los momentos más instructivos: pesan más los que se pueden explicar, y se evita repetir el mismo tema. */
export function elegirMomentos(r: RevisionRun, jugadas: string[]): Momento[] {
  const pasos = pasosDe(jugadas);
  const todos = Object.entries(r.detalle).flatMap(([k, [antes, despues]]) => {
    const i = Number(k);
    if (!antes || !despues) return [];
    const j = juzgar(i, antes, despues);
    if (!cuenta(j)) return [];
    const p = pasos[i]!;
    const m = intentar(abrir(p.antes), deUci(p.uci))!;
    const { hasta, ...causa } = explicar(m, antes, despues);
    if (!grave(j) && !causa.tema) return [];
    const momento: Momento = { i, fen: p.antes, san: p.san, ...causa, mala: [p.uci, ...despues.pv].slice(0, hasta.mala), buena: antes.pv.slice(0, hasta.buena), caida: j.caida };
    return [{ momento, puntos: peso(j) + (causa.tema ? 0.15 : 0) }];
  });
  const elegidos: Momento[] = [];
  while (elegidos.length < MAXIMO && todos.length) {
    const vale = (x: (typeof todos)[number]) => x.puntos - 0.2 * elegidos.filter((e) => e.tipo === x.momento.tipo).length;
    todos.sort((a, b) => vale(b) - vale(a) || a.momento.i - b.momento.i);
    elegidos.push(todos.shift()!.momento);
  }
  return elegidos.sort((a, b) => a.i - b.i);
}

export const numeroDe = (i: number) => Math.floor(i / 2) + 1;
