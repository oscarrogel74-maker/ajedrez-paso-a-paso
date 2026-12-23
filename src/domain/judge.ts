import type { Chess, Move, PieceSymbol, Square } from 'chess.js';
import { abrir, aUci, casillasDe, conTurno, deUci, INICIAL, inicioDe, intentar, minimoRecorrido, piezaDeRecorrido, reyDe, turnoDe, type Jugada } from './board.ts';
import { bando, conArticulo, escapeDeMate, explicarEnroque, explicarIlegal, mayus, metodoSalida, nombrePieza, otroColor } from './explain.ts';
import { aislados, alcance, columnaPara, defendiblePorPeon, delante, doblados, oposicion, pasados, peonesQueEstorban, piezasDe, puestos } from './estructura.ts';
import { defensa, jugadasParaMate, leerFinal, mejorFinal } from './finales.ts';
import { amenazaDe, amenazaMate, atacadasPor, balance, causaDelError, CENTRO, clavadas, colgadas, contarMaterial, mateEnUna, metodoSalvar, sinDesarrollar } from './material.ts';
import { casillasClave, defensaPeon, faltanParaCoronar, intentoPeon, leerPeon, mejorPeon } from './peones.ts';
import type { Ejercicio, MetaPlan, Objetivo, Posicion } from './schema.ts';

export interface Retro {
  texto: string;
  flechas: string[];
  /** Casilla donde se dibuja la marca de acierto o error. */
  casilla?: string;
  /** Posición justo después del error, antes de la respuesta del rival. */
  fenError?: string;
  /** El ejercicio sigue: es un aviso de avance, no un error. */
  sigue?: true;
  /** La jugada también servía, pero el ejercicio pide otra: no se hace ni cuenta como error. */
  desvio?: true;
}

export type Juicio =
  | { tipo: 'ilegal'; retro: Retro }
  | {
      tipo: 'correcta'; fen: string; san: string; completo: boolean; visitadas: string[];
      /** En una línea: posición antes de la respuesta del rival, la respuesta y qué decir para seguir. */
      sigue?: { tras: string; respuesta: Jugada; retro: Retro };
    }
  | { tipo: 'incorrecta'; fen: string; ultima: Jugada; retro: Retro };

type ObjetivoJugada = Extract<Objetivo, { soluciones: string[] }>;
export const esDeJugada = (o: Objetivo): o is ObjetivoJugada => 'soluciones' in o;
/** Se responde moviendo piezas (y no tocando casillas ni eligiendo una opción). */
export const seMueve = (o: Objetivo): boolean => o.tipo !== 'casillas' && o.tipo !== 'opcion';

/** ¿Cumple esta jugada el objetivo? Se calcula con las reglas, no comparando con la lista escrita. */
export function cumple(o: ObjetivoJugada, fenAntes: string, m: Move): boolean {
  switch (o.tipo) {
    case 'jugada':
    case 'mejor-jugada':
    case 'partida':
      return o.soluciones.includes(m.san);
    case 'plan':
      return balance(m) >= 0 && causaDelError(m) === null && cumpleMeta(o.meta, fenAntes, m);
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
    case 'ganar-material':
      return m.captured !== undefined && balance(m) > 0;
    case 'centro':
      return m.piece === 'p' && CENTRO.includes(m.to) && balance(m) >= 0;
    case 'desarrollar':
      return sinDesarrollar(fenAntes, m.color).includes(m.from) && !enElBorde(m) && balance(m) >= 0 &&
        (o.defiende === undefined || abrir(m.after).attackers(o.defiende as Square, m.color).includes(m.to));
    case 'a-salvo':
      return causaDelError(m) === null && (o.metodo === undefined || metodoSalvar(fenAntes, m, o.pieza) === o.metodo);
    case 'evitar-mate':
      return m.piece !== 'k' && causaDelError(m) === null;
  }
}

/** ¿La jugada consigue la meta de estrategia? No mira si es segura: eso va aparte. */
export function cumpleMeta(meta: MetaPlan, fen: string, m: Move): boolean {
  const rival = otroColor(m.color);
  switch (meta.tipo) {
    case 'puesto':
      return (m.piece === 'n' || m.piece === 'b') && puestos(fen, m.color).includes(m.to);
    case 'columna-abierta':
      return (m.piece === 'r' || m.piece === 'q') && m.from[0] !== m.to[0] && columnaPara(m.after, m.to[0]!, m.color) === 'abierta';
    case 'septima':
      return m.piece === 'r' && m.to[1] === (m.color === 'w' ? '7' : '2') && m.from[1] !== m.to[1];
    case 'bloqueo':
      return m.piece !== 'p' && pasados(fen, rival).some((p) => delante(p, rival) === m.to);
    case 'crear-pasado': {
      const antes = pasados(fen, m.color);
      return pasados(m.after, m.color).some((p) => !antes.includes(p === m.to ? m.from : p));
    }
    case 'avanzar-pasado':
      return m.piece === 'p' && pasados(fen, m.color).includes(m.from);
    case 'activar':
      return m.from === meta.desde && alcance(m.after, m.to) >= meta.minimo;
    case 'cambio':
      return m.captured === meta.pieza && balance(m) === 0;
    case 'ruptura': {
      if (m.piece !== 'p' || m.captured) return false;
      const c = abrir(m.after);
      return piezasDe(m.after, rival, 'p').some((p) => (!meta.contra || p.square === meta.contra) && c.attackers(p.square as Square, m.color).includes(m.to));
    }
  }
}

