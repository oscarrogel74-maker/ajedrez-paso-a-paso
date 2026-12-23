/**
 * Tabla exacta de los finales de rey y dama, o rey y torre, contra rey solo.
 * Se calcula hacia atrás desde las posiciones de mate, así el rival siempre se defiende lo mejor posible
 * y la app sabe cuántas jugadas faltan. Todo ocurre en el dispositivo, sin motor.
 */
export type Fuerte = 'q' | 'r';

export interface TablaFinal {
  /** Medias jugadas hasta el mate cuando juega el bando fuerte; 0 = no hay mate. */
  fuerte: Uint8Array;
  /** Igual cuando juega el rey solo, más 1 (1 = ya es mate); 0 = no pierde. */
  solo: Uint8Array;
}

export const idx = (rey: number, pieza: number, solo: number) => (rey << 12) | (pieza << 6) | solo;
export const casillaNum = (s: string) => (Number(s[1]) - 1) * 8 + (s.charCodeAt(0) - 97);
export const casillaTxt = (n: number) => String.fromCharCode(97 + (n & 7)) + ((n >> 3) + 1);

export const REY: number[][] = [];
const RAYOS: number[][][] = [];
for (let s = 0; s < 64; s++) {
  const x = s & 7;
  const y = s >> 3;
  const rey: number[] = [];
  const rayos: number[][] = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const rayo: number[] = [];
    for (let i = x + dx, j = y + dy; i >= 0 && i < 8 && j >= 0 && j < 8; i += dx, j += dy) rayo.push(j * 8 + i);
    if (rayo.length) rey.push(rayo[0]!);
    rayos.push(rayo);
  }
  REY.push(rey);
  RAYOS.push(rayos);
}
export const juntos = (a: number, b: number) => Math.abs((a & 7) - (b & 7)) <= 1 && Math.abs((a >> 3) - (b >> 3)) <= 1;

/** ¿La pieza de `desde` ataca `a`, con el rey propio en `tapa` como único obstáculo? */
export function ataca(fuerte: Fuerte, desde: number, a: number, tapa: number): boolean {
  if (desde === a) return false;
  const dx = (a & 7) - (desde & 7);
  const dy = (a >> 3) - (desde >> 3);
  if (!(dx === 0 || dy === 0 || (fuerte === 'q' && Math.abs(dx) === Math.abs(dy)))) return false;
  const paso = Math.sign(dy) * 8 + Math.sign(dx);
  for (let s = desde + paso; s !== a; s += paso) if (s === tapa) return false;
  return true;
}

function* destinosPieza(fuerte: Fuerte, desde: number, rey: number, solo: number): Generator<number> {
  for (let r = 0; r < (fuerte === 'q' ? 8 : 4); r++)
    for (const s of RAYOS[desde]![r]!) {
      if (s === rey || s === solo) break;
      yield s;
    }
}

const calculadas = new Map<Fuerte, TablaFinal>();
/** Recibe una tabla calculada en otro hilo. */
export const ponerTablaFinal = (fuerte: Fuerte, t: TablaFinal) => void calculadas.set(fuerte, t);

export function tablaFinal(fuerte: Fuerte): TablaFinal {
  const previa = calculadas.get(fuerte);
  if (previa) return previa;
  const F = new Uint8Array(1 << 18);
  const S = new Uint8Array(1 << 18);

  /** Resuelve un turno del rey solo: 0 si aún tiene una salida que no pierde. */
  const cerrar = (k: number, p: number, b: number): number => {
    let peor = 0;
    let legales = 0;
    for (const t of REY[b]!) {
      if (juntos(t, k)) continue;
      if (t === p) return 0; // captura la pieza: tablas
      if (ataca(fuerte, p, t, k)) continue;
      legales++;
      const f = F[idx(k, p, t)]!;
      if (f === 0) return 0;
      if (f > peor) peor = f;
    }
    if (legales) return peor + 2;
    return ataca(fuerte, p, b, k) ? 1 : 0; // mate o ahogado
  };

  let frente: number[] = [];
  for (let k = 0; k < 64; k++)
    for (let p = 0; p < 64; p++)
      for (let b = 0; b < 64; b++) {
        if (k === p || k === b || p === b || juntos(k, b)) continue;
        if (!ataca(fuerte, p, b, k)) continue;
        if (cerrar(k, p, b) === 1) { S[idx(k, p, b)] = 1; frente.push(idx(k, p, b)); }
      }

  for (let n = 1; frente.length; n += 2) {
    // El bando fuerte llega a una posición perdida para el rey solo: gana en n medias jugadas.
    const nuevas: number[] = [];
    for (const e of frente) {
      const k = e >> 12;
      const p = (e >> 6) & 63;
      const b = e & 63;
      const marcar = (k0: number, p0: number) => {
        const i = idx(k0, p0, b);
        if (F[i] || juntos(k0, b) || ataca(fuerte, p0, b, k0)) return; // el rival no puede estar en jaque si me toca
        F[i] = n;
        nuevas.push(i);
      };
      for (const k0 of REY[k]!) if (k0 !== p && k0 !== b) marcar(k0, p);
      for (const p0 of destinosPieza(fuerte, p, k, b)) marcar(k, p0);
    }
    // El rey solo pierde si todas sus jugadas llevan a posiciones ganadas para el otro.
    frente = [];
    for (const e of nuevas) {
      const k = e >> 12;
      const p = (e >> 6) & 63;
      for (const b0 of REY[e & 63]!) {
        if (b0 === p || b0 === k || juntos(b0, k)) continue;
        const i = idx(k, p, b0);
        if (S[i]) continue;
        const v = cerrar(k, p, b0);
        if (v > 1) { S[i] = v; frente.push(i); }
      }
    }
  }
  const t = { fuerte: F, solo: S };
  calculadas.set(fuerte, t);
  return t;
}

