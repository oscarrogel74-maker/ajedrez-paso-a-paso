import { useSyncExternalStore } from 'react';

/** Rutas con #: funcionan sin configurar el servidor y sin conexión. */
const leer = () => location.hash.replace(/^#\/?/, '');
const suscribir = (f: () => void) => {
  addEventListener('hashchange', f);
  return () => removeEventListener('hashchange', f);
};
export const useRuta = () => useSyncExternalStore(suscribir, leer).split('/');
export const ir = (ruta: string) => { location.hash = `#/${ruta}`; };