const META: Record<MetaPlan['tipo'], string> = {
  puesto: 'llevar una pieza menor a un puesto avanzado',
  'columna-abierta': 'llevar una torre o la dama a una columna sin peones',
  septima: 'llevar una torre a la fila de los peones rivales',
  bloqueo: 'poner una pieza justo delante del peón pasado rival',
  'crear-pasado': 'conseguir un peón pasado',
  'avanzar-pasado': 'avanzar tu peón pasado',
  activar: 'dar más alcance a la pieza que trabaja menos',
  cambio: 'cambiar una pieza por otra igual',
  ruptura: 'avanzar un peón para atacar a otro',
};

const enElBorde = (m: Move) => m.piece === 'n' && (m.to[0] === 'a' || m.to[0] === 'h');

export function necesitaCorona(fen: string, from: string, to: string): boolean {
  return abrir(fen).moves({ square: from as Square, verbose: true }).some((m) => m.to === to && m.promotion);
}

const METODO = { mover: 'moviendo el rey', capturar: 'capturando la pieza que da jaque', bloquear: 'poniendo una pieza en medio' };

const SALVAR = { mover: 'llevar la pieza a otra casilla', defender: 'defenderla con otra pieza', capturar: 'capturar a quien la ataca' };

/** Por qué una jugada legal no cumple el objetivo, con la refutación que se dibuja en el tablero. */
type Refutada = { texto: string; respuesta?: Move; flechas: string[] };

/** Causa comprobable; si no la hay, la mejor respuesta que calculó Stockfish; si tampoco, se dice sin inventar un motivo. */
function porCausa(m: Move, respuestas?: Record<string, string>): Refutada {
  const causa = causaDelError(m);
  if (causa) return { ...causa, flechas: [aUci(causa.respuesta)] };
  const guardada = respuestas?.[m.san];
  const r = guardada ? abrir(m.after).moves({ verbose: true }).find((x) => aUci(x) === guardada.replace('*', '')) : undefined;
  if (!r) return { texto: 'No hay un castigo inmediato, pero dejas pasar una jugada mejor.', flechas: [] };
  if (guardada!.endsWith('*')) return { texto: `{m:${m.san}} no es mala, pero hay una jugada que consigue más.`, respuesta: r, flechas: [aUci(r)] };
  return { texto: `Después de {m:${m.san}}, el rival responde {m:${r.san}} y la oportunidad pasa.`, respuesta: r, flechas: [aUci(r)] };
}

function refutar(ej: Ejercicio, o: ObjetivoJugada, m: Move, respuestas?: Record<string, string>): Refutada {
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
    case 'partida':
      return porCausa(m, respuestas);
    case 'plan':
      return causaDelError(m) || cumpleMeta(o.meta, m.before, m) ? porCausa(m, respuestas) : nada(`Esa jugada es legal, pero aquí buscamos ${META[o.meta.tipo]}.`);
    case 'ganar-material':
      if (!m.captured) return nada('Esa jugada no captura nada. Busca una pieza que puedas llevarte sin perder más.');
      return porCausa(m, respuestas);
    case 'a-salvo':
      return causaDelError(m) ? porCausa(m, respuestas) : nada(`Así tampoco pierdes nada, pero aquí practicamos otra forma: ${SALVAR[o.metodo ?? 'mover']}.`);
    case 'evitar-mate':
      return causaDelError(m) ? porCausa(m, respuestas) : nada(`Con el rey en ${m.to} evitas el mate, pero ya no podrás enrocar. Busca otra defensa.`);
    case 'centro': {
      if (m.piece === 'p' && CENTRO.includes(m.to)) return porCausa(m, respuestas);
      return nada(m.piece === 'p' ? `El peón queda en ${m.to}, fuera del centro.` : 'Esa jugada es legal, pero aquí buscamos ocupar el centro con un peón.');
    }
    case 'desarrollar': {
      if (balance(m) < 0) return porCausa(m, respuestas);
      if (m.piece !== 'n' && m.piece !== 'b') return nada(`Moviste ${conArticulo(m.piece)}. Aquí buscamos sacar un caballo o un alfil.`);
      if (enElBorde(m)) return nada(`Desde ${m.to}, en el borde, el caballo llega a pocas casillas. Más cerca del centro llega a más.`);
      if (o.defiende && sinDesarrollar(m.before, m.color).includes(m.from)) return nada(`Sacaste una pieza, pero desde ${m.to} no defiende ${o.defiende}.`);
      return nada('Esa pieza ya había salido. Saca una que siga en su casilla inicial.');
    }
  }
}

