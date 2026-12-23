import { useEffect, useState } from 'react';

interface EventoInstalar extends Event { prompt: () => Promise<unknown> }
let pendiente: EventoInstalar | null = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pendiente = e as EventoInstalar; dispatchEvent(new Event('instalable')); });

const instalada = () => matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true);
const esIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * En iPhone la app instalada no comparte datos con Safari. Por eso se propone instalar
 * antes de crear el perfil: así no se pierde un avance empezado en el navegador.
 */
export function Instalar() {
  const [puede, setPuede] = useState(pendiente !== null);
  useEffect(() => {
    const f = () => setPuede(true);
    addEventListener('instalable', f);
    return () => removeEventListener('instalable', f);
  }, []);
  if (instalada()) return null;
  if (esIos())
    return (
      <aside className="nota-instalar">
        <p><strong>Instálala antes de empezar.</strong> En Safari, toca Compartir y luego «Agregar a inicio». Ábrela desde ese ícono y crea ahí tu perfil: lo que empieces en Safari no pasa a la app instalada.</p>
      </aside>
    );
  if (!puede) return null;
  return (
    <aside className="nota-instalar">
      <p>Puedes instalarla en este dispositivo y usarla sin conexión.</p>
      <button type="button" className="boton boton-suave" onClick={() => void pendiente?.prompt().finally(() => { pendiente = null; setPuede(false); })}>Instalar</button>
    </aside>
  );
}
