import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as d from '../data/db.ts';
import { lecciones } from '../content/index.ts';
import type { Avance, Perfil, Sesion } from '../data/types.ts';
import { finDelDia, tarjetasDeLecciones, type Tarjeta } from '../domain/repaso.ts';

interface Estado {
  cargando: boolean;
  perfiles: Perfil[];
  perfil: Perfil | null;
  avances: Map<string, Avance>;
  sesiones: Map<string, Sesion>;
  tarjetas: Tarjeta[];
  repasosHoy: number;
  elegir: (id: string | null) => Promise<void>;
  guardar: (p: Perfil) => Promise<void>;
  recargar: () => Promise<void>;
}

const Ctx = createContext<Estado | null>(null);

export function useEstado(): Estado {
  const e = use(Ctx);
  if (!e) throw new Error('Falta ProveedorEstado');
  return e;
}

/** Para pantallas que solo existen con un perfil elegido. */
export function usePerfil(): Perfil {
  const { perfil } = useEstado();
  if (!perfil) throw new Error('Pantalla sin perfil');
  return perfil;
}

/** Tarjetas de repaso del perfil, con las que falten de lecciones ya terminadas. */
async function cargarRepasos(perfilId: string, avances: Avance[]): Promise<{ tarjetas: Tarjeta[]; repasosHoy: number }> {
  const [previas, intentos] = await Promise.all([d.listarRepasos(perfilId), d.listarIntentos(perfilId)]);
  const terminadas = new Map(avances.filter((a) => a.clave.startsWith('leccion:')).map((a) => [a.clave.slice(8), a.fecha]));
  const nuevas = tarjetasDeLecciones(perfilId, lecciones, terminadas, intentos, previas);
  await d.agregarRepasos(nuevas);
  const hoy = finDelDia(Date.now()) - 86_400_000;
  return { tarjetas: [...previas, ...nuevas], repasosHoy: intentos.filter((i) => i.origen === 'repaso' && i.fecha > hoy).length };
}

export function ProveedorEstado({ children }: { children: ReactNode }) {
  const [cargando, setCargando] = useState(true);
  const [perfiles, setPerfiles] = useState<Perfil[]>([]);
  const [activo, setActivo] = useState<string | null>(null);
  const [avances, setAvances] = useState<Map<string, Avance>>(new Map());
  const [sesiones, setSesiones] = useState<Map<string, Sesion>>(new Map());
  const [repasos, setRepasos] = useState<{ tarjetas: Tarjeta[]; repasosHoy: number }>({ tarjetas: [], repasosHoy: 0 });

  const cargar = useCallback(async (id?: string | null) => {
    const lista = await d.listarPerfiles();
    const elegido = id === undefined ? ((await d.leerActivo()) ?? null) : id;
    const valido = lista.some((p) => p.id === elegido) ? elegido : null;
    const [a, s] = valido ? await Promise.all([d.listarAvances(valido), d.listarSesiones(valido)]) : [[], []];
    const r = valido ? await cargarRepasos(valido, a) : { tarjetas: [], repasosHoy: 0 };
    setPerfiles(lista);
    setRepasos(r);
    setActivo(valido);
    setAvances(new Map(a.map((x) => [x.clave, x])));
    setSesiones(new Map(s.map((x) => [x.clave, x])));
    setCargando(false);
  }, []);

  useEffect(() => void d.recuperarPendientes().then(() => cargar()), [cargar]);

  const perfil = perfiles.find((p) => p.id === activo) ?? null;
  const tema = perfil?.ajustes.tema ?? 'sistema';
  const texto = perfil?.ajustes.texto ?? 'normal';
  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    document.documentElement.dataset.texto = texto;
  }, [tema, texto]);

  const valor = useMemo<Estado>(
    () => ({
      cargando, perfiles, perfil, avances, sesiones, ...repasos,
      elegir: async (id) => { await d.fijarActivo(id); await cargar(id); },
      // El cambio se ve al instante; la escritura va detrás.
      guardar: async (p) => {
        setPerfiles((xs) => (xs.some((x) => x.id === p.id) ? xs.map((x) => (x.id === p.id ? p : x)) : [...xs, p]));
        await d.guardarPerfil(p);
      },
      recargar: () => cargar(),
    }),
    [cargando, perfiles, perfil, avances, sesiones, repasos, cargar],
  );
  return <Ctx value={valor}>{children}</Ctx>;
}

/**
 * Motor persistente: carga la sesión guardada, aplica acciones y escribe el estado completo tras cada una.
 * `alCambiar` decide si se sigue guardando (true) o si la sesión terminó y se borra (false).
 */
export function useMotor<R, A>(opciones: {
  clave: string;
  iniciar: (guardada: R | undefined) => R;
  reducir: (r: R, a: A) => R;
  alCambiar: (antes: R, despues: R) => boolean;
  /** Guarda también el estado inicial (un sorteo no debe cambiar si se sale antes de responder). */
  guardarInicio?: boolean;
}): { run: R | null; despachar: (a: A) => void } {
  const perfil = usePerfil();
  const [run, setRun] = useState<R | null>(null);
  const actual = useRef<R | null>(null);
  const op = useRef(opciones);
  op.current = opciones;
  const { clave } = opciones;

  useEffect(() => {
    let vivo = true;
    void d.leerSesion(perfil.id, clave).then((s) => {
      if (!vivo) return;
      actual.current = op.current.iniciar(s?.datos as R | undefined);
      setRun(actual.current);
      if (!s && op.current.guardarInicio) void d.guardarSesion(perfil.id, clave, actual.current);
    });
    return () => { vivo = false; };
  }, [perfil.id, clave]);

  const despachar = useCallback((a: A) => {
    const antes = actual.current;
    if (antes === null) return;
    const despues = op.current.reducir(antes, a);
    if (despues === antes) return;
    actual.current = despues;
    setRun(despues);
    if (op.current.alCambiar(antes, despues)) void d.guardarSesion(perfil.id, clave, despues);
    else void d.borrarSesion(perfil.id, clave);
  }, [perfil.id, clave]);

  return { run, despachar };
}
