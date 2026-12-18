import type { Scene } from '../types';
import Menu from './Menu';

interface SharePartProps {
  synthId: number;
  scenes: Scene[];
  currentSceneId: string;
  onShare: (sceneId: string) => void;
  onStop: () => void;
}

// "Share": one lane's part kept the same in several scenes (docs/agents/editing.md). Sharing it with another
// scene puts the part there as it is, and from then on an edit to it in either is made in both. The label
// says how many scenes have it while it is shared.
export default function SharePart({ synthId, scenes, currentSceneId, onShare, onStop }: SharePartProps) {
  const open = scenes.find(scene => scene.id === currentSceneId);
  const link = open?.links?.[synthId];
  const sharing = link ? scenes.filter(scene => scene.links?.[synthId] === link) : [];
  const others = scenes.filter(scene => scene.id !== currentSceneId);
  const part = `Synth ${synthId}'s part`;
  return (
    <span className="share-part">
      <Menu
        label={sharing.length > 1 ? `Shared ×${sharing.length}` : 'Share'}
        name={`Share Synth ${synthId}'s part`}
        groups={[
          others.length > 0
            ? others.map(scene => {
              const shares = Boolean(link) && scene.links?.[synthId] === link;
              return {
                label: shares ? `${scene.name} ✓` : scene.name,
                title: shares ? `${scene.name} has ${part} already` : `Keep ${part} the same in ${scene.name}: it takes the part as it is here, in place of its own, and an edit in either is made in both`,
                onSelect: () => { if (!shares) onShare(scene.id); },
                disabled: shares,
              };
            })
            : [{ label: 'No other scene yet', title: 'Add a scene in the Scenes row first', onSelect: () => {}, disabled: true }],
          ...(sharing.length > 1 ? [[{ label: 'Stop sharing', title: `This scene keeps ${part} as a copy of its own`, onSelect: onStop }]] : []),
        ]}
      />
    </span>
  );
}