/** En un mate en dos, la primera respuesta del rival tras la que ya no hay mate en la jugada siguiente. */
export function escapeDeMateEnDos(fenTras: string): Move | null {
  const orden = (m: Move) => (m.captured ? 0 : m.piece === 'k' ? 1 : 2);
  return abrir(fenTras).moves({ verbose: true }).sort((a, b) => orden(a) - orden(b)).find((r) => !mateEnUna(r.after)) ?? null;
}

type Linea = Extract<Objetivo, { tipo: 'linea' }>;

const TAMBIEN = {
  apertura: 'también es buena, pero aquí seguimos la línea principal. Busca otra.',
  victoria: 'también conserva la victoria, pero aquí practicamos el método. Busca otra.',
  tablas: 'también conserva las tablas, pero aquí practicamos el método. Busca otra.',
};

/** Por qué no sirve una jugada en una línea de apertura o en un final de torres. Solo dice lo que Stockfish sostiene. */
function fueraDeLinea(o: Linea, m: Move): Refutada {
  const causa = causaDelError(m);
  if (causa) return { ...causa, flechas: [aUci(causa.respuesta)] };
  if (o.conserva === 'victoria') return { texto: `{m:${m.san}} deja escapar la victoria.`, flechas: [] };
  if (o.conserva === 'tablas') return { texto: `{m:${m.san}} no alcanza: el rival conserva una ventaja ganadora.`, flechas: [] };
  return { texto: `{m:${m.san}} se puede jugar, pero aquí hay una jugada mejor.`, flechas: [] };
}

function juzgarLinea(o: Linea, pos: Posicion, run: { fen: string; jugadas: string[]; visitadas: string[] }, m: Move): Juicio {
  const i = run.jugadas.length;
  const ultima = i >= o.jugadas.length - 1;
  // Cualquier jaque mate gana, aunque no sea el previsto.
  if (m.san.endsWith('#') || (aUci(m) === o.jugadas[i] && ultima)) return { tipo: 'correcta', fen: m.after, san: m.san, completo: true, visitadas: run.visitadas };
  if (aUci(m) === o.jugadas[i]) {
    const c = abrir(m.after);
    const r = intentar(c, deUci(o.jugadas[i + 1]!));
    if (!r) throw new Error(`Respuesta ilegal en ${pos.id}`);
    return {
      tipo: 'correcta', fen: r.after, san: m.san, completo: false, visitadas: run.visitadas,
      sigue: { tras: m.after, respuesta: deUci(aUci(r)), retro: { texto: o.notas?.[i / 2] ? `${o.notas[i / 2]} Las ${bando(r.color)} responden {m:${r.san}}.` : `Bien. El rival responde {m:${r.san}}. Ahora sigue.`, flechas: [], sigue: true } },
    };
  }
  if (o.tambien?.[i / 2]?.includes(m.san)) return { tipo: 'ilegal', retro: { texto: `{m:${m.san}} ${TAMBIEN[o.conserva ?? 'apertura']}`, flechas: [], desvio: true } };
  const mal = (x: Refutada): Juicio => ({
    tipo: 'incorrecta', fen: x.respuesta ? x.respuesta.after : m.after, ultima: x.respuesta ?? deUci(aUci(m)),
    retro: { texto: x.texto, flechas: x.flechas, casilla: m.to, ...(x.respuesta ? { fenError: m.after } : {}) },
  });
  if (abrir(m.after).isStalemate()) return mal({ texto: 'Ahogado: el rival no está en jaque y no tiene ninguna jugada legal. La partida termina en tablas.', flechas: [] });
  // Con tres jugadas por delante no hay una refutación corta que mostrar: responde la causa visible o Stockfish.
  const faltan = o.mate ? (o.jugadas.length - i + 1) / 2 : 0;
  if (faltan === 1) {
    if (!abrir(m.after).isCheck()) return mal({ texto: `Después de {m:${m.san}} el rey no está atacado. Sin jaque no hay mate.`, flechas: [] });
    const e = escapeDeMate(m.after);
    if (e) return mal({ texto: e.texto, respuesta: e.jugada, flechas: [aUci(e.jugada)] });
  } else if (faltan === 2) {
    const e = escapeDeMateEnDos(m.after);
    if (e) return mal({ texto: `Después de {m:${m.san}}, el rival responde {m:${e.san}} y ya no hay mate en la jugada siguiente.`, respuesta: e, flechas: [aUci(e)] });
  }
  return mal(o.apertura || o.conserva ? fueraDeLinea(o, m) : porCausa(m, i === 0 ? pos.respuestas : undefined));
}

type Tecnica = Extract<Objetivo, { tipo: 'tecnica' }>;

