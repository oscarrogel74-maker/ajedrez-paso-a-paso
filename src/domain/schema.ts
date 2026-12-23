import { z } from 'zod';

/**
 * Esquema del contenido. Los JSON de /content se escriben en español y se validan aquí,
 * tanto en `npm run validate:content` como en las pruebas.
 */

export const Casilla = z.string().regex(/^[a-h][1-8]$/, 'casilla inválida');
export const Uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/, 'jugada UCI inválida');
/** SAN en inglés: es el formato interno. La traducción a R, D, T, A, C ocurre solo al mostrar. */
export const San = z
  .string()
  .regex(/^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?$/, 'SAN inválido');

export const Audiencia = z.enum(['adult', 'child']);
const Id = z.string().regex(/^[a-z0-9-]+$/, 'id inválido');

export const Fuente = z.discriminatedUnion('tipo', [
  /** Construida para la lección; el validador comprueba todo lo que se afirma sobre ella. */
  z.strictObject({ tipo: z.literal('construida') }),
  /** Base de problemas de Lichess (CC0). */
  z.strictObject({ tipo: z.literal('lichess'), id: z.string(), rating: z.number().int() }),
  /** lichess-org/chess-openings (CC0): el validador reproduce `pgn` y exige llegar al mismo FEN. */
  z.strictObject({ tipo: z.literal('apertura'), eco: z.string(), nombre: z.string(), pgn: z.string() }),
  /** Posición de una partida real: `jugada` es la última que se había hecho. */
  z.strictObject({ tipo: z.literal('partida'), blancas: z.string(), negras: z.string(), anio: z.number().int(), jugada: z.string(), origen: z.string() }),
  /** Posición inicial reglamentaria. */
  z.strictObject({ tipo: z.literal('reglas') }),
]);

export const Posicion = z.strictObject({
  id: Id,
  fen: z.string(),
  /** legal: posición de ajedrez completa. sandbox: solo mueve el alumno y puede faltar un rey. */
  tipo: z.enum(['legal', 'sandbox']),
  /** Jugada del rival que la app hace sola antes de que el alumno responda. */
  previa: Uci.optional(),
  fuente: Fuente,
});

const Soluciones = z.array(San).min(1);
const PiezaColor = z.string().regex(/^[wb][KQRBNP]$/);
const Bando = z.enum(['w', 'b']);

/** Metas de estrategia. En todas, la jugada no puede perder material en la respuesta. */
export const MetaPlan = z.discriminatedUnion('tipo', [
  /** Un caballo o un alfil llega a un puesto avanzado. */
  z.strictObject({ tipo: z.literal('puesto') }),
  /** Una torre o la dama llega a una columna sin peones, desde otra columna. */
  z.strictObject({ tipo: z.literal('columna-abierta') }),
  /** Una torre llega a la fila donde el rival tenía sus peones. */
  z.strictObject({ tipo: z.literal('septima') }),
  /** Una pieza se pone justo delante de un peón pasado rival. */
  z.strictObject({ tipo: z.literal('bloqueo') }),
  /** Queda un peón pasado propio que antes no lo era. */
  z.strictObject({ tipo: z.literal('crear-pasado') }),
  /** Avanza un peón pasado. */
  z.strictObject({ tipo: z.literal('avanzar-pasado') }),
  /** La pieza de `desde` pasa a atacar al menos `minimo` casillas. */
  z.strictObject({ tipo: z.literal('activar'), desde: Casilla, minimo: z.number().int() }),
  /** Cambio parejo: captura una pieza de este tipo y la recapturan. */
  z.strictObject({ tipo: z.literal('cambio'), pieza: z.enum(['n', 'b', 'r', 'q']) }),
  /** Un peón avanza y ataca a un peón rival. */
  z.strictObject({ tipo: z.literal('ruptura'), contra: Casilla.optional() }),
]);

