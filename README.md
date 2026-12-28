# 美股新手看盤

## iPhone 網頁版（不需要電腦）
1. GitHub 倉庫需為公開。到 Settings → Pages，把 Source 設為 **GitHub Actions**。
2. 到 Actions → 部署網頁版 → Run workflow。
3. 用 iPhone 的 Safari 開啟 `https://<帳號>.github.io/<倉庫名>/`。
4. 按「分享」→「加入主畫面」。
5. 打開主畫面的圖示，到「設定」貼上 Alpaca 金鑰。金鑰只存在手機，不要放進倉庫。

價位標示：現價和過去一年收盤價的平均 ± 1 個標準差比較。不是估值，不看獲利，也不是買賣建議。

## MacBook
上線後用 Safari 開同一個網址，再選「檔案」→「加入 Dock」(macOS Sonoma 以上)，或直接用 Chrome 開。金鑰和自選股每台裝置分開設定。

還沒上線時，也可以在 MacBook 本機試用（需先安裝 Node.js）：在這個資料夾執行 `npm install`，再執行 `npm run preview`，開啟終端機顯示的網址。官方消息只在啟動時抓一次。

持股頁：記錄買進與加買，自動算平均股價。可填手續費與稅、買入匯率、預估賣出費率與目前匯率（匯率不會自動更新）。不含股利和所得稅。資料只存在裝置上。可批次匯入，每行「代號 股數 平均股價」。

網頁版限制：沒有股價推播；大事提醒用行事曆；官方消息由排程抓取，約 30 分鐘更新一次（GitHub 排程可能延後，公開倉庫 60 天沒有活動會停用排程）；行情服務是否接受網頁直接連線尚未實測。

---
## 原生 App（需要電腦）

iPhone 和 Android 共用的 App：盤前／盤中／盤後行情、官方消息、美國大事行事曆、手機通知。

## 安裝到手機（需要一台電腦）
1. 電腦安裝 Node.js LTS 版：https://nodejs.org
2. 手機安裝「Expo Go」(App Store / Google Play)。
3. 解壓縮後，在這個資料夾開啟終端機，執行：
   ```
   npm install
   npx expo start
   ```
4. 手機與電腦連同一個 Wi-Fi，掃描畫面上的 QR code。

用 Expo Go 時，電腦要開著。若要做成不靠電腦的獨立 App，需要另外打包（EAS Build；iPhone 需付費的 Apple 開發者帳號）。

## 取得行情金鑰
到 https://alpaca.markets 註冊，產生 API Key 與 Secret，貼到 App 的「設定」頁。

## 限制
- 「全市場」行情延遲約 15 分鐘；「IEX 即時」只有單一交易所，盤前盤後資料較少。
- 大盤以 SPY、QQQ、DIA 這三檔 ETF 代表，沒有 VIX。
- Android 用 Expo Go 時通知功能停用，需打包成獨立 App 才有。
- 股價通知只在 App 開著時檢查。大事提醒由手機排程，關閉 App 仍會通知。
- 消息是英文原文，「機器翻譯」會開啟 Google 翻譯，沒有 AI 摘要。
- 公司新聞來自媒體（Alpaca News），不是本人的原始發言；沒有財政部的來源。
- 行事曆只到 2027 年。CPI 除 3 月外來自第三方整理。提早收盤日寫在 `src/quote.js`。
- 僅供學習與看盤，不是投資建議。

## 測試
`npm test`
