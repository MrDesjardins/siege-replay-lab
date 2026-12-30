import type { Map3DFloor } from '../types';
import { sheetProjector } from './details/projection';
import { objectiveBombs } from './objectiveBombs';

const SHEET = { width: 1600, height: 900 };

/** The bomb as a plain case with a lit panel: its place and bulk matter, not its finish. */
export function BombMarkers({ map, floor, site }: { map: string; floor: Map3DFloor; site: string | null }) {
  const bombs = objectiveBombs(map, floor.name, site);
  const project = sheetProjector(floor.imageCorners, SHEET);
  if (!bombs.length || !project) return null;
  return <group name="Objective bombs">{bombs.map(bomb => {
    const [x, y] = project(bomb.at), [w, d, h] = bomb.size;
    return <group key={bomb.id} position={[x, y, floor.zBase]}>
      <mesh position={[0, 0, h * .4]} castShadow receiveShadow>
        <boxGeometry args={[w, d, h * .8]} /><meshStandardMaterial color="#2f3529" roughness={.7} />
      </mesh>
      <mesh position={[0, 0, h * .9]} castShadow>
        <boxGeometry args={[w * .7, d * .8, h * .2]} /><meshStandardMaterial color="#1b1d1f" roughness={.55} />
      </mesh>
      {[-1, 1].map(side => <mesh key={side} position={[side * w * .36, 0, h * .4]}>
        <boxGeometry args={[w * .08, d + .02, h * .8]} /><meshStandardMaterial color="#d8a21c" roughness={.6} />
      </mesh>)}
      <mesh position={[0, 0, h + .006]}>
        <boxGeometry args={[w * .3, d * .34, .012]} /><meshBasicMaterial color="#ff5a3c" toneMapped={false} />
      </mesh>
    </group>;
  })}</group>;
}
