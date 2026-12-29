import { type activityAt, burst, candidateLabel, effectAt, FACING_METRES, gadgetLabel, SHOT_COLORS, shotFade, type Effect } from '../lib/replayActivity';
import { openingCenter, visibleChanges, type Opening } from '../roundRecap/destruction';
import type { NativeProjection } from '../lib/nativeTracks';
import { drawGadgetIcon, gadgetLabelBox, HELD_OPACITY, ICON_SIZE } from '../lib/gadgetIcons';

export function drawActivity(ctx: CanvasRenderingContext2D, projection: NativeProjection, floor: string | null, time: number,
  { shots, gadgets, candidates }: ReturnType<typeof activityAt>, changes: Opening[], effects: Effect[],
  viewport: { w: number; h: number }, occupied: { x: number; y: number; w: number; h: number }[]) {
  const { px, py, scale } = projection;
  ctx.save();
  ctx.lineWidth = 2;
  ctx.font = '600 11px system-ui';
  const tag = (x: number, y: number, text: string, color: string) => {
    ctx.fillStyle = '#0a1322ed';
    ctx.fillRect(x+8,y-9,ctx.measureText(text).width+8,17);
    ctx.fillStyle = color;
    ctx.fillText(text,x+12,y+3);
  };
  for (const mark of effects) {
    const frame = effectAt(mark,time);
    if (mark.floor !== floor || !frame) continue;
    const x = px(mark.x), y = py(mark.y), r = Math.max(6,scale * frame.size);
    ctx.globalAlpha = frame.opacity;
    ctx.beginPath();
    ctx.arc(x,y,r,0,Math.PI*2);
    const mist = ctx.createRadialGradient(x,y,0,x,y,r);
    mist.addColorStop(0,'#e8d5ffd9');
    mist.addColorStop(1,'#bd86ff45');
    ctx.fillStyle = mark.kind === 'smoke' ? mist : '#ce9aff';
    ctx.fill();
    ctx.strokeStyle = '#ce9aff';
    ctx.stroke();
    tag(x,y,'Marked '+mark.kind,'#e7cbff');
    ctx.globalAlpha = 1;
  }
  for (const change of visibleChanges(changes,time)) {
    if (change.floor !== floor) continue;
    const [u,v] = openingCenter(change), x = px(u), y = py(v);
    const marked = change.source === 'marked';
    const color = marked ? '#ff94cc' : change.kind === 'activity' ? '#d6afff' : '#77ecff';
    ctx.strokeStyle = color;
    ctx.fillStyle = '#0a1322';
    ctx.beginPath();
    if (change.kind === 'hatch') ctx.rect(x-6,y-6,12,12);
    else ctx.arc(x,y,6,0,2*Math.PI);
    ctx.fill();
    ctx.stroke();
    const name = { hatch:'Hatch', rotate:'Rotation', breach:'Wide breach', destroy:'Panel removed', activity:'Prep activity' }[change.kind];
    tag(x,y,(marked ? 'Marked ' : '≈ ')+name,color);
  }
  // Two drones parked together keep both names: the later one steps down a line.
  const named: [number, number, number][] = [];
  for (const gadget of [...gadgets].sort((a,b) => Number(a.held) - Number(b.held))) {
    const x = px(gadget.x), y = py(gadget.y);
    ctx.beginPath();
    ctx.moveTo(x,y-7); ctx.lineTo(x+7,y); ctx.lineTo(x,y+7); ctx.lineTo(x-7,y); ctx.closePath();
    ctx.fillStyle = gadget.held ? '#063b35' : '#48ffd0';
    ctx.strokeStyle = gadget.held ? '#48ffd0' : '#063b35';
    ctx.fill();
    ctx.stroke();
    const text = gadgetLabel(gadget.owner), width = ctx.measureText(text).width + 8;
    let line = y;
    while (named.some(([u,v,w]) => Math.abs(v-line) < 17 && x < u+w && u < x+width)) line += 17;
    named.push([x,line,width]);
    tag(x,line,text,gadget.held ? '#62bda8' : '#8dffe2');
  }
  for (const [x,y,w] of named) occupied.push({ x: x+8, y: y-9, w, h: 17 });
  ctx.font = '600 12px system-ui';
  const radius = ICON_SIZE / 2;
  const markers = candidates.map(candidate => ({ candidate, x: px(candidate.x), y: py(candidate.y) }))
    .filter(({ x, y }) => x >= -radius && y >= -radius && x <= viewport.w + radius && y <= viewport.h + radius);
  for (const { x, y } of markers) occupied.push({ x: x-radius, y: y-radius, w: ICON_SIZE, h: ICON_SIZE });
  // Draw fresh observations over placement history when the coordinates coincide.
  markers.sort((a, b) => Number(b.candidate.held) - Number(a.candidate.held));
  for (const { candidate, x, y } of markers) {
    ctx.globalAlpha = candidate.held ? HELD_OPACITY : 1;
    drawGadgetIcon(ctx, candidate.label, x, y, candidate.held);
    ctx.globalAlpha = 1;
    if (candidate.held) continue;
    const text = candidateLabel(candidate);
    const box = gadgetLabelBox(x, y, ctx.measureText(text).width + 8, viewport.w, viewport.h, occupied);
    if (box) {
      occupied.push(box);
      tag(box.x - 8, y, text, '#ffe6a3');
    }
  }
  ctx.lineJoin = 'round';
  for (const shot of shots) {
    const fade = shotFade(shot,time), x = px(shot.x), y = py(shot.y);
    ctx.globalAlpha = fade;
    let mx = x, my = y;
    if (shot.heading !== null) {
      const ux = Math.cos(shot.heading), uy = -Math.sin(shot.heading);
      const length = Math.max(48, FACING_METRES * scale);
      mx = x + ux*17; my = y + uy*17;
      const ex = x + ux*(17+length), ey = y + uy*(17+length);
      for (const [width, color] of [[6,'#2a1200'],[3,SHOT_COLORS.flash]] as const) {
        const ray = ctx.createLinearGradient(mx,my,ex,ey);
        ray.addColorStop(0,color); ray.addColorStop(.4,color); ray.addColorStop(1,color+'00');
        ctx.strokeStyle = ray; ctx.lineWidth = width;
        ctx.beginPath(); ctx.moveTo(mx,my); ctx.lineTo(ex,ey); ctx.stroke();
      }
    }
    for (const [radius, color] of [[15,SHOT_COLORS.edge],[10,SHOT_COLORS.flash],[5,SHOT_COLORS.core]] as const) {
      ctx.beginPath();
      burst(radius).forEach(([u,v],i) => i ? ctx.lineTo(mx+u,my+v) : ctx.moveTo(mx+u,my+v));
      ctx.closePath();
      if (radius === 15) { ctx.strokeStyle = '#2a1200'; ctx.lineWidth = 3; ctx.stroke(); }
      ctx.fillStyle = color; ctx.fill();
    }
  }
  ctx.restore();
}
