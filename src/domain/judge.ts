import type { Chess, Move, PieceSymbol, Square } from 'chess.js';
import { abrir, aUci, casillasDe, conTurno, deUci, INICIAL, inicioDe, intentar, minimoRecorrido, piezaDeRecorrido, reyDe, turnoDe, type Jugada } from './board.ts';
import { bando, conArticulo, escapeDeMate, explicarEnroque, explicarIlegal, metodoSalida, nombrePieza, otroColor } from './explain.ts';
import type { Ejercicio, Objetivo, Posicion } from './schema.ts';

export interface Retro {
  texto: string;
  flechas: string[];
  /** Casilla donde se dibuja la marca de acierto o error. */
  casilla?: string;
  /** Posición justo después del error, antes de la respuesta del rival. */
  fenError?: string;
}

export type Juicio =
  | { tipo: 'ilegal'; retro: Retro }
  | { tipo: 'correcta'; fen: string; san: string; completo: boolean; visitadas: string[] }
  | { tipo: 'incorrecta'; fen: string; ultima: Jugada; retro: Retro };

type ObjetivoJugada = Extract<Objetivo, { soluciones: string[] }>;
export const esDeJugada = (o: Objetivo): o is ObjetivoJugada => 'soluciones' in o;

/** ¿Cumple esta jugada el objetivo? Se calcula con las reglas, no comparando con la lista escrita. */
export function cumple(o: ObjetivoJugada, fenAntes: string, m: Move): boolean {
  switch (o.tipo) {
    case 'jugada':
    case 'mejor-jugada':
      return o.soluciones.includes(m.san);
    case 'mate':
      return m.san.endsWith('#');
    case 'jaque':
      return /[+#]$/.test(m.san);
    case 'salir-de-jaque':
      return o.metodo === undefined || metodoSalida(fenAntes, m) === o.metodo;
    case 'enroque':
      return o.lado === 'corto' ? m.isKingsideCastle() : m.isQueensideCastle();
    case 'al-paso':
      return m.isEnPassant();
    case 'coronar':
      return m.promotion !== undefined && (o.pieza === undefined || m.promotion === o.pieza);
  }
}

export function necesitaCorona(fen: string, from: string, to: string): boolean {
  return abrir(fen).moves({ square: from as Square, verbose: true }).some((m) => m.to === to && m.promotion);
}

const METODO = { mover: 'moviendo el rey', capturar: 'capturando la pieza que da jaque', bloquear: 'poniendo una pieza en medio' };

/** Por qué una jugada legal no cumple el objetivo, con la refutación que se dibuja en el tablero. */
function refutar(ej: Ejercicio, o: ObjetivoJugada, m: Move): { texto: string; respuesta?: Move; flechas: string[] } {
  const escrita = ej.refutaciones?.find((r) => r.jugada === m.san);
  const tras = abrir(m.after);
  if (escrita) {
    const respuesta = escrita.respuesta ? tras.moves({ verbose: true }).find((x) => x.san === escrita.respuesta) : undefined;
    return { texto: escrita.texto, ...(respuesta ? { respuesta } : {}), flechas: respuesta ? [aUci(respuesta)] : [] };
  }
  const nada = (texto: string) => ({ texto, flechas: [] as string[] });
  if (tras.isStalemate())
    return nada(`Ahogado: las ${bando(tras.turn())} no están en jaque y no tienen ninguna jugada legal. La partida termina en tablas.`);
  switch (o.tipo) {
    case 'mate': {
      if (!tras.isCheck()) return nada(`Después de {m:${m.san}} el rey no está atacado. Sin jaque no hay mate.`);
      const e = escapeDeMate(m.after);
      return e ? { texto: e.texto, respuesta: e.jugada, flechas: [aUci(e.jugada)] } : nada('Todavía no es mate.');
    }
    case 'jaque':
      return nada(`Después de {m:${m.san}} ninguna pieza tuya ataca al rey, así que no es jaque.`);
    case 'salir-de-jaque':
      return nada(`Así también sales del jaque, pero aquí practicamos otra forma: ${METODO[o.metodo ?? 'mover']}.`);
    case 'enroque':
      if (m.isKingsideCastle() || m.isQueensideCastle())
        return nada(`Enrocaste, pero ese es el enroque ${m.isKingsideCastle() ? 'corto' : 'largo'}. Aquí buscamos el ${o.lado}, hacia la otra torre.`);
      return nada('Esa jugada es legal, pero no es el enroque: el rey debe moverse dos casillas hacia la torre.');
    case 'al-paso':
      return nada('Esa jugada es legal, pero pierdes la oportunidad: la captura al paso solo se permite justo después del avance doble.');
    case 'coronar':
      return nada(m.promotion ? 'El peón corona, pero no en la pieza que pide el ejercicio.' : 'Esa jugada es legal, pero el peón todavía no corona.');
    case 'jugada':
      return nada(`Moviste {m:${m.san}}. Lee otra vez la letra de la pieza y la casilla de llegada.`);
    case 'mejor-jugada':
      return nada('Esa jugada es legal, pero hay una claramente mejor.');
  }
}

export function juzgarJugada(
  ej: Ejercicio, pos: Posicion, run: { fen: string; visitadas: string[]; jugadas: string[] }, j: Jugada,
): Juicio {
  const o = ej.objetivo;
  const c = abrir(run.fen);
  if (o.tipo === 'recorrido') {
    const en = piezaDeRecorrido(o.desde, run.jugadas);
    const pieza = c.get(en as Square);
    if (j.from !== en && pieza && c.get(j.from as Square)?.color === pieza.color)
      return { tipo: 'ilegal', retro: { texto: `En este ejercicio mueve solo ${conArticulo(pieza.type)}.`, flechas: [] } };
  }
  const m = intentar(c, j);
  if (!m) {
    const e = explicarIlegal(run.fen, j);
    return { tipo: 'ilegal', retro: { ...e } };
  }
  if (o.tipo === 'recorrido') {
    const fen = pos.tipo === 'sandbox' ? conTurno(m.after, m.color) : m.after;
    const visitadas = o.metas.includes(m.to) && !run.visitadas.includes(m.to) ? [...run.visitadas, m.to] : run.visitadas;
    const completo = o.metas.every((s) => visitadas.includes(s));
    if (!completo && run.jugadas.length + 1 >= o.maxJugadas) {
      const n = o.maxJugadas;
      return {
        tipo: 'incorrecta', fen, ultima: j,
        retro: {
          texto: n === 1 ? 'Con esa jugada no llegas a la estrella. Se puede en una sola jugada.' : `Ya usaste ${n} jugadas y queda alguna estrella. Se puede en ${n}: busca otro camino.`,
          flechas: [], casilla: m.to,
        },
      };
    }
    return { tipo: 'correcta', fen, san: m.san, completo, visitadas };
  }
  if (!esDeJugada(o)) throw new Error(`${ej.id} no se responde moviendo`);
  if (cumple(o, run.fen, m)) return { tipo: 'correcta', fen: m.after, san: m.san, completo: true, visitadas: run.visitadas };
  const r = refutar(ej, o, m);
  return {
    tipo: 'incorrecta',
    fen: r.respuesta ? r.respuesta.after : m.after,
    ultima: r.respuesta ?? j,
    retro: { texto: r.texto, flechas: r.flechas, casilla: m.to, ...(r.respuesta ? { fenError: m.after } : {}) },
  };
}

/* ---------- Respuestas que se calculan con las reglas (casillas y opciones) ---------- */

type ReglaCasillas = Extract<Objetivo, { tipo: 'casillas' }>['regla'];
type ReglaOpcion = Extract<Objetivo, { tipo: 'opcion' }>['regla'];

/** null: la regla no determina la respuesta por sí sola (p. ej. "toca e4": manda el enunciado). */
export function casillasCorrectas(regla: ReglaCasillas, fen: string): string[] | null {
  switch (regla.tipo) {
    case 'nombre':
      return null;
    case 'movimientos':
      return [...new Set(abrir(fen).moves({ square: regla.desde as Square, verbose: true }).map((m) => m.to))].sort();
    case 'piezas':
      return casillasDe(fen, regla.pieza);
    case 'inicial':
      return casillasDe(INICIAL, regla.pieza);
  }
}

export type Estado = 'jaque' | 'mate' | 'ahogado' | 'normal';
export function estadoDe(c: Chess): Estado {
  if (c.isCheckmate()) return 'mate';
  if (c.isStalemate()) return 'ahogado';
  return c.isCheck() ? 'jaque' : 'normal';
}

/** ¿Puede la pieza de `desde` llegar a `hasta` en alguna cantidad de jugadas? */
export function alcanza(fen: string, desde: string, hasta: string): boolean {
  const color = turnoDe(fen);
  const vistas = new Set([desde]);
  let frente = [{ fen, en: desde }];
  while (frente.length) {
    const sig: typeof frente = [];
    for (const n of frente)
      for (const m of abrir(n.fen).moves({ square: n.en as Square, verbose: true })) {
        // Un peón que corona deja de ser peón: la pregunta es por esta pieza.
        if (m.promotion || vistas.has(m.to)) continue;
        vistas.add(m.to);
        sig.push({ fen: conTurno(m.after, color), en: m.to });
      }
    if (vistas.has(hasta)) return true;
    frente = sig;
  }
  return false;
}

export function valorOpcion(regla: ReglaOpcion, fen: string): string | boolean {
  const c = abrir(fen);
  switch (regla.tipo) {
    case 'estado':
      return estadoDe(c);
    case 'puede-enrocar':
      return c.moves({ verbose: true }).some((m) => (regla.lado === 'corto' ? m.isKingsideCastle() : m.isQueensideCastle()));
    case 'puede-al-paso':
      return c.moves({ verbose: true }).some((m) => m.isEnPassant());
    case 'alcanza':
      return alcanza(fen, regla.desde, regla.hasta);
    case 'casilla-de':
      return casillasDe(fen, regla.pieza)[0] ?? '';
    case 'notacion':
      return intentar(c, deUci(regla.jugada))?.san ?? '';
    case 'turno':
      return c.turn();
  }
}

/** Explicación calculada cuando se elige mal una opción. */
/** Por qué falla la respuesta elegida, sin decir cuál es la correcta. */
export function refutarOpcion(regla: ReglaOpcion, fen: string, elegido: string | boolean): Retro {
  const c = abrir(fen);
  const quien = `Las ${bando(c.turn())}`;
  if (regla.tipo === 'estado') {
    const real = estadoDe(c);
    const rey = reyDe(c, c.turn());
    const flechas = rey ? c.attackers(rey, otroColor(c.turn())).map((s) => s + rey) : [];
    const atacado = flechas.length > 0;
    if (elegido === 'mate') return { texto: atacado ? 'No es jaque mate: el rey tiene al menos una salida.' : 'No es jaque mate: ninguna pieza ataca al rey.', flechas };
    if (elegido === 'jaque') return { texto: atacado ? 'Es más que un jaque: ninguna jugada salva al rey.' : 'No es jaque: ninguna pieza ataca al rey.', flechas };
    if (elegido === 'ahogado') return atacado ? { texto: 'No es ahogado: el rey está atacado.', flechas } : { texto: `No es ahogado: ${quien.toLowerCase()} tienen jugadas legales, como {m:${c.moves()[0]}}.`, flechas };
    if (real === 'ahogado') return { texto: `${quien} no tienen ninguna jugada legal.`, flechas };
    return { texto: 'Mira la flecha: una pieza ataca al rey.', flechas };
  }
  if (regla.tipo === 'casilla-de' && typeof elegido === 'string')
    return {
      texto: /^[a-h][1-8]$/.test(elegido) ? `La casilla ${elegido} está en la columna ${elegido[0]} y la fila ${elegido[1]}. Compárala con la pieza.` : 'El orden es otro: primero la letra de la columna, después el número de la fila.',
      flechas: [],
    };
  if (regla.tipo === 'notacion' && typeof elegido === 'string') {
    const letra = /^[KQRBN]/.exec(elegido)?.[0]?.toLowerCase() as PieceSymbol | undefined;
    const mueve = c.get(regla.jugada.slice(0, 2) as Square)?.type;
    if (letra !== (mueve === 'p' ? undefined : mueve))
      return { texto: letra ? `{m:${elegido}} es una jugada de ${nombrePieza(letra)}. Mira qué pieza se mueve.` : `{m:${elegido}} no lleva letra de pieza: así se escriben las jugadas de peón.`, flechas: [regla.jugada.slice(0, 4)] };
    return { texto: `{m:${elegido}} llega a otra casilla. Mira dónde termina la flecha.`, flechas: [regla.jugada.slice(0, 4)] };
  }
  return explicarOpcion(regla, fen); // Con dos opciones, explicar el fallo ya dice cuál era la otra.
}

export function explicarOpcion(regla: ReglaOpcion, fen: string): Retro {
  const c = abrir(fen);
  const solo = (texto: string): Retro => ({ texto, flechas: [] });
  switch (regla.tipo) {
    case 'estado': {
      const rey = reyDe(c, c.turn());
      const flechas = rey ? c.attackers(rey, otroColor(c.turn())).map((s) => s + rey) : [];
      const quien = `Las ${bando(c.turn())}`;
      switch (estadoDe(c)) {
        case 'mate':
          return { texto: `El rey está atacado y ninguna jugada legal lo salva: es jaque mate.`, flechas };
        case 'ahogado':
          return solo(`${quien} no están en jaque, pero tampoco tienen jugadas legales: es ahogado.`);
        case 'jaque':
          return { texto: `El rey está atacado, pero tiene salida; por ejemplo, {m:${c.moves()[0]}}. Es jaque.`, flechas };
        case 'normal':
          return solo(`El rey no está atacado y ${quien.toLowerCase()} tienen jugadas legales, como {m:${c.moves()[0]}}.`);
      }
      break;
    }
    case 'puede-enrocar':
      return valorOpcion(regla, fen) ? solo('Sí puede: camino libre, sin jaque y sin casillas atacadas en el paso del rey.') : explicarEnroque(c, c.turn(), regla.lado);
    case 'puede-al-paso':
      return solo(valorOpcion(regla, fen) ? 'Sí puede: el peón rival acaba de avanzar dos casillas y quedó al lado del tuyo.' : 'No puede: el peón rival tiene que haber avanzado dos casillas en la última jugada.');
    case 'alcanza': {
      if (valorOpcion(regla, fen)) return solo(`Sí llega a ${regla.hasta}: busca el camino paso a paso.`);
      const tipo = c.get(regla.desde as Square)?.type;
      if (tipo === 'b') return solo(`No llega a ${regla.hasta}: esa casilla es del otro color, y el alfil nunca cambia de color.`);
      if (tipo === 'p') return solo(`No llega a ${regla.hasta}: el peón nunca retrocede.`);
      return solo(`No llega a ${regla.hasta}.`);
    }
    case 'casilla-de':
      return solo(`Primero la letra de la columna, después el número de la fila: ${valorOpcion(regla, fen)}.`);
    case 'notacion': {
      const m = intentar(c, deUci(regla.jugada));
      return m ? { texto: `Mueve ${conArticulo(m.piece)} y llega a ${m.to}: se escribe {m:${m.san}}.`, flechas: [regla.jugada.slice(0, 4)] } : solo('');
    }
    case 'turno':
      return solo('Las blancas siempre hacen la primera jugada.');
  }
  return solo('');
}

/** Qué decir cuando se marca una casilla que no corresponde. */
export function explicarCasilla(regla: ReglaCasillas, fen: string, casilla: string, correctas: string[]): string {
  if (regla.tipo === 'movimientos') return `${casilla} no: ${explicarIlegal(fen, { from: regla.desde, to: casilla }).texto}`;
  if (regla.tipo === 'nombre') {
    const [buena = ''] = correctas;
    return `Esa casilla es ${casilla}. Busca la columna ${buena[0]} y sube hasta la fila ${buena[1]}.`;
  }
  return `${casilla} no es una de las casillas que buscas.`;
}

/** Jugadas de la solución, para "Ver solución" y para resaltar la pieza en la segunda pista. */
export function solucionDe(ej: Ejercicio, pos: Posicion): { fen: string; jugadas: Jugada[] } {
  const { fen } = inicioDe(pos);
  const o = ej.objetivo;
  if (o.tipo === 'recorrido') {
    const camino = minimoRecorrido(fen, o.desde, o.metas, o.maxJugadas) ?? [];
    let f = fen;
    const jugadas = camino.map(deUci);
    for (const j of jugadas) {
      const c = abrir(f);
      const m = intentar(c, j);
      if (m) f = conTurno(m.after, m.color);
    }
    return { fen: f, jugadas };
  }
  if (esDeJugada(o)) {
    const m = abrir(fen).moves({ verbose: true }).find((x) => x.san === o.soluciones[0]);
    if (m) return { fen: m.after, jugadas: [{ from: m.from, to: m.to, ...(m.promotion ? { promotion: m.promotion } : {}) }] };
  }
  return { fen, jugadas: [] };
}
