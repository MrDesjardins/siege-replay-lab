import { buildFloorRuns } from './spatial';
import { sampleTrack } from './trackPlayback';
import type { SpatialActorTrack } from '../types';

// Selected signature gadgets, not a complete catalog or a claim of gadget use.
export const roleChecks = {
  Attack: [
    { name: 'Reinforced breach', operators: ['Thermite', 'Hibana', 'Ace', 'Maverick'], question: 'Who opens the reinforced wall or hatch? If the primary player dies, what is the alternate entry?' },
    { name: 'Denial clear options', operators: ['Thatcher', 'Twitch', 'Kali', 'Brava', 'Zero'], question: 'Which gadget can reach this denial, and who will cover the breach? These picks are not interchangeable.' },
    { name: 'Electronic intel', operators: ['IQ'], question: 'Who locates the denial? Spotting electronics and clearing them are separate jobs.' },
    { name: 'Soft destruction', operators: ['Ash', 'Buck', 'Sledge', 'Ram', 'Zofia'], question: 'Does the site need vertical pressure or a utility clear before the execute? Assign a player and a timing cue.' },
    { name: 'Flank control', operators: ['Nomad', 'Gridlock', 'Zero'], question: 'Who watches the rotate while the entry pair clears? A player can cover it even without a dedicated gadget.' },
  ],
  Defense: [
    { name: 'Breach denial', operators: ['Bandit', 'Kaid', 'Mute', 'Tubarao'], question: 'Which wall or hatch matters, and what is the fallback if attackers clear the denial?' },
    { name: 'Information', operators: ['Valkyrie', 'Echo', 'Maestro', 'Pulse', 'Solis', 'Mozzie'], question: 'Who is watching cams and calling the approach after first contact?' },
    { name: 'Area denial', operators: ['Smoke', 'Goyo', 'Tachanka', 'Fenrir', 'Clash'], question: 'Which doorway or plant spot are you trying to delay, and who can hold it when the clock is low?' },
    { name: 'Projectile interception', operators: ['Jager', 'Wamai', 'Aruni'], question: 'Which position needs protection from throwables, and what happens after that protection is cleared?' },
  ],
};

export function operatorKey(name: string) {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

export function countdownSeconds(clock: string | null) {
  if (!clock || !/^\d{1,2}:[0-5]\d$/.test(clock)) return null;
  const [minutes, seconds] = clock.split(':').map(Number);
  return minutes * 60 + seconds;
}

export function positionAt(track: SpatialActorTrack, t: number) {
  for (const floor of new Set(track.samples.map(s => s.floor))) {
    for (const run of buildFloorRuns(track, floor)) {
      const point = sampleTrack(run, t);
      if (point) return { ...point, floor };
    }
  }
  return null;
}
