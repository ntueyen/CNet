import React, { useState } from 'react';
import { Globe, Handshake, Layers, Network } from 'lucide-react';
import { SlidingWindowLab } from './modules/sliding-window/SlidingWindowLab';

type TopicId = 'sliding-window' | 'dns-query' | 'tcp-handshake';

interface TopicMeta {
  id: TopicId;
  num: string;
  title: string;
  subtitle: string;
  status: 'ready' | 'planned';
  icon: React.ReactNode;
}

const TOPICS: TopicMeta[] = [
  {
    id: 'sliding-window',
    num: '01',
    title: 'Sliding Window 滑動視窗',
    subtitle: '確認重送、Send/Receive Window、亂序暫存、流量控制與 Byte Stream',
    status: 'ready',
    icon: <Layers className="h-4 w-4" />,
  },
  {
    id: 'dns-query',
    num: '02',
    title: 'DNS 查詢機制',
    subtitle: '遞迴查詢 vs 迭代查詢、Root / TLD / Authoritative 與 TTL 快取',
    status: 'planned',
    icon: <Globe className="h-4 w-4" />,
  },
  {
    id: 'tcp-handshake',
    num: '03',
    title: 'TCP 三向握手協定',
    subtitle: 'SYN / SYN-ACK / ACK、ISN 初始序號交換與 Window Size 協商',
    status: 'planned',
    icon: <Handshake className="h-4 w-4" />,
  },
];

export function App() {
  const [activeTopic, setActiveTopic] = useState<TopicId>('sliding-window');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Course Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
              <Network className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                網路概論互動模擬教材
              </h1>
              <p className="text-xs text-slate-500">
                Computer Networks Interactive Simulation Lab — HTML5 視覺化教學平台
              </p>
            </div>
          </div>

          {/* Topic Navigation Pills */}
          <nav className="flex flex-wrap gap-1.5" aria-label="課程單元切換">
            {TOPICS.map((t) => {
              const isActive = activeTopic === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTopic(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                    isActive
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {t.icon}
                  <span>
                    {t.num}. {t.title}
                  </span>
                  {t.status === 'planned' && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                        isActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      規劃中
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-5">
        {activeTopic === 'sliding-window' && <SlidingWindowLab />}

        {activeTopic === 'dns-query' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <Globe className="mx-auto h-10 w-10 text-sky-600" />
            <h2 className="mt-3 text-lg font-bold text-slate-900">
              單元 02：DNS 查詢機制（第一波下一單元）
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
              預計製作：Browser / OS Cache → Local DNS Resolver（遞迴查詢 Recursive Query）→ Root Server → TLD Server → Authoritative Name Server（迭代查詢 Iterative Query）與 TTL 快取生命週期動畫。
            </p>
            <button
              type="button"
              onClick={() => setActiveTopic('sliding-window')}
              className="mt-5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700"
            >
              先回到 Sliding Window 模擬器
            </button>
          </div>
        )}

        {activeTopic === 'tcp-handshake' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <Handshake className="mx-auto h-10 w-10 text-emerald-600" />
            <h2 className="mt-3 text-lg font-bold text-slate-900">
              單元 03：TCP 三向握手協定（第一波第三單元）
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
              預計對齊簡報第 11-4-2 與 11-4-3 節：Active / Passive 角色、SYN / SYN-ACK / ACK 封包欄位、雙方 ISN (初始序號) + 1 驗證、Window Size 協商，以及四向揮手結束連線與狀態機變化。
            </p>
            <button
              type="button"
              onClick={() => setActiveTopic('sliding-window')}
              className="mt-5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700"
            >
              先回到 Sliding Window 模擬器
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
