import { z } from 'zod';
import { Audiencia } from '../domain/schema.ts';

export const Ajustes = z.object({
  tema: z.enum(['sistema', 'claro', 'oscuro']),
  texto: z.enum(['normal', 'grande', 'muy-grande']),
  narracion: z.boolean(),
  minutos: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  notacion: z.enum(['es', 'figurine', 'en']),
  /** Pregunta antes de cada jugada contra la máquina. Los perfiles de fases anteriores no lo tenían. */
  chequeo: z.boolean().default(true),
  /** Último nivel elegido contra la máquina. */
  nivelMaquina: z.number().int().min(1).max(6).default(1),
});
export type Ajustes = z.infer<typeof Ajustes>;

export const AJUSTES_INICIALES: Ajustes = { tema: 'sistema', texto: 'normal', narracion: false, minutos: 10, notacion: 'es', chequeo: true, nivelMaquina: 1 };

export const Perfil = z.object({
  id: z.string(),
  nombre: z.string().min(1).max(30),
  avatar: z.object({ pieza: z.string().regex(/^[wb][KQRBNP]$/), color: z.number().int().min(0).max(5) }),
  audience: Audiencia,
  creado: z.number(),
  ajustes: Ajustes,
});
export type Perfil = z.infer<typeof Perfil>;

/** Avance terminado de una lección, un examen o un entrenador. */
export const Avance = z.object({
  perfilId: z.string(),
  /** leccion:<id> | examen:<nivel> | ubicacion:<nivel> | partida:<id> | coordenadas | repaso */
  clave: z.string(),
  veces: z.number().int(),
  /** Mejor proporción de respuestas correctas al primer intento, de 0 a 1. */
  mejor: z.number(),
  aprobado: z.boolean(),
  fecha: z.number(),
});
export type Avance = z.infer<typeof Avance>;

export const Intento = z.object({
  id: z.string(),
  perfilId: z.string(),
  ejercicioId: z.string(),
  tema: z.string(),
  origen: z.enum(['leccion', 'examen', 'coordenadas', 'tactica', 'repaso', 'partida']),
  errores: z.number().int(),
  pistas: z.number().int(),
  revelado: z.boolean(),
  fecha: z.number(),
});
export type Intento = z.infer<typeof Intento>;

/** Sesión a medias. `datos` es el estado completo del motor (lección, examen o entrenador). */
export const Sesion = z.object({
  perfilId: z.string(),
  clave: z.string(),
  datos: z.unknown(),
  fecha: z.number(),
});
export type Sesion = z.infer<typeof Sesion>;

export const Repaso = z.object({
  perfilId: z.string(),
  clave: z.string(),
  grupo: z.string(),
  vence: z.number(),
  ultimo: z.number(),
  estabilidad: z.number().positive(),
  dificultad: z.number().positive(),
  veces: z.number().int(),
  fallos: z.number().int(),
});

const Uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
/** Partida terminada contra la máquina, con su revisión si ya se hizo. */
export const Juego = z.object({
  id: z.string(),
  perfilId: z.string(),
  fecha: z.number(),
  nivel: z.number().int(),
  color: z.enum(['w', 'b']),
  jugadas: z.array(Uci),
  fin: z.object({ resultado: z.enum(['gana', 'pierde', 'tablas']), motivo: z.enum(['mate', 'ahogado', 'repeticion', 'material', 'cincuenta', 'rendicion']) }),
  momentos: z.array(z.object({
    i: z.number().int(), fen: z.string(), san: z.string(),
    tipo: z.enum(['mate-perdido', 'permite-mate', 'colgada', 'gratis', 'doble-permitido', 'doble-perdido', 'sin-causa']),
    tema: z.string().nullable(), texto: z.string(), mala: z.array(Uci), buena: z.array(Uci), caida: z.number(),
  })).optional(),
});
export type Juego = z.infer<typeof Juego>;

/** La versión 1 (fase 1) no tenía repasos y la 2 no tenía partidas: se importan igual, con la lista vacía. */
export const Respaldo = z.object({
  app: z.literal('ajedrez-paso-a-paso'),
  version: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  fecha: z.number(),
  perfiles: z.array(Perfil),
  avances: z.array(Avance),
  intentos: z.array(Intento),
  sesiones: z.array(Sesion),
  repasos: z.array(Repaso).default([]),
  juegos: z.array(Juego).default([]),
});
export type Respaldo = z.infer<typeof Respaldo>;
