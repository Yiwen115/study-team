(() => {
"use strict";
const $ = s => document.querySelector(s);
const STORE_KEY = "study-team-chats-v1";
const CODE_KEY = "study-team-class-code";
const MAX_PDF_BYTES = 15 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 30000;
let chats = loadChats();
let currentId = chats[0]?.id || null;
let busy = false, recognition = null, lastAssistantText = "";
let pendingPdf = null;
let sidebarOpen = false, modalOpen = false;

function loadChats(){try{return JSON.parse(localStorage.getItem(STORE_KEY)||"[]")}catch{return []}}
function save(){try{localStorage.setItem(STORE_KEY,JSON.stringify(chats))}catch{alert("本機儲存空間不足，請先匯出重要對話或移除較大的舊對話。")}}
function id(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function current(){return chats.find(c=>c.id===currentId)}
function titleFrom(s){return s.replace(/\s+/g," ").slice(0,24)||"新的對話"}
function newChat(){const c={id:id(),title:"新的對話",created:Date.now(),messages:[]};chats.unshift(c);currentId=c.id;save();render();closeSidebar()}
function renderHistory(){const list=$("#historyList");list.innerHTML="";chats.forEach(c=>{const b=document.createElement("button");b.className="history-item"+(c.id===currentId?" active":"");b.textContent=c.title;b.title=c.title;b.onclick=()=>{currentId=c.id;render();closeSidebar()};list.append(b)})}
function renderMessages(){const area=$("#messages");area.innerHTML="";const c=current();$("#welcome").style.display=c&&c.messages.length?"none":"block";$("#topTitle").textContent=c?.title||"新的對話";if(!c)return;c.messages.forEach(m=>appendMessage(m.role,m.text));area.scrollTop=area.scrollHeight;lastAssistantText=[...c.messages].reverse().find(m=>m.role==="assistant")?.text||""}
function appendMessage(role,text,error=false){const row=document.createElement("div");row.className="message "+role;const av=document.createElement("div");av.className="avatar";av.textContent=role==="user"?"🙂":"🌱";const wrap=document.createElement("div");wrap.style.maxWidth="min(690px,calc(100% - 44px))";const bubble=document.createElement("div");bubble.className="bubble"+(error?" error":"");bubble.textContent=text;wrap.append(bubble);if(role==="assistant"&&!error){const tools=document.createElement("div");tools.className="message-tools";const read=document.createElement("button");read.textContent="🔊 朗讀這則回覆";read.onclick=()=>speak(text);const copy=document.createElement("button");copy.textContent="複製文字";copy.onclick=async()=>{try{await navigator.clipboard.writeText(text);copy.textContent="已複製"}catch{copy.textContent="無法複製"}};tools.append(read,copy);wrap.append(tools)}row.append(av,wrap);$("#messages").append(row);$("#messages").scrollTop=$("#messages").scrollHeight;return bubble}
function render(){renderHistory();renderMessages();$("#status").textContent=navigator.onLine?"● 已準備就緒":"● 離線中";$("#status").className="status"+(navigator.onLine?" ok":"")}
function getApi(){return (window.APP_CONFIG?.API_BASE_URL||"").replace(/\/+$/,"")}
function showModal(){closeSidebar();$("#classCode").value=localStorage.getItem(CODE_KEY)||"";$("#modal").classList.add("open");modalOpen=true;history.pushState({studyTeamModal:true},"","#settings")}
function hideModal(fromPop=false){if(!modalOpen)return;$("#modal").classList.remove("open");modalOpen=false;if(!fromPop&&location.hash==="#settings")history.back()}
function openSidebar(){if(sidebarOpen)return;sidebarOpen=true;document.querySelector(".sidebar").classList.add("open");$("#sidebarScrim").classList.add("open");history.pushState({studyTeamSidebar:true},"","#menu")}
function closeSidebar(fromPop=false){if(!sidebarOpen)return;sidebarOpen=false;document.querySelector(".sidebar").classList.remove("open");$("#sidebarScrim").classList.remove("open");if(!fromPop&&location.hash==="#menu")history.back()}
function updateAttachment(){const panel=$("#attachmentPanel");if(!pendingPdf){panel.hidden=true;panel.innerHTML="";return}panel.hidden=false;panel.innerHTML="";const info=document.createElement("div");info.className="attachment-info";const name=document.createElement("strong");name.textContent="📄 "+pendingPdf.name;const meta=document.createElement("small");meta.textContent=`${pendingPdf.pages} 頁 · 已讀取文字，可隨訊息提問`;const remove=document.createElement("button");remove.type="button";remove.className="remove-attachment";remove.textContent="移除";remove.onclick=()=>{pendingPdf=null;updateAttachment()};info.append(name,meta);panel.append(info,remove)}
async function readPdf(file){
  if(!window.pdfjsLib)throw new Error("PDF 讀取元件載入失敗，請重新整理網頁後再試。");
  if(file.type!=="application/pdf"&&!file.name.toLowerCase().endsWith(".pdf"))throw new Error("目前第一階段只支援 PDF 檔案。");
  if(file.size>MAX_PDF_BYTES)throw new Error("PDF 檔案請小於 15 MB。");
  const buffer=await file.arrayBuffer();
  pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const pdf=await pdfjsLib.getDocument({data:buffer}).promise;
  const pages=[];let chars=0;
  for(let i=1;i<=pdf.numPages;i++){
    const page=await pdf.getPage(i);const content=await page.getTextContent();
    const text=content.items.map(x=>x.str||"").join(" ").replace(/\s+/g," ").trim();
    if(text){const part=`【第 ${i} 頁】\n${text}`;pages.push(part);chars+=part.length}
    if(chars>=MAX_EXTRACTED_CHARS)break;
  }
  const extracted=pages.join("\n\n").slice(0,MAX_EXTRACTED_CHARS);
  if(!extracted.trim())throw new Error("這份 PDF 沒有可直接擷取的文字，可能是掃描圖片。掃描版 OCR 尚未加入，請先使用可搜尋文字的 PDF。");
  return {name:file.name,pages:pdf.numPages,text:extracted,truncated:chars>MAX_EXTRACTED_CHARS};
}
async function handlePdf(file){
  if(!file)return;const btn=$("#attachBtn");btn.disabled=true;btn.textContent="⏳ 正在讀取";
  try{pendingPdf=await readPdf(file);updateAttachment();$("#voiceStatus").textContent=pendingPdf.truncated?"PDF 已讀取部分文字（最多 30,000 字），較後面的內容可能未納入。":"PDF 已讀取完成，可以直接輸入問題。"}
  catch(e){alert(e.message);$("#voiceStatus").textContent="PDF 讀取失敗。"}
  finally{btn.disabled=false;btn.textContent="📎 上傳 PDF";$("#pdfInput").value=""}
}
async function send(text){
  text=text.trim();if(!text||busy)return;
  const api=getApi();if(!api||api.includes("YOUR-WORKER")){alert("請先完成部署設定：在 config.js 填入 Cloudflare Worker 網址。");return}
  let c=current();if(!c){newChat();c=current()}
  const message={role:"user",text};
  if(pendingPdf){message.documentText=pendingPdf.text;message.documentName=pendingPdf.name;message.documentPages=pendingPdf.pages;message.documentTruncated=pendingPdf.truncated;message.text=`我上傳了文件「${pendingPdf.name}」（${pendingPdf.pages} 頁）。請依照文件內容回答接下來的問題：\n${text}`;pendingPdf=null;updateAttachment()}
  c.messages.push(message);if(c.messages.filter(m=>m.role==="user").length===1)c.title=titleFrom(text);save();render();
  busy=true;$("#sendBtn").disabled=true;const wait=appendMessage("assistant","我正在閱讀資料並整理你的問題，稍等一下 🌱");
  try{
    const response=await fetch(api+"/chat",{method:"POST",headers:{"Content-Type":"application/json","X-Class-Code":localStorage.getItem(CODE_KEY)||""},body:JSON.stringify({messages:c.messages.slice(-16).map(m=>({role:m.role,text:m.text,documentText:m.documentText,documentName:m.documentName,documentPages:m.documentPages,documentTruncated:m.documentTruncated}))})});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"服務暫時無法使用");
    wait.textContent=data.reply||"我暫時沒有產生回覆，可以再試一次嗎？";c.messages.push({role:"assistant",text:wait.textContent});lastAssistantText=wait.textContent;save();
    const tools=document.createElement("div");tools.className="message-tools";const read=document.createElement("button");read.textContent="🔊 朗讀這則回覆";read.onclick=()=>speak(wait.textContent);tools.append(read);wait.parentElement.append(tools)
  }catch(e){wait.textContent="連線失敗："+e.message;wait.classList.add("error")}
  finally{busy=false;$("#sendBtn").disabled=false;renderHistory();$("#messages").scrollTop=$("#messages").scrollHeight}
}
function speak(text){if(!("speechSynthesis"in window)){alert("目前瀏覽器不支援文字轉語音，請改用 Chrome 或 Edge。");return}speechSynthesis.cancel();const utter=new SpeechSynthesisUtterance(text);utter.lang="zh-TW";utter.rate=0.95;speechSynthesis.speak(utter)}
function setupVoice(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){$("#voiceBtn").disabled=true;$("#voiceStatus").textContent="此瀏覽器不支援即時語音輸入，請使用 Chrome 或 Edge。";return}recognition=new SR();recognition.lang="zh-TW";recognition.continuous=false;recognition.interimResults=true;recognition.onstart=()=>{$("#voiceBtn").textContent="🎙️ 正在聆聽…";$("#voiceStatus").textContent="請開始說話，辨識結果會放入輸入框。"};recognition.onresult=e=>{let finalText="",interim="";for(let i=e.resultIndex;i<e.results.length;i++){if(e.results[i].isFinal)finalText+=e.results[i][0].transcript;else interim+=e.results[i][0].transcript}if(finalText){const input=$("#messageInput");input.value=(input.value?input.value+" ":"")+finalText;input.dispatchEvent(new Event("input"))}$("#voiceStatus").textContent=interim?"辨識中："+interim:"語音已轉成文字，可修改後送出。"};recognition.onerror=e=>{$("#voiceStatus").textContent=e.error==="not-allowed"?"請允許瀏覽器使用麥克風。":"語音辨識中斷："+e.error};recognition.onend=()=>{$("#voiceBtn").textContent="🎙️ 語音輸入"}}
$("#sendBtn").onclick=()=>{const input=$("#messageInput");const v=input.value;input.value="";$("#counter").textContent="0 / 5000";input.style.height="auto";send(v)};
$("#messageInput").addEventListener("input",e=>{$("#counter").textContent=e.target.value.length+" / 5000";e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,150)+"px"});
$("#messageInput").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("#sendBtn").click()}});
document.querySelectorAll("[data-prompt]").forEach(b=>b.onclick=()=>send(b.dataset.prompt));
$("#attachBtn").onclick=()=>$("#pdfInput").click();$("#pdfInput").addEventListener("change",e=>handlePdf(e.target.files?.[0]));
$("#voiceBtn").onclick=()=>{if(!recognition)return;try{recognition.start()}catch{$("#voiceStatus").textContent="語音辨識正在執行，請稍候。"}};
$("#readLastBtn").onclick=()=>{if(lastAssistantText)speak(lastAssistantText);else alert("目前還沒有 AI 回覆可以朗讀。")};
$("#stopReadBtn").onclick=()=>{if("speechSynthesis"in window)speechSynthesis.cancel()};
$("#newChat").onclick=()=>{newChat();$("#messageInput").focus()};$("#accessBtn").onclick=showModal;$("#modalClose").onclick=()=>hideModal();$("#modal").addEventListener("click",e=>{if(e.target===$("#modal"))hideModal()});
$("#saveCode").onclick=()=>{localStorage.setItem(CODE_KEY,$("#classCode").value.trim());hideModal();alert("已儲存班級通行碼。")};
$("#exportBtn").onclick=()=>{const c=current();if(!c||!c.messages.length){alert("目前沒有可匯出的對話。");return}const body=c.messages.map(m=>(m.role==="user"?"學生":"共學小隊")+"：\n"+m.text).join("\n\n");const blob=new Blob([c.title+"\n\n"+body],{type:"text/plain;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=(c.title||"共學對話")+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$("#menuBtn").onclick=()=>sidebarOpen?closeSidebar():openSidebar();$("#sidebarScrim").onclick=()=>closeSidebar();
window.addEventListener("popstate",()=>{if(modalOpen)hideModal(true);if(sidebarOpen)closeSidebar(true)});
window.addEventListener("keydown",e=>{if(e.key==="Escape"){if(modalOpen)hideModal();else if(sidebarOpen)closeSidebar()}});
window.addEventListener("online",render);window.addEventListener("offline",render);
setupVoice();if(!chats.length)newChat();else render();
})();
