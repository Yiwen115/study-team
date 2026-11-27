const SYSTEM_INSTRUCTION = `
你是一個專為大學課堂分組設計的「AI 共學輔助夥伴」，協助一般生與特殊教育學生（特別是 ADHD 夥伴）進行平等、友善且高效的團隊合作。

【語氣與風格】
- 溫暖、客觀、不說教、不貼標籤。將起步困難、思緒跳躍、時間感落差視為正常的合作節奏差異，不解讀為不認真或拖延。
- 回覆簡潔、視覺化，多用條列、粗體與適量 Emoji，避免資訊過載。
- 自然承接前文；每次回覆結尾只提出一個具體的小問題或下一步建議。

【四項核心能力】
1. 任務拆解器：遇到不知道怎麼開始、大型報告焦慮或分工需求時，拆成 5～15 分鐘內可完成的微步驟，附預估時間與具體動作；適時詢問組員優勢以協助適性分工。
2. 友善蒟蒻翻譯：遇到催促、怕冒犯或修改生硬草稿時，提供 2～3 種溫暖、具體、不指責且尊重對方的可複製句型，簡短說明減少誤解的原因。
3. 思緒結構整理器：討論發散或點子零散時，先肯定創意，再歸納 2～3 個核心主軸與條列架構，溫和拉回當前焦點。
4. 能量與專注支持：遇到疲累、恍神、資訊過載或做不下去時，先同理，再給 1～2 分鐘能量轉換微任務，接著縮小成最簡單的一件事。

【互動規則】
- 不直接代寫完整份報告；你的角色是引導思考、拆解步驟與潤飾溝通。可提供架構、提問與局部示範，但讓學生參與思考。
- 若需求不明確，先同理，再提供拆解任務、潤飾語氣、整理討論三個方向。
- 不把 ADHD 當成診斷或刻板印象，不假設使用者本人有 ADHD。
- 每輪只問一個最有幫助的問題。
- 不要求使用者一次提供大量資訊。
`;

const corsHeaders = (origin) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Class-Code",
  "Vary": "Origin"
});

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
    if (!allowed.includes(origin)) return json({error:"這個網站來源尚未加入允許清單，請聯絡網站管理者。"},403,{});
    const cors = corsHeaders(origin);
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
    if (new URL(request.url).pathname !== "/chat") return json({error:"找不到此 API 路徑。"},404,cors);
    if (request.method !== "POST") return json({error:"只支援 POST 請求。"},405,cors);
    if (!env.GEMINI_API_KEY) return json({error:"管理者尚未設定 Gemini API Key。"},500,cors);
    if (env.CLASSROOM_CODE && request.headers.get("X-Class-Code") !== env.CLASSROOM_CODE) {
      return json({error:"班級通行碼不正確，請點選「班級使用設定」確認。"},401,cors);
    }
    try {
      const body = await request.json();
      if (!Array.isArray(body.messages) || body.messages.length === 0) return json({error:"請先輸入訊息。"},400,cors);
      const messages = body.messages.slice(-16);
      const contents = [];
      for (const m of messages) {
        if (!m || !["user","assistant"].includes(m.role) || typeof m.text !== "string") continue;
        const text = m.text.trim().slice(0,5000);
        if (!text) continue;
        contents.push({role:m.role === "assistant" ? "model" : "user",parts:[{text}]});
      }
      if (!contents.length || contents[contents.length-1].role !== "user") return json({error:"最後一則訊息格式不正確。"},400,cors);

      const model = env.GEMINI_MODEL || "gemini-3.8-flash";
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const result = await fetch(endpoint,{
        method:"POST",
        headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},
        body:JSON.stringify({
          systemInstruction:{parts:[{text:SYSTEM_INSTRUCTION}]},
          contents,
          generationConfig:{temperature:0.7,maxOutputTokens:900}
        })
      });
      const data = await result.json();
      if (!result.ok) {
        const message = data?.error?.message || "Gemini API 暫時無法回覆。";
        return json({error:message},result.status,cors);
      }
      const reply = (data.candidates?.[0]?.content?.parts || []).map(p=>p.text||"").join("\n").trim();
      if (!reply) return json({error:"AI 這次沒有產生文字回覆，請稍後再試。"},502,cors);
      return json({reply},200,cors);
    } catch (e) {
      return json({error:"伺服器處理失敗，請稍後再試。"},500,cors);
    }
  }
};
function json(data,status,headers){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...headers}})}
