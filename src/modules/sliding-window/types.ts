export type SimulationMode = 'packet' | 'byte';

export type PresetId =
  | 'stop-and-wait'
  | 'normal-sliding'
  | 'out-of-order'
  | 'loss-congestion'
  | 'byte-stream';

export type SegmentSenderStatus = 'unsent' | 'inflight' | 'acked';
export type SegmentReceiverStatus = 'waiting' | 'buffered' | 'delivered';

export interface SegmentMeta {
  /** 1-based packet index (1, 2, 3, ...) */
  id: number;
  /** First byte sequence number of payload */
  seq: number;
  /** Payload length in bytes */
  length: number;
}

export interface RetransmitTimer {
  segmentId: number;
  startedAtMs: number;
  expiresAtMs: number;
  durationMs: number;
  attempt: number;
}

export interface InFlightMessage {
  uid: string;
  kind: 'DATA' | 'ACK';
  from: 'A' | 'B';
  to: 'A' | 'B';
  /** 1-based segment id for DATA, or cumulative segment count ACKed for ACK */
  segmentId: number;
  /** For DATA: first byte Seq. For ACK: cumulative Ack number (next expected byte) */
  seq: number;
  ack: number;
  payloadBytes: number;
  advertisedRwndPackets: number;
  advertisedRwndBytes: number;
  departedAtMs: number;
  arriveAtMs: number;
  status: 'flying' | 'dropped' | 'arrived';
  /** If set (0..1), message drops automatically when reaching this progress */
  scriptedDropProgress?: number;
  droppedAtMs?: number;
  retransmitAttempt: number;
  /** Visual label shown on wire */
  label: string;
  /** Secondary technical detail (e.g. Seq=1001, Len=100B) */
  subLabel: string;
}

export interface WindowSnapshot {
  id: string;
  timeMs: number;
  actor: 'A' | 'B';
  title: string;
  windowStartIdx: number;
  windowSize: number;
  cellStates: Array<{
    id: number;
    label: string;
    state: 'done' | 'inflight' | 'buffered' | 'usable' | 'outside';
  }>;
}

export interface TimelineSegmentTrace {
  uid: string;
  kind: 'DATA' | 'ACK';
  from: 'A' | 'B';
  to: 'A' | 'B';
  label: string;
  departedAtMs: number;
  arriveAtMs: number;
  outcome: 'flying' | 'arrived' | 'dropped';
  droppedAtMs?: number;
}

export interface EventLogEntry {
  id: string;
  timeMs: number;
  actor: 'A' | 'B' | 'NET' | 'SYS';
  level: 'info' | 'success' | 'warning' | 'error';
  title: string;
  detail: string;
}

export interface SimulationConfig {
  presetId: PresetId;
  mode: SimulationMode;
  isn: number;
  /** Total number of segments */
  totalPackets: number;
  /** Payload length per segment when uniform, or explicit array */
  segmentLengths: number[];
  /** Window size in packets (for packet mode) */
  windowPackets: number;
  /** Window size in bytes (for byte mode) */
  windowBytes: number;
  /** One-way propagation delay in ms */
  oneWayMs: number;
  /** Base retransmission timeout in ms */
  rtoMs: number;
  /** Stagger interval between back-to-back sends in same window */
  sendStaggerMs: number;
  /** Optional custom arrival delays keyed by 1-based segmentId (for OOO demo) */
  customOneWayBySegment?: Record<number, number>;
  /** Segment IDs scripted to drop on their first transmission attempt */
  scriptedDropSegments?: number[];
  /** Whether receiver sends Duplicate ACK on out-of-order arrival */
  sendDupAckOnOoo: boolean;
}

export interface SimulationState {
  config: SimulationConfig;
  nowMs: number;
  isComplete: boolean;
  segments: SegmentMeta[];
  senderStates: SegmentSenderStatus[];
  receiverStates: SegmentReceiverStatus[];
  /** 0-based index of oldest unACKed segment at Host A */
  sendBaseIdx: number;
  /** 0-based index of next expected contiguous segment at Host B */
  recvBaseIdx: number;
  /** Effective receiver window known by A (packets / bytes) */
  effectiveRwndPackets: number;
  effectiveRwndBytes: number;
  /** Live receiver window capacity at B (can be changed dynamically for Flow Control) */
  liveRwndPackets: number;
  liveRwndBytes: number;
  /** Active timers at Host A keyed by 1-based segmentId */
  timers: Record<number, RetransmitTimer>;
  /** Last time A emitted a segment (for stagger pacing) */
  lastSendAtMs: number;
  /** Counter for unique message IDs */
  nextUid: number;
  /** Messages currently flying or recently finished */
  messages: InFlightMessage[];
  /** Sequence diagram traces */
  traces: TimelineSegmentTrace[];
  /** Mini window snapshots (圖 11-7 style) */
  snapshots: WindowSnapshot[];
  /** Human-readable teaching logs */
  logs: EventLogEntry[];
  /** Metrics */
  metrics: {
    packetsSent: number;
    retransmissions: number;
    acksSent: number;
    packetsDelivered: number;
    bytesDelivered: number;
    totalBytes: number;
    firstSendAtMs: number | null;
    completedAtMs: number | null;
  };
}

export interface PresetDefinition {
  id: PresetId;
  title: string;
  badge: string;
  sourceRef: string;
  summary: string;
  keyTakeaway: string;
  config: SimulationConfig;
}
