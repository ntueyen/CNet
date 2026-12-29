import type { PresetDefinition, PresetId } from './types';

export const SLIDING_WINDOW_PRESETS: PresetDefinition[] = [
  {
    id: 'normal-sliding',
    title: '基本滑動視窗 (Pipelined Sliding Window)',
    badge: '簡報 11-3-2',
    sourceRef: 'SlideWindow.pdf 圖 11-4～11-7 / SLIDE.AVI 8K 正常傳輸',
    summary:
      '傳送端視窗寬度為 3 個封包，不等第一個 ACK 就能連續送出 Packet 1、2、3；每收到一個 ACK 便將已完成封包標綠，並把視窗向右滑動 1 格。',
    keyTakeaway:
      '與「送一個等一個」相比，Sliding Window 讓通道內可同時有多個封包在途（Pipelining），大幅降低等待 ACK 的閒置時間。',
    config: {
      presetId: 'normal-sliding',
      mode: 'packet',
      isn: 1000,
      totalPackets: 8,
      segmentLengths: [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000],
      windowPackets: 3,
      windowBytes: 3000,
      oneWayMs: 1400,
      rtoMs: 4200,
      sendStaggerMs: 350,
      sendDupAckOnOoo: false,
    },
  },
  {
    id: 'stop-and-wait',
    title: '視窗過小對照：確認與重送 (Stop-and-Wait)',
    badge: '簡報 11-3-1 / AVI 1K',
    sourceRef: 'SlideWindow.pdf 圖 11-2 / SLIDE.AVI 1K Window 範例',
    summary:
      '將 Window Size 設為 1 個封包。傳送端每次只能送出 1 個封包，必須完整等待 1 次 RTT 收到 ACK 後才能送出下一個。',
    keyTakeaway:
      '對應 SLIDE.AVI 提到「14K 檔案用 1K Window 必須等 14 次 ACK」：視窗太小會讓鏈路大部分時間都處於等待確認的閒置狀態。',
    config: {
      presetId: 'stop-and-wait',
      mode: 'packet',
      isn: 1000,
      totalPackets: 6,
      segmentLengths: [1000, 1000, 1000, 1000, 1000, 1000],
      windowPackets: 1,
      windowBytes: 1000,
      oneWayMs: 1200,
      rtoMs: 3800,
      sendStaggerMs: 300,
      sendDupAckOnOoo: false,
    },
  },
  {
    id: 'out-of-order',
    title: '亂序到達與跳格滑動 (Packet 3 → 1 → 2)',
    badge: '簡報 11-3-3 重點',
    sourceRef: 'SlideWindow.pdf 圖 11-10～11-13',
    summary:
      '完整重現課本範例：Packet 3 比 Packet 1、2 更早到達 B。B 先暫存 Packet 3 但不移動視窗；收到 Packet 1 後右移 1 格並回 ACK 1；最後收到 Packet 2 時一口氣右移 2 格並交付上層！',
    keyTakeaway:
      'Receive Window 只會將「連續收到」的封包交付上層應用程式；非連續封包會先暫存，待最左側缺口補齊後才會跳格推進。',
    config: {
      presetId: 'out-of-order',
      mode: 'packet',
      isn: 1000,
      totalPackets: 7,
      segmentLengths: [1000, 1000, 1000, 1000, 1000, 1000, 1000],
      windowPackets: 3,
      windowBytes: 3000,
      oneWayMs: 1500,
      rtoMs: 6500,
      sendStaggerMs: 320,
      customOneWayBySegment: {
        1: 2000,
        2: 2600,
        3: 900,
      },
      sendDupAckOnOoo: false,
    },
  },
  {
    id: 'loss-congestion',
    title: '視窗過大與壅塞丟包 (Timeout + 指數退避)',
    badge: 'SLIDE.AVI 壅塞實驗',
    sourceRef: 'SLIDE.AVI 8K Window 遺失封包 3–8 / 簡報 11-3-1',
    summary:
      '視窗開到 6 格並連續送出 Packet 1～6，但途中路由器壅塞導致 Packet 3、4、5 遺失！雖然 1、2 成功滑動視窗並補送 7、8，但視窗很快被未確認的 3～5 卡滿，只能等待 Retransmit Timer 逾時並倍增重傳時間。',
    keyTakeaway:
      'Window Size 並非越大越好：當網路壅塞丟包時，過大的視窗會讓大量緩衝空間被卡死，並觸發重複等待與指數退避 (Exponential Backoff)。',
    config: {
      presetId: 'loss-congestion',
      mode: 'packet',
      isn: 1000,
      totalPackets: 9,
      segmentLengths: [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000],
      windowPackets: 6,
      windowBytes: 6000,
      oneWayMs: 1200,
      rtoMs: 3600,
      sendStaggerMs: 260,
      scriptedDropSegments: [3, 4, 5],
      sendDupAckOnOoo: true,
    },
  },
  {
    id: 'byte-stream',
    title: 'TCP Byte Stream 與視窗邊界 (Seq / Ack 換算)',
    badge: '簡報 11-3-5',
    sourceRef: 'SlideWindow.pdf 表 11-2 & 圖 11-14～11-16',
    summary:
      '切換到真實 TCP 視角：資料以 Byte 計算！ISN = 1000，Packet 1～3 長度分別為 100、200、300 Bytes，觀察 Seq (1001, 1101, 1301) 與 Ack (1101, 1301, 1601) 如何定義 Byte-level Window 邊界。',
    keyTakeaway:
      'TCP 真正滑動的單位是 Byte 而非封包個數：Window 左側由 ACK 回應序號定義，寬度則由接收端回報的 Window Size (Bytes) 決定。',
    config: {
      presetId: 'byte-stream',
      mode: 'byte',
      isn: 1000,
      totalPackets: 6,
      segmentLengths: [100, 200, 300, 150, 250, 200],
      windowPackets: 3,
      windowBytes: 600,
      oneWayMs: 1400,
      rtoMs: 4200,
      sendStaggerMs: 350,
      sendDupAckOnOoo: false,
    },
  },
];

export function getPresetById(id: PresetId): PresetDefinition {
  return SLIDING_WINDOW_PRESETS.find((p) => p.id === id) ?? SLIDING_WINDOW_PRESETS[0];
}
