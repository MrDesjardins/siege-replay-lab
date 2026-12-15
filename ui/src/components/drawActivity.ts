import { activityAt, effectAt, FLASH_SECONDS, gadgetLabel, type Effect } from '../lib/replayActivity';
import { openingCenter, visibleChanges, type Opening } from '../roundRecap/destruction';
import type { NativeProjection } from '../lib/nativeTracks';

export function drawActivity(ctx: CanvasRenderingContext2D, projection: NativeProjection, floor: string | null, time: number,
  { shots, gadgets }: ReturnType<typeof activityAt>, changes: Opening[], effects: Effect[]) {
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
  for (const shot of shots) {
    const age = (time-shot.time)/FLASH_SECONDS;
    ctx.globalAlpha = 1-age*.8;
    ctx.beginPath();
    ctx.arc(px(shot.x),py(shot.y),11+age*10,0,Math.PI*2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#512700';
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffcd49';
    ctx.stroke();
  }
  ctx.restore();
}
