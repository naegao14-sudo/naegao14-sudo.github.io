/* 이음진학 Supabase 로그인 · Gmail 인증 링크 가입 · 자동 저장 */
(function(){
"use strict";
let client=null, session=null, usernameChecked=false, linkError="", pendingAuthReturn=false, welcomeMsg="", verifyMsg="";
let verifyPollTimer=null, verifyPollStart=0, verifyUsername="";
const VERIFY_POLL_MS=2500, VERIFY_POLL_MAX_MS=10*60*1000, VERIFY_PENDING_KEY="ieum_verify_pending";
let qnaQuestions=[], qnaAnswers=[], qnaLoaded=false;
const KEEP_KEY="ieum_keep_login";
const remember={on:(function(){try{return localStorage.getItem(KEEP_KEY)!=="0"}catch(e){return true}})()};
const authKey=function(){try{return "sb-"+(new URL(window.IEUM_SUPABASE_URL).hostname.split(".")[0])+"-auth-token"}catch(e){return "sb-auth-token"}};
const authStore={
 getItem(k){try{return (remember.on?localStorage:sessionStorage).getItem(k)}catch(e){return null}},
 setItem(k,v){try{(remember.on?localStorage:sessionStorage).setItem(k,v)}catch(e){}},
 removeItem(k){try{(remember.on?localStorage:sessionStorage).removeItem(k)}catch(e){}}
};
window.ieumSetRemember=function(on){
 remember.on=!!on;
 try{localStorage.setItem(KEEP_KEY,remember.on?"1":"0")}catch(e){}
 try{
  const key=authKey(), from=remember.on?sessionStorage:localStorage, to=remember.on?localStorage:sessionStorage;
  const v=from.getItem(key);
  if(v){to.setItem(key,v);from.removeItem(key);}
 }catch(e){}
 if(client)client.auth.getSession().then(function(r){session=(r&&r.data&&r.data.session)||null;showSession();if(session)pullCloud();});
};
let saveTimer=null, saveInFlight=null, saveQueued=false, pulling=false;
const $=id=>document.getElementById(id);
const configured=()=>!!(window.supabase&&window.IEUM_SUPABASE_URL&&window.IEUM_SUPABASE_ANON_KEY);

function status(msg,kind){const el=$("authStatus");if(el){el.textContent=msg;el.className="auth-status"+(kind?" "+kind:"")}}
function saveStatus(msg){const el=$("saveStatus");if(el)el.textContent=msg}
function fmtTime(d){return d.toLocaleTimeString("ko-KR",{hour12:false})}

function errMsg(e){
 const code=(e&&e.code)||"", m=((e&&e.message)||"")+"";
 if(code==="over_email_send_rate_limit"||/rate limit/i.test(m)){
  let wait="잠시 후(최대 1시간 이내)";
  try{const t=Number(localStorage.getItem("ieum_last_mail_at")||0);if(t){const left=Math.ceil((t+3600000-Date.now())/60000);if(left>0)wait="약 "+left+"분 뒤에";}}catch(err){}
  return "인증 메일 발송 한도를 초과했어요. 무료 기본 메일 서버는 시간당 2통까지만 보낼 수 있어요. "+wait+" 다시 시도해 주세요.";
 }
 if(/already registered|already exists|email exists/i.test(m))return "이미 가입된 Gmail 주소예요. 로그인 탭에서 아이디와 비밀번호로 로그인해 주세요.";
 if(/invalid.*email|unable to validate email/i.test(m))return "Gmail 주소를 확인해 주세요.";
 if(/signups? not allowed|signup is disabled/i.test(m))return "지금은 회원가입을 받지 않고 있어요.";
 if(/error sending.*email|smtp|confirmation email/i.test(m))return "인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요. 계속 안 되면 운영자(naegao14@gmail.com)에게 알려주세요.";
 return "인증 메일 발송 실패: "+m;
}
function markMailSent(){try{localStorage.setItem("ieum_last_mail_at",String(Date.now()));}catch(e){}}

function init(){
 if(!configured()){status("지금은 로그인 기능을 사용할 수 없습니다.");return}
 client=window.supabase.createClient(window.IEUM_SUPABASE_URL,window.IEUM_SUPABASE_ANON_KEY,{auth:{flowType:"implicit",persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:authStore}});
 const keepBox=$("loginKeep");if(keepBox)keepBox.checked=remember.on;
 const url=window.location, hash=url.hash||"";
 const hashParams=new URLSearchParams(hash.replace(/^#/,""));
 const hasHashToken=hashParams.has("access_token")||/[#&]access_token=/.test(hash);
 const hashError=hashParams.get("error_description")||hashParams.get("error_code")||hashParams.get("error")||"";
 pendingAuthReturn=hasHashToken;
 if(hashError){
  let msg=hashError;try{msg=decodeURIComponent(hashError.replace(/\+/g," "))}catch(e){}
  linkError="인증 링크가 만료되었거나 이미 사용되었습니다. 다시 시도해 주세요. ("+msg+")";
  status(linkError,"err");
  goAccountTab();
  try{history.replaceState(null,"",url.pathname);}catch(e){}
 }
 client.auth.getSession().then(({data})=>{
  session=data.session;
  if(session){
   linkError="";
   if(pendingAuthReturn)completeAuthReturn(session);else showSession();
   pullCloud();
  }else{
   showSession();
   if(pendingAuthReturn){
    pendingAuthReturn=false;
    linkError="인증 링크가 만료되었거나 이미 사용되었습니다. 다시 시도해 주세요.";
    status(linkError,"err");
    goAccountTab();
    try{history.replaceState(null,"",url.pathname);}catch(e){}
   }else{
    resumeVerifyPending();
   }
  }
 });
 client.auth.onAuthStateChange((event,s)=>{
  const prev=session; session=s;
  if(event==="SIGNED_OUT"){welcomeMsg="";verifyMsg="";pendingAuthReturn=false;qStatus("");showSession();showAuthPane("login");}
  else if(event==="SIGNED_IN"&&(!prev||prev.user.id!==(s&&s.user.id))){showSession();hideResend();if(pendingAuthReturn&&s)completeAuthReturn(s);pullCloud();}
  else {showSession();if(pendingAuthReturn&&s)completeAuthReturn(s);}
 });
 document.addEventListener("input",()=>window.ieumScheduleSave&&window.ieumScheduleSave());
 document.addEventListener("change",()=>window.ieumScheduleSave&&window.ieumScheduleSave());
 const enter=(id,fn)=>{const el=$(id);if(el)el.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();fn();}})};
 enter("loginPass",()=>login());
 enter("loginUser",()=>login());
 enter("signupEmail",()=>signup());
 enter("signupPass",()=>signup());
 enter("signupPass2",()=>signup());
 const p1=$("signupPass"),p2=$("signupPass2"),pm=$("passMatch");
 const checkMatch=function(){
  if(!pm)return true;
  const a=p1?p1.value:"",b=p2?p2.value:"";
  if(!b){pm.textContent="";pm.className="field-msg";return false}
  if(a!==b){pm.textContent="비밀번호가 일치하지 않습니다.";pm.className="field-msg err";return false}
  pm.textContent="비밀번호가 일치합니다.";pm.className="field-msg ok";return true;
 };
 if(p1)p1.addEventListener("input",checkMatch);
 if(p2)p2.addEventListener("input",checkMatch);
 const su=$("signupUser");
 if(su)su.addEventListener("input",()=>{usernameChecked=false;const m=$("usernameCheck");if(m){m.textContent="";m.className="field-msg";}});
 const qnav=document.querySelector('nav button[data-tab="questions"]');
 if(qnav)qnav.addEventListener("click",()=>{loadQna();});
 loadQna();
}

function hideResend(){const b=$("resendBtn");if(b)b.hidden=true;}
function hideVerifyButtons(){const rb=$("resendBtn");if(rb)rb.hidden=true;const cb=$("checkVerifiedBtn");if(cb)cb.hidden=true;}

function goAccountTab(){try{if(typeof window.go==="function")window.go("account");}catch(e){}}

/* 인증 링크가 열린 창(새 창·Gmail 인앱 브라우저 포함): #access_token=... 복귀 */
function completeAuthReturn(s){
 pendingAuthReturn=false;
 welcomeMsg="이메일 인증이 완료되었습니다! 바로 이용하시거나 원래 창에서 로그인해 주세요.";
 verifyMsg="";
 if(verifyPollTimer){clearInterval(verifyPollTimer);verifyPollTimer=null;}
 clearPendingVerify();
 try{history.replaceState(null,"",window.location.pathname);}catch(e){}
 goAccountTab();
 showAuthPane("login");
 showSession();
}

/* ── 원래 회원가입 창에서 인증 완료 자동 감지 (2.5초 폴링, 최대 10분) ── */
function clearPendingVerify(){try{localStorage.removeItem(VERIFY_PENDING_KEY)}catch(e){}}
function loadPendingVerify(){try{const p=JSON.parse(localStorage.getItem(VERIFY_PENDING_KEY)||"null");if(p&&p.u&&p.t)return p}catch(e){}return null}
function savePendingVerify(username){try{localStorage.setItem(VERIFY_PENDING_KEY,JSON.stringify({u:username,t:Date.now()}))}catch(e){}}
function stopVerifyPolling(){if(verifyPollTimer){clearInterval(verifyPollTimer);verifyPollTimer=null;}}

async function isEmailVerified(username){
 if(!client||!username)return false;
 try{
  const {data,error}=await client.rpc("ieum_email_for_username",{p_username:username});
  return !error&&!!data;
 }catch(e){return false}
}

function finishVerified(username){
 stopVerifyPolling();
 clearPendingVerify();
 verifyMsg="이메일 인증이 완료되었습니다! 로그인하시면 바로 사용하실 수 있습니다.";
 linkError="";
 welcomeMsg="";
 hideVerifyButtons();
 showAuthPane("login");
 const lu=$("loginUser");if(lu)lu.value=username;
 status(verifyMsg,"ok");
 const lp=$("loginPass");if(lp)lp.focus();
}

async function pollVerifyTick(){
 if(!verifyUsername)return;
 if(session){stopVerifyPolling();return}
 if(Date.now()-verifyPollStart>VERIFY_POLL_MAX_MS){
  stopVerifyPolling();
  status("인증 확인 시간이 초과되었습니다. Gmail에서 인증 링크를 누른 뒤 '인증 완료 확인' 버튼을 눌러 주세요.","err");
  return;
 }
 if(await isEmailVerified(verifyUsername))finishVerified(verifyUsername);
}

function startVerifyPolling(username,startedAt){
 stopVerifyPolling();
 verifyUsername=username;
 verifyPollStart=startedAt||Date.now();
 const cb=$("checkVerifiedBtn");if(cb)cb.hidden=false;
 if(Date.now()-verifyPollStart>VERIFY_POLL_MAX_MS)return;
 verifyPollTimer=setInterval(pollVerifyTick,VERIFY_POLL_MS);
}

function resumeVerifyPending(){
 const p=loadPendingVerify();if(!p)return;
 if(Date.now()-p.t>24*3600*1000){clearPendingVerify();return}
 verifyUsername=p.u;
 const su=$("signupUser");if(su&&!su.value)su.value=p.u;
 const cb=$("checkVerifiedBtn");if(cb)cb.hidden=false;
 startVerifyPolling(p.u,p.t);
}

window.checkVerified=async function(){
 if(!configured())return;
 const username=(verifyUsername||($("signupUser")?$("signupUser").value.trim().toLowerCase():""));
 if(!username)return status("아이디를 먼저 입력해 주세요.","err");
 status("인증 완료 여부를 확인하는 중…");
 if(await isEmailVerified(username)){
  finishVerified(username);
  return;
 }
 status("아직 이메일 인증이 완료되지 않았습니다. Gmail 받은편지함에서 인증 링크를 누른 뒤 다시 시도해 주세요.","err");
 verifyUsername=username;
 const p=loadPendingVerify();
 if(!p||p.u!==username){savePendingVerify(username);verifyPollStart=Date.now();}
 else verifyPollStart=p.t;
 if(!verifyPollTimer&&Date.now()-verifyPollStart<=VERIFY_POLL_MAX_MS)verifyPollTimer=setInterval(pollVerifyTick,VERIFY_POLL_MS);
};

window.showAuthPane=function(name){
 const login=name!=="signup";
 const lp=$("loginPane"),sp=$("signupPane"),sl=$("subLogin"),ss=$("subSignup");
 if(lp)lp.hidden=!login; if(sp)sp.hidden=login;
 if(sl)sl.classList.toggle("active",login); if(ss)ss.classList.toggle("active",!login);
 if(!session)status(linkError||verifyMsg||(login?"아이디와 비밀번호로 로그인하세요.":"가입 후 Gmail로 받은 인증 링크를 클릭해 주세요."),linkError?"err":(verifyMsg?"ok":""));
};

function showSession(){
 const panes=$("authPanes"), acc=$("authAccount");
 if(!session){
  if(panes)panes.hidden=false;
  if(acc)acc.hidden=true;
  status(linkError||verifyMsg||"아이디와 비밀번호로 로그인하세요.",linkError?"err":(verifyMsg?"ok":""));
  try{renderQna()}catch(e){}
  return;
 }
 const name=(session.user.user_metadata&&session.user.user_metadata.username)||session.user.email;
 if(panes)panes.hidden=true;
 if(acc)acc.hidden=false;
 const nm=$("accountName"); if(nm)nm.textContent=name+"님 로그인됨";
 status(welcomeMsg||name+"님 로그인되었습니다.","ok");
 saveStatus(saveInFlight?"저장 중…":"자동 저장 켜짐");
 try{renderQna()}catch(e){}
}

window.checkUsername=async function(){
 if(!configured())return;
 const el=$("usernameCheck"), u=$("signupUser").value.trim().toLowerCase();
 usernameChecked=false;
 if(!/^[a-z0-9_]{4,20}$/.test(u)){el.className="field-msg err";el.textContent="영문 소문자·숫자·밑줄 4~20자로 입력하세요.";return}
 el.className="field-msg";el.textContent="확인 중…";
 let {data,error}=await client.rpc("ieum_username_available",{p_username:u});
 usernameChecked=!error&&data===true;
 el.className="field-msg "+(usernameChecked?"ok":"err");
 el.textContent=error?"중복 확인에 실패했습니다.":(usernameChecked?"사용 가능한 아이디입니다.":"이미 사용 중인 아이디입니다.");
};

window.signup=async function(){
 if(!configured())return;
 linkError="";verifyMsg="";stopVerifyPolling();
 const username=$("signupUser").value.trim().toLowerCase(), email=$("signupEmail").value.trim().toLowerCase(), password=$("signupPass").value;
 if(!/^[a-z0-9_]{4,20}$/.test(username))return status("아이디를 확인해 주세요. (영문 소문자·숫자·밑줄 4~20자)","err");
 if(!usernameChecked)return status("아이디 중복 확인을 먼저 해 주세요.","err");
 if(!/^[^@\s]+@gmail\.com$/i.test(email))return status("Gmail 주소를 입력해 주세요.","err");
 if(password.length<8)return status("비밀번호는 8자 이상이어야 합니다.","err");
 const password2=$("signupPass2")?$("signupPass2").value:"";
 if(password!==password2){
  const pm=$("passMatch");if(pm){pm.textContent="비밀번호가 일치하지 않습니다.";pm.className="field-msg err"}
  return status("비밀번호가 일치하지 않습니다. 비밀번호 확인 칸을 다시 입력해 주세요.","err");
 }
 status("인증 메일을 보내는 중…");
 let {data:ok,error:ce}=await client.rpc("ieum_username_available",{p_username:username});
 if(ce||ok!==true)return status("아이디를 다시 확인해 주세요.","err");
 const {data,error}=await client.auth.signUp({email,password,options:{data:{username},emailRedirectTo:location.origin+location.pathname}});
 if(error)return status(errMsg(error),"err");
 if(data.session){session=data.session;showSession();return}
 if(data.user&&Array.isArray(data.user.identities)&&data.user.identities.length===0){
  return status("이미 가입된 Gmail 주소입니다. 로그인하거나 다른 Gmail을 사용해 주세요.","err");
 }
 markMailSent();
 status(email+"로 인증 메일을 보냈습니다. Gmail에서 인증 링크를 누르면 이 창에서 자동으로 확인됩니다.","ok");
 const rb=$("resendBtn");if(rb)rb.hidden=false;
 savePendingVerify(username);
 startVerifyPolling(username);
};

window.resend=async function(){
 if(!configured())return;
 linkError="";
 const email=$("signupEmail").value.trim().toLowerCase();
 if(!/^[^@\s]+@gmail\.com$/i.test(email))return status("Gmail 주소를 먼저 입력해 주세요.","err");
 const {error}=await client.auth.resend({type:"signup",email});
 if(error)return status(errMsg(error),"err");
 markMailSent();
 status(email+"로 인증 메일을 다시 보냈습니다. Gmail에서 인증 링크를 누르면 이 창에서 자동으로 확인됩니다.","ok");
 const username=(verifyUsername||($("signupUser")?$("signupUser").value.trim().toLowerCase():""));
 if(username){savePendingVerify(username);startVerifyPolling(username);}
};

window.login=async function(){
 if(!configured())return;
 linkError="";
 const username=$("loginUser").value.trim().toLowerCase(), password=$("loginPass").value;
 if(!username||!password)return status("아이디와 비밀번호를 입력해 주세요.","err");
 status("로그인 중…");
 const {data:email,error:le}=await client.rpc("ieum_email_for_username",{p_username:username});
 if(le||!email)return status("아이디 또는 비밀번호가 올바르지 않습니다.","err");
 const {data,error}=await client.auth.signInWithPassword({email,password});
 if(error)return status("아이디 또는 비밀번호가 올바르지 않습니다.","err");
 session=data.session;
 $("loginPass").value="";
 welcomeMsg="";verifyMsg="";linkError="";
 stopVerifyPolling();clearPendingVerify();
 qStatus("");
 showSession();
 await pullCloud();
};

window.logout=async function(){
 if(!client)return;
 clearTimeout(saveTimer);
 const {error}=await client.auth.signOut();
 if(error)return status("로그아웃 실패: "+error.message,"err");
 session=null;
 welcomeMsg="";verifyMsg="";pendingAuthReturn=false;stopVerifyPolling();qStatus("");
 showSession();
 showAuthPane("login");
};

function payloadNow(){try{return window.ieumCollectData?window.ieumCollectData():null}catch(e){return null}}

window.ieumScheduleSave=function(){
 if(!session)return;
 clearTimeout(saveTimer);
 saveStatus("저장 중…");
 saveTimer=setTimeout(pushCloud,900);
};

async function pushCloud(){
 if(!session)return;
 if(saveInFlight){saveQueued=true;return}
 const payload=payloadNow(); if(!payload)return;
 const uid=session.user.id;
 saveInFlight=(async()=>{
  const {error}=await client.from("student_data").upsert({user_id:uid,payload,updated_at:new Date().toISOString()},{onConflict:"user_id"});
  if(error)saveStatus("저장 실패: "+error.message);
  else saveStatus("자동 저장됨 · "+fmtTime(new Date()));
 })();
 await saveInFlight; saveInFlight=null;
 if(saveQueued){saveQueued=false;pushCloud();}
}

async function pullCloud(){
 if(!session||pulling)return;
 pulling=true;
 try{
  const {data,error}=await client.from("student_data").select("payload").eq("user_id",session.user.id).maybeSingle();
  if(error){saveStatus("불러오기 실패: "+error.message);return}
  if(!data||!data.payload){saveStatus("자동 저장 켜짐 · 입력하면 자동으로 저장됩니다.");return}
  try{if(window.ieumApplyData)window.ieumApplyData(data.payload);}catch(e){}
  saveStatus("저장된 내용을 불러왔습니다 · 자동 저장됨");
 }finally{pulling=false}
}

/* ── 질문·답변 게시판 ── */
function qesc(s){return String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function qDate(iso){try{const d=new Date(iso);const p=n=>String(n).padStart(2,"0");return d.getFullYear()+"."+p(d.getMonth()+1)+"."+p(d.getDate())+" "+p(d.getHours())+":"+p(d.getMinutes())}catch(e){return ""}}
function qStatus(msg,kind){const el=$("qnaStatus");if(!el)return;if(!msg){el.hidden=true;el.textContent="";el.className="auth-status";return}el.hidden=false;el.textContent=msg;el.className="auth-status"+(kind?" "+kind:"")}
function myName(){return (session&&((session.user.user_metadata&&session.user.user_metadata.username)||session.user.email))||""}

function renderQna(){
 const list=$("qnaList"); if(!list) return;
 const logged=!!session;
 const notice=$("qnaLoginNotice"), formWrap=$("qnaFormWrap");
 if(notice)notice.hidden=logged;
 if(formWrap)formWrap.hidden=!logged;
 if(!qnaLoaded){list.innerHTML="<p class=\"muted\">질문을 불러오는 중…</p>";return}
 if(!qnaQuestions.length){list.innerHTML="<p class=\"muted\">아직 질문이 없습니다. 첫 질문을 남겨 보세요.</p>";return}
 const byQ={};
 qnaAnswers.forEach(a=>{(byQ[a.question_id]=byQ[a.question_id]||[]).push(a)});
 list.innerHTML=qnaQuestions.map(q=>{
  const ans=(byQ[q.id]||[]);
  const mine=logged&&session.user.id===q.user_id;
  const ansHtml=ans.length?ans.map(a=>{
   const amine=logged&&session.user.id===a.user_id;
   return "<div class=\"a-item\"><div class=\"q-meta\">답변 · "+qesc(a.username)+" · "+qDate(a.created_at)+(amine?" <button class=\"linkbtn danger\" onclick=\"ieumDeleteAnswer("+a.id+")\">삭제</button>":"")+"</div><div class=\"q-body\">"+qesc(a.body)+"</div></div>";
  }).join(""):"<div class=\"q-meta\">아직 답변이 없습니다.</div>";
  const answerForm=logged?"<div class=\"q-answer-form\"><textarea id=\"qnaAns"+q.id+"\" maxlength=\"2000\" placeholder=\"답변을 입력하세요\"></textarea><button onclick=\"ieumAnswerQuestion("+q.id+")\">답변 달기</button></div>":"";
  return "<div class=\"q-item\"><div class=\"q-head\"><span class=\"pill\">"+qesc(q.category)+"</span><span class=\"q-title\">"+qesc(q.title)+"</span></div>"+
   "<div class=\"q-meta\">"+qesc(q.username)+" · "+qDate(q.created_at)+(mine?" <button class=\"linkbtn danger\" onclick=\"ieumDeleteQuestion("+q.id+")\">삭제</button>":"")+"</div>"+
   "<div class=\"q-body\">"+qesc(q.body)+"</div>"+
   "<div class=\"q-answers\">"+ansHtml+answerForm+"</div></div>";
 }).join("");
}

async function loadQna(){
 if(!client)return;
 try{
  const [qr,ar]=await Promise.all([
   client.from("questions").select("*").order("created_at",{ascending:false}),
   client.from("answers").select("*").order("created_at",{ascending:true})
  ]);
  if(qr.error||ar.error){qnaLoaded=true;renderQna();qStatus("질문을 불러오지 못했습니다: "+((qr.error||ar.error).message||""),"err");return}
  qnaQuestions=qr.data||[]; qnaAnswers=ar.data||[]; qnaLoaded=true; renderQna();
 }catch(e){qnaLoaded=true;renderQna();qStatus("질문을 불러오지 못했습니다.","err");}
}

window.ieumReloadQna=function(){return loadQna()};

window.ieumAskQuestion=async function(){
 if(!client)return;
 if(!session)return qStatus("로그인하면 질문을 남길 수 있습니다.","err");
 const category=$("qnaCategory")?$("qnaCategory").value:"";
 const title=($("qnaTitle")?$("qnaTitle").value:"").trim(), body=($("qnaBody")?$("qnaBody").value:"").trim();
 if(!category)return qStatus("질문 분류를 선택해 주세요.","err");
 if(title.length<2)return qStatus("질문 제목을 2자 이상 입력해 주세요.","err");
 if(!body)return qStatus("질문 내용을 입력해 주세요.","err");
 qStatus("질문을 올리는 중…");
 const {error}=await client.from("questions").insert({user_id:session.user.id,username:myName(),category:category,title:title,body:body});
 if(error)return qStatus("질문 등록 실패: "+error.message,"err");
 $("qnaTitle").value=""; $("qnaBody").value="";
 qStatus("질문이 등록되었습니다.","ok");
 await loadQna();
};

window.ieumAnswerQuestion=async function(qid){
 if(!client)return;
 if(!session)return qStatus("로그인하면 답변을 남길 수 있습니다.","err");
 const t=$("qnaAns"+qid), body=t?t.value.trim():"";
 if(!body)return qStatus("답변 내용을 입력해 주세요.","err");
 qStatus("답변을 올리는 중…");
 const {error}=await client.from("answers").insert({question_id:qid,user_id:session.user.id,username:myName(),body:body});
 if(error)return qStatus("답변 등록 실패: "+error.message,"err");
 qStatus("답변이 등록되었습니다.","ok");
 await loadQna();
};

window.ieumDeleteQuestion=async function(qid){
 if(!client||!session)return;
 if(!window.confirm("이 질문과 달린 답변을 모두 삭제할까요?"))return;
 const {error}=await client.from("questions").delete().eq("id",qid);
 if(error)return qStatus("삭제 실패: "+error.message,"err");
 qStatus("질문이 삭제되었습니다.","ok");
 await loadQna();
};

window.ieumDeleteAnswer=async function(aid){
 if(!client||!session)return;
 if(!window.confirm("이 답변을 삭제할까요?"))return;
 const {error}=await client.from("answers").delete().eq("id",aid);
 if(error)return qStatus("삭제 실패: "+error.message,"err");
 qStatus("답변이 삭제되었습니다.","ok");
 await loadQna();
};

window.addEventListener("DOMContentLoaded",init);
})();
