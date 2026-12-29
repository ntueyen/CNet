import React from 'react';
import type { SegmentMeta, SegmentSenderStatus } from '../types';

interface ByteStreamViewProps {
  isn: number;
  segments: SegmentMeta[];
  senderStates: SegmentSenderStatus[];
  sendBaseIdx: number;
  effectiveRwndBytes: number;
}

/** Visualizes SlideWindow.pdf 圖 11-14 ~ 11-16: TCP Byte Stream & byte-level Window boundaries */
export const ByteStreamView: React.FC<ByteStreamViewProps> = ({
  isn,
  segments,
  senderStates,
  sendBaseIdx,
  effectiveRwndBytes,
}) => {
  const totalBytes = segments.reduce((sum, s) => sum + s.length, 0);
  const firstByte = isn + 1;
  const winLeftByte = segments[sendBaseIdx]?.seq ?? firstByte + totalBytes;
  const winRightByte = winLeftByte + effectiveRwndBytes;

  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-800">
            簡報 11-3-5 對照
          </span>
          <h4 className="text-sm font-bold text-slate-800">
            Byte Stream 位元組串流刻度與視窗邊界
          </h4>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-700">
          <span>ISN = {isn}</span>
          <span>•</span>
          <span className="font-semibold text-amber-700">
            Window 左界 (Ack) = {winLeftByte}
          </span>
          <span>•</span>
          <span className="font-semibold text-indigo-700">
            右界 = {winRightByte - 1}（寬 {effectiveRwndBytes}B）
          </span>
        </div>
      </div>

      {/* Proportional byte blocks */}
      <div className="relative mt-2 flex w-full overflow-hidden rounded-lg border border-slate-300 bg-white">
        {segments.map((seg, idx) => {
          const widthPct = (seg.length / Math.max(1, totalBytes)) * 100;
          const segEnd = seg.seq + seg.length - 1;
          const fullyInWindow =
            seg.seq >= winLeftByte && seg.seq + seg.length <= winRightByte;
          const status = senderStates[idx];

          let fill = 'bg-slate-100 text-slate-500';
          if (status === 'acked') fill = 'bg-emerald-500 text-white';
          else if (status === 'inflight') fill = 'bg-sky-500 text-white';
          else if (fullyInWindow) fill = 'bg-lime-200 text-lime-950';

          return (
            <div
              key={seg.id}
              style={{ width: `${widthPct}%` }}
              className={`relative flex flex-col justify-between border-r border-white/80 px-1.5 py-2 text-center transition-colors ${fill} ${
                fullyInWindow ? 'ring-2 ring-inset ring-amber-500' : ''
              }`}
              title={`Packet ${seg.id}: Seq=${seg.seq}, Length=${seg.length} Bytes (${seg.seq}..${segEnd})`}
            >
              <div className="truncate text-[11px] font-bold">
                P{seg.id} ({seg.length}B)
              </div>
              <div className="truncate font-mono text-[10px] opacity-90">
                {seg.seq}–{segEnd}
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-2 text-xs text-slate-600">
        提示：TCP 封包的 <code className="rounded bg-white px-1 font-mono text-indigo-700">Seq</code>{' '}
        是 Payload <strong>第 1 個 Byte 的編號</strong>；接收端回傳的{' '}
        <code className="rounded bg-white px-1 font-mono text-emerald-700">Ack</code>{' '}
        則是「<strong>期望下次收到的第一個 Byte 編號</strong>」，同時成為傳送端 Send Window 的左邊界。
      </p>
    </div>
  );
};
