import type {
  EventLogEntry,
  InFlightMessage,
  SegmentMeta,
  SimulationConfig,
  SimulationState,
  WindowSnapshot,
} from './types';

function cloneConfig(config: SimulationConfig): SimulationConfig {
  return {
    ...config,
    segmentLengths: [...config.segmentLengths],
    customOneWayBySegment: config.customOneWayBySegment
      ? { ...config.customOneWayBySegment }
      : undefined,
    scriptedDropSegments: config.scriptedDropSegments
      ? [...config.scriptedDropSegments]
      : undefined,
  };
}

export function buildSegments(config: SimulationConfig): SegmentMeta[] {
  const segments: SegmentMeta[] = [];
  let cursorSeq = config.isn + 1;
  for (let i = 0; i < config.totalPackets; i++) {
    const length = config.segmentLengths[i] ?? config.segmentLengths[0] ?? 1000;
    segments.push({
      id: i + 1,
      seq: cursorSeq,
      length,
    });
    cursorSeq += length;
  }
  return segments;
}

function makeSnapshot(
  state: SimulationState,
  actor: 'A' | 'B',
  title: string,
): WindowSnapshot {
  const isSender = actor === 'A';
  const startIdx = isSender ? state.sendBaseIdx : state.recvBaseIdx;
  const count = isSender
    ? computeSenderWindowCount(state)
    : computeReceiverWindowCount(state);
  const windowEnd = startIdx + count;

  const cellStates = state.segments.map((seg, idx) => {
    let cellState: 'done' | 'inflight' | 'buffered' | 'usable' | 'outside' = 'outside';
    if (isSender) {
      const s = state.senderStates[idx];
      if (s === 'acked') cellState = 'done';
      else if (s === 'inflight') cellState = 'inflight';
      else if (idx >= startIdx && idx < windowEnd) cellState = 'usable';
    } else {
      const r = state.receiverStates[idx];
      if (r === 'delivered') cellState = 'done';
      else if (r === 'buffered') cellState = 'buffered';
      else if (idx >= startIdx && idx < windowEnd) cellState = 'usable';
    }

    return {
      id: seg.id,
      label: state.config.mode === 'byte' ? `${seg.seq}` : `${seg.id}`,
      state: cellState,
    };
  });

  return {
    id: `snap-${state.snapshots.length + 1}`,
    timeMs: state.nowMs,
    actor,
    title,
    windowStartIdx: startIdx,
    windowSize: count,
    cellStates,
  };
}