export const Objetivo = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('jugada'), soluciones: Soluciones }),
  z.strictObject({ tipo: z.literal('mejor-jugada'), soluciones: Soluciones }),
  z.strictObject({ tipo: z.literal('mate'), en: z.literal(1), soluciones: Soluciones }),
  z.strictObject({ tipo: z.literal('jaque'), soluciones: Soluciones }),
  z.strictObject({
    tipo: z.literal('salir-de-jaque'),
    metodo: z.enum(['mover', 'capturar', 'bloquear']).optional(),
    soluciones: Soluciones,
  }),
  z.strictObject({ tipo: z.literal('enroque'), lado: z.enum(['corto', 'largo']), soluciones: Soluciones }),
  z.strictObject({ tipo: z.literal('al-paso'), soluciones: Soluciones }),
  z.strictObject({ tipo: z.literal('coronar'), pieza: z.enum(['q', 'r', 'b', 'n']).optional(), soluciones: Soluciones }),
  /** Captura que gana material contando las recapturas en esa casilla. */
  z.strictObject({ tipo: z.literal('ganar-material'), soluciones: Soluciones }),
  /** Ocupar d4, e4, d5 o e5 con un peón, sin perderlo. */
  z.strictObject({ tipo: z.literal('centro'), soluciones: Soluciones }),
  /** Sacar un caballo o un alfil de su casilla inicial, sin perderlo; `defiende` pide además cubrir una casilla. */
  z.strictObject({ tipo: z.literal('desarrollar'), defiende: Casilla.optional(), soluciones: Soluciones }),
  /** Una pieza propia está atacada: que nada se pierda en la jugada siguiente. `metodo` pide una forma concreta. */
  z.strictObject({ tipo: z.literal('a-salvo'), pieza: Casilla, metodo: z.enum(['mover', 'defender', 'capturar']).optional(), soluciones: Soluciones }),
  /** El rival amenaza mate en una: impedirlo sin mover el rey y sin perder material en la jugada siguiente. */
  z.strictObject({ tipo: z.literal('evitar-mate'), soluciones: Soluciones }),
  /** Estrategia: una jugada segura que además cumple una meta que se comprueba en el tablero. */
  z.strictObject({ tipo: z.literal('plan'), meta: MetaPlan, soluciones: Soluciones }),
  /** Adivina la jugada de una partida modelo. `tambien`: otras igual de buenas, que no cuentan como error. */
  z.strictObject({ tipo: z.literal('partida'), soluciones: Soluciones, tambien: z.array(San) }),
  /** Varias jugadas seguidas: las pares son del alumno y las impares, del rival (se juegan solas). */
  z.strictObject({
    tipo: z.literal('linea'), jugadas: z.array(Uci).min(1).max(17), mate: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    /** Línea principal del catálogo de aperturas (content/aperturas.json). */
    apertura: Id.optional(),
    /** Final de torres: qué conserva la línea para quien aprende. */
    conserva: z.enum(['victoria', 'tablas']).optional(),
    /** Qué logra cada jugada propia, menos la última (esa la explica el texto de acierto). */
    notas: z.array(z.string()).optional(),
    /** Por cada jugada propia, otras que también sirven según Stockfish: avisan, no cuentan como error. */
    tambien: z.array(z.array(San)).optional(),
  }),
  /**
   * Final contra la defensa exacta. mate: dama o torre contra rey. coronar: llevar el peón a coronar.
   * tablas: con el rey solo, que el peón no corone.
   */
  z.strictObject({ tipo: z.literal('tecnica'), tope: z.number().int().min(1).max(40), meta: z.enum(['mate', 'coronar', 'tablas']).optional() }),
  z.strictObject({
    tipo: z.literal('recorrido'),
    /** Casilla de la pieza que se practica: solo ella puede moverse. */
    desde: Casilla,
    metas: z.array(Casilla).min(1),
    maxJugadas: z.number().int().min(1).max(8),
  }),
  z.strictObject({
    tipo: z.literal('casillas'),
    correctas: z.array(Casilla).min(1),
    regla: z.discriminatedUnion('tipo', [
      z.strictObject({ tipo: z.literal('nombre') }),
      z.strictObject({ tipo: z.literal('movimientos'), desde: Casilla }),
      z.strictObject({ tipo: z.literal('piezas'), pieza: PiezaColor }),
      z.strictObject({ tipo: z.literal('inicial'), pieza: PiezaColor }),
      /** Atacadas y sin defensa. */
      z.strictObject({ tipo: z.literal('colgadas'), bando: Bando }),
      /** Piezas de un bando que atacan (o defienden) una casilla. */
      z.strictObject({ tipo: z.literal('vigilan'), casilla: Casilla, bando: Bando }),
      /** Piezas rivales que ataca una pieza. */
      z.strictObject({ tipo: z.literal('atacadas-por'), desde: Casilla }),
      z.strictObject({ tipo: z.literal('clavadas'), bando: Bando }),
      z.strictObject({ tipo: z.literal('sin-desarrollar'), bando: Bando }),
      z.strictObject({ tipo: z.literal('pasados'), bando: Bando }),
      z.strictObject({ tipo: z.literal('aislados'), bando: Bando }),
      z.strictObject({ tipo: z.literal('doblados'), bando: Bando }),
      /** Puestos avanzados de un bando. */
      z.strictObject({ tipo: z.literal('puestos'), bando: Bando }),
      /** Casillas clave de un peón blanco, según la tabla exacta de rey y peón. */
      z.strictObject({ tipo: z.literal('clave'), peon: Casilla }),
    ]),
  }),
  z.strictObject({
    tipo: z.literal('opcion'),
    opciones: z.array(z.string()).min(2).max(4),
    correcta: z.number().int().min(0),
    /** Cada pregunta se responde con las reglas: el validador calcula la respuesta. */
    regla: z.discriminatedUnion('tipo', [
      z.strictObject({ tipo: z.literal('estado'), valores: z.array(z.enum(['jaque', 'mate', 'ahogado', 'normal'])) }),
      z.strictObject({ tipo: z.literal('puede-enrocar'), lado: z.enum(['corto', 'largo']), valores: z.array(z.boolean()) }),
      z.strictObject({ tipo: z.literal('puede-al-paso'), valores: z.array(z.boolean()) }),
      z.strictObject({ tipo: z.literal('alcanza'), desde: Casilla, hasta: Casilla, valores: z.array(z.boolean()) }),
      z.strictObject({ tipo: z.literal('casilla-de'), pieza: PiezaColor, valores: z.array(z.string()) }),
      z.strictObject({ tipo: z.literal('notacion'), jugada: Uci, valores: z.array(z.string()) }),
      z.strictObject({ tipo: z.literal('turno'), valores: z.array(z.enum(['w', 'b'])) }),
      z.strictObject({ tipo: z.literal('material'), valores: z.array(z.enum(['w', 'b', 'igual'])) }),
      z.strictObject({ tipo: z.literal('desarrollo'), valores: z.array(z.enum(['w', 'b', 'igual'])) }),
      /** Resultado de una captura contando las recapturas. */
      z.strictObject({ tipo: z.literal('cambio'), jugada: Uci, valores: z.array(z.enum(['gana', 'pierde', 'igual'])) }),
      z.strictObject({ tipo: z.literal('amenaza-mate'), valores: z.array(z.boolean()) }),
      /** La única columna de la lista que está abierta, o semiabierta para un bando. */
      z.strictObject({ tipo: z.literal('columna'), clase: z.enum(['abierta', 'semiabierta']), bando: Bando, valores: z.array(z.string().regex(/^[a-h]$/)) }),
      /** La única casilla de la lista que ningún peón de `bando` puede llegar a defender. */
      z.strictObject({ tipo: z.literal('debil'), bando: Bando, valores: z.array(Casilla) }),
      /** Qué alfil tiene menos peones propios en su color. */
      z.strictObject({ tipo: z.literal('mejor-alfil'), valores: z.array(z.enum(['w', 'b', 'igual'])) }),
      /** La pieza de la lista que ataca más casillas. */
      z.strictObject({ tipo: z.literal('mas-activa'), valores: z.array(Casilla) }),
      /** Rey y peón contra rey, con la tabla exacta. */
      z.strictObject({ tipo: z.literal('final-peon'), valores: z.array(z.enum(['gana', 'tablas'])) }),
      z.strictObject({ tipo: z.literal('oposicion'), valores: z.array(z.enum(['w', 'b', 'nadie'])) }),
      /** Cuántas jugadas legales dan jaque. */
      z.strictObject({ tipo: z.literal('cuantos-jaques'), valores: z.array(z.string().regex(/^\d+$/)) }),
      /** Qué haría el rival si jugara ahora: mate, una captura que gana material en esa casilla, o nada de eso. */
      z.strictObject({ tipo: z.literal('amenaza'), valores: z.array(z.union([z.literal('mate'), z.literal('nada'), Casilla])) }),
      /** Calcular sin mover: qué hay en una casilla, cómo queda el rey o quién tiene más material después de unas jugadas. */
      z.strictObject({
        tipo: z.literal('tras'), jugadas: z.array(Uci).min(1).max(6), sobre: z.union([z.literal('estado'), z.literal('material'), Casilla]),
        valores: z.array(z.union([z.enum(['jaque', 'mate', 'ahogado', 'normal', 'w', 'b', 'igual', 'vacia']), PiezaColor])),
      }),
    ]),
  }),
]);

