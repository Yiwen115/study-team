(() => {
"use strict";
const $ = s => document.querySelector(s);
const STORE_KEY = "study-team-chats-v2";
const CODE_KEY = "study-team-class-code";
const THEME_KEY = "study-team-theme";
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_FILES = 5;
const MAX_DOC_CHARS = 12000;
const MAX_TOTAL_DOC_CHARS = 32000;
const REQUEST_TIMEOUT_MS = 90000;
let chats = loadChats();
let currentId = chats[0]?.id || null;
let busy = false, recognition = null, lastAssistantText = "";
let pendingDocs = [];
let sidebarOpen = false, modalOpen = false, toolsOpen = false, abortController = null;
let focusInterval = null, focusSeconds = 25 * 60, focusRunning = false, focusBreak = false;
const scriptCache = new Map();

function loadChats(){try{return JSON.parse(localStorage.getItem(STORE_KEY)||"[]")}catch{return []}}
function save(){try{localStorage.setItem(STORE_KEY,JSON.stringify(chats))}catch{alert("本機儲存空間不足。請先匯出重要對話，或移除較大的舊對話。")}}
function id(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function current(){return chats.find(c=>c.id===currentId)}
function titleFrom(s){return s.replace(/\s+/g," ").slice(0,24)||"新的對話"}
function newChat(){const c={id:id(),title:"新的對話",created:Date.now(),messages:[],documents:[]};chats.unshift(c);currentId=c.id;pendingDocs=[];save();render();updateAttachment();closeSidebar()}
function renderHistory(){const list=$("#historyList");list.innerHTML="";const q=($("#historySearch")?.value||"").trim().toLowerCase();chats.filter(c=>!q||c.title.toLowerCase().includes(q)||(c.messages||[]).some(m=>m.text?.toLowerCase().includes(q))).forEach(c=>{const row=document.createElement("div");row.className="history-row";const b=document.createElement("button");b.className="history-item"+(c.id===currentId?" active":"");b.textContent=c.title;b.title=c.title;b.onclick=()=>{currentId=c.id;pendingDocs=[];render();updateAttachment();closeSidebar()};const actions=document.createElement("div");actions.className="history-actions";const rename=document.createElement("button");rename.textContent="✎";rename.title="重新命名";rename.onclick=()=>{const value=prompt("請輸入新的對話名稱",c.title);if(value?.trim()){c.title=value.trim().slice(0,50);save();renderHistory();if(c.id===currentId)$("#topTitle").textContent=c.title}};const del=document.createElement("button");del.textContent="×";del.title="刪除對話";del.onclick=()=>{if(!confirm(`確定刪除「${c.title}」嗎？`))return;chats=chats.filter(x=>x.id!==c.id);if(currentId===c.id)currentId=chats[0]?.id||null;if(!currentId)newChat();else{save();render();updateAttachment()}};actions.append(rename,del);row.append(b,actions);list.append(row)})}
function safeMarkdown(text){
  if(window.marked && window.DOMPurify){return window.DOMPurify.sanitize(window.marked.parse(text,{breaks:true,gfm:true}),{USE_PROFILES:{html:true}})}
  return null;
}
function appendMessage(role,text,error=false){
  const row=document.createElement("div");row.className="message "+role;
  const av=document.createElement("div");av.className="avatar";av.textContent=role==="user"?"🙂":"🌱";
  const wrap=document.createElement("div");wrap.className="message-content";
  const bubble=document.createElement("div");bubble.className="bubble"+(error?" error":"");
  const html=safeMarkdown(text);if(html!==null)bubble.innerHTML=html;else bubble.textContent=text;
  wrap.append(bubble);
  if(role==="assistant"&&!error){
    const tools=document.createElement("div");tools.className="message-tools";
    const read=document.createElement("button");read.textContent="🔊 朗讀";read.onclick=()=>speak(text);
    const copy=document.createElement("button");copy.textContent="複製文字";copy.onclick=async()=>{try{await navigator.clipboard.writeText(text);copy.textContent="已複製"}catch{copy.textContent="無法複製"}};
    tools.append(read,copy);wrap.append(tools);
  }
  row.append(av,wrap);$("#messages").append(row);$("#messages").scrollTop=$("#messages").scrollHeight;return bubble;
}
function renderMessages(){const area=$("#messages");area.innerHTML="";const c=current();$("#welcome").style.display=c&&c.messages.length?"none":"block";$("#topTitle").textContent=c?.title||"新的對話";if(!c)return;c.messages.forEach(m=>appendMessage(m.role,m.text));area.scrollTop=area.scrollHeight;lastAssistantText=[...c.messages].reverse().find(m=>m.role==="assistant")?.text||""}
function render(){renderHistory();renderMessages();$("#status").textContent=navigator.onLine?"● 已準備就緒":"● 離線中";$("#status").className="status"+(navigator.onLine?" ok":"")}
function getApi(){return (window.APP_CONFIG?.API_BASE_URL||"").replace(/\/+$/ ,"")}
function setStatus(s){$("#voiceStatus").textContent=s}
function loadScript(src){if(scriptCache.has(src))return scriptCache.get(src);const p=new Promise((resolve,reject)=>{const s=document.createElement("script");s.src=src;s.crossOrigin="anonymous";s.referrerPolicy="no-referrer";s.onload=resolve;s.onerror=()=>reject(new Error("無法載入檔案解析元件，請確認網路連線後重試。"));document.head.append(s)});scriptCache.set(src,p);return p}
function showModal(){closeSidebar();$("#classCode").value=localStorage.getItem(CODE_KEY)||"";$("#modal").classList.add("open");modalOpen=true;history.pushState({studyTeamModal:true},"","#settings")}
function hideModal(fromPop=false){if(!modalOpen)return;$("#modal").classList.remove("open");modalOpen=false;if(!fromPop&&location.hash==="#settings")history.back()}
function openSidebar(){if(sidebarOpen)return;sidebarOpen=true;document.querySelector(".sidebar").classList.add("open");$("#sidebarScrim").classList.add("open");history.pushState({studyTeamSidebar:true},"","#menu")}
function closeSidebar(fromPop=false){if(!sidebarOpen)return;sidebarOpen=false;document.querySelector(".sidebar").classList.remove("open");$("#sidebarScrim").classList.remove("open");if(!fromPop&&location.hash==="#menu")history.back()}
function updateAttachment(){const panel=$("#attachmentPanel");panel.innerHTML="";const c=current();const docs=[...(c?.documents||[]),...pendingDocs];if(!docs.length){panel.hidden=true;return}panel.hidden=false;docs.forEach((d,i)=>{const item=document.createElement("div");item.className="attachment-item";const info=document.createElement("div");info.className="attachment-info";const name=document.createElement("strong");name.textContent="📎 "+d.name;const meta=document.createElement("small");meta.textContent=`${d.pages?d.pages+" 頁 · ":""}${d.text.length.toLocaleString()} 字${d.truncated?" · 已截取部分內容":""}`;info.append(name,meta);item.append(info);if(i>=docs.length-pendingDocs.length){const remove=document.createElement("button");remove.className="remove-attachment";remove.type="button";remove.textContent="移除";remove.onclick=()=>{pendingDocs.splice(i-(docs.length-pendingDocs.length),1);updateAttachment()};item.append(remove)}panel.append(item)})}
async function readTextFile(file){return (await file.text()).replace(/\u0000/g,"").trim()}
async function readDocx(file){await loadScript("https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js");const ab=await file.arrayBuffer();const result=await window.mammoth.extractRawText({arrayBuffer:ab});return result.value.trim()}
async function readXlsx(file){await loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js");const wb=XLSX.read(await file.arrayBuffer(),{type:"array"});const out=[];for(const name of wb.SheetNames){const sheet=wb.Sheets[name];out.push(`【工作表：${name}】\n${XLSX.utils.sheet_to_csv(sheet)}`)}return {text:out.join("\n\n"),pages:wb.SheetNames.length}}
async function readPptx(file){await loadScript("https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js");const zip=await JSZip.loadAsync(await file.arrayBuffer());const names=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>Number(a.match(/slide(\d+)/)[1])-Number(b.match(/slide(\d+)/)[1]));const out=[];for(let i=0;i<names.length;i++){const xml=await zip.file(names[i]).async("text");const doc=new DOMParser().parseFromString(xml,"application/xml");const texts=[...doc.getElementsByTagName("a:t")].map(n=>n.textContent).filter(Boolean);out.push(`【第 ${i+1} 張投影片】\n${texts.join(" ")}`)}return {text:out.join("\n\n"),pages:names.length}}
async function getOcrWorker(){await loadScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");return window.Tesseract.createWorker("chi_tra+eng")}
async function readImage(file){const worker=await getOcrWorker();try{const result=await worker.recognize(file);return result.data.text.trim()}finally{await worker.terminate()}}
async function readPdf(file){
  if(!window.pdfjsLib)throw new Error("PDF 讀取元件載入失敗，請重新整理後再試。");
  pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;const pageTexts=Array(pdf.numPages).fill("");const needsOcr=[];let chars=0;
  for(let i=1;i<=pdf.numPages;i++){
    if(chars>=MAX_DOC_CHARS)break;setStatus(`正在讀取 PDF：第 ${i} / ${pdf.numPages} 頁`);
    const page=await pdf.getPage(i);const content=await page.getTextContent();const txt=content.items.map(x=>x.str||"").join(" ").replace(/\s+/g," ").trim();
    if(txt){pageTexts[i-1]=txt;chars+=txt.length}else needsOcr.push(i);
  }
  let ocrLimited=false;
  if(needsOcr.length){setStatus("正在辨識 PDF 中沒有可選取文字的頁面…");const worker=await getOcrWorker();
    try{for(const i of needsOcr.slice(0,8)){setStatus(`OCR 辨識中：第 ${i} / ${pdf.numPages} 頁`);const page=await pdf.getPage(i);const viewport=page.getViewport({scale:1.35});const canvas=document.createElement("canvas");canvas.width=viewport.width;canvas.height=viewport.height;await page.render({canvasContext:canvas.getContext("2d"),viewport}).promise;const result=await worker.recognize(canvas);pageTexts[i-1]=result.data.text.trim();if(pageTexts.join("").length>=MAX_DOC_CHARS)break}}
    finally{await worker.terminate()}ocrLimited=needsOcr.length>8;
  }
  const pages=pageTexts.map((txt,i)=>txt?`【第 ${i+1} 頁${needsOcr.includes(i+1)?"（OCR）":""}】\n${txt}`:"").filter(Boolean);const full=pages.join("\n\n");const text=full.slice(0,MAX_DOC_CHARS);
  if(!text)throw new Error("沒有讀取到 PDF 文字。若是掃描檔，請確認頁面清晰；目前 OCR 每份 PDF 最多辨識 8 頁。");
  return {text,pages:pdf.numPages,truncated:full.length>MAX_DOC_CHARS||ocrLimited||pages.length<pdf.numPages};
}
async function parseFile(file){if(file.size>MAX_FILE_BYTES)throw new Error(`${file.name} 超過 15 MB，請先壓縮檔案。`);const ext=file.name.split(".").pop().toLowerCase();let text="",pages=null,truncated=false;
  if(ext==="pdf"||file.type==="application/pdf"){const r=await readPdf(file);text=r.text;pages=r.pages;truncated=!!r.truncated}
  else if(["txt","md","csv","srt","vtt","xml","log","yaml","yml"].includes(ext)){text=await readTextFile(file)}
  else if(ext==="docx"){text=await readDocx(file)}
  else if(ext==="pptx"){const r=await readPptx(file);text=r.text;pages=r.pages}
  else if(["xlsx","xls"].includes(ext)){const r=await readXlsx(file);text=r.text;pages=r.pages}
  else if(ext==="json"){const raw=await readTextFile(file);try{text=JSON.stringify(JSON.parse(raw),null,2)}catch{text=raw}}
  else if(ext==="html"){const raw=await readTextFile(file);const doc=new DOMParser().parseFromString(raw,"text/html");doc.querySelectorAll("script,style,noscript,svg").forEach(n=>n.remove());text=doc.body.innerText||doc.body.textContent||""}
  else if(["png","jpg","jpeg","webp"].includes(ext)||file.type.startsWith("image/")){setStatus(`正在辨識圖片文字：${file.name}`);text=await readImage(file)}
  else throw new Error(`${file.name} 格式尚未支援。可上傳 PDF、DOCX、PPTX、XLSX、XLS、TXT、MD、CSV、JSON、HTML、SRT、VTT、XML、LOG、PNG、JPG 或 WEBP。`);
  if(!text.trim())throw new Error(`${file.name} 沒有擷取到可分析的文字。`);
  truncated=truncated||text.length>MAX_DOC_CHARS;return {name:file.name,type:ext,pages,text:text.slice(0,MAX_DOC_CHARS),truncated};
}
async function handleFiles(files){const list=[...files];if(!list.length)return;const existingCount=current()?.documents?.length||0;if(existingCount+pendingDocs.length+list.length>MAX_FILES){alert(`每段對話最多保留 ${MAX_FILES} 個檔案。`);return}const btn=$("#attachBtn");btn.disabled=true;btn.textContent="⏳ 讀取中";
  try{for(let i=0;i<list.length;i++){setStatus(`正在處理第 ${i+1} / ${list.length} 個檔案：${list[i].name}`);const d=await parseFile(list[i]);const total=[...(current()?.documents||[]),...pendingDocs,d].reduce((n,x)=>n+x.text.length,0);if(total>MAX_TOTAL_DOC_CHARS)throw new Error("附件文字總量超過 32,000 字，請分批上傳或移除部分檔案。");pendingDocs.push(d);updateAttachment()}setStatus("檔案已讀取完成，可以直接提問。")}
  catch(e){alert(e.message);setStatus("檔案處理未完成，請確認檔案格式或大小。")}
  finally{btn.disabled=false;btn.textContent="📎 上傳檔案";$("#fileInput").value=""}
}
function setBusy(on){busy=on;$("#sendBtn").disabled=on;$("#attachBtn").disabled=on;$("#sendBtn").textContent=on?"…":"➤";$("#stopBtn").disabled=!on}
async function send(text){
  text=text.trim();if((!text&&!pendingDocs.length)||busy)return;
  const api=getApi();if(!api||api.includes("YOUR-WORKER")){alert("請先在 config.js 填入 Cloudflare Worker 網址。");return}
  let c=current();if(!c){newChat();c=current()}
  if(pendingDocs.length){c.documents=c.documents||[];c.documents.push(...pendingDocs);text=(text||"請先閱讀我上傳的檔案，整理內容並告訴我可以如何使用。")+"\n\n本次附件："+pendingDocs.map(d=>d.name).join("、");pendingDocs=[];updateAttachment()}
  const message={role:"user",text};c.messages.push(message);if(c.messages.filter(m=>m.role==="user").length===1)c.title=titleFrom(text);save();render();
  setBusy(true);const wait=appendMessage("assistant","🌱 已收到問題，正在連線並整理相關資料…");wait.classList.add("loading");
  const controller=new AbortController();abortController=controller;const timer=setTimeout(()=>controller.abort(),REQUEST_TIMEOUT_MS);
  try{
    setStatus("AI 正在處理問題，請稍候…");
    const docs=(c.documents||[]).map(d=>({name:d.name,type:d.type,pages:d.pages,text:d.text,truncated:d.truncated}));
    const response=await fetch(api+"/chat",{method:"POST",headers:{"Content-Type":"application/json","X-Class-Code":localStorage.getItem(CODE_KEY)||""},body:JSON.stringify({messages:c.messages.slice(-12).map(m=>({role:m.role,text:m.text})),documents:docs}),signal:controller.signal});
    const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||`服務回應異常（${response.status}）`);
    const answer=data.reply||"我暫時沒有產生回覆，可以再試一次嗎？";wait.classList.remove("loading");const html=safeMarkdown(answer);if(html!==null)wait.innerHTML=html;else wait.textContent=answer;c.messages.push({role:"assistant",text:answer});lastAssistantText=answer;save();
    const tools=document.createElement("div");tools.className="message-tools";const read=document.createElement("button");read.textContent="🔊 朗讀";read.onclick=()=>speak(answer);const copy=document.createElement("button");copy.textContent="複製文字";copy.onclick=async()=>{try{await navigator.clipboard.writeText(answer);copy.textContent="已複製"}catch{copy.textContent="無法複製"}};tools.append(read,copy);wait.parentElement.append(tools);setStatus("回答完成，可以繼續追問。")
  }catch(e){wait.classList.remove("loading");wait.classList.add("error");wait.textContent=e.name==="AbortError"?(controller.signal.reason==="user"?"已停止這次生成。你可以修改問題後重新送出。":"這次分析等待超過 90 秒，連線已停止。請縮小檔案或問題後再試。"):"目前無法取得 AI 回覆："+e.message;setStatus("這次請求未完成，可以重新嘗試。")}
  finally{clearTimeout(timer);abortController=null;setBusy(false);renderHistory();$("#messages").scrollTop=$("#messages").scrollHeight}
}
function speak(text){if(!("speechSynthesis"in window)){alert("目前瀏覽器不支援文字轉語音，請改用 Chrome 或 Edge。");return}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang="zh-TW";u.rate=.95;speechSynthesis.speak(u)}
function setupVoice(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){$("#voiceBtn").disabled=true;setStatus("此瀏覽器不支援即時語音輸入，請使用 Chrome 或 Edge。");return}recognition=new SR();recognition.lang="zh-TW";recognition.continuous=false;recognition.interimResults=true;recognition.onstart=()=>{$("#voiceBtn").textContent="🎙️ 正在聆聽…";setStatus("請開始說話，辨識結果會放入輸入框。")};recognition.onresult=e=>{let f="",p="";for(let i=e.resultIndex;i<e.results.length;i++){if(e.results[i].isFinal)f+=e.results[i][0].transcript;else p+=e.results[i][0].transcript}if(f){const input=$("#messageInput");input.value=(input.value?input.value+" ":"")+f;input.dispatchEvent(new Event("input"))}if(p)setStatus("辨識中："+p);else setStatus("語音已轉成文字，可修改後送出。")};recognition.onerror=e=>setStatus("語音辨識中斷："+e.error);recognition.onend=()=>$("#voiceBtn").textContent="🎙️ 語音輸入"}
$("#sendBtn").onclick=()=>{const input=$("#messageInput");const v=input.value;input.value="";$("#counter").textContent="0 / 5000";input.style.height="auto";send(v)};
$("#messageInput").addEventListener("input",e=>{$("#counter").textContent=e.target.value.length+" / 5000";e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,150)+"px"});
$("#messageInput").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("#sendBtn").click()}});
document.querySelectorAll("[data-prompt]").forEach(b=>b.onclick=()=>send(b.dataset.prompt));
$("#attachBtn").onclick=()=>$("#fileInput").click();$("#fileInput").addEventListener("change",e=>handleFiles(e.target.files));
$("#voiceBtn").onclick=()=>{if(!recognition)return;try{recognition.start()}catch{setStatus("語音辨識正在執行，請稍候。")}};
$("#readLastBtn").onclick=()=>{if(lastAssistantText)speak(lastAssistantText);else alert("目前還沒有 AI 回覆可以朗讀。")};$("#stopReadBtn").onclick=()=>{if("speechSynthesis"in window)speechSynthesis.cancel()};
$("#newChat").onclick=()=>{newChat();$("#messageInput").focus()};$("#accessBtn").onclick=showModal;$("#modalClose").onclick=()=>hideModal();$("#modal").addEventListener("click",e=>{if(e.target===$("#modal"))hideModal()});$("#saveCode").onclick=()=>{localStorage.setItem(CODE_KEY,$("#classCode").value.trim());hideModal();alert("已儲存班級通行碼。")};
$("#exportBtn").onclick=()=>{const c=current();if(!c||!c.messages.length){alert("目前沒有可匯出的對話。");return}const format=(prompt("匯出格式：輸入 txt、md 或 json","md")||"md").toLowerCase();let body,name,type;if(format==="json"){body=JSON.stringify(c,null,2);name="json";type="application/json"}else{body="# "+c.title+"\n\n"+c.messages.map(m=>(m.role==="user"?"**學生**":"**共學小隊**")+"\n\n"+m.text).join("\n\n---\n\n");name=format==="txt"?"txt":"md";if(name==="txt")body=body.replace(/[#*]/g,"");type="text/markdown;charset=utf-8"}const blob=new Blob([body],{type});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=(c.title||"共學對話")+"."+name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$("#menuBtn").onclick=()=>sidebarOpen?closeSidebar():openSidebar();$("#sidebarScrim").onclick=()=>closeSidebar();window.addEventListener("popstate",()=>{if(modalOpen)hideModal(true);if(sidebarOpen)closeSidebar(true);if(toolsOpen){$("#toolsModal").classList.remove("open");toolsOpen=false}});window.addEventListener("keydown",e=>{if(e.key==="Escape"){if(modalOpen)hideModal();else if(toolsOpen){$("#toolsModal").classList.remove("open");toolsOpen=false}else if(sidebarOpen)closeSidebar()}});window.addEventListener("online",render);window.addEventListener("offline",render);

// 搜尋對話、匯入備份與工具箱
$("#historySearch").addEventListener("input",renderHistory);
$("#toolsBtn").onclick=()=>{$("#toolsModal").classList.add("open");toolsOpen=true};
$("#toolsClose").onclick=()=>{$("#toolsModal").classList.remove("open");toolsOpen=false};
$("#toolsModal").addEventListener("click",e=>{if(e.target===$("#toolsModal")){$("#toolsModal").classList.remove("open");toolsOpen=false}});
document.querySelectorAll("[data-tool]").forEach(b=>b.onclick=()=>{$("#toolsModal").classList.remove("open");toolsOpen=false;$("#messageInput").value=b.dataset.tool;$("#messageInput").focus();$("#counter").textContent=$("#messageInput").value.length+" / 5000"});
$("#themeBtn").onclick=()=>{const dark=document.body.classList.toggle("dark");localStorage.setItem(THEME_KEY,dark?"dark":"light");$("#themeBtn").textContent=dark?"☀ 切換淺色模式":"☾ 切換深色模式"};
if(localStorage.getItem(THEME_KEY)==="dark"){document.body.classList.add("dark");$("#themeBtn").textContent="☀ 切換淺色模式"}
$("#stopBtn").onclick=()=>{if(abortController)abortController.abort("user");setStatus("已要求停止這次生成。")};
$("#importBtn").onclick=()=>$("#importFile").click();
$("#importFile").addEventListener("change",async e=>{const f=e.target.files?.[0];if(!f)return;try{const data=JSON.parse(await f.text());const incoming=Array.isArray(data)?data:[data];let count=0;for(const item of incoming){if(item&&Array.isArray(item.messages)){chats.unshift({id:id(),title:String(item.title||"匯入的對話").slice(0,50),created:Date.now(),messages:item.messages.filter(m=>m&&["user","assistant"].includes(m.role)&&typeof m.text==="string"),documents:Array.isArray(item.documents)?item.documents:[]});count++}}if(!count)throw new Error("檔案中沒有可匯入的對話資料。");currentId=chats[0].id;save();render();updateAttachment();alert(`已匯入 ${count} 段對話。`)}catch(err){alert("匯入失敗："+err.message)}finally{e.target.value=""}});
// 拖放檔案與直接貼上剪貼簿圖片
const dropZone=$(".composer-wrap");dropZone.addEventListener("dragover",e=>{e.preventDefault();dropZone.classList.add("dragging")});dropZone.addEventListener("dragleave",e=>{if(!dropZone.contains(e.relatedTarget))dropZone.classList.remove("dragging")});dropZone.addEventListener("drop",e=>{e.preventDefault();dropZone.classList.remove("dragging");if(e.dataTransfer?.files?.length)handleFiles(e.dataTransfer.files)});
$("#messageInput").addEventListener("paste",e=>{const files=[...(e.clipboardData?.items||[])].filter(x=>x.kind==="file").map(x=>x.getAsFile()).filter(Boolean);if(files.length)handleFiles(files)});
// 專注計時器（本機運作）
function drawFocus(){const m=String(Math.floor(focusSeconds/60)).padStart(2,"0"),sec=String(focusSeconds%60).padStart(2,"0");$("#focusTime").textContent=m+":"+sec;$("#focusLabel").textContent=focusBreak?"休息時間":"專注時間";$("#focusStart").textContent=focusRunning?"暫停":"開始"}
$("#focusBtn").onclick=()=>{$("#focusPanel").hidden=!$("#focusPanel").hidden};
$("#focusStart").onclick=()=>{if(focusRunning){clearInterval(focusInterval);focusRunning=false;drawFocus();return}focusRunning=true;drawFocus();focusInterval=setInterval(()=>{focusSeconds--;if(focusSeconds<=0){clearInterval(focusInterval);focusRunning=false;focusBreak=!focusBreak;focusSeconds=focusBreak?5*60:25*60;drawFocus();if("Notification"in window&&Notification.permission==="granted")new Notification("共學小隊",{body:focusBreak?"完成一段專注，休息一下吧！":"休息結束，可以開始下一段專注。"});else alert(focusBreak?"完成一段專注！休息 5 分鐘吧。":"休息結束！準備開始下一段專注。")}else drawFocus()},1000)};
$("#focusReset").onclick=()=>{clearInterval(focusInterval);focusRunning=false;focusBreak=false;focusSeconds=25*60;drawFocus()};drawFocus();
setupVoice();if(!chats.length)newChat();else{render();updateAttachment()}
})();