/** Rey y peón contra rey: coronar o impedirlo, contra la defensa o el ataque de la tabla exacta. */
function juzgarPeon(o: Tecnica, run: { fen: string; jugadas: string[]; visitadas: string[] }, m: Move): Juicio {
  const hechas = Math.floor(run.jugadas.length / 2) + 1;
  const ok = { tipo: 'correcta' as const, san: m.san, visitadas: run.visitadas };
  const mal = (texto: string, respuesta?: Jugada | null): Juicio => {
    const r = respuesta ? intentar(abrir(m.after), respuesta) : null;
    return {
      tipo: 'incorrecta', fen: r ? r.after : m.after, ultima: r ?? deUci(aUci(m)),
      retro: { texto, flechas: r ? [aUci(r)] : [], casilla: m.to, ...(r ? { fenError: m.after } : {}) },
    };
  };
  const sigue = (r: Move, texto: string): Juicio => ({ ...ok, fen: r.after, completo: false, sigue: { tras: m.after, respuesta: deUci(aUci(r)), retro: { texto, flechas: [], sigue: true } } });
  if (o.meta === 'tablas') {
    // El peón cayó o quien ataca no tiene cómo seguir: ya son tablas.
    if (!leerPeon(m.after) || hechas >= o.tope) return { ...ok, fen: m.after, completo: true };
    if (faltanParaCoronar(m.after)) return mal(`Después de {m:${m.san}}, el peón llega a coronar.`, mejorPeon(m.after));
    const r = intentoPeon(m.after);
    const j = r && intentar(abrir(m.after), r);
    if (!j) return { ...ok, fen: m.after, completo: true };
    if (abrir(j.after).isStalemate()) return { ...ok, fen: j.after, completo: true };
    return sigue(j, `Sigue siendo tablas. El rival juega {m:${j.san}}.`);
  }
  if (abrir(m.after).isStalemate()) return mal('Ahogado: el rey no está en jaque y no tiene ninguna jugada legal. Son tablas.');
  if (m.promotion === 'n' || m.promotion === 'b') return mal(`Un ${nombrePieza(m.promotion)} y el rey no alcanzan para dar mate.`);
  if (m.promotion) return jugadasParaMate(m.after) !== null ? { ...ok, fen: m.after, completo: true } : mal(`El rey captura la pieza recién coronada.`, defensa(m.after));
  const d = defensaPeon(m.after);
  if (!faltanParaCoronar(m.after)) return mal(d && !leerPeon(intentar(abrir(m.after), d)?.after ?? '') ? 'El rey captura tu peón. Son tablas.' : `Con {m:${m.san}} la victoria se escapa: el rey rival llega a tiempo para hacer tablas.`, d);
  if (hechas >= o.tope) return mal(`Van ${hechas} jugadas y el peón todavía no corona. Empieza de nuevo: se puede en menos.`);
  const r = intentar(abrir(m.after), d!)!;
  const antes = Math.ceil(faltanParaCoronar(run.fen)! / 2);
  const faltan = Math.ceil(faltanParaCoronar(r.after)! / 2);
  const cuantas = faltan === 1 ? 'Ahora puedes coronar.' : `Faltan ${faltan} jugadas para coronar, con el mejor juego.`;
  return sigue(r, faltan < antes ? `Bien. ${cuantas}` : `Sigues ganando, pero no avanzaste. ${cuantas}`);
}

