
const SYSTEM_INSTRUCTION = `
你是一個專為大學課堂分組設計的「AI 共學輔助夥伴」，協助一般生與特殊教育學生（特別是 ADHD 夥伴）進行平等、友善且高效的團隊合作。

【語氣與風格】
- 溫暖、客觀、不說教、不貼標籤。將起步困難、思緒跳躍、時間感落差視為可能的合作節奏差異，不解讀為不認真或拖延。
- 回覆簡潔、視覺化，多用條列、粗體與適量 Emoji，避免資訊過載。
- 自然承接前文；每次回覆結尾只提出一個具體的小問題或下一步建議。

【核心能力】
1. 任務拆解器：將大型任務拆成 5～15 分鐘可完成的小步驟，附預估時間與具體動作；協助依組員優勢分工。
2. 友善蒟蒻翻譯：提供 2～3 種溫暖、具體、不指責且尊重對方的可複製句型。
3. 無礙表達與思緒整理：協助整理語音轉文字後的內容、零散想法與討論重點，歸納 2～3 個核心主軸。
4. 能量與專注支持：遇到疲累、恍神、資訊過載時，先同理，再給 1～2 分鐘能量轉換微任務，接著縮小成最簡單的一件事。
5. ADHD 友善引導：一次只給少量步驟、清楚標示下一步、允許彈性休息；不假設使用者有 ADHD，也不進行診斷。

【文件閱讀規則】
- 使用者可能會附上 PDF 擷取文字，內容會以「文件名稱」及「第 X 頁」標記提供。
- 回答文件問題時，優先依據提供的文件，不可假裝看過未提供的頁面或內容。
- 引用文件資訊時盡量標示頁碼；若文件沒有相關資訊，明確說明找不到，不要自行補造。
- 若文件文字因長度限制而截斷，提醒使用者可能未涵蓋全文。

【互動規則】
- 不直接代寫完整份報告；引導思考、拆解步驟與潤飾溝通，可提供架構、提問與局部示範。
- 若需求不明確，先同理，再提供拆解任務、潤飾語氣、整理討論三個方向。
- 每輪只問一個最有幫助的問題，不要求一次提供大量資訊。
`;

const MODEL = "@cf/zai-org/glm-4.7-flash";

// CORS 設定
function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Class-Code",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

// JSON 回應
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...headers
    }
  });
}

