import { ataca, idx, juntos, REY, type Fuerte, type TablaFinal } from './finales.ts';

/**
 * Rey y peón contra rey, resuelto por completo. La tabla guarda, para cada posición, cuántas medias jugadas
 * faltan para coronar una pieza que ya gana (0: tablas). Se calcula en el dispositivo la primera vez que hace falta.
 */
const casillaTxt = (s: number) => 'abcdefgh'[s & 7]! + ((s >> 3) + 1);
const num = (s: string) => 'abcdefgh'.indexOf(s[0]!) + (Number(s[1]) - 1) * 8;

let tabla: TablaFinal | null = null;
/** Recibe la tabla calculada en otro hilo. */
export const ponerTablaPeon = (t: TablaFinal) => { tabla = t; };

const atacaPeon = (p: number, s: number) => s >> 3 === (p >> 3) + 1 && Math.abs((s & 7) - (p & 7)) === 1;

/** Pieza que gana al coronar en p8: dama o, si ahoga, torre. null si el rey captura la pieza nueva o queda ahogado con las dos. */
function coronaEn(k: number, p8: number, b: number): Fuerte | null {
  if (juntos(b, p8) && !juntos(k, p8)) return null;
  const ahoga = (x: Fuerte) => !ataca(x, p8, b, k) && REY[b]!.every((t) => juntos(t, k) || t === p8 || ataca(x, p8, t, k));
  return !ahoga('q') ? 'q' : !ahoga('r') ? 'r' : null;
}
const coronaGana = (k: number, p8: number, b: number) => coronaEn(k, p8, b) !== null;

export function tablaPeon(): TablaFinal {
  if (tabla) return tabla;
  const F = new Uint8Array(1 << 18);
  const S = new Uint8Array(1 << 18);
  const pares: [number, number][] = [];
  for (let k = 0; k < 64; k++) for (let b = 0; b < 64; b++) if (k !== b && !juntos(k, b)) pares.push([k, b]);
  // El peón solo avanza: cada casilla se resuelve cuando ya se conocen las de delante.
  for (let p = 55; p >= 8; p--) {
    if ((p & 7) > 3) continue;
    const aqui = pares.filter(([k, b]) => k !== p && b !== p);
    const blancas = aqui.filter(([, b]) => !atacaPeon(p, b));
    const uno = p + 8;
    let tope = 1;
    if (p < 48) for (const [k, b] of aqui) {
      if (k === uno || b === uno) continue;
      tope = Math.max(tope, S[idx(k, uno, b)]! + 1);
      if (p < 16 && k !== p + 16 && b !== p + 16) tope = Math.max(tope, S[idx(k, p + 16, b)]! + 1);
    }
    // n impar: medias jugadas que faltan con turno del bando fuerte; n + 1, con turno del rey solo.
    let cambios = true;
    for (let n = 1; cambios || n <= tope; n += 2) {
      cambios = false;
      for (const [k, b] of blancas) {
        const i = idx(k, p, b);
        if (F[i]) continue;
        const libre = uno !== k && uno !== b;
        if (n === 1) {
          if (p >= 48 && libre && coronaGana(k, uno, b)) { F[i] = 1; cambios = true; }
          continue;
        }
        let gana = libre && p < 48 && (S[idx(k, uno, b)] === n - 1 || (p < 16 && p + 16 !== k && p + 16 !== b && S[idx(k, p + 16, b)] === n - 1));
        for (const k2 of gana ? [] : REY[k]!) if (k2 !== p && S[idx(k2, p, b)] === n - 1 && !juntos(k2, b)) { gana = true; break; }
        if (gana) { F[i] = n; cambios = true; }
      }
      for (const [k, b] of aqui) {
        const i = idx(k, p, b);
        if (S[i]) continue;
        let peor = 0;
        for (const t of REY[b]!) {
          if (juntos(t, k) || atacaPeon(p, t)) continue;
          const f = t === p ? 0 : F[idx(k, p, t)]!;
          if (f === 0) { peor = 0; break; }
          if (f > peor) peor = f;
        }
        if (peor) { S[i] = peor + 1; cambios = true; }
      }
    }
    // Las columnas e-h son el reflejo de a-d.
    for (const [k, b] of aqui) {
      F[idx(k ^ 7, p ^ 7, b ^ 7)] = F[idx(k, p, b)]!;
      S[idx(k ^ 7, p ^ 7, b ^ 7)] = S[idx(k, p, b)]!;
    }
  }
  tabla = { fuerte: F, solo: S };
  return tabla;
}

export interface FinalPeon {
  rey: number;
  peon: number;
  solo: number;
  /** ¿Juega el bando que tiene el peón? */
  toca: boolean;
  /** El peón es negro: el tablero se leyó dado la vuelta. */
  volteado: boolean;
}

/** Lee un FEN con exactamente rey y peón contra rey. null si es otra cosa. */
export function leerPeon(fen: string): FinalPeon | null {
  const [tablero = '', turno] = fen.split(' ');
  const piezas: [string, number][] = [];
  tablero.split('/').forEach((f, i) => {
    let x = 0;
    for (const ch of f) {
      if (/\d/.test(ch)) x += Number(ch);
      else piezas.push([ch, (7 - i) * 8 + x++]);
    }
  });
  const p = piezas.find(([c]) => /p/i.test(c));
  if (piezas.length !== 3 || !p) return null;
  const volteado = p[0] === 'p';
  const en = (c: string) => piezas.find(([x]) => x === c);
  const rey = en(volteado ? 'k' : 'K');
  const solo = en(volteado ? 'K' : 'k');
  if (!rey || !solo) return null;
  const v = (s: number) => (volteado ? s ^ 56 : s);
  return { rey: v(rey[1]), peon: v(p[1]), solo: v(solo[1]), toca: (turno === 'w') !== volteado, volteado };
}

