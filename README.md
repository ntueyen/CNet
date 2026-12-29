# CNet — 計算機網路概論互動模擬教材網站

以 **Vite + React + TypeScript + Tailwind CSS + HTML5 Canvas/SVG** 打造的《網路概論》靜態互動模擬教材網站，將課堂上學生較難理解的協定與傳輸機制視覺化、可操作化。

## 第一波課程單元

1. **TCP Sliding Window（滑動視窗與流量控制）** — ✅ *已完成第一版互動實驗室*
   - 支援 **概念模式（Packet Mode）** 與 **實務模式（Byte Stream Mode）** 雙模式切換
   - 5 個課堂對照情境 Presets（對齊 `SlideWindow.pdf` 第 11 章與 `SLIDE.AVI` 範例）：
     - 基本滑動視窗（Pipelined Sliding Window，視窗寬度 3）
     - 視窗過小對照（Stop-and-Wait / 1K Window）
     - 亂序到達與跳格滑動（`Packet 3 → 1 → 2` 緩衝與一次右移 2 格）
     - 視窗過大與壅塞丟包（Timeout + 指數退避）
     - TCP Byte Stream 與視窗邊界（`Seq` / `Ack` 換算與 Byte 刻度）
   - 支援單步事件前進／退回、即時調整接收端 Window Size（Flow Control）、點擊在途封包手動丟包或延遲、HTML5 Canvas 即時時序圖（Time-Sequence Diagram）與視窗快照追蹤。
2. **DNS 查詢機制（遞迴查詢與迭代查詢）** — *規劃中*
3. **TCP 三向握手協定（SYN / SYN-ACK / ACK 與四向揮手）** — *規劃中*

## 本機開發與測試

```bash
npm install
npm run dev      # 啟動本機開發伺服器
npm test         # 執行模擬引擎單元測試 (Node test runner)
npm run build    # TypeScript 檢查與產生純靜態檔至 dist/
```

## 部署設定（方案 A：GitHub + Cloudflare Pages）

1. **連接 GitHub**：
   在 GitHub 建立新的 Repository 後，在本機執行：
   ```bash
   git remote add origin https://github.com/<你的帳號>/<repo-名稱>.git
   git push -u origin main
   ```
2. **連接 Cloudflare Pages 自動建置部署**：
   - 前往 Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**
   - 選擇上述 GitHub Repository 與 `main` 分支
   - **Framework preset**：`Vite`
   - **Build command**：`npm run build`
   - **Build output directory**：`dist`
   - 之後每次 `git push origin main`，Cloudflare Pages 都會自動建置並更新靜態網站。