export const Refutacion = z.strictObject({
  /** SAN del error. */
  jugada: San,
  /** Respuesta del rival que se muestra en el tablero. */
  respuesta: San.optional(),
  texto: z.string(),
});

export const Ejercicio = z.strictObject({
  id: Id,
  tema: Id,
  posicion: Id,
  enunciado: z.string(),
  objetivo: Objetivo,
  /** Dos pistas: primero la idea, después dónde mirar. */
  pistas: z.tuple([z.string(), z.string()]),
  exito: z.string(),
  refutaciones: z.array(Refutacion).optional(),
  /** Una jugada dibujada (preguntas de notación y de cambio) o, si se responde moviendo, las jugadas candidatas. */
  flechas: z.array(Uci).optional(),
});

const Texto = { titulo: z.string(), texto: z.string() };

export const Paso = z.discriminatedUnion('tipo', [
  z.strictObject({
    tipo: z.literal('explicacion'), id: Id, ...Texto, posicion: Id,
    flechas: z.array(Uci).optional(), marcas: z.array(Casilla).optional(),
  }),
  z.strictObject({ tipo: z.literal('practica'), id: Id, ...Texto, ejercicio: Ejercicio }),
  z.strictObject({ tipo: z.literal('ejercicio'), id: Id, ejercicio: Ejercicio }),
  z.strictObject({ tipo: z.literal('conclusion'), id: Id, texto: z.string() }),
]);

