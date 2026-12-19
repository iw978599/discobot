import { useSyncExternalStore } from 'react';
import { guestNotes } from '../services/guestNotes';
import Menu from './Menu';

const snapshot = (source: string) => JSON.stringify({ guests: guestNotes.guests(), player: guestNotes.player(source)?.guestId ?? null });

// "Play With": which instrument a lane's notes play, its own sound or a guest that can take notes
// (services/guestNotes.ts). Nothing at all is shown while no such guest is in the rack.
export default function PlayWith({ synthId }: { synthId: number }) {
  const source = `synth:${synthId}`;
  const { guests, player } = JSON.parse(useSyncExternalStore(guestNotes.subscribe, () => snapshot(source))) as { guests: Array<{ id: string; name: string }>; player: string | null };
  if (guests.length === 0) return null;
  return (
    <Menu
      label="Play With"
      name={`Play Synth ${synthId} with`}
      groups={[[
        {
          label: player === null ? 'Its Own Sound ✓' : 'Its Own Sound', title: 'Discobot\'s own voice plays this lane\'s notes',
          onSelect: () => guestNotes.takeBack(source), disabled: player === null,
        },
        ...guests.map(guest => ({
          label: guest.id === player ? `${guest.name} ✓` : guest.name,
          title: `${guest.name} plays this lane's notes, and is heard through the lane's level, pan and sends`,
          onSelect: () => { if (player !== null) guestNotes.takeBack(source); guestNotes.offer(guest.id, source); },
          disabled: guest.id === player,
        })),
      ]]}
    />
  );
}
