import { glosario, lecciones } from '../../content/index.ts';
import { Marco } from '../components/Marco.tsx';

export function Glosario() {
  const terminos = [...glosario.values()].sort((a, b) => a.termino.localeCompare(b.termino, 'es'));
  return (
    <Marco titulo="Glosario">
      <dl className="glosario">
        {terminos.map((t) => (
          <div key={t.id}>
            <dt>{t.termino}</dt>
            <dd>{t.definicion} <a href={`#/leccion/${t.leccion}`}>Ver la lección «{lecciones.find((l) => l.id === t.leccion)?.corto}»</a></dd>
          </div>
        ))}
      </dl>
    </Marco>
  );
}
