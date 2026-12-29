import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Zap,
} from 'lucide-react';
import {
  advanceSimulation,
  computeReceiverWindowCount,
  computeSenderWindowCount,
  createInitialState,
  delayMessageByUid,
  dropMessageByUid,
  stepToNextEvent,
  updateLiveReceiverWindow,
} from './engine';
import { getPresetById, SLIDING_WINDOW_PRESETS } from './presets';
import type { PresetId, SimulationConfig, SimulationMode, SimulationState } from './types';
import { WindowStrip } from './components/WindowStrip';
import { NetworkChannel, type WireClickAction } from './components/NetworkChannelCanvas';
import { SequenceDiagramCanvas } from './components/SequenceDiagramCanvas';
import { ByteStreamView } from './components/ByteStreamView';

type InspectorTab = 'logs' | 'sequence' | 'snapshots';

export const SlidingWindowLab: React.FC = () => {
  const [presetId, setPresetId] = useState<PresetId>('normal-sliding');
  const [config, setConfig] = useState<SimulationConfig>(() =>
    getPresetById('normal-sliding').config,
  );
  const [simState, setSimState] = useState<SimulationState>(() =>
    createInitialState(getPresetById('normal-sliding').config),
  );
  const [history, setHistory] = useState<SimulationState[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [clickAction, setClickAction] = useState<WireClickAction>('drop');
  const [activeTab, setActiveTab] = useState<InspectorTab>('logs');

  const logScrollRef = useRef<HTMLDivElement | null>(null);
  const currentPreset = useMemo(() => getPresetById(presetId), [presetId]);

  // Animation loop when playing
  useEffect(() => {
    if (!isPlaying) return;
    if (simState.isComplete) {
      setIsPlaying(false);
      return;
    }

    const tickRealMs = 50;
    const interval = window.setInterval(() => {
      setSimState((prev) => {
        if (prev.isComplete) {
          setIsPlaying(false);
          return prev;
        }
        const next = advanceSimulation(prev, Math.round(tickRealMs * speed));
        // Save history checkpoint whenever an event log is added
        if (next.logs.length > prev.logs.length) {
          setHistory((h) => [...h.slice(-80), prev]);
        }
        if (next.isComplete) {
          setIsPlaying(false);
        }
        return next;
      });
    }, tickRealMs);

    return () => window.clearInterval(interval);
  }, [isPlaying, speed, simState.isComplete]);

  // Auto-scroll event logs to latest entry
  useEffect(() => {
    if (activeTab === 'logs' && logScrollRef.current) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [simState.logs.length, activeTab]);

  const applyNewConfig = (nextConfig: SimulationConfig, nextPresetId?: PresetId) => {
    setIsPlaying(false);
    if (nextPresetId) setPresetId(nextPresetId);
    setConfig(nextConfig);
    setSimState(createInitialState(nextConfig));
    setHistory([]);
  };

  const handleSelectPreset = (id: PresetId) => {
    const preset = getPresetById(id);
    applyNewConfig(preset.config, id);
  };

  const handleModeToggle = (mode: SimulationMode) => {
    const nextConfig: SimulationConfig = {
      ...config,
      mode,
      windowBytes:
        mode === 'byte' && config.presetId === 'byte-stream'
          ? 600
          : config.windowPackets * (config.segmentLengths[0] ?? 1000),
    };
    applyNewConfig(nextConfig);
  };

  const handleReset = () => {
    setIsPlaying(false);
    setSimState(createInitialState(config));
    setHistory([]);
  };

  const handleStepForward = () => {
    if (simState.isComplete) return;
    setIsPlaying(false);
    setHistory((h) => [...h.slice(-80), simState]);
    setSimState((prev) => stepToNextEvent(prev));
  };

  const handleStepBack = () => {
    if (history.length === 0) return;
    setIsPlaying(false);
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setSimState(prev);
  };

  const handleWirePacketClick = (uid: string) => {
    setHistory((h) => [...h.slice(-80), simState]);
    setSimState((prev) =>
      clickAction === 'drop'
        ? dropMessageByUid(prev, uid)
        : delayMessageByUid(prev, uid, 1500),
    );
  };

  const handleLiveRwndChange = (val: number) => {
    if (config.mode === 'byte') {
      const nextBytes = val;
      const approxPackets = Math.max(
        0,
        Math.floor(nextBytes / (config.segmentLengths[0] ?? 100)),
      );
      setSimState((prev) => updateLiveReceiverWindow(prev, approxPackets, nextBytes));
    } else {
      const nextPackets = val;
      const nextBytes = nextPackets * (config.segmentLengths[0] ?? 1000);
      setSimState((prev) => updateLiveReceiverWindow(prev, nextPackets, nextBytes));
    }
  };

  const senderWinCount = computeSenderWindowCount(simState);
  const receiverWinCount = computeReceiverWindowCount(simState);

  // Compute approximate link utilization: time spent actively delivering vs total RTT baseline
  const utilizationPct = useMemo(() => {
    if (simState.nowMs === 0 || simState.metrics.packetsSent === 0) return 0;
    const idealPipelineRatio = Math.min(
      100,
      Math.round(
        ((simState.metrics.packetsDelivered * config.sendStaggerMs) /
          Math.max(1, simState.nowMs - (simState.metrics.firstSendAtMs ?? 0))) *
          100,
      ),
    );
    return Math.max(5, Math.min(98, idealPipelineRatio));
  }, [simState.nowMs, simState.metrics, config.sendStaggerMs]);

  return (
    <div className="space-y-4">
      {/* Preset Scenario Cards */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              教學情境腳本（Presets — 對照簡報與教學音訊）
            </h2>
            <p className="text-xs text-slate-500">
              選擇課堂重點情境一鍵載入，或直接下方調整參數與點擊飛行中的封包進行互動實驗。
            </p>
          </div>
          {/* Packet vs Byte Mode Switcher */}
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleModeToggle('packet')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                config.mode === 'packet'
                  ? 'bg-white text-sky-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              概念模式 (Packet Mode)
            </button>
            <button
              type="button"
              onClick={() => handleModeToggle('byte')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                config.mode === 'byte'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              實務模式 (Byte Stream)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {SLIDING_WINDOW_PRESETS.map((preset) => {
            const active = preset.id === presetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-sky-500 bg-sky-50/70 ring-2 ring-sky-200'
                    : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-100/70'
                }`}
              >
                <span
                  className={`mb-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    active ? 'bg-sky-600 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {preset.badge}
                </span>
                <span className="text-xs font-bold leading-snug text-slate-900">
                  {preset.title}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Preset Pedagogical Summary */}
        <div className="mt-3 flex flex-col gap-1 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs text-slate-700 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-1.5 font-bold text-amber-900">
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>核心觀念（{currentPreset.sourceRef}）：</span>
            </div>
            <p className="mt-0.5 leading-relaxed">{currentPreset.summary}</p>
          </div>
          <div className="mt-1 shrink-0 rounded-lg bg-white/90 px-3 py-1.5 text-[11px] font-medium text-amber-950 ring-1 ring-amber-200 md:mt-0 md:max-w-xs">
            💡 {currentPreset.keyTakeaway}
          </div>
        </div>
      </section>

      {/* Playback & Interactive Controls Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            disabled={simState.isComplete}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {isPlaying ? '暫停' : simState.isComplete ? '已完成' : '播放模擬'}
          </button>

          <button
            type="button"
            onClick={handleStepBack}
            disabled={history.length === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            title="回到上一個事件"
          >
            <ChevronLeft className="h-4 w-4" />
            上一步
          </button>

          <button
            type="button"
            onClick={handleStepForward}
            disabled={simState.isComplete}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            title="執行到下一個協定事件"
          >
            下一步事件
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重置
          </button>

          <div className="ml-1 flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs">
            {[0.5, 1, 2].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={`rounded px-2 py-1 font-mono font-semibold ${
                  speed === s ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Wire Action & Flow Control */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 p-1">
            <span className="px-1.5 font-semibold text-slate-600">點擊封包：</span>
            <button
              type="button"
              onClick={() => setClickAction('drop')}
              className={`rounded px-2 py-1 font-semibold ${
                clickAction === 'drop'
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              丟包 (Drop ×)
            </button>
            <button
              type="button"
              onClick={() => setClickAction('delay')}
              className={`rounded px-2 py-1 font-semibold ${
                clickAction === 'delay'
                  ? 'bg-amber-500 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              延遲 (+1.5s)
            </button>
          </div>

          {/* Live Flow Control (rwnd) */}
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
            <Sliders className="h-3.5 w-3.5 text-emerald-700" />
            <span className="font-semibold text-slate-700">接收端 Window：</span>
            {config.mode === 'byte' ? (
              <>
                <input
                  type="range"
                  min={0}
                  max={1200}
                  step={100}
                  value={simState.liveRwndBytes}
                  onChange={(e) => handleLiveRwndChange(Number(e.target.value))}
                  className="w-24 accent-emerald-600"
                />
                <span className="w-14 font-mono font-bold text-emerald-800">
                  {simState.liveRwndBytes}B
                </span>
              </>
            ) : (
              <>
                <input
                  type="range"
                  min={0}
                  max={6}
                  step={1}
                  value={simState.liveRwndPackets}
                  onChange={(e) => handleLiveRwndChange(Number(e.target.value))}
                  className="w-24 accent-emerald-600"
                />
                <span className="w-10 font-mono font-bold text-emerald-800">
                  {simState.liveRwndPackets} 格
                </span>
              </>
            )}
          </label>
        </div>
      </section>

      {/* Main Split Stage: Left Simulation Lab + Right Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left/Main Simulation Stage */}
        <div className="space-y-3 xl:col-span-8">
          <WindowStrip
            role="sender"
            mode={config.mode}
            segments={simState.segments}
            senderStates={simState.senderStates}
            windowStartIdx={simState.sendBaseIdx}
            windowCount={senderWinCount}
            windowBytes={simState.effectiveRwndBytes}
            timers={simState.timers}
            nowMs={simState.nowMs}
            isn={config.isn}
          />

          <NetworkChannel
            messages={simState.messages}
            nowMs={simState.nowMs}
            clickAction={clickAction}
            onPacketClick={handleWirePacketClick}
          />

          <WindowStrip
            role="receiver"
            mode={config.mode}
            segments={simState.segments}
            receiverStates={simState.receiverStates}
            windowStartIdx={simState.recvBaseIdx}
            windowCount={receiverWinCount}
            windowBytes={simState.liveRwndBytes}
            nowMs={simState.nowMs}
            isn={config.isn}
          />

          {config.mode === 'byte' && (
            <ByteStreamView
              isn={config.isn}
              segments={simState.segments}
              senderStates={simState.senderStates}
              sendBaseIdx={simState.sendBaseIdx}
              effectiveRwndBytes={simState.effectiveRwndBytes}
            />
          )}

          {/* Performance Metrics Bar */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Clock className="h-3.5 w-3.5" /> 模擬時間
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-900">
                {(simState.nowMs / 1000).toFixed(2)}s
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-slate-500">進度（已交付）</div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-700">
                {simState.metrics.packetsDelivered} / {simState.segments.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-slate-500">總送出次數</div>
              <div className="mt-1 font-mono text-lg font-bold text-sky-700">
                {simState.metrics.packetsSent}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] text-slate-500">超時重傳次數</div>
              <div
                className={`mt-1 font-mono text-lg font-bold ${
                  simState.metrics.retransmissions > 0 ? 'text-rose-600' : 'text-slate-800'
                }`}
              >
                {simState.metrics.retransmissions}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-1 text-[11px] text-slate-500">
                <Zap className="h-3.5 w-3.5" /> 通道利用率估算
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-amber-600">
                {utilizationPct}%
              </div>
            </div>
          </div>
        </div>

        {/* Right Inspector: Event Log / HTML5 Canvas Sequence Diagram / Window Snapshots */}
        <aside className="flex flex-col rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm xl:col-span-4">
          <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('logs')}
              className={`rounded-md py-1.5 transition ${
                activeTab === 'logs'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              事件解說 ({simState.logs.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sequence')}
              className={`rounded-md py-1.5 transition ${
                activeTab === 'sequence'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              時序圖 (Canvas)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('snapshots')}
              className={`rounded-md py-1.5 transition ${
                activeTab === 'snapshots'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              視窗快照 ({simState.snapshots.length})
            </button>
          </div>

          {activeTab === 'logs' && (
            <div ref={logScrollRef} className="max-h-[440px] flex-1 space-y-2 overflow-y-auto pr-1">
              {simState.logs.map((log) => {
                const badgeStyle =
                  log.level === 'success'
                    ? 'bg-emerald-100 text-emerald-800'
                    : log.level === 'warning'
                      ? 'bg-amber-100 text-amber-800'
                      : log.level === 'error'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-sky-100 text-sky-800';
                return (
                  <div
                    key={log.id}
                    className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${badgeStyle}`}>
                        {log.actor}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        t = {(log.timeMs / 1000).toFixed(2)}s
                      </span>
                    </div>
                    <div className="mt-1 font-bold text-slate-800">{log.title}</div>
                    <p className="mt-0.5 leading-relaxed text-slate-600">{log.detail}</p>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'sequence' && (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-500">
                以 HTML5 Canvas 即時繪製課本圖 11-7 / 圖 11-13 風格的 Time-Sequence Diagram（藍線為資料封包、綠線為 ACK、紅叉為遺失）。
              </p>
              <SequenceDiagramCanvas traces={simState.traces} nowMs={simState.nowMs} />
            </div>
          )}

          {activeTab === 'snapshots' && (
            <div className="max-h-[440px] space-y-2 overflow-y-auto pr-1">
              <p className="text-[11px] text-slate-500">
                對照簡報圖 11-7 的左側視窗變化紀錄：追蹤每次滑動或暫存時的視窗狀態。
              </p>
              {simState.snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs"
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-bold text-slate-800">{snap.title}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {(snap.timeMs / 1000).toFixed(2)}s
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {snap.cellStates.map((cell, idx) => {
                      const inWin =
                        idx >= snap.windowStartIdx && idx < snap.windowStartIdx + snap.windowSize;
                      const color =
                        cell.state === 'done'
                          ? 'bg-emerald-500 text-white'
                          : cell.state === 'inflight'
                            ? 'bg-sky-500 text-white'
                            : cell.state === 'buffered'
                              ? 'bg-teal-500 text-white'
                              : cell.state === 'usable'
                                ? 'bg-lime-200 text-lime-900'
                                : 'bg-slate-200 text-slate-500';
                      return (
                        <span
                          key={cell.id}
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded px-1 font-mono text-[10px] font-bold ${color} ${
                            inWin ? 'ring-2 ring-amber-400' : ''
                          }`}
                        >
                          {cell.label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Extra toggle for Dup ACK & Parameter Reset */}
          <div className="mt-3 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1 font-semibold text-slate-700">
                <Activity className="h-3.5 w-3.5 text-sky-600" />
                進階選項
              </span>
              <label className="flex cursor-pointer items-center gap-1.5 text-slate-600">
                <input
                  type="checkbox"
                  checked={config.sendDupAckOnOoo}
                  onChange={(e) =>
                    applyNewConfig({ ...config, sendDupAckOnOoo: e.target.checked })
                  }
                  className="rounded accent-sky-600"
                />
                亂序時回傳 Dup ACK
              </label>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
