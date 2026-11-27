# 共學小隊｜免費班級版（GitHub Pages + Cloudflare Workers + Gemini API）

此版本設計給整個班級使用，包含：
- 四大共學功能：任務拆解、友善蒟蒻翻譯、思緒整理、能量與專注支持
- Gemini AI 多輪對話
- 每位同學的對話紀錄存在自己的瀏覽器 `localStorage`
- 多個對話切換、新增對話、匯出 TXT
- Cloudflare Worker 後端保存 Gemini API Key，不把金鑰放在 GitHub 前端
- 可選班級通行碼與來源網域白名單

## 重要：聊天紀錄的範圍

本版的「保留對話紀錄」是**每位同學在自己的瀏覽器／裝置本機保存**，不會自動跨裝置同步，也不會讓老師看到全班對話。清除瀏覽器資料或換裝置可能遺失。若要全班共用帳號、跨裝置同步或教師管理後台，必須再加入資料庫與登入機制；免費額度與個資治理需另外評估。

## A. 先建立 Gemini API Key

1. 使用 Google 帳號開啟 https://aistudio.google.com/apikey
2. 建立 API Key。
3. 複製並妥善保管。**不要貼到 GitHub、不要寫進 `config.js`。**
4. Gemini 免費層的可用模型、請求速率與每日額度可能依地區及帳號變動；本專案預設 `gemini-2.5-flash`。若 AI Studio 顯示你帳號可用其他免費模型，可在 Worker 的 `GEMINI_MODEL` 變數調整。

## B. 部署 Cloudflare Worker（後端）

1. 開啟 https://dash.cloudflare.com/ 並登入。
2. 左側進入 **Workers & Pages**，建立 Worker（Create application → Create Worker）。
3. Worker 名稱例如 `study-team-api`，建立後進入編輯程式碼（Edit code）。
4. 用本資料夾 `worker/index.js` 的完整內容取代編輯器預設程式碼，儲存並部署。
5. 進入 Worker 的 **Settings → Variables and Secrets**，新增：
   - `GEMINI_API_KEY`：選擇 Secret，貼上 Google AI Studio 的 API Key
   - `GEMINI_MODEL`：一般文字變數，填 `gemini-2.5-flash`（可選）
   - `CLASSROOM_CODE`：一般 Secret，填一組班級通行碼（可選，但建議設定）
   - `ALLOWED_ORIGINS`：一般文字變數，先暫時填 `https://你的GitHub帳號.github.io`（完成 GitHub Pages 後再確認）
6. 儲存變數後重新部署 Worker。
7. 複製 Worker 網址，例如 `https://study-team-api.你的子網域.workers.dev`。

注意：若你希望暫時不設班級通行碼，可不建立 `CLASSROOM_CODE`。但公開網站會更容易被陌生人使用你的 API 額度。通行碼是基本門檻，不是完整身分驗證；請不要把它當成高度安全的登入系統。

## C. 部署 GitHub Pages（前端）

1. 在 GitHub 建立一個新的 **Public repository**，例如 `study-team`。
2. 將本專案根目錄的 `index.html`、`style.css`、`app.js`、`config.js` 上傳到 repository 根目錄（不要只上傳 ZIP）。
3. 開啟 `config.js`，把 `API_BASE_URL` 改成你的 Cloudflare Worker 網址，例如：
   `API_BASE_URL: "https://study-team-api.你的子網域.workers.dev"`
4. GitHub repository → **Settings → Pages**。
5. 在 **Build and deployment** 選擇 `Deploy from a branch`，Branch 選 `main`、資料夾選 `/ (root)`，按 Save。
6. 等待 GitHub Pages 發布，網址通常是 `https://你的GitHub帳號.github.io/study-team/`。
7. 回到 Cloudflare Worker 的 `ALLOWED_ORIGINS`，改成**只有網域來源，不含最後的專案路徑**：
   `https://你的GitHub帳號.github.io`
   如果你使用自訂網域，則填自訂網域的 origin。
8. Worker 重新部署後，開啟 GitHub Pages 網址。第一次送訊息時，若管理者設定了 `CLASSROOM_CODE`，請在「班級使用設定」輸入班級通行碼。

## D. 測試清單

- [ ] 網頁能正常開啟
- [ ] 可以建立新對話
- [ ] 輸入「我們報告不知道怎麼開始」能收到 AI 回覆
- [ ] 再追問一次，AI 能接續上一輪內容
- [ ] 重新整理頁面，左側仍看得到本機對話紀錄
- [ ] 匯出目前對話可以下載 TXT
- [ ] 用錯誤班級通行碼時，API 會拒絕請求

## E. 免費額度與風險

- GitHub Pages 可免費發布公開靜態網站。
- Cloudflare Workers Free 有每日請求額度（官方文件目前列出 100,000 次／日），超過可能暫時無法呼叫後端。
- Gemini API 有免費層，但模型可用性、每分鐘／每日額度與條款可能調整。免費層資料使用政策也可能與付費層不同。
- 「全班都能使用」不等於「無限使用」。全班共用同一組後端 API Key，所有同學會共同消耗同一份 Gemini API 額度。
- 不要輸入姓名、學號、電話、身分證字號、個人健康資料或其他敏感資訊。若用於正式課堂或涉及特殊教育學生，請先確認學校資料與 AI 使用規範。
- 本版沒有資料庫、教師後台、個人帳號或跨裝置同步。
- 為避免額度被耗盡，請管理者保管班級通行碼，只提供給本班同學；必要時更換通行碼。

## 檔案結構

- `index.html`：網頁結構
- `style.css`：版面與 RWD 樣式
- `app.js`：多輪對話、聊天清單、本機儲存、匯出
- `config.js`：只放 Worker 公開網址，不放 API Key
- `worker/index.js`：Cloudflare Worker 後端程式