export interface Final {
  fuerte: Fuerte;
  rey: number;
  pieza: number;
  solo: number;
  /** ¿Juega el bando que tiene la pieza? */
  toca: boolean;
}

/** Lee un FEN con exactamente rey y dama (o torre) contra rey. null si es otra cosa. */
export function leerFinal(fen: string): Final | null {
  const [tablero = '', turno] = fen.split(' ');
  const piezas: [string, number][] = [];
  tablero.split('/').forEach((fila, i) => {
    let x = 0;
    for (const ch of fila) {
      if (/\d/.test(ch)) x += Number(ch);
      else piezas.push([ch, (7 - i) * 8 + x++]);
    }
  });
  const mayor = piezas.find(([c]) => /[qr]/i.test(c));
  if (piezas.length !== 3 || !mayor) return null;
  const blanca = mayor[0] === mayor[0].toUpperCase();
  const rey = piezas.find(([c]) => c === (blanca ? 'K' : 'k'));
  const solo = piezas.find(([c]) => c === (blanca ? 'k' : 'K'));
  if (!rey || !solo) return null;
  return { fuerte: mayor[0].toLowerCase() as Fuerte, rey: rey[1], pieza: mayor[1], solo: solo[1], toca: (turno === 'w') === blanca };
}

/** Jugadas del bando fuerte que faltan para el mate con el mejor juego de ambos; null si no hay mate. */
export function jugadasParaMate(fen: string): number | null {
  const f = leerFinal(fen);
  if (!f) return null;
  const t = tablaFinal(f.fuerte);
  const i = idx(f.rey, f.pieza, f.solo);
  const v = f.toca ? t.fuerte[i]! : t.solo[i]!;
  if (v === 0) return null;
  return f.toca ? (v + 1) / 2 : (v - 1) / 2;
}

/** Defensa más larga del rey solo. Entre iguales prefiere el centro, donde más cuesta encerrarlo. */
export function defensa(fen: string): { from: string; to: string } | null {
  const f = leerFinal(fen);
  if (!f || f.toca) return null;
  const t = tablaFinal(f.fuerte);
  let mejor = -1;
  let puntos = -Infinity;
  for (const s of REY[f.solo]!) {
    if (juntos(s, f.rey) || (s !== f.pieza && ataca(f.fuerte, f.pieza, s, f.rey))) continue;
    if (s === f.pieza) { mejor = s; break; }
    const v = t.fuerte[idx(f.rey, f.pieza, s)]!;
    const alBorde = Math.min(s & 7, 7 - (s & 7)) + Math.min(s >> 3, 7 - (s >> 3));
    const p = (v === 0 ? 1000 : v) * 10 + alBorde;
    if (p > puntos) { puntos = p; mejor = s; }
  }
  return mejor < 0 ? null : { from: casillaTxt(f.solo), to: casillaTxt(mejor) };
}

/** Una jugada que mantiene el mate más corto, para pistas y solución. */
export function mejorFinal(fen: string): { from: string; to: string } | null {
  const f = leerFinal(fen);
  if (!f || !f.toca) return null;
  const t = tablaFinal(f.fuerte);
  const meta = t.fuerte[idx(f.rey, f.pieza, f.solo)]!;
  if (!meta) return null;
  for (const p of destinosPieza(f.fuerte, f.pieza, f.rey, f.solo)) if (t.solo[idx(f.rey, p, f.solo)] === meta) return { from: casillaTxt(f.pieza), to: casillaTxt(p) };
  for (const k of REY[f.rey]!) {
    if (k === f.pieza || k === f.solo || juntos(k, f.solo)) continue;
    if (t.solo[idx(k, f.pieza, f.solo)] === meta) return { from: casillaTxt(f.rey), to: casillaTxt(k) };
  }
  return null;
}