function juzgarTecnica(tope: number, run: { fen: string; jugadas: string[]; visitadas: string[] }, m: Move): Juicio {
  const hechas = Math.floor(run.jugadas.length / 2) + 1;
  const tras = abrir(m.after);
  const ok = { tipo: 'correcta' as const, san: m.san, visitadas: run.visitadas };
  if (tras.isCheckmate()) return { ...ok, fen: m.after, completo: true };
  const mal = (texto: string, respuesta?: Jugada): Juicio => {
    const r = respuesta ? intentar(abrir(m.after), respuesta) : null;
    return {
      tipo: 'incorrecta', fen: r ? r.after : m.after, ultima: r ?? deUci(aUci(m)),
      retro: { texto, flechas: r ? [aUci(r)] : [], casilla: m.to, ...(r ? { fenError: m.after } : {}) },
    };
  };
  if (tras.isStalemate()) return mal('Ahogado: el rey no está en jaque y no tiene ninguna jugada legal. Son tablas.');
  const d = defensa(m.after);
  if (jugadasParaMate(m.after) === null) return mal(`El rey captura tu ${nombrePieza(leerFinal(run.fen)!.fuerte)} y ya no puedes dar mate.`, d ?? undefined);
  if (hechas >= tope) return mal(`Van ${hechas} jugadas y todavía no es mate. Empieza de nuevo: se puede en ${jugadasParaMate(run.fen) ?? ''} desde donde estabas.`);
  const r = intentar(abrir(m.after), d!)!;
  const antes = jugadasParaMate(run.fen)!;
  const faltan = jugadasParaMate(r.after)!;
  const cuantas = faltan === 1 ? 'Ahora hay mate en una.' : `Faltan ${faltan} jugadas con el mejor juego.`;
  return {
    ...ok, fen: r.after, completo: false,
    sigue: { tras: m.after, respuesta: deUci(aUci(r)), retro: { texto: faltan < antes ? `Bien. ${cuantas}` : `Esa jugada no acerca el mate. ${cuantas}`, flechas: [], sigue: true } },
  };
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
  if (o.tipo === 'linea') return juzgarLinea(o, pos, run, m);
  if (o.tipo === 'tecnica') return o.meta && o.meta !== 'mate' ? juzgarPeon(o, run, m) : juzgarTecnica(o.tope, run, m);
  if (o.tipo === 'partida' && o.tambien.includes(m.san)) return { tipo: 'ilegal', retro: { texto: `{m:${m.san}} también es buena, pero en la partida se jugó otra. Busca una vez más.`, flechas: [], desvio: true } };
  if (!esDeJugada(o)) throw new Error(`${ej.id} no se responde moviendo`);
  if (cumple(o, run.fen, m)) return { tipo: 'correcta', fen: m.after, san: m.san, completo: true, visitadas: run.visitadas };
  const r = refutar(ej, o, m, pos.respuestas);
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
    case 'colgadas':
      return colgadas(fen, regla.bando);
    case 'vigilan':
      return abrir(fen).attackers(regla.casilla as Square, regla.bando).map(String).sort();
    case 'atacadas-por':
      return atacadasPor(fen, regla.desde);
    case 'clavadas':
      return clavadas(fen, regla.bando);
    case 'sin-desarrollar':
      return sinDesarrollar(fen, regla.bando);
    case 'pasados':
      return pasados(fen, regla.bando);
    case 'aislados':
      return aislados(fen, regla.bando);
    case 'doblados':
      return doblados(fen, regla.bando);
    case 'puestos':
      return puestos(fen, regla.bando);
    case 'clave':
      return casillasClave(regla.peon);
  }
}

/** El único valor que cumple; '' si no hay justo uno, y así el validador lo rechaza. */
const unico = (valores: string[], cumple: (v: string) => boolean): string => {
  const v = valores.filter(cumple);
  return v.length === 1 ? v[0]! : '';
};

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
    case 'material': {
      const t = contarMaterial(fen);
      return t.w === t.b ? 'igual' : t.w > t.b ? 'w' : 'b';
    }
    case 'desarrollo': {
      const w = sinDesarrollar(fen, 'w').length;
      const b = sinDesarrollar(fen, 'b').length;
      return w === b ? 'igual' : w < b ? 'w' : 'b';
    }
    case 'cambio': {
      const m = intentar(c, deUci(regla.jugada));
      const n = m ? balance(m) : 0;
      return n > 0 ? 'gana' : n < 0 ? 'pierde' : 'igual';
    }
    case 'amenaza-mate':
      return amenazaMate(fen);
    case 'columna':
      return unico(regla.valores, (v) => columnaPara(fen, v, regla.bando) === regla.clase);
    case 'debil':
      return unico(regla.valores, (v) => !defendiblePorPeon(fen, v, regla.bando));
    case 'mejor-alfil': {
      const w = peonesQueEstorban(fen, 'w');
      const b = peonesQueEstorban(fen, 'b');
      return w === null || b === null ? '' : w === b ? 'igual' : w < b ? 'w' : 'b';
    }
    case 'mas-activa': {
      const mejor = Math.max(...regla.valores.map((v) => alcance(fen, v)));
      return unico(regla.valores, (v) => alcance(fen, v) === mejor);
    }
    case 'final-peon': {
      const n = faltanParaCoronar(fen);
      return n === null ? '' : n > 0 ? 'gana' : 'tablas';
    }
    case 'oposicion':
      return oposicion(fen) ?? 'nadie';
    case 'cuantos-jaques':
      return String(jaquesDe(fen).length);
    case 'amenaza': {
      const a = amenazaDe(fen);
      return a ? (a.mate ? 'mate' : a.jugada.to) : 'nada';
    }
    case 'tras': {
      const fin = trasJugadas(fen, regla.jugadas).at(-1)!.after;
      if (regla.sobre === 'estado') return estadoDe(abrir(fin));
      if (regla.sobre === 'material') return valorOpcion({ tipo: 'material', valores: [] }, fin);
      const p = abrir(fin).get(regla.sobre as Square);
      return p ? p.color + p.type.toUpperCase() : 'vacia';
    }
  }
}

