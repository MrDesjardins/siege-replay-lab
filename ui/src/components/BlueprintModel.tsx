import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { Group } from 'three';
import type { OrbitControls as Orbit } from 'three-stdlib';
import { getMap3D } from '../aim/data';
import type { Map3D } from '../aim/types';
import { MapModel } from '../aim/theater/MapModel';
import { interiorReference } from '../aim/theater/interiorReference';
import { outlineCenter } from '../aim/theater/details/build';

function ReferenceCamera({ x, y, z, radius }: { x: number; y: number; z: number; radius: number }) {
  const { camera, size, invalidate } = useThree();
  const orbit = useRef<Orbit>(null);
  useLayoutEffect(() => {
    if (!orbit.current || !size.width || !size.height) return;
    const distance = radius * Math.max(1, size.height / size.width);
    camera.position.set(x + distance * .32, y - distance * .7, z + distance);
    orbit.current.target.set(x, y, z);
    orbit.current.update();
    invalidate();
  }, [camera, size.width, size.height, invalidate, x, y, z, radius]);
  return <OrbitControls ref={orbit} maxPolarAngle={Math.PI * .49} minDistance={1} maxDistance={900} />;
}

class ModelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p>WebGL unavailable. The plan above is still usable.</p> : this.props.children; }
}

/** Static sheet coordinates only. Unregistered plans must never receive replay positions. */
export default function BlueprintModel({ slug, sheet, onSheet }: {
  slug: string; sheet: number; onSheet: (sheet: number) => void;
}) {
  const [map, setMap] = useState<Map3D | null | undefined>();
  const [focus, setFocus] = useState('');
  const geometry = useRef<Group>(null);
  useEffect(() => {
    let live = true;
    getMap3D(slug).then(value => { if (live) setMap(value); }, () => { if (live) setMap(null); });
    return () => { live = false; };
  }, [slug]);
  const groups = useMemo(() => map?.floors.map(f => ({
    floor: f, items: interiorReference(slug, f),
  })) ?? [], [slug, map]);
  if (!map) return <p>{map === undefined ? 'Loading geometry…' : 'No 3D reference available.'}</p>;
  const selected = groups.find(g => g.floor.sheet === sheet);
  const item = selected?.items.find(obj => obj.id === focus);
  const points = item?.outline ?? selected?.floor.footprint;
  const target = points?.length ? points : selected?.floor.imageCorners;
  const [x, y] = target ? outlineCenter(target) : [0, 0];
  const z = selected?.floor.zBase ?? 0;
  const radius = Math.max(item ? 1.65 : 12, ...(target ?? []).map(([u,v]) => Math.hypot(u-x, v-y))) * 2;
  return <>
    <p>Static reference · {map.registration.status} alignment · estimated furniture heights · no replay tracks</p>
    <div className="floor-tabs">
      {groups.map(({ floor, items }) => <button key={floor.sheet} type="button" className="floor-tab"
        aria-pressed={floor.sheet === sheet} onClick={() => { onSheet(floor.sheet); setFocus(''); }}>
        {floor.name} · {items.length} {items.length === 1 ? 'detail' : 'details'}
      </button>)}
      {selected && <select aria-label="Focus on a floor detail" value={item?.id ?? ''} onChange={e => setFocus(e.target.value)}>
        <option value="">Whole floor</option>
        {selected.items.map(obj => <option key={obj.id} value={obj.id}>{obj.label}{obj.heightM === 0 ? ' (flat)' : ''}</option>)}
      </select>}
    </div>
    {selected && target?.length ? <ModelBoundary>
      <div style={{ height: 'min(56vh, 540px)', marginTop: 10 }}>
        <Canvas frameloop="demand" dpr={[1, 1.5]}
          camera={{ up: [0,0,1], position: [0,-15,20], fov: 48, far: 1500 }}>
          <ambientLight intensity={1.3} />
          <directionalLight position={[20,-40,70]} intensity={2.2} />
          <MapModel map={map} geometryRef={geometry} cutaway={false}
            floorStates={groups.map(g => g === selected ? 'active' : 'hidden')} />
          <ReferenceCamera x={x} y={y} z={z} radius={radius} />
        </Canvas>
      </div>
      <p>{item ? item.source : 'Drag to orbit, right-drag to pan and scroll to zoom.'}</p>
    </ModelBoundary> : <p>Choose a modeled floor above.</p>}
  </>;
}