/** How many segments currently fit inside Host A's Send Window starting at sendBaseIdx */
export function computeSenderWindowCount(state: SimulationState): number {
  if (state.config.mode === 'packet') {
    return Math.max(0, state.effectiveRwndPackets);
  }
  const baseByte = state.segments[state.sendBaseIdx]?.seq ?? 0;
  const limitByte = baseByte + Math.max(0, state.effectiveRwndBytes);
  let count = 0;
  for (let i = state.sendBaseIdx; i < state.segments.length; i++) {
    const seg = state.segments[i];
    if (seg.seq + seg.length <= limitByte) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

/** How many segments currently fit inside Host B's Receive Window starting at recvBaseIdx */
export function computeReceiverWindowCount(state: SimulationState): number {
  if (state.config.mode === 'packet') {
    return Math.max(0, state.liveRwndPackets);
  }
  const baseByte = state.segments[state.recvBaseIdx]?.seq ?? 0;
  const limitByte = baseByte + Math.max(0, state.liveRwndBytes);
  let count = 0;
  for (let i = state.recvBaseIdx; i < state.segments.length; i++) {
    const seg = state.segments[i];
    if (seg.seq + seg.length <= limitByte) {
      count++;
    } else {
      break;
    }
  }
  return count;
}

function addLog(
  state: SimulationState,
  entry: Omit<EventLogEntry, 'id' | 'timeMs'>,
): void {
  state.logs.push({
    ...entry,
    id: `log-${state.logs.length + 1}`,
    timeMs: state.nowMs,
  });
}

export function createInitialState(rawConfig: SimulationConfig): SimulationState {
  const config = cloneConfig(rawConfig);
  const segments = buildSegments(config);
  const totalBytes = segments.reduce((acc, s) => acc + s.length, 0);

  const state: SimulationState = {
    config,
    nowMs: 0,
    isComplete: false,
    segments,
    senderStates: segments.map(() => 'unsent'),
    receiverStates: segments.map(() => 'waiting'),
    sendBaseIdx: 0,
    recvBaseIdx: 0,
    effectiveRwndPackets: config.windowPackets,
    effectiveRwndBytes: config.windowBytes,
    liveRwndPackets: config.windowPackets,
    liveRwndBytes: config.windowBytes,
    timers: {},
    lastSendAtMs: -config.sendStaggerMs,
    nextUid: 1,
    messages: [],
    traces: [],
    snapshots: [],
    logs: [],
    metrics: {
      packetsSent: 0,
      retransmissions: 0,
      acksSent: 0,
      packetsDelivered: 0,
      bytesDelivered: 0,
      totalBytes,
      firstSendAtMs: null,
      completedAtMs: null,
    },
  };

  addLog(state, {
    actor: 'SYS',
    level: 'info',
    title: '模擬就緒（已完成三向握手預備）',
    detail:
      config.mode === 'byte'
        ? `ISN = ${config.isn}，共 ${segments.length} 個封包（${totalBytes} Bytes），接收端通告 Window Size = ${config.windowBytes} Bytes。`
        : `共 ${segments.length} 個封包，傳送／接收視窗大小 = ${config.windowPackets} 個封包，單向延遲 ${config.oneWayMs} ms，RTO = ${config.rtoMs} ms。`,
  });

  state.snapshots.push(makeSnapshot(state, 'A', '初始 Send Window'));
  return state;
}

export function cloneState(state: SimulationState): SimulationState {
  return {
    ...state,
    config: cloneConfig(state.config),
    segments: state.segments.map((s) => ({ ...s })),
    senderStates: [...state.senderStates],
    receiverStates: [...state.receiverStates],
    timers: Object.fromEntries(
      Object.entries(state.timers).map(([k, v]) => [Number(k), { ...v }]),
    ),
    messages: state.messages.map((m) => ({ ...m })),
    traces: state.traces.map((t) => ({ ...t })),
    snapshots: state.snapshots.map((sn) => ({
      ...sn,
      cellStates: sn.cellStates.map((c) => ({ ...c })),
    })),
    logs: state.logs.map((l) => ({ ...l })),
    metrics: { ...state.metrics },
  };
}

function formatSegLabel(state: SimulationState, seg: SegmentMeta): { label: string; subLabel: string } {
  if (state.config.mode === 'byte') {
    return {
      label: `P${seg.id} (Seq ${seg.seq})`,
      subLabel: `Len ${seg.length}B`,
    };
  }
  return {
    label: `Packet ${seg.id}`,
    subLabel: `Seq ${seg.seq}`,
  };
}

function emitDataPacket(
  state: SimulationState,
  segIdx: number,
  attempt: number,
): void {
  const seg = state.segments[segIdx];
  const oneWay = state.config.customOneWayBySegment?.[seg.id] ?? state.config.oneWayMs;
  const uid = `msg-${state.nextUid++}`;
  const isScriptedDrop =
    attempt === 0 && (state.config.scriptedDropSegments?.includes(seg.id) ?? false);
  const { label, subLabel } = formatSegLabel(state, seg);

  const msg: InFlightMessage = {
    uid,
    kind: 'DATA',
    from: 'A',
    to: 'B',
    segmentId: seg.id,
    seq: seg.seq,
    ack: seg.seq + seg.length,
    payloadBytes: seg.length,
    advertisedRwndPackets: state.effectiveRwndPackets,
    advertisedRwndBytes: state.effectiveRwndBytes,
    departedAtMs: state.nowMs,
    arriveAtMs: state.nowMs + oneWay,
    status: 'flying',
    scriptedDropProgress: isScriptedDrop ? 0.52 : undefined,
    retransmitAttempt: attempt,
    label: attempt > 0 ? `${label} (重傳#${attempt})` : label,
    subLabel,
  };

  state.messages.push(msg);
  state.traces.push({
    uid,
    kind: 'DATA',
    from: 'A',
    to: 'B',
    label: attempt > 0 ? `P${seg.id} ↻` : `Packet ${seg.id}`,
    departedAtMs: state.nowMs,
    arriveAtMs: msg.arriveAtMs,
    outcome: 'flying',
  });

  state.senderStates[segIdx] = 'inflight';
  state.lastSendAtMs = state.nowMs;
  if (state.metrics.firstSendAtMs === null) {
    state.metrics.firstSendAtMs = state.nowMs;
  }
  state.metrics.packetsSent++;
  if (attempt > 0) {
    state.metrics.retransmissions++;
  }

  // Exponential backoff on retransmission (RTO * 2^attempt, capped at 4x for classroom visibility)
  const backoffFactor = Math.min(4, Math.pow(2, attempt));
  const durationMs = state.config.rtoMs * backoffFactor;
  state.timers[seg.id] = {
    segmentId: seg.id,
    startedAtMs: state.nowMs,
    expiresAtMs: state.nowMs + durationMs,
    durationMs,
    attempt,
  };

  addLog(state, {
    actor: 'A',
    level: attempt > 0 ? 'warning' : 'info',
    title: attempt > 0 ? `超時重傳 Packet ${seg.id}` : `傳送 Packet ${seg.id}`,
    detail:
      attempt > 0
        ? `RTO 逾時，重送 Packet ${seg.id}（Seq=${seg.seq}），並執行指數退避將計時器延長至 ${durationMs} ms。`
        : state.config.mode === 'byte'
          ? `送出 Packet ${seg.id}：Seq = ${seg.seq}，Payload = ${seg.length} Bytes（涵蓋 Byte ${seg.seq}～${seg.seq + seg.length - 1}）。`
          : `送出 Packet ${seg.id}（位於 Send Window 第 ${segIdx - state.sendBaseIdx + 1} 格），啟動重傳計時器 (${durationMs} ms)。`,
  });
}

function emitAckPacket(
  state: SimulationState,
  cumulativeAckCount: number,
  reason: string,
  isDupAck = false,
): void {
  const uid = `msg-${state.nextUid++}`;
  const oneWay = state.config.oneWayMs;
  const nextExpectedSeg = state.segments[cumulativeAckCount];
  const lastDeliveredSeg = state.segments[cumulativeAckCount - 1];
  const nextExpectedByte = nextExpectedSeg
    ? nextExpectedSeg.seq
    : lastDeliveredSeg
      ? lastDeliveredSeg.seq + lastDeliveredSeg.length
      : state.config.isn + 1;

  const label =
    state.config.mode === 'byte'
      ? `ACK ${nextExpectedByte}`
      : isDupAck
        ? `Dup ACK ${cumulativeAckCount}`
        : `ACK ${cumulativeAckCount}`;

  const subLabel =
    state.config.mode === 'byte'
      ? `Win=${state.liveRwndBytes}B`
      : `Win=${state.liveRwndPackets}`;

  const msg: InFlightMessage = {
    uid,
    kind: 'ACK',
    from: 'B',
    to: 'A',
    segmentId: cumulativeAckCount,
    seq: nextExpectedByte,
    ack: nextExpectedByte,
    payloadBytes: 0,
    advertisedRwndPackets: state.liveRwndPackets,
    advertisedRwndBytes: state.liveRwndBytes,
    departedAtMs: state.nowMs,
    arriveAtMs: state.nowMs + oneWay,
    status: 'flying',
    retransmitAttempt: 0,
    label,
    subLabel,
  };

  state.messages.push(msg);
  state.traces.push({
    uid,
    kind: 'ACK',
    from: 'B',
    to: 'A',
    label,
    departedAtMs: state.nowMs,
    arriveAtMs: msg.arriveAtMs,
    outcome: 'flying',
  });
  state.metrics.acksSent++;

  addLog(state, {
    actor: 'B',
    level: isDupAck ? 'warning' : 'success',
    title: `回傳 ${label}`,
    detail: reason,
  });
}

function handleDataArrival(state: SimulationState, msg: InFlightMessage): void {
  const segIdx = msg.segmentId - 1;
  const recvLimit = state.recvBaseIdx + computeReceiverWindowCount(state);

  // Already delivered duplicate
  if (segIdx < state.recvBaseIdx) {
    emitAckPacket(
      state,
      state.recvBaseIdx,
      `收到重複的 Packet ${msg.segmentId}（早已交付上層），重送目前累積確認 ACK ${state.recvBaseIdx}。`,
      true,
    );
    return;
  }

  // Outside receive window (buffer full / zero window)
  if (segIdx >= recvLimit) {
    addLog(state, {
      actor: 'B',
      level: 'error',
      title: `Receive Window 已滿，丟棄 Packet ${msg.segmentId}`,
      detail: `Packet ${msg.segmentId} 超出目前接收視窗範圍（rwnd=${state.config.mode === 'byte' ? `${state.liveRwndBytes}B` : state.liveRwndPackets}），無法暫存。`,
    });
    emitAckPacket(
      state,
      state.recvBaseIdx,
      `告知傳送端目前接收視窗上限與已連續收到的進度。`,
      true,
    );
    return;
  }

  // Mark as buffered (received)
  const wasBuffered = state.receiverStates[segIdx] === 'buffered';
  state.receiverStates[segIdx] = 'buffered';

  if (segIdx === state.recvBaseIdx) {
    const startId = state.recvBaseIdx + 1;
    let slid = 0;
    let deliveredBytes = 0;
    while (
      state.recvBaseIdx < state.segments.length &&
      state.receiverStates[state.recvBaseIdx] === 'buffered'
    ) {
      state.receiverStates[state.recvBaseIdx] = 'delivered';
      deliveredBytes += state.segments[state.recvBaseIdx].length;
      state.recvBaseIdx++;
      slid++;
    }
    state.metrics.packetsDelivered += slid;
    state.metrics.bytesDelivered += deliveredBytes;

    const endId = state.recvBaseIdx;
    const rangeText =
      slid === 1 ? `Packet ${startId}` : `Packet ${startId}～${endId}`;

    state.snapshots.push(
      makeSnapshot(state, 'B', `B 交付 ${rangeText}（右移 ${slid} 格）`),
    );

    const nextExpectedByte =
      state.segments[state.recvBaseIdx]?.seq ??
      state.segments[state.recvBaseIdx - 1].seq +
        state.segments[state.recvBaseIdx - 1].length;

    const detail =
      slid > 1
        ? `收到左緣 Packet ${msg.segmentId}，加上先前已暫存的亂序封包，一口氣將連續的 ${rangeText} 交付上層應用程式，Receive Window 往右滑動 ${slid} 格！（對應期望下個 Byte = ${nextExpectedByte}）`
        : state.config.mode === 'byte'
          ? `收到連續的 Packet ${msg.segmentId}（Seq=${msg.seq}, Len=${msg.payloadBytes}B），交付上層後，期望下一個 Byte 為 ${nextExpectedByte}。`
          : `收到 Receive Window 最左緣的 Packet ${msg.segmentId}，標示完成並交付上層，Receive Window 往右滑動 1 格。`;

    emitAckPacket(state, state.recvBaseIdx, detail, false);
  } else {
    state.snapshots.push(
      makeSnapshot(state, 'B', `B 暫存亂序 Packet ${msg.segmentId}（未滑動）`),
    );
    addLog(state, {
      actor: 'B',
      level: 'warning',
      title: `非連續收到 Packet ${msg.segmentId}（暫存緩衝區）`,
      detail: wasBuffered
        ? `Packet ${msg.segmentId} 已在緩衝區中，仍在等待左緣缺口 Packet ${state.recvBaseIdx + 1}。`
        : `目前 Receive Window 最左邊期待 Packet ${state.recvBaseIdx + 1}，因此先將 Packet ${msg.segmentId} 標記為「非連續收到（暫存）」，視窗暫時不滑動。`,
    });
    if (state.config.sendDupAckOnOoo) {
      emitAckPacket(
        state,
        state.recvBaseIdx,
        `因發生亂序缺口，回覆重複確認（等待 Packet ${state.recvBaseIdx + 1}）。`,
        true,
      );
    }
  }
}

function handleAckArrival(state: SimulationState, msg: InFlightMessage): void {
  const prevBase = state.sendBaseIdx;
  state.effectiveRwndPackets = msg.advertisedRwndPackets;
  state.effectiveRwndBytes = msg.advertisedRwndBytes;

  if (msg.segmentId > state.sendBaseIdx) {
    for (let i = state.sendBaseIdx; i < msg.segmentId; i++) {
      state.senderStates[i] = 'acked';
      delete state.timers[state.segments[i].id];
    }
    state.sendBaseIdx = msg.segmentId;
    const slid = state.sendBaseIdx - prevBase;

    state.snapshots.push(
      makeSnapshot(state, 'A', `A 收到 ${msg.label}（右移 ${slid} 格）`),
    );

    addLog(state, {
      actor: 'A',
      level: 'success',
      title: `收到 ${msg.label}，Send Window 右移 ${slid} 格`,
      detail:
        state.config.mode === 'byte'
          ? `Byte ${msg.ack - 1} 以前資料皆已確認完成！Send Window 左側滑動至 Seq = ${msg.ack}，可用寬度 ${state.effectiveRwndBytes} Bytes。`
          : `確認 Packet ${prevBase + 1}${slid > 1 ? `～${state.sendBaseIdx}` : ''} 完成，Send Window 向右滑動 ${slid} 格，釋出新空間可繼續傳送。`,
    });

    if (state.sendBaseIdx >= state.segments.length && !state.isComplete) {
      state.isComplete = true;
      state.metrics.completedAtMs = state.nowMs;
      addLog(state, {
        actor: 'SYS',
        level: 'success',
        title: '所有資料傳送並確認完成！',
        detail: `總計送出 ${state.metrics.packetsSent} 次封包（含重傳 ${state.metrics.retransmissions} 次），總模擬耗時 ${state.nowMs} ms。`,
      });
    }
  } else {
    addLog(state, {
      actor: 'A',
      level: 'info',
      title: `收到重複確認 ${msg.label}`,
      detail: `視窗左緣仍停留在 Packet ${state.sendBaseIdx + 1}（尚未填補缺口），Send Window 不滑動。`,
    });
  }
}

function trySendFromWindow(state: SimulationState): void {
  if (state.isComplete) return;
  if (state.nowMs - state.lastSendAtMs < state.config.sendStaggerMs) return;

  const windowCount = computeSenderWindowCount(state);
  const windowEnd = Math.min(state.segments.length, state.sendBaseIdx + windowCount);

  for (let i = state.sendBaseIdx; i < windowEnd; i++) {
    if (state.senderStates[i] === 'unsent') {
      emitDataPacket(state, i, 0);
      return;
    }
  }
}

function checkTimeouts(state: SimulationState): void {
  if (state.isComplete) return;
  const expiredTimers = Object.values(state.timers)
    .filter((t) => state.nowMs >= t.expiresAtMs)
    .sort((a, b) => a.segmentId - b.segmentId);

  if (expiredTimers.length > 0) {
    const t = expiredTimers[0];
    const idx = t.segmentId - 1;
    if (state.senderStates[idx] === 'inflight') {
      emitDataPacket(state, idx, t.attempt + 1);
    } else {
      delete state.timers[t.segmentId];
    }
  }
}

/** Advance simulation by dtMs milliseconds */
export function advanceSimulation(
  prevState: SimulationState,
  dtMs: number,
): SimulationState {
  if (prevState.isComplete) return prevState;
  const state = cloneState(prevState);
  const targetMs = state.nowMs + dtMs;

  // Step internally in 50ms increments so pacing, arrivals, drops, and timeouts resolve cleanly in order
  const slice = 50;
  while (state.nowMs < targetMs && !state.isComplete) {
    state.nowMs = Math.min(targetMs, state.nowMs + slice);

    // 1. Check scripted drops
    for (const msg of state.messages) {
      if (msg.status === 'flying' && msg.scriptedDropProgress !== undefined) {
        const progress =
          (state.nowMs - msg.departedAtMs) / Math.max(1, msg.arriveAtMs - msg.departedAtMs);
        if (progress >= msg.scriptedDropProgress) {
          msg.status = 'dropped';
          msg.droppedAtMs = state.nowMs;
          const trace = state.traces.find((t) => t.uid === msg.uid);
          if (trace) {
            trace.outcome = 'dropped';
            trace.droppedAtMs = state.nowMs;
          }
          addLog(state, {
            actor: 'NET',
            level: 'error',
            title: `${msg.label} 在網路中遺失 (Dropped)`,
            detail: `封包於傳輸途中被壅塞的路由器丟棄，接收端將不會收到此封包，等待傳送端超時重傳。`,
          });
        }
      }
    }

    // 2. Process arrivals at current nowMs
    const arrived = state.messages
      .filter((m) => m.status === 'flying' && state.nowMs >= m.arriveAtMs)
      .sort((a, b) => a.arriveAtMs - b.arriveAtMs);

    for (const msg of arrived) {
      msg.status = 'arrived';
      const trace = state.traces.find((t) => t.uid === msg.uid);
      if (trace) trace.outcome = 'arrived';

      if (msg.kind === 'DATA') {
        handleDataArrival(state, msg);
      } else {
        handleAckArrival(state, msg);
      }
    }

    // 3. Check retransmission timers
    checkTimeouts(state);

    // 4. Send next available segment in Send Window
    trySendFromWindow(state);
  }

  return state;
}

/** Advance to the next discrete protocol event (send, drop, arrive, or timeout) */
export function stepToNextEvent(prevState: SimulationState): SimulationState {
  if (prevState.isComplete) return prevState;
  const baselineLogCount = prevState.logs.length;
  let state = prevState;
  // Cap at 15 seconds of simulated time to avoid infinite loops if window is 0
  for (let i = 0; i < 300 && !state.isComplete; i++) {
    state = advanceSimulation(state, 50);
    if (state.logs.length > baselineLogCount) {
      return state;
    }
  }
  return state;
}

/** Manually drop an in-flight message on user click */
export function dropMessageByUid(
  prevState: SimulationState,
  uid: string,
): SimulationState {
  const state = cloneState(prevState);
  const msg = state.messages.find((m) => m.uid === uid && m.status === 'flying');
  if (!msg) return prevState;

  msg.status = 'dropped';
  msg.droppedAtMs = state.nowMs;
  const trace = state.traces.find((t) => t.uid === msg.uid);
  if (trace) {
    trace.outcome = 'dropped';
    trace.droppedAtMs = state.nowMs;
  }

  addLog(state, {
    actor: 'NET',
    level: 'error',
    title: `手動丟包：${msg.label}`,
    detail:
      msg.kind === 'DATA'
        ? `你手動丟棄了在途的 ${msg.label}，觀察接收端緩衝區與傳送端 RTO 重傳機制。`
        : `你手動丟棄了回程的 ${msg.label}！傳送端未收到確認將會超時重傳，接收端則會辨識出重複封包。`,
  });

  return state;
}

/** Manually delay an in-flight message on user click */
export function delayMessageByUid(
  prevState: SimulationState,
  uid: string,
  extraMs = 1500,
): SimulationState {
  const state = cloneState(prevState);
  const msg = state.messages.find((m) => m.uid === uid && m.status === 'flying');
  if (!msg) return prevState;

  msg.arriveAtMs += extraMs;
  const trace = state.traces.find((t) => t.uid === msg.uid);
  if (trace) {
    trace.arriveAtMs = msg.arriveAtMs;
  }

  addLog(state, {
    actor: 'NET',
    level: 'warning',
    title: `手動延遲：${msg.label} (+${extraMs} ms)`,
    detail: `模擬網路路徑擁塞或改道，讓 ${msg.label} 晚到，可用來觀察亂序到達或超時重傳。`,
  });

  return state;
}

/** Dynamically update receiver's advertised window (Flow Control 11-3-4) */
export function updateLiveReceiverWindow(
  prevState: SimulationState,
  newWindowPackets: number,
  newWindowBytes: number,
): SimulationState {
  const state = cloneState(prevState);
  state.liveRwndPackets = Math.max(0, newWindowPackets);
  state.liveRwndBytes = Math.max(0, newWindowBytes);
  // If A is currently blocked at 0 or user immediately tests Flow Control, reflect on next ACK,
  // or if there are no in-flight packets & window opens from 0, send window update notice.
  const hasFlying = state.messages.some((m) => m.status === 'flying');
  if (!hasFlying && state.effectiveRwndPackets === 0 && newWindowPackets > 0) {
    state.effectiveRwndPackets = newWindowPackets;
    state.effectiveRwndBytes = newWindowBytes;
  }

  addLog(state, {
    actor: 'B',
    level: 'info',
    title:
      state.config.mode === 'byte'
        ? `目的端調整 Receive Window 為 ${state.liveRwndBytes} Bytes`
        : `目的端調整 Receive Window 為 ${state.liveRwndPackets} 格`,
    detail: `流量控制 (Flow Control)：目的端根據自身緩衝區負載決定 Window Size，並將透過下個 ACK 通告傳送端。`,
  });

  return state;
}
