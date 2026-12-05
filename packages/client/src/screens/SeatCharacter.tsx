import { checkName } from '@pocket-palette/core';
import { useEffect } from 'preact/hooks';
import { t } from '../i18n';
import { seatArtProblem, setSeatLook, setup } from '../local/store';
import { go, redirect } from '../router';
import { Character } from './Character';

/** The character editor for one Pass & Play seat (0-7). A seat that is not playing has none. */
export function SeatCharacter({ seat }: { seat: number }) {
  const { count, names, shapes, arts } = setup.value;
  const playing = Number.isInteger(seat) && seat >= 0 && seat < count;

  useEffect(() => {
    if (!playing) redirect('/setup');
  }, [playing]);
  if (!playing) return null;

  return (
    <Character
      key={seat}
      name={checkName(names[seat]) ?? t('setup.seat', { n: seat + 1 })}
      shape={shapes[seat]!}
      art={arts[seat] ?? null}
      lockedShapes={[]}
      problem={(art) => seatArtProblem(seat, art)}
      onSave={(look) => {
        setSeatLook(seat, look);
        go('/setup');
      }}
      back="/setup"
    />
  );
}
