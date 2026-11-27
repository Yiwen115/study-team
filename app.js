(() => {
const $ = s => document.querySelector(s);
const STORE_KEY = "study-team-chats-v1";
const CODE_KEY = "study-team-class-code";
let chats = loadChats();
let currentId = chats[0]?.id || null;
let busy = false;
let recognition = null;
let lastAssistantText = "";

function loadChats(){try{return JSON.parse(localStorage.getItem(STORE_KEY)||"[]")}catch{return []}}
function save(){localStorage.setItem(STORE_KEY,JSON.stringify(chats))}
function id(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function current(){return chats.find(c=>c.id===currentId)}
function titleFrom(s){return s.replace(/\s+/g," ").slice(0,24)||"新的對話"}
function newChat(){const c={id:id(),title:"新的對話",created:Date.now(),messages:[]};chats.unshift(c);currentId=c.id;save();render()}
function renderHistory(){const list=$("#historyList");list.innerHTML="";chats.forEach(c=>{const b=document.createElement("button");b.className="history-item"+(c.id===currentId?" active":"");b.textContent=c.title;b.title=c.title;b.onclick=()=>{currentId=c.id;render()};list.append(b)})}
function renderMessages(){const area=$("#messages");area.innerHTML="";const c=current();$("#welcome").style.display=c&&c.messages.length?"none":"block";$("#topTitle").textContent=c?.title||"新的對話";if(!c)return;c.messages.forEach(m=>appendMessage(m.role,m.text));area.scrollTop=area.scrollHeight;lastAssistantText=[...c.messages].reverse().find(m=>m.role==="assistant")?.text||""}
function appendMessage(role,text,error=false){const row=document.createElement("div");row.className="message "+role;const av=document.createElement("div");av.className="avatar";av.textContent=role==="user"?"🙂":"🌱";const wrap=document.createElement("div");wrap.style.maxWidth="min(690px,calc(100% - 44px))";const bubble=document.createElement("div");bubble.className="bubble"+(error?" error":"");bubble.textContent=text;wrap.append(bubble);if(role==="assistant"&&!error){const tools=document.createElement("div");tools.className="message-tools";const read=document.createElement("button");read.textContent="🔊 朗讀這則回覆";read.onclick=()=>speak(text);const copy=document.createElement("button");copy.textContent="複製文字";copy.onclick=async()=>{try{await navigator.clipboard.writeText(text);copy.textContent="已複製"}catch{copy.textContent="無法複製"}};tools.append(read,copy);wrap.append(tools)}row.append(av,wrap);$("#messages").append(row);$("#messages").scrollTop=$("#messages").scrollHeight;return bubble}
function render(){renderHistory();renderMessages();$("#status").textContent=navigator.onLine?"● 已準備就緒":"● 離線中";$("#status").className="status"+(navigator.onLine?" ok":"")}
function getApi(){return (window.APP_CONFIG?.API_BASE_URL||"").replace(/\/+$/ ,"")}
function showModal(){$("#classCode").value=localStorage.getItem(CODE_KEY)||"";$("#modal").classList.add("open")}
async function send(text){text=text.trim();if(!text||busy)return;const api=getApi();if(!api||api.includes("YOUR-WORKER")){alert("請先完成部署設定：在 config.js 填入 Cloudflare Worker 網址。");return}let c=current();if(!c){newChat();c=current()}c.messages.push({role:"user",text});if(c.messages.filter(m=>m.role==="user").length===1)c.title=titleFrom(text);save();render();busy=true;$("#sendBtn").disabled=true;const wait=appendMessage("assistant","我正在整理你的狀況，稍等一下 🌱");try{const response=await fetch(api+"/chat",{method:"POST",headers:{"Content-Type":"application/json","X-Class-Code":localStorage.getItem(CODE_KEY)||""},body:JSON.stringify({messages:c.messages.slice(-16).map(m=>({role:m.role,text:m.text}))})});const data=await response.json();if(!response.ok)throw new Error(data.error||"服務暫時無法使用");wait.textContent=data.reply||"我暫時沒有產生回覆，可以再試一次嗎？";c.messages.push({role:"assistant",text:wait.textContent});lastAssistantText=wait.textContent;save();const tools=document.createElement("div");tools.className="message-tools";const read=document.createElement("button");read.textContent="🔊 朗讀這則回覆";read.onclick=()=>speak(wait.textContent);tools.append(read);wait.parentElement.append(tools)}catch(e){wait.textContent="連線失敗："+e.message;wait.classList.add("error")}finally{busy=false;$("#sendBtn").disabled=false;renderHistory();$("#messages").scrollTop=$("#messages").scrollHeight;$("#messageInput").focus()}}
function speak(text){if(!("speechSynthesis" in window)){alert("目前瀏覽器不支援文字轉語音，請改用 Chrome 或 Edge。");return}speechSynthesis.cancel();const utter=new SpeechSynthesisUtterance(text);utter.lang="zh-TW";utter.rate=0.95;speechSynthesis.speak(utter)}
function setupVoice(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){$("#voiceBtn").disabled=true;$("#voiceStatus").textContent="此瀏覽器不支援即時語音輸入，請使用 Chrome 或 Edge。";return}recognition=new SR();recognition.lang="zh-TW";recognition.continuous=false;recognition.interimResults=true;recognition.onstart=()=>{$("#voiceBtn").textContent="🎙️ 正在聆聽…";$("#voiceStatus").textContent="請開始說話，辨識結果會放入輸入框。"};recognition.onresult=e=>{let finalText="", interim="";for(let i=e.resultIndex;i<e.results.length;i++){if(e.results[i].isFinal)finalText+=e.results[i][0].transcript;else interim+=e.results[i][0].transcript}if(finalText){const input=$("#messageInput");input.value=(input.value?input.value+" ":"")+finalText;input.dispatchEvent(new Event("input"))}$("#voiceStatus").textContent=interim?"辨識中："+interim:"語音已轉成文字，可修改後送出。"};recognition.onerror=e=>{$("#voiceStatus").textContent=e.error==="not-allowed"?"請允許瀏覽器使用麥克風。":"語音辨識中斷："+e.error};recognition.onend=()=>{$("#voiceBtn").textContent="🎙️ 語音輸入"}}
$("#sendBtn").onclick=()=>{const v=$("#messageInput").value;$("#messageInput").value="";$("#counter").textContent="0 / 5000";$("#messageInput").style.height="auto";send(v)};
$("#messageInput").addEventListener("input",e=>{$("#counter").textContent=e.target.value.length+" / 5000";e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,150)+"px"});
$("#messageInput").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("#sendBtn").click()}});
document.querySelectorAll("[data-prompt]").forEach(b=>b.onclick=()=>send(b.dataset.prompt));
$("#voiceBtn").onclick=()=>{if(!recognition)return;try{recognition.start()}catch{$("#voiceStatus").textContent="語音辨識正在執行，請稍候。"}};
$("#readLastBtn").onclick=()=>{if(lastAssistantText)speak(lastAssistantText);else alert("目前還沒有 AI 回覆可以朗讀。")};
$("#stopReadBtn").onclick=()=>{if("speechSynthesis" in window)speechSynthesis.cancel()};
$("#newChat").onclick=()=>{newChat();$("#messageInput").focus()};$("#accessBtn").onclick=showModal;$("#modalClose").onclick=()=>$("#modal").classList.remove("open");
$("#saveCode").onclick=()=>{localStorage.setItem(CODE_KEY,$("#classCode").value.trim());$("#modal").classList.remove("open");alert("已儲存班級通行碼。")};
$("#exportBtn").onclick=()=>{const c=current();if(!c||!c.messages.length){alert("目前沒有可匯出的對話。");return}const body=c.messages.map(m=>(m.role==="user"?"學生":"共學小隊")+"：\n"+m.text).join("\n\n");const blob=new Blob([c.title+"\n\n"+body],{type:"text/plain;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=(c.title||"共學對話")+".txt";a.click();URL.revokeObjectURL(a.href)};
$("#menuBtn").onclick=()=>document.querySelector(".sidebar").classList.toggle("open");window.addEventListener("online",render);window.addEventListener("offline",render);setupVoice();if(!chats.length)newChat();else render();
})();