/** Medias jugadas hasta coronar ganando; 0 si es tablas; null si no es este final. */
export function faltanParaCoronar(fen: string): number | null {
  const f = leerPeon(fen);
  if (!f) return null;
  const t = tablaPeon();
  return (f.toca ? t.fuerte : t.solo)[idx(f.rey, f.peon, f.solo)]!;
}

type Paso = { from: string; to: string; promotion?: string };
const paso = (f: FinalPeon, a: number, b: number): Paso => ({
  from: casillaTxt(f.volteado ? a ^ 56 : a), to: casillaTxt(f.volteado ? b ^ 56 : b),
  ...(a === f.peon && b > 55 ? { promotion: coronaEn(f.rey, b, f.solo) ?? 'q' } : {}),
});

/** Mejor jugada del rey solo: si hay tablas, la que las conserva; si no, la que más tarda en perder. */
export function defensaPeon(fen: string): Paso | null {
  const f = leerPeon(fen);
  if (!f || f.toca) return null;
  const t = tablaPeon();
  let mejor = -1;
  let puntos = -Infinity;
  for (const s of REY[f.solo]!) {
    if (juntos(s, f.rey) || atacaPeon(f.peon, s)) continue;
    if (s === f.peon) return paso(f, f.solo, s);
    const v = t.fuerte[idx(f.rey, f.peon, s)]!;
    // Entre las que salvan, quedarse delante del peón y cerca: es lo que hay que aprender a superar.
    const cerca = -Math.abs((s & 7) - (f.peon & 7)) - Math.abs((s >> 3) - (f.peon >> 3) - 1) / 4;
    const p = (v === 0 ? 1000 : v) * 10 + cerca;
    if (p > puntos) { puntos = p; mejor = s; }
  }
  return mejor < 0 ? null : paso(f, f.solo, mejor);
}

/** Jugadas del bando fuerte, con el valor que dejan (0: tablas). `corona`: la jugada corona y gana. */
function jugadasFuertes(f: FinalPeon): { de: number; a: number; valor: number; corona: boolean }[] {
  const t = tablaPeon();
  const r: { de: number; a: number; valor: number; corona: boolean }[] = [];
  const uno = f.peon + 8;
  if (uno !== f.rey && uno !== f.solo) {
    if (f.peon >= 48) r.push({ de: f.peon, a: uno, valor: 0, corona: coronaGana(f.rey, uno, f.solo) });
    else {
      r.push({ de: f.peon, a: uno, valor: t.solo[idx(f.rey, uno, f.solo)]!, corona: false });
      if (f.peon < 16 && f.peon + 16 !== f.rey && f.peon + 16 !== f.solo) r.push({ de: f.peon, a: f.peon + 16, valor: t.solo[idx(f.rey, f.peon + 16, f.solo)]!, corona: false });
    }
  }
  for (const k of REY[f.rey]!) if (k !== f.peon && !juntos(k, f.solo)) r.push({ de: f.rey, a: k, valor: t.solo[idx(k, f.peon, f.solo)]!, corona: false });
  return r;
}

/** La jugada que corona antes. null si no gana. */
export function mejorPeon(fen: string): Paso | null {
  const f = leerPeon(fen);
  if (!f?.toca) return null;
  const js = jugadasFuertes(f);
  const c = js.find((j) => j.corona) ?? js.filter((j) => j.valor > 0).sort((a, b) => a.valor - b.valor)[0];
  return c ? paso(f, c.de, c.a) : null;
}

/** En una posición de tablas, el intento que más respuestas equivocadas deja al rey solo. */
export function intentoPeon(fen: string): Paso | null {
  const f = leerPeon(fen);
  if (!f?.toca) return null;
  const t = tablaPeon();
  let mejor: Paso | null = null;
  let puntos = -Infinity;
  for (const j of jugadasFuertes(f)) {
    if (j.corona) return paso(f, j.de, j.a);
    if (j.valor > 0) return paso(f, j.de, j.a);
    const rey = j.de === f.rey ? j.a : f.rey;
    const peon = j.de === f.peon ? j.a : f.peon;
    if (peon > 55) continue;
    const salidas = REY[f.solo]!.filter((s) => !juntos(s, rey) && !atacaPeon(peon, s));
    if (salidas.includes(peon)) continue; // regala el peón
    const pierden = salidas.filter((s) => t.fuerte[idx(rey, peon, s)]! > 0).length;
    // Trampa más difícil primero; entre iguales, avanzar.
    const p = (salidas.length ? pierden / salidas.length : 0) * 10 + (peon >> 3) * 0.5 + (rey >> 3) * 0.1 - Math.abs((rey & 7) - (peon & 7)) * 0.05;
    if (p > puntos) { puntos = p; mejor = paso(f, j.de, j.a); }
  }
  return mejor;
}

/**
 * Casillas clave de un peón: si su rey llega a una, gana sin importar quién juega ni dónde está el otro rey
 * (salvo que el otro pueda capturar el peón de inmediato).
 */
export function casillasClave(peon: string): string[] {
  const t = tablaPeon();
  const p = num(peon);
  const r: string[] = [];
  for (let k = 0; k < 64; k++) {
    if (k === p) continue;
    let siempre = true;
    for (let b = 0; b < 64 && siempre; b++) {
      if (b === p || b === k || juntos(k, b)) continue;
      const i = idx(k, p, b);
      const captura = juntos(b, p) && !juntos(p, k);
      if (!atacaPeon(p, b) && !t.fuerte[i] && !captura) siempre = false;
      if (!t.solo[i] && !captura) siempre = false;
    }
    if (siempre) r.push(casillaTxt(k));
  }
  return r.sort();
}
