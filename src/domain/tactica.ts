import { inicioDe } from './board.ts';
import type { Ejercicio, Posicion, Problema, TemaTactica } from './schema.ts';
import { avanzarPaso, iniciarPaso, type AccionPaso, type PasoRun } from './step.ts';

export type Dificultad = 'facil' | 'media' | 'dificil';
export const DIFICULTADES: { id: Dificultad; nombre: string; desde: number; hasta: number }[] = [
  { id: 'facil', nombre: 'Fácil', desde: 600, hasta: 999 },
  { id: 'media', nombre: 'Media', desde: 1000, hasta: 1399 },
  { id: 'dificil', nombre: 'Difícil', desde: 1400, hasta: 1800 },
];
export const dificultadDe = (rating: number): Dificultad => DIFICULTADES.find((d) => rating <= d.hasta)?.id ?? 'dificil';

export interface InfoTema {
  id: TemaTactica;
  nombre: string;
  consigna: string;
  /** Primera pista: la idea, sin señalar la pieza. */
  idea: string;
  cierre: string;
}

export const TEMAS: InfoTema[] = [
  { id: 'mate-1', nombre: 'Mate en uno', consigna: 'Da jaque mate en una jugada.', idea: 'Busca un jaque del que el rey no pueda salir.', cierre: 'Jaque mate.' },
  { id: 'colgada', nombre: 'Pieza colgada', consigna: 'Gana material.', idea: 'Una pieza rival quedó sin defensa suficiente.', cierre: 'Capturaste una pieza que no estaba bien defendida.' },
  { id: 'doble', nombre: 'Ataque doble', consigna: 'Gana material.', idea: 'Busca una jugada que ataque dos cosas a la vez.', cierre: 'Ataque doble: el rival no puede salvar las dos.' },
  { id: 'clavada', nombre: 'Clavada', consigna: 'Encuentra la mejor jugada.', idea: 'Una pieza rival no puede apartarse de su línea.', cierre: 'La clavada deja a una pieza sin libertad para moverse.' },
  { id: 'enfilada', nombre: 'Enfilada', consigna: 'Gana material.', idea: 'Ataca en línea: detrás de una pieza valiosa hay otra.', cierre: 'Enfilada: la primera pieza se aparta y cae la de atrás.' },
  { id: 'descubierto', nombre: 'Ataque descubierto', consigna: 'Encuentra la mejor jugada.', idea: 'Al mover una pieza, otra que estaba detrás empieza a atacar.', cierre: 'Ataque descubierto: una pieza se aparta y la de atrás ataca.' },
  { id: 'jaque-doble', nombre: 'Jaque doble', consigna: 'Encuentra la mejor jugada.', idea: 'Dos piezas pueden dar jaque al mismo tiempo.', cierre: 'Contra un jaque doble, el rey está obligado a moverse.' },
  { id: 'quitar-defensor', nombre: 'Eliminar al defensor', consigna: 'Gana material.', idea: 'Busca qué pieza rival sostiene la posición y elimínala.', cierre: 'Sin su defensor, la otra pieza queda a tu alcance.' },
  { id: 'desviacion', nombre: 'Desviación', consigna: 'Encuentra la mejor jugada.', idea: 'Obliga a una pieza rival a dejar lo que estaba cuidando.', cierre: 'Desviación: la pieza que defendía tuvo que irse.' },
  { id: 'pasillo', nombre: 'Mate del pasillo', consigna: 'Encuentra la mejor jugada.', idea: 'El rey está encerrado por sus propios peones en la última fila.', cierre: 'Mate del pasillo: el rey no tuvo salida en la última fila.' },
  { id: 'mate-2', nombre: 'Mate en dos', consigna: 'Da jaque mate en dos jugadas.', idea: 'Empieza por una jugada que deje al rey sin salidas.', cierre: 'Jaque mate en dos.' },
];
export const infoTema = (id: TemaTactica): InfoTema => TEMAS.find((t) => t.id === id)!;

/** Convierte un problema de Lichess en un ejercicio del mismo motor que usan las lecciones. */
export function comoEjercicio(p: Problema, conTema = true): { ej: Ejercicio; pos: Posicion } {
  const [previa = '', ...jugadas] = p.jugadas.split(' ');
  const t = infoTema(p.tema);
  const pos: Posicion = { id: `tac-${p.id.toLowerCase()}`, fen: p.fen, tipo: 'legal', previa, fuente: { tipo: 'lichess', id: p.id, rating: p.rating } };
  const quien = inicioDe(pos).fen.split(' ')[1] === 'w' ? 'Juegan las blancas.' : 'Juegan las negras.';
  // En la mezcla no se anuncia el tema, salvo que sea mate: esa consigna no regala la idea.
  const consigna = conTema || p.tema.startsWith('mate') ? t.consigna : 'Encuentra la mejor jugada.';
  return {
    pos,
    ej: {
      id: p.id, tema: p.tema, posicion: pos.id, enunciado: `${quien} ${consigna}`,
      objetivo: { tipo: 'linea', jugadas, ...(p.tema === 'mate-1' ? { mate: 1 as const } : p.tema === 'mate-2' ? { mate: 2 as const } : {}) },
      pistas: [t.idea, 'Mueve la pieza resaltada.'],
      exito: t.cierre,
    },
  };
}

export interface Filtro {
  tema: TemaTactica | 'mezcla';
  dificultad: Dificultad;
}

export interface TacticaRun {
  filtro: Filtro;
  problema: string | null;
  paso: PasoRun | null;
}

export const FILTRO_INICIAL: Filtro = { tema: 'mate-1', dificultad: 'facil' };

export function filtrar(problemas: Problema[], f: Filtro): Problema[] {
  return problemas.filter((p) => (f.tema === 'mezcla' || p.tema === f.tema) && dificultadDe(p.rating) === f.dificultad);
}

/** Primero lo que nunca se vio. Cuando se agota, lo que se vio hace más tiempo. */
export function elegirProblema(problemas: Problema[], f: Filtro, vistos: Map<string, number>, azar: () => number): Problema | null {
  const grupo = filtrar(problemas, f);
  const nuevos = grupo.filter((p) => !vistos.has(p.id));
  if (nuevos.length) return nuevos[Math.floor(azar() * nuevos.length)]!;
  return grupo.sort((a, b) => vistos.get(a.id)! - vistos.get(b.id)!)[0] ?? null;
}

export type AccionTactica = AccionPaso | { tipo: 'filtrar'; filtro: Filtro; siguiente: Problema | null } | { tipo: 'siguiente'; siguiente: Problema | null };

export const conProblema = (filtro: Filtro, p: Problema | null): TacticaRun => ({ filtro, problema: p?.id ?? null, paso: p ? iniciarPaso(comoEjercicio(p).pos) : null });

export function avanzarTactica(run: TacticaRun, a: AccionTactica, actual: Problema | null): TacticaRun {
  if (a.tipo === 'filtrar') return conProblema(a.filtro, a.siguiente);
  if (a.tipo === 'siguiente') return run.paso && run.paso.estado !== 'resuelto' ? run : conProblema(run.filtro, a.siguiente);
  if (!actual || !run.paso) return run;
  const { ej, pos } = comoEjercicio(actual);
  const paso = avanzarPaso(ej, pos, run.paso, a);
  return paso === run.paso ? run : { ...run, paso };
}
