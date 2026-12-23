import { useEffect, useRef } from 'react';

const NOMBRE = 'Ajedrez paso a paso';
const INTENTOS = 90;

/** Espera al título de la pantalla nueva, que puede tardar unos cuadros en cargar. Devuelve cómo cancelar. */
function alTener(hacer: (h: HTMLElement) => void): () => void {
  let n = 0;
  let id = 0;
  const buscar = () => {
    const h = document.querySelector<HTMLElement>('main h1');
    if (h) hacer(h);
    else if (n++ < INTENTOS) id = requestAnimationFrame(buscar);
  };
  id = requestAnimationFrame(buscar);
  return () => cancelAnimationFrame(id);
}

/**
 * Al cambiar de pantalla, sube al inicio y lleva el foco al título: quien usa teclado o lector de pantalla
 * sigue desde ahí, y no desde el botón que acaba de desaparecer.
 */
export function useEnfoque(clave: string | undefined) {
  const previa = useRef(clave);
  useEffect(() => {
    const antes = previa.current;
    previa.current = clave;
    if (clave === undefined || antes === undefined || antes === clave) return;
    scrollTo(0, 0);
    return alTener((h) => { h.tabIndex = -1; h.focus({ preventScroll: true }); });
  }, [clave]);
}

/** El título de la pestaña nombra la pantalla. */
export function useTituloPestana(ruta: string) {
  useEffect(() => {
    if (ruta === '') { document.title = NOMBRE; return; }
    return alTener((h) => { document.title = `${h.textContent} – ${NOMBRE}`; });
  }, [ruta]);
}