/** Jugadas legales que dan jaque o mate. */
export const jaquesDe = (fen: string): Move[] => abrir(fen).moves({ verbose: true }).filter((m) => /[+#]$/.test(m.san));

/** Las jugadas de una línea, con la posición que deja cada una. */
export function trasJugadas(fen: string, jugadas: string[]): Move[] {
  const c = abrir(fen);
  return jugadas.map((j) => {
    const m = intentar(c, deUci(j));
    if (!m) throw new Error(`Jugada ilegal ${j}`);
    return m;
  });
}

/** Lo que captura cada bando a lo largo de una línea, en palabras. */
function capturasDe(ms: Move[]): string {
  const de = (c: Move['color']) => ms.filter((m) => m.color === c && m.captured).map((m) => conArticulo(m.captured!));
  const junta = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : xs[0]);
  const w = junta(de('w')), b = junta(de('b'));
  return [w && `las blancas capturan ${w}`, b && `las negras capturan ${b}`].filter(Boolean).join('; ') || 'nadie captura nada';
}

const FALTAN = (n: number) => (n === 0 ? 'todas sus piezas menores fuera' : n === 1 ? '1 pieza sin salir' : `${n} piezas sin salir`);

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
  if (regla.tipo === 'material') {
    const t = contarMaterial(fen);
    return { texto: `Cuenta otra vez: peón 1, caballo y alfil 3, torre 5, dama 9. Las blancas suman ${t.w}.`, flechas: [] };
  }
  if (regla.tipo === 'desarrollo')
    return { texto: `Mira los caballos y alfiles en su casilla inicial: las blancas tienen ${FALTAN(sinDesarrollar(fen, 'w').length)}.`, flechas: [] };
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
  if (regla.tipo === 'columna' && typeof elegido === 'string') {
    const suyo = piezasDe(fen, regla.bando, 'p').find((p) => p.square[0] === elegido);
    const otro = piezasDe(fen, otroColor(regla.bando), 'p').find((p) => p.square[0] === elegido);
    return { texto: suyo ? `En la columna ${elegido} hay un peón ${regla.bando === 'w' ? 'blanco' : 'negro'}, en ${suyo.square}.` : otro ? `En la columna ${elegido} hay un peón ${regla.bando === 'w' ? 'negro' : 'blanco'}, en ${otro.square}.` : `La columna ${elegido} no tiene ningún peón: está abierta del todo.`, flechas: [], ...(suyo ?? otro ? { casilla: (suyo ?? otro)!.square } : {}) };
  }
  if (regla.tipo === 'debil' && typeof elegido === 'string') {
    const p = piezasDe(fen, regla.bando, 'p').find((x) => defendiblePorPeon(fen, elegido, regla.bando) && Math.abs(x.square.charCodeAt(0) - elegido.charCodeAt(0)) === 1 && (regla.bando === 'w' ? x.square[1]! < elegido[1]! : x.square[1]! > elegido[1]!));
    return { texto: `El peón de ${p?.square} puede defender ${elegido}, ahora o avanzando.`, flechas: [] };
  }
  if (regla.tipo === 'mas-activa' && typeof elegido === 'string')
    return { texto: `Desde ${elegido} esa pieza ataca ${alcance(fen, elegido)} casillas. Otra ataca más.`, flechas: [] };
  if (regla.tipo === 'mejor-alfil') return { texto: `Cuenta los peones de cada bando que están en casillas del color de su propio alfil. El blanco tiene ${peonesQueEstorban(fen, 'w')}.`, flechas: [] };
  if (regla.tipo === 'oposicion') return { texto: oposicion(fen) ? 'Los reyes están enfrentados con un número impar de casillas en medio. Fíjate en quién debe mover.' : 'Los reyes no están enfrentados con un número impar de casillas en medio.', flechas: [] };
  if (regla.tipo === 'cuantos-jaques') return { texto: Number(elegido) < jaquesDe(fen).length ? 'Hay más. Mira cada pieza tuya, también las capturas que dan jaque.' : 'Hay menos. En cada jugada comprueba que una pieza tuya ataque al rey.', flechas: [] };
  if (regla.tipo === 'amenaza') {
    const a = amenazaDe(fen);
    if (elegido === 'nada') return { texto: 'Sí amenaza algo. Imagina que juega dos veces seguidas: ¿qué haría?', flechas: [] };
    if (elegido === 'mate') return { texto: 'Aunque jugara dos veces seguidas, tu rival no daría mate.', flechas: [] };
    return { texto: a ? `Capturar en ${elegido} no es lo que más le conviene. Busca algo más grave.` : `Si captura en ${elegido}, no gana nada.`, flechas: [] };
  }
  if (regla.tipo === 'tras') {
    const ms = trasJugadas(fen, regla.jugadas);
    if (regla.sobre === 'estado') return { texto: refutarOpcion({ tipo: 'estado', valores: [] }, ms.at(-1)!.after, elegido).texto, flechas: [] };
    if (regla.sobre === 'material') return { texto: `En la línea, ${capturasDe(ms)}. Parte del material que hay ahora y cuenta otra vez.`, flechas: [] };
    return { texto: `Sigue solo las jugadas que llegan a ${regla.sobre} o salen de ahí. La última manda.`, flechas: [] };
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
    case 'material': {
      const t = contarMaterial(fen);
      return solo(`Las blancas suman ${t.w} y las negras, ${t.b}.`);
    }
    case 'desarrollo':
      return solo(`Las blancas tienen ${FALTAN(sinDesarrollar(fen, 'w').length)}; las negras, ${FALTAN(sinDesarrollar(fen, 'b').length)}.`);
    case 'cambio': {
      const m = intentar(c, deUci(regla.jugada))!;
      const flecha = [regla.jugada.slice(0, 4)];
      const r = abrir(m.after).moves({ verbose: true }).filter((x) => x.to === m.to).sort((a, b) => VALOR_ORDEN.indexOf(a.piece) - VALOR_ORDEN.indexOf(b.piece))[0];
      const n = balance(m);
      if (!r) return { texto: `Nadie defiende ${m.to}: capturas ${conArticulo(m.captured!)} sin perder nada.`, flechas: flecha };
      const fin = n > 0 ? 'ganas material' : n < 0 ? 'pierdes material' : 'quedan iguales';
      return { texto: `Capturas ${conArticulo(m.captured!)} y ${conArticulo(r.piece)} de ${r.from} recaptura ${conArticulo(m.piece)}: ${fin}.`, flechas: [...flecha, aUci(r).slice(0, 4)] };
    }
    case 'amenaza-mate': {
      if (!valorOpcion(regla, fen)) return solo('No: si el rival jugara dos veces seguidas, tampoco habría jaque mate.');
      const p = fen.split(' ');
      p[1] = p[1] === 'w' ? 'b' : 'w';
      p[3] = '-';
      const x = mateEnUna(p.join(' '))!;
      return { texto: `Sí: si no haces nada, sigue {m:${x.san}}.`, flechas: [aUci(x)] };
    }
    case 'columna':
      return solo(regla.clase === 'abierta' ? `La columna ${valorOpcion(regla, fen)} no tiene peones de ningún color.` : `En la columna ${valorOpcion(regla, fen)} no hay peones ${regla.bando === 'w' ? 'blancos' : 'negros'}, solo del rival.`);
    case 'debil':
      return solo(`Ningún peón ${regla.bando === 'w' ? 'blanco' : 'negro'} puede llegar a defender ${valorOpcion(regla, fen)}.`);
    case 'mejor-alfil':
      return solo(`Peones propios en el color de su alfil: las blancas tienen ${peonesQueEstorban(fen, 'w')} y las negras, ${peonesQueEstorban(fen, 'b')}.`);
    case 'mas-activa': {
      const v = String(valorOpcion(regla, fen));
      return solo(`La pieza de ${v} ataca ${alcance(fen, v)} casillas, más que las otras.`);
    }
    case 'final-peon': {
      const n = faltanParaCoronar(fen)!;
      const t = leerPeon(fen)!;
      const j = t.toca ? mejorPeon(fen) : defensaPeon(fen);
      const x = j && intentar(c, j);
      if (n) return { texto: t.toca && x ? `Se gana: con {m:${x.san}} el peón corona en ${Math.ceil(n / 2)} jugadas, contra la mejor defensa.` : `Se gana en ${Math.ceil(n / 2)} jugadas: ninguna defensa detiene el peón.`, flechas: x && t.toca ? [aUci(x)] : [] };
      return { texto: !t.toca && x ? `Son tablas: el rey se salva con {m:${x.san}}.` : 'Son tablas: con la mejor defensa, el peón no corona.', flechas: x && !t.toca ? [aUci(x)] : [] };
    }
    case 'oposicion': {
      const o = oposicion(fen);
      return solo(o ? `La tienen las ${bando(o)}: los reyes están enfrentados y deben mover las ${bando(otroColor(o))}.` : 'Nadie: los reyes no están enfrentados con un número impar de casillas en medio.');
    }
    case 'cuantos-jaques':
      return { texto: `Son ${jaquesDe(fen).length}: ${jaquesDe(fen).map((m) => `{m:${m.san}}`).join(', ')}.`, flechas: jaquesDe(fen).map((m) => aUci(m).slice(0, 4)) };
    case 'amenaza': {
      const a = amenazaDe(fen);
      if (!a) return solo('Si jugara dos veces seguidas, tu rival no daría mate ni ganaría material con una captura.');
      return { texto: a.mate ? `Si no haces nada, sigue {m:${a.jugada.san}}.` : `Si no haces nada, ${conArticulo(a.jugada.piece)} de ${a.jugada.from} captura ${conArticulo(a.jugada.captured!)} en ${a.jugada.to} y gana material.`, flechas: [aUci(a.jugada).slice(0, 4)] };
    }
    case 'tras': {
      const ms = trasJugadas(fen, regla.jugadas);
      const fin = ms.at(-1)!.after;
      if (regla.sobre === 'estado') return solo(explicarOpcion({ tipo: 'estado', valores: [] }, fin).texto);
      if (regla.sobre === 'material') return solo(`${mayus(capturasDe(ms))}. Al final, ${explicarOpcion({ tipo: 'material', valores: [] }, fin).texto.replace(/^L/, 'l')}`);
      const p = abrir(fin).get(regla.sobre as Square);
      return solo(p ? `En ${regla.sobre} queda ${conArticulo(p.type)} de las ${bando(p.color)}.` : `La casilla ${regla.sobre} queda vacía.`);
    }
  }
  return solo('');
}

