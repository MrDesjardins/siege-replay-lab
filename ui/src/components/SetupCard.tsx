import { useEffect, useRef, useState } from 'react';
import { drawGadgetIcon } from '../lib/gadgetIcons';
import { knownMapName } from '../lib/mapLabels';
import { candidateLabel } from '../lib/replayActivity';
import { setupProjection, type Setup } from '../lib/setupReview';
import { drawPlan, planPalette, type VectorPlan } from '../lib/vectorPlan';

/** Draw only public floor geometry and two anonymous anchors. Never copy
 * the live canvas, which can include usernames, manual marks and chat. */
function renderCard(canvas: HTMLCanvasElement, pair: Setup, plan: VectorPlan, note: string) {
  // Software canvas from the first draw: Chromium moves a GPU canvas to the
  // CPU after a pixel read, which changes anti-aliasing between previews.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const map = knownMapName(plan.map);
  if (!ctx || !map || plan.floor !== pair.floor || !plan.shapes.length) return false;
  const p = setupProjection(pair, 464, 366);
  ctx.fillStyle = '#101927';
  ctx.fillRect(0,0,1024,624);
  ctx.fillStyle = '#f6faff';
  ctx.font = 'bold 32px system-ui';
  ctx.fillText(map + ' · ' + pair.floor,32,48,480);
  ctx.fillStyle = '#ffd166';
  ctx.textAlign = 'right';
  ctx.fillText(pair.candidate.label + '   /   ' + pair.distance.toFixed(1) + ' m apart',992,48,460);
  ctx.textAlign = 'left';
  for (const death of [false,true]) {
    ctx.save();
    ctx.translate(death ? 528 : 32,76);
    ctx.fillStyle = '#182538';
    ctx.fillRect(0,0,464,366);
    ctx.beginPath(); ctx.rect(0,0,464,366); ctx.clip();
    drawPlan(ctx, { ...plan, labels: [] }, planPalette(false),p.scale,p.px(0),p.py(0),.76);
    const {x,y} = pair.candidate;
    ctx.save();
    ctx.translate(p.px(x),p.py(y)); ctx.scale(2,2);
    ctx.globalAlpha = death ? .62 : 1;
    drawGadgetIcon(ctx,pair.candidate.label,0,0,death);
    ctx.restore();
    if (death) {
      ctx.translate(p.px(pair.point.x),p.py(pair.point.y));
      ctx.strokeStyle = '#101927'; ctx.lineWidth = 11;
      ctx.beginPath(); ctx.moveTo(-11,-11); ctx.lineTo(11,11); ctx.moveTo(11,-11); ctx.lineTo(-11,11); ctx.stroke();
      ctx.strokeStyle = '#ff8894'; ctx.lineWidth = 6; ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = death ? '#ff99a1' : '#ffd166';
    ctx.font = '600 24px system-ui';
    ctx.fillText(death ? 'Death · ' + pair.event.t.toFixed(1) + ' s' :
      'Observation · ' + pair.candidate.time.toFixed(1) + ' s', death ? 528 : 32,480);
  }
  ctx.fillStyle = '#ccd8e8';
  ctx.font = '21px system-ui';
  ctx.fillText('Elapsed from prep · Dashed icon shows history · Device status and cause unknown',32,526,960);
  ctx.fillStyle = '#f6faff';
  ctx.font = '600 26px system-ui';
  ctx.fillText(note || 'Review the setup',32,585,960);
  return true;
}

export function SetupCard({ pair, plan }: { pair: Setup; plan: VectorPlan }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [caption,setCaption] = useState('');
  const [open,setOpen] = useState(false);
  const [ready,setReady] = useState(false);
  const map = knownMapName(plan.map) ?? plan.map;
  const summary = `${map} · ${pair.floor} · ${candidateLabel(pair.candidate)} · ${pair.distance.toFixed(1)} m apart · Observation ${pair.candidate.time.toFixed(1)} s elapsed · Death ${pair.event.t.toFixed(1)} s elapsed · Device status and cause unknown`;
  useEffect(() => {
    if (!open || !canvas.current) return;
    try { setReady(renderCard(canvas.current,pair,plan,caption)); }
    catch { setReady(false); }
  }, [pair,plan,open,caption]);
  return <>
    <button type="button" className="link-btn" onClick={() => {
      setReady(false); setCaption(''); setOpen(true); dialog.current?.showModal();
    }}>Preview card</button>
    <dialog className="setup-card" ref={dialog} aria-label="Local review card" onClose={() => setOpen(false)}>
      <h2>Review card</h2>
      <p className="setup-card__summary" title={pair.candidate.basis === 'header role' ? '* Operator taken from the header role: the parser’s operator label differs' : undefined}>{summary}</p>
      <canvas hidden={!ready} ref={canvas} width={1024} height={624} aria-label={summary} />
      <p>{ready ? 'Only the diagram and your optional caption are included. Check for names before saving.' :
        'Both map views must be available to save a card.'}</p>
      <div className="setup-cue">
        <input aria-label="Optional card caption" placeholder="Optional practice cue" maxLength={72}
          value={caption} onChange={e => { setReady(false); setCaption(e.target.value); }} />
        <button className="btn btn--primary" type="button" disabled={!ready} onClick={() => {
          if (!canvas.current) return;
          const link = document.createElement('a');
          link.href = canvas.current.toDataURL('image/png');
          link.download = 'setup-review.png';
          link.click();
        }}>Save PNG</button>
        <button type="button" className="btn btn--ghost" onClick={() => dialog.current?.close()}>Cancel</button>
      </div>
    </dialog>
  </>;
}
