import React from 'react';
import type { RetransmitTimer, SegmentMeta, SegmentReceiverStatus, SegmentSenderStatus, SimulationMode } from '../types';

interface WindowStripProps {
  role: 'sender' | 'receiver';
  mode: SimulationMode;
  segments: SegmentMeta[];
  senderStates?: SegmentSenderStatus[];
  receiverStates?: SegmentReceiverStatus[];
  windowStartIdx: number;
  windowCount: number;
  windowBytes: number;
  timers?: Record<number, RetransmitTimer>;
  nowMs: number;
  isn: number;
}

export const WindowStrip: React.FC<WindowStripProps> = ({
  role,
  mode,
  segments,
  senderStates,
  receiverStates,
  windowStartIdx,
  windowCount,
  windowBytes,
  timers = {},
  nowMs,
  isn,
}) => {
  const isSender = role === 'sender';
  const windowEndIdx = Math.min(segments.length, windowStartIdx + windowCount);

  // Compute left boundary byte & width description
  const leftByte =
    segments[windowStartIdx]?.seq ??
    (segments.length > 0 ? segments[segments.length - 1].seq + segments[segments.length - 1].length : isn + 1);

  // Count contiguous vs out-of-order for receiver (圖 11-8)
  const oooCount = !isSender && receiverStates
    ? receiverStates.filter((s) => s === 'buffered').length
    : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-6 items-center rounded-md px-2 text-xs font-bold ${
              isSender
                ? 'bg-sky-100 text-sky-800'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {isSender ? 'Host A（傳送端）' : 'Host B（接收端）'}
          </span>
          <h3 className="text-sm font-bold text-slate-800">
            {isSender
              ? 'Send Window（傳送視窗）'
              : 'Receive Window（接收視窗）'}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          {mode === 'byte' ? (
            <>
              <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-amber-800 ring-1 ring-amber-200">
                左緣 Seq: {leftByte}
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                Win = {windowBytes} Bytes（容納 {windowCount} 格）
              </span>
            </>
          ) : (
            <>
              <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-amber-800 ring-1 ring-amber-200">
                左緣: {windowStartIdx < segments.length ? `Packet ${windowStartIdx + 1}` : '完成'}
              </span>
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                Window Size = {windowCount} 格
              </span>
            </>
          )}
        </div>
      </div>

      {/* Horizontal strip of segments with sliding orange frame */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex min-w-full items-stretch gap-1.5 rounded-lg bg-slate-50 p-2">
          {segments.map((seg, idx) => {
            const inWindow = idx >= windowStartIdx && idx < windowEndIdx;
            const isLeftEdge = idx === windowStartIdx;
            const isRightEdge = idx === windowEndIdx - 1;

            let bgClass = 'bg-slate-200/70 text-slate-500 border-slate-300';
            let statusBadge = '視窗外';

            if (isSender && senderStates) {
              const s = senderStates[idx];
              if (s === 'acked') {
                bgClass = 'bg-emerald-500 text-white border-emerald-600 shadow-xs';
                statusBadge = '已完成';
              } else if (s === 'inflight') {
                bgClass = 'bg-sky-500 text-white border-sky-600 shadow-xs';
                statusBadge = '等待 ACK';
              } else if (inWindow) {
                bgClass = 'bg-lime-100 text-lime-900 border-lime-400';
                statusBadge = '可傳送';
              }
            } else if (!isSender && receiverStates) {
              const r = receiverStates[idx];
              if (r === 'delivered') {
                bgClass = 'bg-emerald-500 text-white border-emerald-600 shadow-xs';
                statusBadge = '已交付';
              } else if (r === 'buffered') {
                bgClass = 'bg-teal-500 text-white border-teal-600 shadow-xs';
                statusBadge = '亂序暫存';
              } else if (inWindow) {
                bgClass = 'bg-lime-100 text-lime-900 border-lime-400';
                statusBadge = isLeftEdge ? '期待中' : '視窗內';
              }
            }

            const timer = isSender ? timers[seg.id] : undefined;
            const timerPct = timer
              ? Math.max(0, Math.min(100, ((timer.expiresAtMs - nowMs) / timer.durationMs) * 100))
              : 0;
            const timerSec = timer ? Math.max(0, (timer.expiresAtMs - nowMs) / 1000).toFixed(1) : null;

            return (
              <div
                key={seg.id}
                className={`relative flex min-w-[78px] flex-1 flex-col items-center justify-between rounded-md px-1.5 py-2 transition-all duration-300 ${
                  inWindow
                    ? 'z-10 ring-4 ring-amber-400/90 ring-offset-2 ring-offset-amber-100/70'
                    : ''
                } border ${bgClass}`}
              >
                {/* Sliding window bracket badge */}
                {isLeftEdge && windowCount > 0 && (
                  <span className="absolute -top-2.5 left-0 rounded bg-amber-500 px-1 text-[9px] font-bold text-white shadow-xs">
                    視窗左緣
                  </span>
                )}
                {isRightEdge && windowCount > 0 && !isLeftEdge && (
                  <span className="absolute -top-2.5 right-0 rounded bg-amber-500 px-1 text-[9px] font-bold text-white shadow-xs">
                    右緣
                  </span>
                )}

                <div className="text-center">
                  <div className="text-xs font-extrabold leading-tight">
                    {mode === 'byte' ? `P${seg.id}` : `封包 ${seg.id}`}
                  </div>
                  {mode === 'byte' ? (
                    <div className="mt-0.5 font-mono text-[10px] leading-tight opacity-90">
                      {seg.seq}..{seg.seq + seg.length - 1}
                      <div className="text-[9px] opacity-80">({seg.length}B)</div>
                    </div>
                  ) : (
                    <div className="mt-0.5 font-mono text-[10px] opacity-85">
                      Seq {seg.seq}
                    </div>
                  )}
                </div>

                <div className="mt-1.5 w-full text-center">
                  <span className="inline-block rounded bg-black/10 px-1.5 py-0.5 text-[10px] font-semibold leading-none">
                    {statusBadge}
                  </span>
                </div>

                {/* Retransmit Timer bar for inflight packets */}
                {timer && (
                  <div className="mt-1.5 w-full">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/30">
                      <div
                        className={`h-full transition-all duration-100 ${
                          timerPct < 30 ? 'bg-rose-300' : 'bg-white'
                        }`}
                        style={{ width: `${timerPct}%` }}
                      />
                    </div>
                    <div className="mt-0.5 text-center font-mono text-[9px] text-white/95">
                      RTO {timerSec}s{timer.attempt > 0 ? ` (×${Math.pow(2, timer.attempt)})` : ''}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Receiver continuous vs out-of-order summary (SlideWindow.pdf 圖 11-8) */}
      {!isSender && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
              連續收到（已交付上層應用）：
              <strong className="font-mono text-slate-900">{windowStartIdx} 個</strong>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-teal-500" />
              非連續收到（亂序暫存中）：
              <strong className="font-mono text-slate-900">{oooCount} 個</strong>
            </span>
          </div>
          {oooCount > 0 && (
            <span className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
              等待缺口 Packet {windowStartIdx + 1} 補齊後才會滑動交付
            </span>
          )}
        </div>
      )}
    </div>
  );
};
