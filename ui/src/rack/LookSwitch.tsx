import { useGlass } from '../hooks/useLook';
import { lookChoice } from '../services/lookChoice';

// The header's switch between the rack's two looks. It names the one it goes to, as the desk's row in
// the Project menu does.
export default function LookSwitch() {
  const glass = useGlass();
  return (
    <button
      className="rack-btn look-switch"
      onClick={() => lookChoice.set(glass ? 'classic' : 'glass')}
      title={glass ? 'Go back to the look the rack has always had. Kept in this browser' : 'Draw the rack in the new look: painted panels, with dark glass behind everything that lights up. Kept in this browser'}
    >
      {glass ? 'Classic Look' : 'New Look'}
    </button>
  );
}
