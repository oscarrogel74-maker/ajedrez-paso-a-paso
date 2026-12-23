import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useEnfoque, useTituloPestana } from './enfoque.ts';
import { useEstado } from './estado.tsx';
import { useRuta } from './ruta.ts';
import { Perfiles } from './screens/Perfiles.tsx';

/** Aquí no se interrumpe: el aviso de versión nueva espera a la siguiente pantalla. */
const EN_EJERCICIO = new Set(['leccion', 'examen', 'ubicacion', 'repaso', 'tactica', 'partida', 'jugar', 'revision']);

export const cargarPantallas = () => import('./Pantallas.tsx');
const Pantallas = lazy(cargarPantallas);

/** Si una descarga se corta la primera vez, se dice qué hacer en lugar de dejar la pantalla en blanco. */
class Rescate extends Component<{ children: ReactNode }, { fallo: boolean }> {
  override state = { fallo: false };
  static getDerivedStateFromError = () => ({ fallo: true });
  override render() {
    if (!this.state.fallo) return this.props.children;
    return (
      <main className="contenido">
        <h1>No se pudo abrir esta pantalla</h1>
        <p>Tu avance está guardado. Revisa la conexión y vuelve a cargar.</p>
        <div className="acciones"><button type="button" className="boton" onClick={() => location.reload()}>Volver a cargar</button></div>
      </main>
    );
  }
}

export function App() {
  const { cargando, perfil, recargar } = useEstado();
  const [pantalla = '', parametro = ''] = useRuta();
  const { needRefresh: [hayNueva], updateServiceWorker } = useRegisterSW();
  const [bloqueada, setBloqueada] = useState(false);
  const ruta = perfil ? (parametro ? `${pantalla}/${parametro}` : pantalla) : '';
  useEnfoque(cargando ? undefined : `${perfil?.id ?? ''}|${ruta}`);
  useTituloPestana(ruta);
  // Se puede salir de un ejercicio con el gesto Atrás, sin pasar por sus botones: el inicio debe mostrar lo recién hecho.
  const previa = useRef(pantalla);
  useEffect(() => {
    if (EN_EJERCICIO.has(previa.current) && !EN_EJERCICIO.has(pantalla)) void recargar();
    previa.current = pantalla;
  }, [pantalla, recargar]);
  useEffect(() => {
    const avisar = () => setBloqueada(true);
    addEventListener('datos-bloqueados', avisar);
    return () => removeEventListener('datos-bloqueados', avisar);
  }, []);
  // En la primera visita la página todavía no depende del service worker y el complemento no la recarga: se hace aquí.
  const actualizar = () => { void updateServiceWorker(true); setTimeout(() => location.reload(), 1500); };
  if (cargando && bloqueada) return <main className="contenido"><h1>Cierra las otras ventanas de la app</h1><p>Hay otra pestaña abierta con la versión anterior. Ciérrala y esta seguirá sola. Tu avance está guardado.</p></main>;
  if (cargando) return null;
  if (!perfil) return <Perfiles />;
  return (
    <Rescate>
      <Suspense fallback={<main className="contenido" aria-busy="true"><p className="ayuda">Preparando el tablero…</p></main>}>
        <Pantallas pantalla={pantalla} parametro={parametro} />
      </Suspense>
      {hayNueva && !EN_EJERCICIO.has(pantalla) && (
        <div className="aviso aviso-fijo" role="status">
          <p>Hay una versión nueva de la app.</p>
          <button type="button" className="boton boton-suave" onClick={actualizar}>Actualizar</button>
        </div>
      )}
    </Rescate>
  );
}
