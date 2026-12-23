import { useEffect, useState } from 'react';

/** Duración elegida en el perfil: al cumplirse, la app propone parar una sola vez. Nunca interrumpe. */
const inicio = Date.now();
let atendida = false;

export function usePausaSugerida(minutos: number): { visible: boolean; seguir: () => void } {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (atendida) return;
    const falta = inicio + minutos * 60_000 - Date.now();
    const t = setTimeout(() => { if (!atendida) setVisible(true); }, Math.max(0, falta));
    return () => clearTimeout(t);
  }, [minutos]);
  return { visible, seguir: () => { atendida = true; setVisible(false); } };
}
