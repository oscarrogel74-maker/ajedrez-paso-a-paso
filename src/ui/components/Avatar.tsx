import type { Perfil } from '../../data/types.ts';
import { Pieza } from '../board/Pieza.tsx';

export function Avatar({ avatar, grande = false }: { avatar: Perfil['avatar']; grande?: boolean }) {
  return (
    <span className={grande ? 'avatar avatar-grande' : 'avatar'} data-color={avatar.color}>
      <Pieza codigo={avatar.pieza} />
    </span>
  );
}
