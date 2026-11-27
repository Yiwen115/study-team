(() => {
const $ = s => document.querySelector(s);
const STORE_KEY = "study-team-chats-v1";
const CODE_KEY = "study-team-class-code";
let chats = loadChats();
let currentId = chats[0]?.id || null;
let busy = false;

function loadChats(){try{return JSON.parse(localStorage.getItem(STORE_KEY)||"[]")}catch{return []}}
function save(){localStorage.setItem(STORE_KEY,JSON.stringify(chats))}
function id(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function current(){return chats.find(c=>c.id===currentId)}
function titleFrom(s){return s.replace(/\s+/g," ").slice(0,24)||"新的對話"}
function newChat(){
 const c={id:id(),title:"新的對話",created:Date.now(),messages:[]};chats.unshift(c);currentId=c.id;save();render();
}
function renderHistory(){
 const list=$("#historyList");list.innerHTML="";
 chats.forEach(c=>{const b=document.createElement("button");b.className="history-item"+(c.id===currentId?" active":"");b.textContent=c.title;b.title=c.title;b.onclick=()=>{currentId=c.id;render()};list.append(b)});
}
function renderMessages(){
 const area=$("#messages");area.innerHTML="";const c=current();
 $("#welcome").style.display=c&&c.messages.length?"none":"block";
 $("#topTitle").textContent=c?.title||"新的對話";
 if(!c)return;
 c.messages.forEach(m=>appendMessage(m.role,m.text));
 area.scrollTop=area.scrollHeight;
}
function appendMessage(role,text,error=false){
 const row=document.createElement("div");row.className="message "+role;
 const av=document.createElement("div");av.className="avatar";av.textContent=role==="user"?"🙂":"🌱";
 const bubble=document.createElement("div");bubble.className="bubble"+(error?" error":"");bubble.textContent=text;
 row.append(av,bubble);$("#messages").append(row);$("#messages").scrollTop=$("#messages").scrollHeight;return bubble;
}
function render(){renderHistory();renderMessages();$("#status").textContent=navigator.onLine?"● 已準備就緒":"● 離線中";$("#status").className="status"+(navigator.onLine?" ok":"")}
function getApi(){return (window.APP_CONFIG?.API_BASE_URL||"").replace(/\/+$/,"")}
function showModal(){ $("#classCode").value=localStorage.getItem(CODE_KEY)||"";$("#modal").classList.add("open")}
async function send(text){
 text=text.trim();if(!text||busy)return;
 const api=getApi();if(!api||api.includes("YOUR-WORKER")){alert("請先完成部署設定：在 config.js 填入 Cloudflare Worker 網址。");return}
 let c=current();if(!c){newChat();c=current()}
 c.messages.push({role:"user",text});if(c.messages.filter(m=>m.role==="user").length===1)c.title=titleFrom(text);save();render();
 busy=true;$("#sendBtn").disabled=true;
 const wait=appendMessage("assistant","我正在整理你的狀況，稍等一下 🌱");
 try{
   const response=await fetch(api+"/chat",{method:"POST",headers:{"Content-Type":"application/json","X-Class-Code":localStorage.getItem(CODE_KEY)||""},body:JSON.stringify({messages:c.messages.slice(-16).map(m=>({role:m.role,text:m.text}))})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||"服務暫時無法使用");
   wait.textContent=data.reply||"我暫時沒有產生回覆，可以再試一次嗎？";
   c.messages.push({role:"assistant",text:wait.textContent});save();
 }catch(e){wait.textContent="連線失敗："+e.message;wait.classList.add("error")}
 finally{busy=false;$("#sendBtn").disabled=false;renderHistory();$("#messages").scrollTop=$("#messages").scrollHeight;$("#messageInput").focus()}
}
$("#sendBtn").onclick=()=>{const v=$("#messageInput").value;$("#messageInput").value="";$("#counter").textContent="0 / 5000";send(v)};
$("#messageInput").addEventListener("input",e=>{$("#counter").textContent=e.target.value.length+" / 5000";e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,150)+"px"});
$("#messageInput").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("#sendBtn").click()}});
document.querySelectorAll("[data-prompt]").forEach(b=>b.onclick=()=>send(b.dataset.prompt));
$("#newChat").onclick=()=>{newChat();$("#sidebar")?.classList.remove("open");$("#messageInput").focus()};
$("#accessBtn").onclick=showModal;$("#modalClose").onclick=()=>$("#modal").classList.remove("open");
$("#saveCode").onclick=()=>{localStorage.setItem(CODE_KEY,$("#classCode").value.trim());$("#modal").classList.remove("open");alert("已儲存班級通行碼。")};
$("#exportBtn").onclick=()=>{const c=current();if(!c||!c.messages.length){alert("目前沒有可匯出的對話。");return}const body=c.messages.map(m=>(m.role==="user"?"學生":"共學小隊")+ "：\n"+m.text).join("\n\n");const blob=new Blob([c.title+"\n\n"+body],{type:"text/plain;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=(c.title||"共學對話")+".txt";a.click();URL.revokeObjectURL(a.href)};
$("#menuBtn").onclick=()=>document.querySelector(".sidebar").classList.toggle("open");
window.addEventListener("online",render);window.addEventListener("offline",render);
if(!chats.length)newChat();else render();
})();