export const Leccion = z.strictObject({
  id: Id,
  concepto: Id,
  audience: Audiencia,
  nivel: z.number().int().min(0).max(6),
  orden: z.number().int().min(1),
  titulo: z.string(),
  corto: z.string().max(11),
  /** Pieza que ocupa la casilla del mapa al terminar la lección. */
  pieza: PiezaColor,
  minutos: z.number().int().min(5).max(8),
  /** Lado desde el que se mira el tablero en las explicaciones. Por defecto, las blancas. */
  bando: Bando.optional(),
  pasos: z.array(Paso).min(5),
});

/** Un concepto agrupa posiciones validadas que comparten las versiones adulta e infantil. */
export const Concepto = z.strictObject({
  id: Id,
  nivel: z.number().int().min(0).max(6),
  nombre: z.string(),
  posiciones: z.array(Id),
});

export const Examen = z.strictObject({
  nivel: z.number().int().min(0).max(6),
  audience: Audiencia,
  aprobar: z.number().min(0).max(1),
  secciones: z.array(
    z.strictObject({ tema: Id, leccion: Id, tomar: z.number().int().min(1), ejercicios: z.array(Ejercicio) }),
  ),
});

export const Termino = z.strictObject({
  id: Id,
  termino: z.string(),
  definicion: z.string(),
  leccion: Id,
});

/** Línea del catálogo lichess-org/chess-openings (CC0), copiada tal cual. */
export const Apertura = z.strictObject({ id: Id, eco: z.string().regex(/^[A-E]\d\d$/), nombre: z.string(), pgn: z.string() });