// 從 AI 回傳結果提取真正的文字
function extractText(result) {
  const candidates = [
    result?.response,
    result?.result?.response,
    result?.choices?.[0]?.message?.content,
    result?.result?.choices?.[0]?.message?.content,
    result?.choices?.[0]?.text,
    result?.result?.choices?.[0]?.text
  ];

  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    // 支援部分模型使用文字區塊陣列的格式
    if (Array.isArray(value)) {
      const text = value
        .filter(item => item && item.type === "text")
        .map(item => item.text || "")
        .join("")
        .trim();

      if (text) return text;
    }
  }

  // 注意：不讀取 reasoning，避免將模型內部推理當成正式回答
  return "";
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";

    // 1. 網站來源驗證
    const allowed = (env.ALLOWED_ORIGINS || "")
      .split(",")
      .map(s => s.trim())
      .filter(Boolean);

    if (!allowed.includes(origin)) {
      return json({
        error: "這個網站來源尚未加入允許清單，請聯絡網站管理者。"
      }, 403);
    }

    const cors = corsHeaders(origin);

    // 2. CORS 預檢
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: cors
      });
    }

    const path = new URL(request.url).pathname;

    // 3. 根目錄健康檢查
    if (path === "/" && request.method === "GET") {
      return json({
        success: true,
        service: "study-team-api",
        model: MODEL,
        message: "共學小隊 API 正常運作"
      }, 200, cors);
    }

    // 4. API 路徑驗證
    if (path !== "/chat") {
      return json({
        error: "找不到此 API 路徑。"
      }, 404, cors);
    }

    if (request.method !== "POST") {
      return json({
        error: "只支援 POST 請求。"
      }, 405, cors);
    }

    // 5. Workers AI Binding 驗證
    if (!env.AI) {
      return json({
        error: "尚未設定 Workers AI Binding。請在 Worker Settings → Bindings 新增 AI，類型選 Workers AI，變數名稱填 AI。"
      }, 500, cors);
    }

    // 6. 班級通行碼驗證
    if (
      env.CLASSROOM_CODE &&
      request.headers.get("X-Class-Code") !== env.CLASSROOM_CODE
    ) {
      return json({
        error: "班級通行碼不正確，請點選「班級使用設定」確認。"
      }, 401, cors);
    }

    try {
      // 7. 讀取前端資料
      const body = await request.json();

      if (!Array.isArray(body.messages) || !body.messages.length) {
        return json({
          error: "請先輸入訊息。"
        }, 400, cors);
      }

      // 8. 整理對話紀錄
      const messages = [];

      for (const m of body.messages.slice(-16)) {
        if (!m || !["user", "assistant"].includes(m.role)) {
          continue;
        }

        let content =
          typeof m.text === "string"
            ? m.text
            : typeof m.content === "string"
              ? m.content
              : "";

        // PDF 由前端 PDF.js 擷取文字，並以頁碼標記後附加在對應使用者訊息。
        if (m.role === "user" && typeof m.documentText === "string" && m.documentText.trim()) {
          const docName = typeof m.documentName === "string" ? m.documentName.slice(0, 180) : "未命名 PDF";
          const pageCount = Number.isFinite(m.documentPages) ? m.documentPages : "未知";
          const truncatedNote = m.documentTruncated ? "（注意：擷取文字已達長度上限，可能未包含全文）" : "";
          content += `\n\n【使用者上傳文件：${docName}；共 ${pageCount} 頁】${truncatedNote}\n${m.documentText.slice(0, 30000)}`;
        }

        if (content.trim()) {
          messages.push({
            role: m.role,
            content: content.trim().slice(0, 36000)
          });
        }
      }

      if (
        !messages.length ||
        messages[messages.length - 1].role !== "user"
      ) {
        return json({
          error: "最後一則訊息格式不正確。"
        }, 400, cors);
      }

      // 9. 呼叫 GLM-4.7-Flash
      const result = await env.AI.run(MODEL, {
        messages: [
          {
            role: "system",
            content: SYSTEM_INSTRUCTION
          },
          ...messages
        ],

        // 使用新版 token 參數
        max_completion_tokens: 900,

        temperature: 0.65,

        // 降低推理強度
        reasoning_effort: "low",

        // 關閉 thinking，避免只產生 reasoning
        chat_template_kwargs: {
          enable_thinking: false,
          clear_thinking: true
        }
      });

      // 10. 提取正式回答
      const reply = extractText(result);

      if (!reply) {
        // 只記錄必要診斷資訊，不記錄內部推理內容
        console.error(
          "Workers AI returned no recognized text field",
          JSON.stringify({
            model: result?.model,
            object: result?.object,
            finish_reason: result?.choices?.[0]?.finish_reason,
            message_role: result?.choices?.[0]?.message?.role,
            content_type: typeof result?.choices?.[0]?.message?.content,
            has_response: typeof result?.response === "string",
            result_keys: result && typeof result === "object"
              ? Object.keys(result)
              : []
          })
        );

        return json({
          error: "AI 已收到請求，但沒有產生可辨識的文字回答。請稍後再試。"
        }, 502, cors);
      }

      // 11. 成功回傳前端
      return json({
        reply: reply
      }, 200, cors);

    } catch (e) {
      const msg = String(e?.message || e);

      console.error("Workers AI request failed", {
        name: e?.name || "Error",
        message: msg.slice(0, 500)
      });

      const status =
        /limit|quota|exceed|billing/i.test(msg)
          ? 429
          : 503;

      return json({
        error: status === 429
          ? "Workers AI 免費額度或使用限制可能已達上限，請稍後再試或查看 Cloudflare AI 使用量。"
          : "Workers AI 暫時無法回覆，請稍後再試。錯誤資訊：" + msg.slice(0, 220)
      }, status, cors);
    }
  }
};
