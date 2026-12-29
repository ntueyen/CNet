import React, { useEffect, useRef } from 'react';
import type { TimelineSegmentTrace } from '../types';

interface SequenceDiagramCanvasProps {
  traces: TimelineSegmentTrace[];
  nowMs: number;
}

/** HTML5 Canvas renderer for textbook-style Time-Sequence Diagram (圖 11-7 / 圖 11-13) */
export const SequenceDiagramCanvas: React.FC<SequenceDiagramCanvasProps> = ({
  traces,
  nowMs,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = 340;
    const maxTimeMs = Math.max(4500, nowMs + 800, ...traces.map((t) => t.arriveAtMs + 400));
    const pxPerMs = 0.036;
    const height = Math.max(300, Math.ceil(64 + maxTimeMs * pxPerMs));

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    const ax = 68;
    const bx = 272;
    const topY = 36;
    const bottomY = height - 20;

    // Header labels
    ctx.font = 'bold 13px "Noto Sans TC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0369a1';
    ctx.fillText('A (Sender)', ax, 22);
    ctx.fillStyle = '#047857';
    ctx.fillText('B (Receiver)', bx, 22);

    // Vertical lifelines (like SlideWindow.pdf)
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(ax, topY);
    ctx.lineTo(ax, bottomY);
    ctx.stroke();

    ctx.strokeStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(bx, topY);
    ctx.lineTo(bx, bottomY);
    ctx.stroke();

    // Current time horizontal guide line
    const nowY = topY + nowMs * pxPerMs;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, nowY);
    ctx.lineTo(width - 16, nowY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#64748b';
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${(nowMs / 1000).toFixed(1)}s`, 6, nowY + 3);

    // Draw packet & ACK arrows
    for (const tr of traces) {
      const startX = tr.from === 'A' ? ax : bx;
      const fullEndX = tr.to === 'A' ? ax : bx;
      const startY = topY + tr.departedAtMs * pxPerMs;
      const fullEndY = topY + tr.arriveAtMs * pxPerMs;

      const total = Math.max(1, tr.arriveAtMs - tr.departedAtMs);
      const refTime =
        tr.outcome === 'dropped' && tr.droppedAtMs !== undefined
          ? tr.droppedAtMs
          : tr.outcome === 'arrived'
            ? tr.arriveAtMs
            : Math.min(nowMs, tr.arriveAtMs);

      const progress = Math.max(0, Math.min(1, (refTime - tr.departedAtMs) / total));
      const curX = startX + (fullEndX - startX) * progress;
      const curY = startY + (fullEndY - startY) * progress;

      const color =
        tr.outcome === 'dropped'
          ? '#dc2626'
          : tr.kind === 'DATA'
            ? '#0284c7'
            : '#059669';

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      // Arrowhead or red X
      if (tr.outcome === 'dropped') {
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(curX - 5, curY - 5);
        ctx.lineTo(curX + 5, curY + 5);
        ctx.moveTo(curX + 5, curY - 5);
        ctx.lineTo(curX - 5, curY + 5);
        ctx.stroke();
      } else {
        const angle = Math.atan2(curY - startY, curX - startX);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(curX, curY);
        ctx.lineTo(curX - 7 * Math.cos(angle - 0.4), curY - 7 * Math.sin(angle - 0.4));
        ctx.lineTo(curX - 7 * Math.cos(angle + 0.4), curY - 7 * Math.sin(angle + 0.4));
        ctx.closePath();
        ctx.fill();
      }

      // Label along midpoint
      const midX = (startX + curX) / 2;
      const midY = (startY + curY) / 2 - 4;
      ctx.fillStyle = color;
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tr.label, midX, midY);
    }
  }, [traces, nowMs]);

  return (
    <div className="max-h-[380px] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
      <canvas ref={canvasRef} className="mx-auto block" />
    </div>
  );
};