/** Partida clásica con paradas: en unas se explica y en otras se adivina la jugada. */
export const Partida = z.strictObject({
  id: Id,
  orden: z.number().int().min(1),
  titulo: z.string(),
  blancas: z.string(),
  negras: z.string(),
  lugar: z.string(),
  anio: z.number().int(),
  resultado: z.enum(['1-0', '0-1', '1/2-1/2']),
  apertura: z.string(),
  tema: z.string(),
  /** Bando cuyas jugadas se adivinan. */
  bando: Bando,
  /** Jugadas en SAN separadas por espacios, sin números. */
  jugadas: z.string(),
  /** Dos fuentes públicas que coinciden jugada por jugada. */
  fuentes: z.array(z.strictObject({ nombre: z.string(), url: z.url() })).min(2),
  intro: z.string(),
  paradas: z.array(z.discriminatedUnion('tipo', [
    /** Se detiene DESPUÉS de esta media jugada (1 = primera de las blancas). */
    z.strictObject({ tipo: z.literal('nota'), tras: z.number().int().min(1), titulo: z.string(), texto: z.string(), flechas: z.array(Uci).optional(), marcas: z.array(Casilla).optional() }),
    /** Hay que adivinar ESTA media jugada. */
    z.strictObject({ tipo: z.literal('adivina'), jugada: z.number().int().min(1), pregunta: z.string(), pistas: z.tuple([z.string(), z.string()]), exito: z.string(), tambien: z.array(San) }),
  ])).min(5),
  conclusion: z.string(),
});

/** Temas del entrenador de táctica. Cada problema tiene uno solo. */
export const TemaTactica = z.enum([
  'mate-1', 'colgada', 'doble', 'clavada', 'enfilada', 'descubierto', 'jaque-doble', 'quitar-defensor', 'desviacion', 'pasillo', 'mate-2',
]);
export const Problema = z.strictObject({
  /** Identificador en la base de Lichess. */
  id: z.string().regex(/^[A-Za-z0-9]{5}$/),
  /** Posición ANTES de la jugada del rival. */
  fen: z.string(),
  /** Jugadas UCI separadas por espacios: la primera es del rival. */
  jugadas: z.string(),
  rating: z.number().int().min(600).max(1800),
  tema: TemaTactica,
});
/** Mejor respuesta del rival a cada jugada equivocada, calculada con Stockfish: posición → SAN → UCI ("*" si aun así se gana). */
export const Respuestas = z.record(Id, z.record(San, z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?\*?$/)));

export type Casilla = string;
export type Apertura = z.infer<typeof Apertura>;
export type Partida = z.infer<typeof Partida>;
export type MetaPlan = z.infer<typeof MetaPlan>;
export type Audiencia = z.infer<typeof Audiencia>;
/** `respuestas` no se escribe en los archivos de posiciones: se agrega al cargar el contenido. */
export type Posicion = z.infer<typeof Posicion> & {
  respuestas?: Record<string, string>;
  /** Posiciones que se muestran en secuencia antes de empezar (las partidas modelo avanzan solas hasta la parada). */
  antes?: string[];
};
export type Objetivo = z.infer<typeof Objetivo>;
export type Ejercicio = z.infer<typeof Ejercicio>;
export type Paso = z.infer<typeof Paso>;
export type Leccion = z.infer<typeof Leccion>;
export type Concepto = z.infer<typeof Concepto>;
export type Examen = z.infer<typeof Examen>;
export type Termino = z.infer<typeof Termino>;
export type TemaTactica = z.infer<typeof TemaTactica>;
export type Problema = z.infer<typeof Problema>;
export type Respuestas = z.infer<typeof Respuestas>;

export interface Contenido {
  posiciones: Map<string, Posicion>;
  conceptos: Concepto[];
  lecciones: Leccion[];
  examenes: Examen[];
  glosario: Termino[];
  tactica: Problema[];
  respuestas: Respuestas;
  aperturas: Apertura[];
  partidas: Partida[];
}