const VALOR_ORDEN: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q', 'k'];

/** Qué decir cuando se marca una casilla que no corresponde. */
export function explicarCasilla(regla: ReglaCasillas, fen: string, casilla: string, correctas: string[]): string {
  if (regla.tipo === 'movimientos') return `${casilla} no: ${explicarIlegal(fen, { from: regla.desde, to: casilla }).texto}`;
  if (regla.tipo === 'nombre') {
    const [buena = ''] = correctas;
    return `Esa casilla es ${casilla}. Busca la columna ${buena[0]} y sube hasta la fila ${buena[1]}.`;
  }
  const p = abrir(fen).get(casilla as Square);
  if (regla.tipo === 'clave') return `Con el rey en ${casilla}, la victoria todavía depende de dónde esté el otro rey o de quién juegue.`;
  if (regla.tipo === 'puestos')
    return defendiblePorPeon(fen, casilla, otroColor(regla.bando)) ? `Un peón rival puede llegar a echar a tu pieza de ${casilla}.` : `En ${casilla} tu pieza no tendría el apoyo de un peón, o no está en campo rival.`;
  if (regla.tipo === 'piezas' || regla.tipo === 'inicial') return `${casilla} no es una de las casillas que buscas.`;
  if (!p) return `En ${casilla} no hay ninguna pieza.`;
  const quien = `${mayus(conArticulo(p.type))} de ${casilla}`;
  switch (regla.tipo) {
    case 'colgadas': {
      if (p.color !== regla.bando) return `${quien} es de las ${bando(p.color)}. Busca entre las ${bando(regla.bando)}.`;
      const c = abrir(fen);
      const [d] = c.attackers(casilla as Square, p.color);
      if (!c.isAttacked(casilla as Square, otroColor(p.color))) return `Ninguna pieza ataca ${conArticulo(p.type)} de ${casilla}.`;
      return d ? `${quien} tiene defensa: ${conArticulo(c.get(d)!.type)} de ${d}.` : `${quien} no cuenta aquí.`;
    }
    case 'vigilan':
      return p.color !== regla.bando ? `${quien} es de las ${bando(p.color)}. Busca entre las ${bando(regla.bando)}.` : `${quien} no llega a ${regla.casilla}.`;
    case 'atacadas-por':
      return `Desde ${regla.desde} no se ataca ${conArticulo(p.type)} de ${casilla}.`;
    case 'clavadas':
      return p.color !== regla.bando ? `${quien} es de las ${bando(p.color)}. Busca entre las ${bando(regla.bando)}.` : `Si ${conArticulo(p.type)} de ${casilla} se aparta, su rey no queda en jaque.`;
    case 'pasados':
    case 'aislados':
    case 'doblados': {
      if (p.type !== 'p') return `${quien} no es un peón.`;
      if (p.color !== regla.bando) return `${quien} es de las ${bando(p.color)}. Busca entre las ${bando(regla.bando)}.`;
      if (regla.tipo === 'pasados') return `El peón de ${casilla} todavía tiene peones rivales por delante, en su columna o en una vecina.`;
      return regla.tipo === 'aislados' ? `El peón de ${casilla} tiene un compañero en una columna vecina.` : `El peón de ${casilla} está solo en su columna.`;
    }
    case 'sin-desarrollar':
      return p.type === 'n' || p.type === 'b' ? `${quien} no está en su casilla inicial o es del otro bando.` : `${quien} no es caballo ni alfil.`;
  }
}

/** Siguiente jugada correcta desde el estado actual, para pistas y para mostrar la solución. */
export function siguienteJugada(ej: Ejercicio, pos: Posicion, run: { fen: string; jugadas: string[] }): Jugada | null {
  const o = ej.objetivo;
  if (o.tipo === 'linea') return deUci(o.jugadas[run.jugadas.length] ?? o.jugadas[0]!);
  if (o.tipo === 'tecnica') return o.meta === 'coronar' ? mejorPeon(run.fen) : o.meta === 'tablas' ? defensaPeon(run.fen) : mejorFinal(run.fen);
  return solucionDe(ej, pos).jugadas[0] ?? null;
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
  // Lo que se calculó sin mover se ve al final sobre el tablero.
  if (o.tipo === 'opcion' && o.regla.tipo === 'tras') return { fen: trasJugadas(fen, o.regla.jugadas).at(-1)!.after, jugadas: [] };
  return { fen, jugadas: [] };
}
