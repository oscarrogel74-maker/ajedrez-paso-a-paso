import { z } from 'zod';
import { Audiencia } from '../domain/schema.ts';

export const Ajustes = z.object({
  tema: z.enum(['sistema', 'claro', 'oscuro']),
  texto: z.enum(['normal', 'grande', 'muy-grande']),
  narracion: z.boolean(),
  minutos: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  notacion: z.enum(['es', 'figurine', 'en']),
});
export type Ajustes = z.infer<typeof Ajustes>;

export const AJUSTES_INICIALES: Ajustes = { tema: 'sistema', texto: 'normal', narracion: false, minutos: 10, notacion: 'es' };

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
  /** leccion:<id> | examen:<nivel> | partida:<id> | coordenadas | repaso */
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

/** La versión 1 (fase 1) no tenía repasos: se importa igual, con la lista vacía. */
export const Respaldo = z.object({
  app: z.literal('ajedrez-paso-a-paso'),
  version: z.union([z.literal(1), z.literal(2)]),
  fecha: z.number(),
  perfiles: z.array(Perfil),
  avances: z.array(Avance),
  intentos: z.array(Intento),
  sesiones: z.array(Sesion),
  repasos: z.array(Repaso).default([]),
});
export type Respaldo = z.infer<typeof Respaldo>;
