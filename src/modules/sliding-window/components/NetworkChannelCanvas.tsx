import React from 'react';
import type { InFlightMessage } from '../types';

export type WireClickAction = 'drop' | 'delay';

interface NetworkChannelProps {
  messages: InFlightMessage[];
  nowMs: number;
  clickAction: WireClickAction;
  onPacketClick: (uid: string) => void;
}

export const NetworkChannel: React.FC<NetworkChannelProps> = ({
  messages,
  nowMs,
  clickAction,
  onPacketClick,
}) => {
  // Show flying messages + recently dropped/arrived messages (within last 1600ms) for visual feedback
  const visibleMessages = messages.filter((m) => {
    if (m.status === 'flying') return true;
    if (m.status === 'dropped' && m.droppedAtMs !== undefined) {
      return nowMs - m.droppedAtMs < 1800;
    }
    return false;
  });

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-gradient-to-b from-sky-50/70 via-slate-50 to-emerald-50/70 px-4 py-3 shadow-inner">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-700">網路傳輸通道（Network Channel）</span>
          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-500 shadow-2xs ring-1 ring-slate-200">
            點擊在途封包可即時{clickAction === 'drop' ? '「手動丟包 ×」' : '「手動延遲 +1.5s」'}
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-4 rounded-full bg-sky-500" /> DATA (A → B)
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-4 rounded-full bg-emerald-500" /> ACK (B → A)
          </span>
        </div>
      </div>

      {/* SVG interactive animated stage */}
      <svg
        viewBox="0 0 800 132"
        className="h-32 w-full select-none"
        role="img"
        aria-label="TCP 封包與確認封包傳輸動畫通道"
      >
        <defs>
          <marker
            id="arrow-right"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#0ea5e9" />
          </marker>
          <marker
            id="arrow-left"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
          </marker>
        </defs>

        {/* Host endpoints */}
        <rect x="8" y="14" width="66" height="104" rx="10" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1.5" />
        <text x="41" y="60" textAnchor="middle" className="fill-sky-900 text-[12px] font-bold">
          Host A
        </text>
        <text x="41" y="77" textAnchor="middle" className="fill-sky-700 text-[10px]">
          傳送端
        </text>

        <rect x="726" y="14" width="66" height="104" rx="10" fill="#d1fae5" stroke="#34d399" strokeWidth="1.5" />
        <text x="759" y="60" textAnchor="middle" className="fill-emerald-900 text-[12px] font-bold">
          Host B
        </text>
        <text x="759" y="77" textAnchor="middle" className="fill-emerald-700 text-[10px]">
          接收端
        </text>

        {/* Router/Network middle zone hint */}
        <rect
          x="355"
          y="16"
          width="90"
          height="100"
          rx="10"
          fill="#f8fafc"
          stroke="#cbd5e1"
          strokeDasharray="4 4"
        />
        <text x="400" y="70" textAnchor="middle" className="fill-slate-400 text-[10px] font-medium">
          網際網路路由
        </text>

        {/* Top Lane: A -> B (DATA) */}
        <line
          x1="82"
          y1="42"
          x2="716"
          y2="42"
          stroke="#bae6fd"
          strokeWidth="3"
          markerEnd="url(#arrow-right)"
        />
        {/* Bottom Lane: B -> A (ACK) */}
        <line
          x1="718"
          y1="92"
          x2="84"
          y2="92"
          stroke="#a7f3d0"
          strokeWidth="3"
          markerEnd="url(#arrow-left)"
        />

        {/* In-flight packets */}
        {visibleMessages.map((msg) => {
          const totalDuration = Math.max(1, msg.arriveAtMs - msg.departedAtMs);
          const refTime =
            msg.status === 'dropped' && msg.droppedAtMs !== undefined
              ? msg.droppedAtMs
              : nowMs;
          const progress = Math.max(0, Math.min(1, (refTime - msg.departedAtMs) / totalDuration));

          const startX = msg.from === 'A' ? 96 : 704;
          const endX = msg.from === 'A' ? 704 : 96;
          const cx = startX + (endX - startX) * progress;
          const cy = msg.kind === 'DATA' ? 42 : 92;

          const isDropped = msg.status === 'dropped';
          const isRetransmit = msg.retransmitAttempt > 0;

          const boxFill = isDropped
            ? '#ef4444'
            : msg.kind === 'DATA'
              ? isRetransmit
                ? '#f97316'
                : '#0284c7'
              : '#059669';

          return (
            <g
              key={msg.uid}
              transform={`translate(${cx}, ${cy})`}
              onClick={() => {
                if (msg.status === 'flying') onPacketClick(msg.uid);
              }}
              className={msg.status === 'flying' ? 'cursor-pointer' : 'pointer-events-none'}
              style={{ opacity: isDropped ? Math.max(0.15, 1 - (nowMs - (msg.droppedAtMs ?? nowMs)) / 1800) : 1 }}
            >
              {isDropped ? (
                <>
                  <circle r="17" fill="#fee2e2" stroke="#ef4444" strokeWidth="2" />
                  <path d="M -7 -7 L 7 7 M 7 -7 L -7 7" stroke="#dc2626" strokeWidth="3" strokeLinecap="round" />
                  <text y="28" textAnchor="middle" className="fill-rose-700 text-[10px] font-bold">
                    {msg.label} 遺失
                  </text>
                </>
              ) : (
                <>
                  <rect
                    x="-44"
                    y="-19"
                    width="88"
                    height="38"
                    rx="7"
                    fill={boxFill}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text y="-2" textAnchor="middle" className="fill-white text-[10.5px] font-bold">
                    {msg.label}
                  </text>
                  <text y="11" textAnchor="middle" className="fill-white/90 text-[9px] font-mono">
                    {msg.subLabel}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
