import {TXT} from './i18n.js';
import {createUiState} from './src/core/state.js';
import {SENT,DICT,MEAN} from './data.js';
import {fsrs} from './src/domain/fsrs.js';
import {isQuizAnswerCorrect, makeMissingPattern, scrambleWord} from './src/domain/quiz.js';
import {calculateStreak, calculateXp, calculateLevel, countTodayWords, buildDailyStats, buildWeeklyStats, buildActivityCounts, countSessionKinds, getAchievements, collectSlowWords, collectHardWords, summarizeListSessions, buildFamilyLeaderboard} from './src/domain/statistics.js';
// ===== Paste your Firebase web config here to enable Google sign-in + sync (see README) =====
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA3tvQz1WI-nvbhptwPiYs0gO_dnld1dMw",
  authDomain: "spelling-app-cd3e8.firebaseapp.com",
  projectId: "spelling-app-cd3e8",
  storageBucket: "spelling-app-cd3e8.firebasestorage.app",
  messagingSenderId: "540387759551",
  appId: "1:540387759551:web:7fc9233f3bbd13a2f77d0a",
  measurementId: "G-SBC8N65Q0P"
};

const $=s=>document.querySelector(s),DAY=864e5,IV=[0,1,2,4,8,16];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9),day=t=>new Date(t).toLocaleDateString('en-CA');

// ===== i18n: fa (source) / en / ru / zh =====
const LANGS={fa:'فارسی',en:'English',ru:'Русский',zh:'中文'},LOC={fa:'fa-IR',en:'en-GB',ru:'ru-RU',zh:'zh-CN'};
let lang=localStorage.getItem('sp_lang')||'fa';

const TRM={},TRE={};
const SPL=l=>l.split(/(?<!\\)\|/).map(x=>x.replace(/\\\|/g,'|'));
TXT.trim().split('\n').forEach(l=>{const p=SPL(l);['en','ru','zh'].forEach((k,i)=>{(TRM[k]=TRM[k]||{})[p[0]]=p[i+1]})});
Object.keys(TRM).forEach(k=>{TRE[k]=new RegExp(Object.keys(TRM[k]).sort((a,b)=>b.length-a.length).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g')});
const STRIP=/[\uE000\uE001]/g,U=x=>'\uE000'+esc(String(x??'').replace(STRIP,''))+'\uE001';
const tr=x=>{
  if(!x)return x;x=String(x);if(lang==='fa')return x.replace(STRIP,'');
  const m=TRM[lang],re=TRE[lang],f=t=>t.replace(re,y=>m[y]);
  return x.split('\uE000').map((seg,i)=>{if(!i)return f(seg);const j=seg.indexOf('\uE001');return j<0?f(seg):seg.slice(0,j)+f(seg.slice(j+1))}).join('');
};
{const _a=window.alert.bind(window),_c=window.confirm.bind(window),_p=window.prompt.bind(window);
 window.alert=m=>_a(tr(m));window.confirm=m=>_c(tr(m));window.prompt=(m,d)=>_p(tr(m),d)}
function toast(m){let e=document.getElementById('toast');if(!e){e=document.createElement('div');e.id='toast';e.style.cssText='position:fixed;bottom:70px;left:12px;right:12px;background:#222;color:#fff;padding:10px;border-radius:10px;text-align:center;z-index:9';document.body.appendChild(e)}
  e.textContent=tr(m);e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>{e.hidden=true},3000)}
const uiState=createUiState();
addEventListener('beforeinstallprompt',e=>{e.preventDefault();uiState.installPrompt=e;if(view==='home')render()});
addEventListener('appinstalled',()=>{uiState.installPrompt=null;if(view==='home')render()});
addEventListener('popstate',e=>{const st=e.state;view=st&&st.view?st.view:'home';if(st&&st.lid)lid=st.lid;if(view==='quiz')view='home';render(true)});
const csvq=x=>'"'+String(x).replace(/"/g,'""')+'"';
function csvRow(ln){const o=[];let c='',q=false,d=null;
  for(let i=0;i<ln.length;i++){const ch=ln[i];
    if(q){if(ch==='"'){if(ln[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}
    else if(ch==='"')q=true;
    else if(',;\t'.includes(ch)&&(d===null||d===ch)){d=ch;o.push(c);c=''}
    else c+=ch}
  o.push(c);return o.map(x=>x.trim())}
const mlang=()=>{const m=cfg().mlang||'auto';return m==='auto'?lang:m};
let SYNC={last:0,err:false},PCH=null;
function drawShare(){let e=$('#sheet');if(!e){e=document.createElement('div');e.id='sheet';e.dataset.a='closesheet';document.body.appendChild(e)}
  e.innerHTML=tr(`<div class=sh data-a=noop><b>کلمه‌های پیداشده در متن اشتراکی (${uiState.sharedWords.length} کلمه) را به کدام لیست اضافه کنم؟</b><div class=row>${lists().map(l=>`<button class=sec data-a=shpick data-v="${l.id}">${U(l.name)}</button>`).join('')}<button data-a=shpick data-v=new>لیست جدید</button></div><button class="cta sec" data-a=closesheet>بستن</button></div>`);e.hidden=false}
function handleShareText(txt){const ws=[...new Set((String(txt||'').match(/[A-Za-z][A-Za-z'-]+/g)||[]).map(x=>x.toLowerCase()))].slice(0,200);if(!ws.length)return false;uiState.sharedWords=ws;drawShare();return true}
function undoToast(m,fn){toast(m);const e=document.getElementById('toast'),b=document.createElement('button');b.textContent=tr('بازگردانی');b.style.cssText='padding:4px 12px;min-height:30px;background:#fff;color:#222';b.onclick=()=>{fn();e.hidden=true};e.appendChild(b);clearTimeout(toast.t);toast.t=setTimeout(()=>{e.hidden=true},8000)}
// ===== Data: key -> {v, u}. Keys: L_<id> list, S_<date> sessions, P progress, C settings =====
let ns='guest',D={},view='home',lid=null,Q=null,user=null,cloud=null,cur=null,tmr=null,INBOX=[];
const K=n=>'sp2_'+n;
function loadNS(n){ns=n;try{D=JSON.parse(localStorage.getItem(K(n)))||{}}catch(e){D={}}}
const persist=()=>localStorage.setItem(K(ns),JSON.stringify(D));
let pf=localStorage.getItem('sp_pf')||'';
const bk=k=>(pf?pf+'.':'')+k;
const get=(k,raw)=>D[raw?k:bk(k)]?.v, getL=id=>get('L_'+id);
const profiles=()=>[{id:'',name:'پروفایل اصلی'},...(get('PF',1)||[])];
const lists=()=>Object.keys(D).filter(k=>k.startsWith(bk('L_'))&&D[k].v).map(k=>D[k].v).sort((a,b)=>a.c-b.c);
const sessions=(p=pf)=>Object.keys(D).filter(k=>k.startsWith((p?p+'.':'')+'S_')).flatMap(k=>D[k].v||[]);
const cfg=()=>({rate:.85,n:0,cs:false,goal:20,style:'listen',t:0,spell:'uk',theme:'auto',dys:false,fx:true,bee:false,fs:1,ms:3,lives:1,pin:'',lb:false,lbn:'',voice:'',mlang:'auto',alg:'fsrs',ret:.9,atr:true,okm:'✅ درسته!',badm:'❌ غلط',...get('C')});
const timers={};
function put(k,v,raw){
  if(!raw)k=bk(k);
  D[k]={v,u:Math.max(Date.now(),(D[k]?.u||0)+1)};persist();
  if(cloud&&user){clearTimeout(timers[k]);timers[k]=setTimeout(()=>{delete timers[k];push(k)},/(^|\.)(P$|L_)/.test(k)?4000:300)}
}
const push=k=>{if(cloud&&user&&D[k])cloud.push(k,D[k])};
function flush(){Object.keys(timers).forEach(k=>{clearTimeout(timers[k]);delete timers[k];push(k)})}
addEventListener('visibilitychange',()=>document.hidden&&flush());addEventListener('pagehide',flush);

function migrate(){ // v1 -> v2 (same browser)
  if(localStorage.getItem(K('guest'))||!localStorage.getItem('sp_v1'))return;
  try{const o=JSON.parse(localStorage.getItem('sp_v1')),t=Date.now();
    o.lists.forEach(l=>D['L_'+l.id]={u:t,v:{id:l.id,name:l.name,c:t,words:l.words.map(w=>({t:w.t,tr:'',miss:w.miss||0,pend:!!w.pend,box:0,due:0}))}});
    o.sessions.forEach(s=>{const k='S_'+day(s.d);(D[k]=D[k]||{u:t,v:[]}).v.push(s)});
    if(o.progress)D.P={u:t,v:{...o.progress,i:o.progress.i}};persist()}catch(e){}
}

// ===== Dictionary (free API): British audio, definition, example =====
const dc=JSON.parse(localStorage.getItem('sp_dict')||'{}'),pend=new Set();
function info(w){
  w=w.toLowerCase();if(w.includes(' '))return null;if(w in dc){if(dc[w]&&dc[w].a&&aud[w]===undefined)mk(w,dc[w].a);return dc[w]}
  if(!pend.has(w)){pend.add(w);
    fetch('https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(w)).then(r=>r.ok?r.json():null).then(j=>{
      let a=null,x=null,d=null;
      if(j&&j[0]){const ph=j.flatMap(e=>e.phonetics||[]).filter(p=>p.audio);a=(ph.find(p=>/-uk\./.test(p.audio))||{}).audio||null;
        const df=j.flatMap(e=>e.meanings||[]).flatMap(m=>m.definitions||[]);x=(df.find(z=>z.example)||{}).example||null;d=df[0]?.definition||null}
      dc[w]={a,x,d};pend.delete(w);if(a)mk(w,a);localStorage.setItem('sp_dict',JSON.stringify(dc))
    }).catch(()=>pend.delete(w))}
}
const aud={};let voiceEn=null,AC;
function mk(w,a){const o=new Audio(a.startsWith('//')?'https:'+a:a);o.preload='auto';o.onerror=()=>{aud[w]=null};aud[w]=o}
function pickVoice(){const v=speechSynthesis.getVoices(),pv=cfg().voice;voiceEn=(pv&&v.find(x=>x.voiceURI===pv))||v.find(x=>x.lang.replace('_','-')==='en-GB')||v.find(x=>x.lang.startsWith('en'))||null}
if('speechSynthesis' in window){pickVoice();speechSynthesis.onvoiceschanged=pickVoice}
function tts(t,r){
  if(!('speechSynthesis' in window)){toast('مرورگر شما پخش صدا را پشتیبانی نمی‌کند');return}
  const go=()=>{const u=new SpeechSynthesisUtterance(t);u.lang='en-GB';u.rate=r||cfg().rate;if(voiceEn)u.voice=voiceEn;
    u.onerror=e=>{if(e.error!=='interrupted'&&e.error!=='canceled')toast('صدا پخش نشد؛ صدای دستگاه و کلید بی‌صدا را بررسی کن')};
    speechSynthesis.resume();speechSynthesis.speak(u)};
  if(speechSynthesis.speaking||speechSynthesis.pending){speechSynthesis.cancel();setTimeout(go,120)}else go();
}
function say(w){
  if(cur){cur.pause();cur=null}
  const rr=recs[String(w).toLowerCase()];if(rr){cur=new Audio(rr);cur.play().catch(()=>tts(w));return}
  const a=aud[String(w).toLowerCase()];
  if(a&&a.readyState>=3){if('speechSynthesis' in window)speechSynthesis.cancel();a.currentTime=0;cur=a;a.play().catch(()=>tts(w));return}
  tts(w);
}

// ===== Cloud sync: one Firestore doc per item (free tier friendly) =====
async function initCloud(){
  if(!FIREBASE_CONFIG)return;
  const B='https://www.gstatic.com/firebasejs/10.12.2/';
  const [{initializeApp},A,F]=await Promise.all([import(B+'firebase-app.js'),import(B+'firebase-auth.js'),import(B+'firebase-firestore.js')]);
  const app=initializeApp(FIREBASE_CONFIG),auth=A.getAuth(app),db=F.getFirestore(app);let unsub,unsubIn;
  cloud={
    login:async()=>{const p=new A.GoogleAuthProvider();try{await A.signInWithPopup(auth,p)}catch(e){if(/popup|operation-not-supported/.test(e.code))A.signInWithRedirect(auth,p);else alert(e.message)}},
    logout:()=>A.signOut(auth),
    send:(to,p)=>F.addDoc(F.collection(db,'shares'),{to,fromUid:user.uid,from:user.email,name:p.name,words:p.words,status:'pending',at:Date.now()}),
    drop:id=>F.deleteDoc(F.doc(db,'shares',id)).catch(console.error),
    pub:o=>F.setDoc(F.doc(db,'boards',user.uid),o).catch(console.error),
    board:()=>F.getDocs(F.query(F.collection(db,'boards'),F.orderBy('w7','desc'),F.limit(20))),
    chNew:o=>F.addDoc(F.collection(db,'challenges'),o),
    chGet:id=>F.getDoc(F.doc(db,'challenges',id)),
    chScore:(id,o)=>F.updateDoc(F.doc(db,'challenges',id),{['scores.'+user.uid]:o}),
    push:(k,d)=>F.setDoc(F.doc(db,'users',user.uid,'items',k),{v:JSON.stringify(d.v),u:d.u}).then(()=>{SYNC.last=Date.now();SYNC.err=false}).catch(e=>{SYNC.err=true;console.error(e)})
  };
  A.getRedirectResult(auth).catch(()=>{});
  A.onAuthStateChanged(auth,u=>{
    if(unsub){unsub();unsub=null}
    if(unsubIn){unsubIn();unsubIn=null}
    if(u){
      const guest=ns==='guest'?D:{};user=u;loadNS(u.uid);
      for(const k in guest)if(!D[k]||D[k].u<guest[k].u)D[k]=guest[k];
      persist();localStorage.removeItem(K('guest'));
      if(PCH){const id=PCH;PCH=null;setTimeout(()=>H.chstart(id),600)}
      unsubIn=F.onSnapshot(F.query(F.collection(db,'shares'),F.where('to','==',u.email)),sn=>{INBOX=sn.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.status==='pending');if(view==='home')render()},()=>{});
      unsub=F.onSnapshot(F.collection(db,'users',u.uid,'items'),snap=>{
        if(snap.metadata.hasPendingWrites)return;SYNC.last=Date.now();SYNC.err=false;
        let ch=false;const seen={};
        snap.forEach(d=>{const r=d.data();seen[d.id]=r.u;if(!D[d.id]||r.u>D[d.id].u){D[d.id]={v:JSON.parse(r.v),u:r.u};ch=true}});
        for(const k in D)if(seen[k]===undefined||D[k].u>seen[k])push(k);
        if(ch){persist();if(view!=='quiz')render()}
      });
    }else{user=null;Q=null;INBOX=[];view='home';loadNS('guest')}
    if(view!=='quiz')render();
  });
}

// ===== Views =====
const acct=()=>!FIREBASE_CONFIG?`<small>حالت محلی: برای همگام‌سازی README را ببین</small>`
  :user?`<small>${esc(user.email)} · همگام‌سازی فعال${SYNC.err?' ⚠️ خطا در همگام‌سازی':SYNC.last?' · آخرین همگام‌سازی '+new Date(SYNC.last).toLocaleTimeString(LOC[lang],{hour:'2-digit',minute:'2-digit'}):''}</small> <button class=link data-a=logout>خروج</button>`
  :`<button class=sec data-a=login>ورود با Google برای همگام‌سازی</button>`;
function streak(){return calculateStreak(sessions(),Date.now(),day,DAY)}
const xp=(p=pf)=>calculateXp(sessions(p)),lvl=calculateLevel;
const todayWords=()=>countTodayWords(sessions(),Date.now(),day);
const ring=(p,z=76)=>`<svg width=${z} height=${z} viewBox="0 0 36 36" aria-hidden=true><circle cx=18 cy=18 r=15.5 fill=none stroke="rgba(255,255,255,.28)" stroke-width=4 /><circle cx=18 cy=18 r=15.5 fill=none stroke=#fff stroke-width=4 stroke-linecap=round stroke-dasharray="${Math.min(100,p)*.974} 97.4" transform="rotate(-90 18 18)"/></svg>`;
function home(){
  const c=cfg(),p=get('P'),pl=p&&(p.listId==='*'?{name:'تمرین هدفمند'}:getL(p.listId)),tw=todayWords(),now=Date.now(),
    dueAll=lists().reduce((a,l)=>a+l.words.filter(w=>w.due<=now).length,0),
    nb=lists().length&&now-(+localStorage.getItem('sp_bk')||0)>14*864e5,pc=Math.round(Math.min(100,tw/c.goal*100)),
    pn=(profiles().find(x=>x.id===pf)||{}).name;
  return `<div class=row style="justify-content:space-between;margin:0 0 10px;flex-wrap:nowrap"><span class=chip>🔥 ${streak()} روز پیاپی</span><select id=lng class=mini aria-label="زبان">${Object.entries(LANGS).map(([k,n])=>`<option value=${k} ${k===lang?'selected':''}>${n}</option>`).join('')}</select></div>
  <div class=hero><div style="position:relative;flex:none">${ring(pc)}<b class=rc>${pc}٪</b></div><div style="flex:1;min-width:0"><div class=mut2>${pf?U(pn):esc(pn)}</div><div style="font-size:21px;font-weight:800">⭐ سطح ${lvl(xp())}</div><small>امروز ${tw} از ${c.goal} کلمه · ${xp()} امتیاز</small></div></div>
  <div class=row style="flex-wrap:nowrap;margin:10px 0"><select id=pfs class=mini style="flex:1;border-radius:12px">${profiles().map(x=>`<option value="${esc(x.id)}" ${x.id===pf?'selected':''}>${esc(x.name)}</option>`).join('')}</select><button class=sec data-a=addpf aria-label="افزودن">＋</button>${pf?`<button class=sec data-a=delpf aria-label="حذف">🗑</button>`:''}</div>
  <div class=card style="padding:10px 14px">${acct()}</div>
  ${INBOX.length?`<div class=card><b>📨 لیست‌های دریافتی (${INBOX.length})</b>${INBOX.map(x=>`<div class=w><span><b dir=auto>${U(x.name)}</b><br><small dir=ltr>${esc(x.from)} · ${x.words.length} کلمه</small></span><span><button data-a=accept data-v="${x.id}">قبول</button> <button class=sec data-a=decline data-v="${x.id}">رد</button></span></div>`).join('')}</div>`:''}
  ${pl?`<div class="card lc"><b>ادامه‌ی تمرین</b><br><small>«${U(pl.name)}» — ${p.i+1} از ${p.words.length}</small><button class=cta data-a=resume>ادامه</button></div>`:''}
  ${uiState.installPrompt?`<div class=card>📲 نصب برنامه روی گوشی <button data-a=install>نصب</button></div>`:''}
  ${nb?`<div class=card>💾 مدتی است پشتیبان نگرفته‌ای. <button class=sec data-a=export>دانلود پشتیبان</button></div>`:''}
  ${dueAll?`<button class=cta data-a=plan>📅 برنامه‌ی امروز (${dueAll} کلمه)</button>`:''}${lists().length?`<button class="cta sec" data-a=daily>🎯 چالش روز</button>`:''}
  <h2>لیست‌ها</h2>
  ${lists().map(l=>{const pe=l.words.filter(w=>w.pend).length,du=l.words.filter(w=>w.due<=now).length,pr=l.words.length?l.words.filter(w=>w.box>=c.ms).length/l.words.length*100:0;
    return `<div class="card tap lc" style="border-inline-start-color:${l.col||'var(--pri)'}" data-a=open data-v="${l.id}"><div class=w style="border:0;padding:0"><b style="font-size:18px" dir=auto>${l.ic||'📚'} ${U(l.name)}</b><span class=mut>›</span></div><small>${l.words.length} کلمه${pe?` · ${pe} اشتباه`:''}${du?` · ⏰ ${du}`:''}</small>${l.hw?`<br><small>📌 تا ${esc(l.hw.d)} · حداقل ${l.hw.p}٪ ${hwOk(l)?'✅':(l.hw.d<day(now)?'⏰ گذشته':'')}</small>`:''}<div class=pg style="margin-top:10px"><i style="width:${pr}%"></i></div></div>`}).join('')||`<div class="card center"><div style="font-size:46px">📚</div><b>هنوز لیستی نداری.</b></div>`}
  <div class=card><div class=row style="flex-wrap:nowrap;margin:0"><input id=nl placeholder="نام لیست جدید"><button data-a=newlist style="white-space:nowrap">ساخت لیست</button></div></div>
  <details class=card><summary>پک‌های آماده</summary><div class=row>${Object.keys(PACKS).map(k=>`<button class=sec data-a=pack data-v="${k}">${PACKS[k][0]}</button>`).join('')}</div></details>`;
}
const COLS=['#4f46e5','#0ea5e9','#16a34a','#f59e0b','#ef4444','#ec4899','#8b5cf6','#14b8a6'],ICS=['📚','💼','🏠','🍎','⚽','🎵','✈️','🔬','🎨','🧠','🌍','💡'];

const sortedIdx=l=>{const ix=l.words.map((_,i)=>i);if(uiState.wordSort==='az')ix.sort((a,b)=>l.words[a].t.localeCompare(l.words[b].t));else if(uiState.wordSort==='hard')ix.sort((a,b)=>(l.words[b].miss||0)-(l.words[a].miss||0));return ix};
function listView(){
  const l=getL(lid);
  return `<button class=link data-a=open data-v="${l.id}">← بازگشت</button><input id=rn value="${esc(l.name)}">
  <div class=row>${COLS.map(c=>`<button class=sec data-a=col data-v="${c}" aria-label="${c}" style="background:${c};width:32px;min-height:32px;padding:0;border-radius:50%"></button>`).join('')}</div><div class=row>${ICS.map(i=>`<button class=sec data-a=ico data-v="${i}" style="padding:4px 9px;min-height:34px">${i}</button>`).join('')}</div>
  <h2>افزودن کلمه</h2><textarea id=aw dir=ltr placeholder="هر کلمه در یک خط، یا با کاما جدا کن.&#10;برای معنی فارسی: apple = سیب"></textarea>
  <div class=row><button data-a=addwords>افزودن</button><button class=sec data-a=share data-v="${l.id}">🔗 لینک اشتراک</button><button class=sec data-a=wsearch data-v="${l.id}">🔎 جدول کلمات</button><button class=sec data-a=hw data-v="${l.id}">📌 تکلیف</button>${l.words.length&&l.words.every(w=>w.box>=cfg().ms)?`<button class=sec data-a=cert data-v="${l.id}">🏅 گواهی</button>`:''}<button class=sec data-a=sheet data-v="${l.id}">🖨 برگه‌ی تمرین</button><button class=sec data-a=copy data-v="${l.id}">📤 کپی به پروفایل</button><button class=sec data-a=automean data-v="${l.id}">🌐 معنی خودکار</button><button class=sec data-a=csv>📄 وارد کردن CSV</button><button class=sec data-a=ocr>📷 از عکس</button><input type=file id=of accept="image/*" hidden><input type=file id=cf accept=".csv,.txt,.tsv" hidden></div>
  <h2>کلمات (${l.words.length})</h2>
  <div class=row style="flex-wrap:nowrap;margin:0 0 6px"><input id=wq placeholder="جست‌وجو در کلمات این لیست"><select id=wsort style="width:auto"><option value="" ${uiState.wordSort===''?'selected':''}>به ترتیب افزودن</option><option value=az ${uiState.wordSort==='az'?'selected':''}>الفبایی</option><option value=hard ${uiState.wordSort==='hard'?'selected':''}>سخت‌ترین‌ها اول</option></select></div><div id=wl>
  ${sortedIdx(l).map(i=>{const w=l.words[i];return `<div class=w data-t="${esc(w.t.toLowerCase())}"><span dir=ltr>${esc(w.t)}${w.miss>=2?' 🔥':''}${w.tr?` <small dir=rtl>${U(w.tr)}</small>`:''}</span><span style="white-space:nowrap"><small dir=ltr>${esc(w.h||'')} ${w.miss?w.miss+'×':''}</small><button class=link data-a=sayw data-v="${i}" aria-label="پخش صدا">🔊</button><button class=link data-a=editword data-v="${i}">✏️</button><button class=link data-a=delword data-v="${i}" aria-label="حذف">✕</button></span></div>`}).join('')}</div>
  <div class=row><button class=sec data-a=del data-v="${l.id}">حذف کل لیست</button></div>`;
}
function quizView(){
  const q=Q,w=q.words[q.i],i=info(w),t=quizType(q,w),c=cfg(),pr=t==='practise',st=t==='lcwc'&&q.st&&!q.fb;
  const [A,B]=q.fb&&!q.ok?diff(w,q.val):['',''],tp=q.fb&&!q.ok?tip(w,q.k):'',hh=q.fb?homo(w):[],mp=q.fb?morph(w):[];
  return `<div class=qtop><button class=link data-a=home aria-label="خانه">✕</button><div class=pg style="flex:1"><i style="width:${q.i/q.words.length*100}%"></i></div><span class=chip>${q.i+1}/${q.words.length}${c.t&&!q.fb?` ⏱ <span id=tm>${c.t}</span>`:''}</span></div>
  <div class="card qcard${q.fb&&!q.ok?' shake':''}"><p class=mut style="margin:0">${pr?'تمرین':'آزمون'} · واژه ${q.i+1} از ${q.words.length}</p>
   <button class=play data-a=say aria-label="دوباره بشنو">🔊</button>
   <div class=row style="justify-content:center;margin:4px 0 8px"><button class=sec data-a=slow aria-label="پخش آهسته">🐢</button>${!q.fb&&t==='listen'&&i&&i.x?`<button class=sec data-a=sent>💬 جمله</button>`:''}${!q.fb?`<button class=sec data-a=hint>💡 حرف اول</button>`:''}</div>
   ${t==='cloze'?`<p dir=ltr style="font-size:19px">${esc(q.sx.replace(rx(w),'_____'))}</p>`:''}${t==='scramble'?`<p dir=ltr style="font-size:30px;letter-spacing:6px">${esc(q.sc)}</p>`:''}
   ${pr?`<div class=wd dir=ltr>${vow(w)}</div>${trOf(q,w)?`<p>${U(trOf(q,w))}</p>`:''}`:''}${t==='missing'?`<p dir=ltr style="font-size:30px;letter-spacing:4px">${esc(q.ms)}</p>`:''}
   ${st?`<div class="card wd" dir=ltr>${vow(w)}</div><button class=cta data-a=cover>پوشاندم؛ می‌نویسم</button>`:''}${t==='meaning'?`<p style="font-size:24px">${U(trOf(q,w))}</p>`:''}
   ${q.hint&&!q.fb?`<p dir=ltr class=mut>${esc(w[0])} …</p>`:''}
   <input id=ans dir=ltr lang=en autocomplete=off autocapitalize=none autocorrect=off spellcheck=false placeholder="Type the word" ${st?'style="display:none"':''} ${q.fb?`readonly value="${esc(q.val)}"`:''}>
   ${q.fb?`<div class="fbp ${q.ok?'ok':'bad'}"><b>${esc(q.ok?c.okm:c.badm)}</b>${q.ok?`<div class=wd dir=ltr>${esc(w)}</div>`:`<div class=wd dir=ltr>${A}</div><div dir=ltr class=mut>${B}</div>${q.am?'<small>این املای آمریکایی است؛ در حالت بریتانیایی غلط حساب می‌شود</small><br>':''}${q.kd?`<small>نوع اشتباه: ${q.kd}</small><br>`:''}<small dir=ltr>هجا (تقریبی): ${syl(w)}</small><br><canvas id=cv width=320 height=110 style="border:1.5px dashed var(--bd);border-radius:12px;touch-action:none;max-width:100%;margin-top:8px"></canvas><br><small>یک بار کلمه را با انگشت یا ماوس بنویس</small>`}${q.tr?`<p>${U(q.tr)}</p>`:''}${q.nt?`<p>📝 ${U(q.nt)}</p>`:''}${tp?`<p><small>💡 ${tp}</small></p>`:''}${hh.length?`<p><small>هم‌آوا: <span dir=ltr>${esc(hh.join(', '))}</span></small></p>`:''}${mp.length?`<p dir=ltr class=mut>🧩 ${esc(mp.join(' + '))}</p>`:''}${i&&i.d?`<small dir=ltr>${esc(i.d)}</small>`:''}</div>
   <div class=row style="justify-content:center;margin:0"><button class=sec data-a=mic>🎤 تلفظ کن</button><span id=mic></span></div><button class=cta data-a=next>${q.i+1<q.words.length?'بعدی':'پایان'}</button>`:`<button class=cta data-a=check ${st?'style="display:none"':''}>بررسی</button>`}</div>`;
}
function resultView(){
  const q=Q,ok=q.res.filter(r=>r.ok).length,n=q.res.length||1,pc=Math.round(ok/n*100),bad=q.res.filter(r=>!r.ok);
  return `<div class=hero style="flex-direction:column;text-align:center"><div style="position:relative">${ring(pc,120)}<b class=rc style="font-size:26px">${pc}٪</b></div><div style="font-size:22px;font-weight:800">${pc>=90?'🎉':pc>=60?'👍':'💪'} ${ok} از ${q.res.length}</div></div>
  <h2>نتیجه</h2><div class=card style="padding:6px 16px">${q.res.map(r=>r.ok?`<div class=w><span dir=ltr>⭐ ${esc(r.w)}</span></div>`:`<div class=w><b dir=ltr class=bad>${esc(r.w)}</b><small dir=ltr><s>${esc(r.a)}</s></small></div>`).join('')}</div>
  ${q.ch?'<h2>نتیجه‌ی چالش</h2><div class=card id=chx>…</div>':''}${bad.length?'':'<p class="center ok">همه درست بود! 🎉</p>'}${q.listId!=='*'&&getL(q.listId)?`<div class=card><div class=row style="flex-wrap:nowrap;margin:0"><input id=qa dir=ltr placeholder="افزودن کلمه به این لیست" autocapitalize=none><button data-a=qadd>افزودن</button></div></div>`:''}${bad.length?`<button class=cta data-a=retry>تمرین دوباره‌ی اشتباه‌ها</button>`:''}<button class="cta sec" data-a=home>خانه</button>`;
}
function menuView(){
  const l=getL(lid),c=cfg(),now=Date.now(),n=l.words.length,mast=l.words.filter(w=>w.box>=c.ms).length,du=l.words.filter(w=>w.due<=now).length,pe=l.words.filter(w=>w.pend).length,pc=n?Math.round(mast/n*100):0;
  const row=(a,ic,t,m,dis)=>`<div class="mrow${dis?' dis':''}" ${dis?'':`data-a=${a} data-v="${l.id}" ${m?`data-m=${m}`:''}`}><span><b class=ic>${ic}</b>${t}</span><span class=mut>›</span></div>`;
  return `<button class=link data-a=home>← لیست‌ها</button><h1 dir=auto style="margin-top:0">${U(l.name)}</h1>
  <div class=row style="margin:0"><span class=chip>${n} کلمه</span><span class=chip>⭐ ${pc}٪</span>${du?`<span class=chip>⏰ ${du}</span>`:''}</div><div class=pg style="margin:10px 0 4px"><i style="width:${pc}%"></i></div>
  <div class=tb><button data-a=edit>ویرایش</button><button data-a=recv>ضبط صدا</button><button data-a=addw>افزودن کلمه</button></div>
  <div class=card style="padding:0;overflow:hidden">${row('quiz','📝','آزمون کامل…','test',!n)}${row('quiz','✏️','تمرین…','practise',!n)}${row('quiz','🔁','آزمون مجدد (غلط‌ها)…','wrong',!pe)}${row('quiz','🧠',`مرور هوشمند (${du})…`,'due',!du)}${row('hist','🕘','تاریخچه…')}${row('share','🔗','اشتراک‌گذاری…')}${row('sendto','📨','ارسال برای کاربر دیگر…')}${row('challenge','⚔️','چالش دوستانه…')}${row('anki','🗂','خروجی Anki (TXT)…')}${row('exp','📤','خروجی گرفتن…')}</div>
  <h2>کلمات (${n})</h2><div class=card style="padding:4px 16px">${l.words.slice(0,uiState.menuPageSize).map(w=>`<div class=w><span class=dw dir=ltr data-a=def data-v="${esc(w.t)}">${w.box>=c.ms?'⭐ ':''}${esc(w.t)}</span><small>${U(w.tr||'')}</small></div>`).join('')||'<p class=mut>—</p>'}</div>${l.words.length>uiState.menuPageSize?`<button class="cta sec" data-a=mmore>نمایش بیشتر</button>`:''}`;
}
let AS={q:'',n:80,sug:[],busy:false,more:false};
const LOCAL=()=>[...new Set([...Object.values(PACKS).flatMap(p=>p[1]).map(x=>(Array.isArray(x)?x[0]:x.split('=')[0]).toLowerCase()).filter(x=>/^[a-z][a-z'-]*$/.test(x)),...Object.keys(UKUS),...Object.values(UKUS)])];
let WLD={},XW=[],WLP=null;
const disp=x=>WLD[x]||x;
const dbo=()=>new Promise((res,rej)=>{if(typeof indexedDB==='undefined'||!indexedDB)return rej(0);const r=indexedDB.open('sp_dict',1);r.onupgradeneeded=()=>r.result.createObjectStore('d');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function dbGet(k){const db=await dbo();return new Promise((res,rej)=>{const q=db.transaction('d').objectStore('d').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}
async function dbSet(k,v){const db=await dbo();return new Promise((res,rej)=>{const t=db.transaction('d','readwrite');t.objectStore('d').put(v,k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error)})}
function mergeWL(lines){const S=new Set(WL||[]);for(const raw of lines){const w=String(raw).trim();if(!w||w.length>40||!/^[A-Za-z][A-Za-z'-]*$/.test(w))continue;const k=w.toLowerCase();if(!S.has(k)){S.add(k);if(w!==k)WLD[k]=w}else if(w===k)delete WLD[k]}WL=[...S].sort()}
function loadWL(){return WLP||(WLP=(async()=>{WL=null;
  try{const r=await fetch('words.txt');if(!r.ok)throw 0;mergeWL([...(await r.text()).split('\n'),...Object.keys(UKUS)])}catch(e){mergeWL(LOCAL())}
  try{const x=await dbGet('xwords');if(x&&x.length){XW=x;mergeWL(x)}}catch(e){}
  return WL})())}
async function onlineSearch(q){
  q=q.trim().toLowerCase();if(q.length<2){AS.on=[];return}
  try{const r=await fetch('https://api.datamuse.com/words?max=300&sp='+encodeURIComponent(q+'*'));if(!r.ok)return;
    const w=(await r.json()).map(x=>x.word).filter(x=>/^[a-z][a-z'-]*$/.test(x));
    if(AS.q.trim().toLowerCase()===q){AS.on=[...new Set(w)].sort();refreshRes()}}catch(e){}}
function dictList(){
  const q=AS.q.trim().toLowerCase();if(!WL)return [];
  let lo=0,hi=WL.length;while(lo<hi){const m=(lo+hi)>>1;if(WL[m]<q)lo=m+1;else hi=m}
  const out=[];for(let i=lo;i<WL.length&&out.length<AS.n;i++){if(!WL[i].startsWith(q))break;out.push(WL[i])}
  AS.more=lo+out.length<WL.length&&!!WL[lo+out.length]&&WL[lo+out.length].startsWith(q);
  if(!out.length&&q.length>=3){AS.more=false;return WL.filter(w=>w.includes(q)).slice(0,60)}
  return out;
}
async function dm(q){
  const r=await fetch('https://api.datamuse.com/words?max=40&ml='+encodeURIComponent(q));
  if(!r.ok)throw new Error('dm');return (await r.json()).map(x=>x.word).filter(w=>/^[a-z][a-z'-]*$/i.test(w));
}
function addRes(){
  const l=getL(lid),have=new Set(l.words.map(w=>w.t.toLowerCase())),q=AS.q.trim(),ql=q.toLowerCase();
  const rw=x=>{const d=disp(x);return `<div class=w><span class=dw dir=ltr data-a=def data-v="${esc(d)}">${esc(d)}</span>${have.has(x.toLowerCase())?'<span class=ok>✓</span>':`<button data-a=addone data-v="${esc(d)}">افزودن</button>`}</div>`};
  if(!WL)return '<p class=mut>در حال بارگذاری فرهنگ لغت…</p>';
  const dl=dictList(),extra=ql?(AS.on||[]).filter(w=>w.startsWith(ql)&&!inWL(w)):[];let last='',html='';
  if(ql&&/^[A-Za-z][A-Za-z'-]*$/.test(q)&&!dl.includes(ql)&&!extra.includes(ql)&&dl.length<=3&&extra.length<=3)html+=`<div class=card><div class=w><span dir=ltr>${esc(q)}</span><button data-a=addone data-v="${esc(q)}">افزودن همین کلمه</button></div></div>`;
  if(!q&&AS.sug.length)html+=`<h2>پیشنهادها برای «${U(l.name)}»</h2><div class=row style="margin:0 0 6px"><button class=sec data-a=addall>افزودن همه</button></div><div class=card style="padding:2px 16px">${AS.sug.map(rw).join('')}</div>`;
  else if(!q&&AS.busy)html+='<p class=mut>در حال جست‌وجو…</p>';
  html+=`<h2>${q?'نتایج':'فرهنگ لغت'}</h2><div class=card style="padding:2px 16px">${dl.map(x=>{const h=q.length<=1&&x[0]!==last?(last=x[0],`<div class=lh>${esc(x[0])}</div>`):'';return h+rw(x)}).join('')||'<p class=mut>نتیجه‌ای پیدا نشد (اتصال اینترنت را بررسی کن)</p>'}</div>`;
  if(extra.length)html+=`<h2>🌐 از اینترنت</h2><div class=card style="padding:2px 16px">${extra.map(rw).join('')}</div>`;
  if(AS.more)html+='<button class="cta sec" data-a=more>نمایش بیشتر</button>';
  return html;
}
function refreshRes(){const e=$('#sr');if(e&&view==='add')e.innerHTML=tr(addRes())}
async function suggest(){
  const l=getL(lid);if(!l)return;AS.sug=[];
  if(!/[a-z]/i.test(l.name)){AS.busy=false;refreshRes();return}
  AS.busy=true;refreshRes();
  try{AS.sug=(await dm(l.name)).slice(0,40)}catch(e){const ps=l.name.toLowerCase().split(/\s+/).filter(p=>p.length>2);AS.sug=LOCAL().filter(w=>ps.some(p=>w.includes(p))).slice(0,30)}
  AS.busy=false;refreshRes();
}
function addView(){
  const l=getL(lid);
  return `<div class=stk style="position:sticky;top:0;z-index:4;background:var(--bg);padding:6px 0"><div class=row style="justify-content:space-between;margin:0 0 6px"><button class=link data-a=open data-v="${l.id}">← ${U(l.name)}</button><button data-a=open data-v="${l.id}">پایان</button></div>
  <div class=row style="flex-wrap:nowrap;margin:0"><input id=sq dir=ltr type=search placeholder="در فرهنگ لغت جست‌وجو کن…" value="${esc(AS.q)}" autocomplete=off autocapitalize=none spellcheck=false><button class=sec data-a=vsearch aria-label="جست‌وجوی صوتی">🎤</button></div></div><div id=sr>${addRes()}</div>`;
}
async function mm(w,to){
  const r=await fetch('https://api.mymemory.translated.net/get?q='+encodeURIComponent(w)+'&langpair=en|'+to),j=await r.json(),t=((j.responseData||{}).translatedText||'').trim();
  return /MYMEMORY|QUERY LENGTH|LIMIT/i.test(t)||t.toLowerCase()===w.toLowerCase()?'':t;
}
async function autoTr(id,ws){
  const ml=mlang();if(ml==='en'||!cfg().atr)return;const to={fa:'fa',ru:'ru',zh:'zh-CN'}[ml];
  for(const w of ws){try{const l=getL(id),o=l&&l.words.find(x=>x.t===w);if(!o||o.tr)continue;const t=await mm(w,to);if(t){o.tr=t;put('L_'+l.id,l)}}catch(e){break}}
  if(view==='menu'||view==='list')render();
}
async function showDef(w){
  let e=$('#sheet');if(!e){e=document.createElement('div');e.id='sheet';e.dataset.a='closesheet';document.body.appendChild(e)}
  const l=getL(lid),o=l&&l.words.find(x=>x.t.toLowerCase()===w.toLowerCase()),has=!!o,mp=morph(w),wst=(o?`<p class=mut dir=ltr>📈 ${esc(o.h||'—')} · ⏱ ${o.ms?(o.ms/1000).toFixed(1)+'s':'—'} · 🔁 ${o.due>Date.now()?new Date(o.due).toLocaleDateString(LOC[lang]):'—'}</p>`:'')+(mp.length?`<p dir=ltr class=mut>🧩 ${esc(mp.join(' + '))}</p>`:'');
  const draw=x=>{e.innerHTML=tr(`<div class=sh data-a=noop><div class=row style="justify-content:space-between;margin:0"><button class=link data-a=closesheet aria-label="بستن">✕</button><button class=sec data-a=sayx data-v="${esc(w)}" aria-label="پخش صدا">🔊</button></div><h1 dir=ltr>${esc(w)}</h1>${x}${l&&!has?`<button class=cta data-a=addone data-v="${esc(w)}">افزودن</button>`:''}</div>`);e.hidden=false};
  draw('<p class=mut>…</p>');
  try{const j=await (await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(w))).json();
    const ms=(j[0]&&j[0].meanings||[]).slice(0,3).map(m=>{const d=m.definitions[0];return `<p dir=ltr><b>${esc(m.partOfSpeech)}</b> — ${esc(d.definition)}${d.example?`<br><small>“${esc(d.example)}”</small>`:''}</p>`}).join('');
    let t='',dt='';if(mlang()!=='en'){try{t=await mm(w,{fa:'fa',ru:'ru',zh:'zh-CN'}[mlang()]);}catch(x){}
    const d0=j[0]&&j[0].meanings&&j[0].meanings[0]&&j[0].meanings[0].definitions[0];if(d0){try{dt=await mm(d0.definition.slice(0,400),{fa:'fa',ru:'ru',zh:'zh-CN'}[mlang()])}catch(x){}}}
    draw(wst+(t?`<p style="font-size:20px">${esc(t)} <small>(ترجمه‌ی ماشینی (ممکن است دقیق نباشد))</small></p>`:'')+(dt?`<p>${esc(dt)}</p>`:'')+(ms||'<p class=mut>—</p>'))}
  catch(x){draw('<p class=mut>—</p>')}
}
function histView(){
  const l=getL(lid),ss=sessions().filter(s=>s.listId===l.id).sort((a,b)=>b.d-a.d);
  return `<button class=link data-a=open data-v="${l.id}">← ${U(l.name)}</button><h1>تاریخچه</h1>`
   +(ss.map(s=>`<div class=card><b>${new Date(s.d).toLocaleString(LOC[lang])}</b> <small>${s.mode==='practise'?'تمرین':'آزمون'}</small><br>${s.score} / ${s.total} (${Math.round(s.score/s.total*100)}٪)${s.wr&&s.wr.length?`<br><small class=bad dir=ltr>${esc(s.wr.join(', '))}</small>`:''}</div>`).join('')||'<p class=mut>هنوز آزمونی ندادی.</p>');
}
function navHTML(){
  const T=[['home','🏠','خانه'],['plan','📅','امروز'],['stats','📊','گزارش'],['settings','⚙️','تنظیمات']],cur={home:'home',menu:'home',add:'home',hist:'home',rec:'home',list:'home',stats:'stats',settings:'settings'}[view];
  return T.map(([a,i,l])=>`<button data-a=${a} class="${cur===a?'on':''}" aria-label="${l}"><b>${i}</b>${l}</button>`).join('');
}
function chPost(q,score){
  if(!q.ch||!cloud||!user)return;const nm=(cfg().lbn||user.displayName||user.email.split('@')[0]).slice(0,24);
  cloud.chScore(q.ch,{name:nm,score,total:q.res.length,at:Date.now()}).catch(()=>{}).then(()=>cloud.chGet(q.ch)).then(sn=>{
    const sc=Object.values((sn.data()||{}).scores||{}).sort((a,b)=>b.score-a.score),e=$('#chx');
    if(e)e.innerHTML=tr(sc.map((x,i)=>`<div class=w><span>${['🥇','🥈','🥉'][i]||i+1} ${U(x.name)}</span><small>${x.score}/${x.total}</small></div>`).join('')||'—')}).catch(()=>{})}
function pubBoard(){const c=cfg();if(!(cloud&&user&&c.lb&&c.lbn))return;cloud.pub({name:c.lbn.slice(0,24),w7:sessions().filter(s=>Date.now()-s.d<7*DAY).reduce((a,s)=>a+s.total,0),xp:xp(),at:Date.now()})}
let IN=0;const INTRO=[['📚','لیست خودت را بساز','کلمه‌ها را تایپ کن یا از فرهنگ لغت اضافه کن.'],['🎧','تمرین و آزمون','در تمرین کلمه را می‌بینی؛ در آزمون فقط می‌شنوی و می‌نویسی.'],['☁️','همگام‌سازی و اشتراک','با Google وارد شو تا روی همه‌ی دستگاه‌ها باشد و لیست‌ها را با دیگران به اشتراک بگذار.']];
function drawIntro(){let e=$('#intro');if(!e){e=document.createElement('div');e.id='intro';document.body.appendChild(e)}
  const [ic,h,p]=INTRO[IN];e.hidden=false;e.innerHTML=tr(`<div class=big>${ic}</div><h1>${h}</h1><p class=mut>${p}</p><div>${INTRO.map((_,k)=>`<span class=chip style="opacity:${k===IN?1:.3};margin:2px">•</span>`).join('')}</div><button class=cta data-a=inext>${IN<2?'بعدی':'شروع'}</button><button class=link data-a=iclose>رد کردن</button>`)}
function confetti(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const c=document.createElement('canvas');c.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:20';c.width=innerWidth;c.height=innerHeight;document.body.appendChild(c);
  const g=c.getContext('2d'),P=Array.from({length:90},()=>({x:Math.random()*c.width,y:-20-Math.random()*c.height*.5,v:2+Math.random()*4,r:4+Math.random()*5,h:Math.random()*360,s:Math.random()*2-1}));let n=0;
  (function f(){g.clearRect(0,0,c.width,c.height);P.forEach(p=>{p.y+=p.v;p.x+=p.s;g.fillStyle=`hsl(${p.h},85%,60%)`;g.fillRect(p.x,p.y,p.r,p.r*1.6)});if(++n<150)requestAnimationFrame(f);else c.remove()})();
}
function statsView(){
  const ss=sessions(),now=Date.now(),rows=buildDailyStats(ss,now,day,DAY),wkc=buildWeeklyStats(ss,now,DAY),mx=Math.max(1,...wkc.map(x=>x.t));
  const hm=buildActivityCounts(ss,now,day,DAY).map(({k,t})=>`<i title="${k}: ${t}" style="${t?`background:var(--pri);opacity:${Math.min(1,.3+t/40)}`:''}"></i>`).join('');
  const lb=profiles().length>1?`<h2>جدول امتیاز خانواده</h2><div class=card>${buildFamilyLeaderboard(profiles(),sessions,now,DAY).map((r,i)=>`<div class=w><span>${['🥇','🥈','🥉'][i]||i+1} ${esc(r.n)}</span><small>${r.w} کلمه در هفته · ⭐ ${r.x}</small></div>`).join('')}</div>`:'';
  const kc=countSessionKinds(ss);
  const wk=Object.keys(kc).sort((a,b)=>kc[b]-kc[a]).map(k=>`<div class=w><span>${KL[k]}</span><small>${kc[k]}×</small><button class=sec data-a=kq data-v="${k}">تمرین</button></div>`).join('');
  const st=streak(),bd=getAchievements(ss,st);
  const slow=collectSlowWords(lists()),hard=collectHardWords(lists());
  const per=lists().map(l=>{const summary=summarizeListSessions(ss,l,cfg().ms);return {s:spark(summary.sessions.slice(-8).map(s=>s.score/s.total)),n:l.name,c:summary.count,p:summary.accuracy,known:summary.learned,all:summary.all}});
  return `<button class=link data-a=home>← بازگشت</button><h1>گزارش پیشرفت</h1><div class=row><button class=sec data-a=report>📋 گزارش هفتگی (ارسال)</button></div>
  <div class=card>🔥 ${streak()} روز پیاپی<br><b>امروز:</b> ${todayWords()} کلمه · <b>۷ روز اخیر:</b> ${rows.reduce((a,r)=>a+r.n,0)} آزمون</div>
  <div class=card>${rows.map(r=>`<div class=d><span style="width:70px;direction:ltr">${r.k.slice(5)}</span><div class=b><i style="width:${r.p}%"></i></div><span style="width:70px">${r.n?r.p+'٪ ('+r.n+')':'—'}</span></div>`).join('')}</div>
  ${lb}<h2>پیشرفت ۱۲ هفته</h2><div class=card><div class=wk>${wkc.map(x=>`<div><div class=bx><i style="height:${x.t/mx*100}%;opacity:${.35+x.p*.65}"></i></div><small>${x.t?Math.round(x.p*100)+'٪':''}</small></div>`).join('')}</div></div>
  <h2>تقویم فعالیت</h2><div class=card><div class=hm>${hm}</div></div>
  <h2>هر لیست</h2><div class=card>${per.map(x=>`<div class=w><span>${esc(x.n)}</span><small><span dir=ltr>${x.s}</span> ${x.c} آزمون · میانگین ${x.p===null?'—':x.p+'٪'} · یادگرفته ${x.known}/${x.all}</small></div>`).join('')||'<span class=mut>—</span>'}</div>
  <h2>نقاط ضعف در املا</h2><div class=card>${wk||'<span class=mut>هنوز داده‌ای نیست.</span>'}</div><h2>مدال‌ها</h2><div class=card>${bd.join(' · ')||'<span class=mut>هنوز مدالی نیست.</span>'}</div><h2>🏆 جدول امتیاز جهانی</h2><div class=card id=lbx><button class=sec data-a=board>نمایش</button> <small>(فقط کسانی که خودشان فعال کرده‌اند)</small></div>
  <h2>کلمات کند ⏱</h2><div class=card>${slow.slice(0,8).map(x=>`<div class=w><span dir=ltr>${esc(x.t)}</span><small>${(x.m/1000).toFixed(1)}s</small></div>`).join('')||'<span class=mut>فعلاً چیزی نیست.</span>'}</div>
  <h2>کلمات دشوار 🔥</h2><div class=card>${hard.map(h=>`<div class=w><span dir=ltr>${esc(h.t)}</span><small>${h.m}× اشتباه · ${esc(h.l)}</small></div>`).join('')||'<span class=mut>فعلاً چیزی نیست.</span>'}</div>`;
}
function settingsView(){
  const c=cfg();
  return `<button class=link data-a=home>← بازگشت</button><h1>تنظیمات</h1><div class=card>
  <label>سرعت صدا (${c.rate})</label><input type=range min=.5 max=1.2 step=.05 value="${c.rate}" data-s=rate>
  <label>تعداد کلمه در هر آزمون (۰ = همه)</label><input type=number min=0 value="${c.n}" data-s=n>
  <label>هدف روزانه (کلمه)</label><input type=number min=1 value="${c.goal}" data-s=goal>
  <label>نوع تمرین</label><select data-s=style>${[['listen','شنیداری'],['cloze','جمله با جای خالی'],['scramble','حروف به‌هم‌ریخته'],['missing','حروف جاافتاده'],['lcwc','ببین، بپوشان، بنویس'],['meaning','معنی فارسی به کلمه'],['mixed','ترکیبی']].map(o=>`<option value=${o[0]} ${c.style===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select>
  <label>ظاهر</label><select data-s=theme>${[['auto','خودکار'],['light','روشن'],['dark','تاریک'],['black','مشکی (AMOLED)']].map(o=>`<option value=${o[0]} ${c.theme===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select>
  <label><input type=checkbox style="width:auto" ${c.dys?'checked':''} data-s=dys> حالت دیسلکسی‌دوست (فونت و فاصله‌ی بیشتر)</label>
  <label><input type=checkbox style="width:auto" ${c.fx?'checked':''} data-s=fx> صدا و لرزش بعد از پاسخ</label>
  <label><input type=checkbox style="width:auto" ${c.bee?'checked':''} data-s=bee> حالت مسابقه (با رسیدن به تعداد جان‌ها تمام می‌شود)</label>
  <label>تعداد جان‌ها (${c.lives})</label><input type=number min=1 max=5 value="${c.lives}" data-s=lives>
  <label>اندازه‌ی نوشته‌ها (${c.fs})</label><input type=range min=.9 max=1.5 step=.1 value="${c.fs}" data-s=fs>
  <label>تعداد پاسخ درست پیاپی برای «یادگرفته‌شده» (${c.ms})</label><input type=number min=1 max=5 value="${c.ms}" data-s=ms>
  <label>پیام پاسخ درست</label><input type=text value="${esc(c.okm)}" data-s=okm>
  <label>پیام پاسخ غلط</label><input type=text value="${esc(c.badm)}" data-s=badm>
  <label>الگوریتم مرور</label><select data-s=alg><option value=fsrs ${c.alg==='fsrs'?'selected':''}>FSRS (پیشنهادی)</option><option value=simple ${c.alg==='simple'?'selected':''}>ساده</option></select>
  <label>احتمال یادآوری هدف (۰٫۷ تا ۰٫۹۵) (${c.ret})</label><input type=number min=.7 max=.95 step=.01 value="${c.ret}" data-s=ret>
  <label><input type=checkbox style="width:auto" ${c.atr?'checked':''} data-s=atr> ترجمه‌ی خودکار معنی کلمه (به زبان رابط)</label>
  <label><input type=checkbox style="width:auto" ${c.lb?'checked':''} data-s=lb> نمایش من در جدول امتیاز جهانی</label>
  <label>نام نمایشی (حداکثر ۲۴ حرف)</label><input type=text maxlength=24 value="${esc(c.lbn)}" data-s=lbn>
  <label>قفل والد (PIN، خالی = بدون قفل)</label><input type=text inputmode=numeric placeholder="${c.pin?'••••':''}" data-s=pin>
  <label>صدای خوانش</label><select data-s=voice><option value="">پیش‌فرض دستگاه</option>${(window.speechSynthesis?speechSynthesis.getVoices().filter(v=>v.lang.startsWith('en')):[]).map(v=>`<option value="${esc(v.voiceURI)}" ${c.voice===v.voiceURI?'selected':''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select><div class=row style="margin-top:6px"><button class=sec data-a=vtest>آزمایش صدا</button></div>
  <label>زبان معنی کلمات</label><select data-s=mlang>${[['auto','مثل زبان رابط'],['fa','فارسی'],['ru','Русский'],['zh','中文'],['en','بدون معنی']].map(o=>`<option value=${o[0]} ${(c.mlang||'auto')===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select>
  <label>یادآوری روزانه (آزمایشی)</label><div class=row style="margin-top:0"><button class=sec data-a=remind>فعال‌سازی</button></div>
  <label>املا</label><select data-s=spell><option value=uk ${c.spell==='uk'?'selected':''}>فقط بریتانیایی</option><option value=any ${c.spell==='any'?'selected':''}>بریتانیایی و آمریکایی</option></select>
  <label>زمان هر کلمه به ثانیه (۰ = بدون زمان)</label><input type=number min=0 data-s=t value="${c.t}">
  <label><input type=checkbox style="width:auto" ${c.cs?'checked':''} data-s=cs> حساس به حروف بزرگ و کوچک</label></div>
  <div class=card><b>پشتیبان</b><div class=row><button data-a=export>دانلود پشتیبان</button><button class=sec data-a=imp>بازیابی از فایل</button></div><input type=file id=fi accept=".json" hidden></div>
  <div class=card><b>دیکشنری اضافی</b> <small>${XW.length?XW.length+' کلمه':''}</small><p class=mut><small>یک فایل متنی (هر کلمه در یک خط) را وارد کن تا به دیکشنری آفلاین اضافه شود؛ مثلاً یک فهرست کامل کلمات انگلیسی.</small></p><div class=row><button class=sec data-a=dictimp>وارد کردن فایل دیکشنری</button><button class=link data-a=dictclr>پاک‌کردن</button></div><input type=file id=dfi accept=".txt" hidden></div>
  <div class=card><b>یادآوری روزانه</b><div class=row><input type=time id=rt value="18:00" style="width:auto"><button data-a=ics>افزودن به تقویم</button></div><small>یک فایل تقویم دانلود می‌شود؛ با بازکردنش یادآوری روزانه در تقویم دستگاه ثبت می‌شود.</small></div>`;
}
const views={rec:recView,menu:menuView,add:addView,hist:histView,home,list:listView,quiz:quizView,result:resultView,stats:statsView,settings:settingsView};
function render(fromPop){
  clearInterval(tmr);document.documentElement.dir=lang==='fa'?'rtl':'ltr';document.documentElement.lang=lang;
  {const c=cfg();c.theme==='auto'?delete document.documentElement.dataset.theme:document.documentElement.dataset.theme=c.theme;document.body.classList.toggle('dys',!!c.dys);$('#app').style.zoom=c.fs||1}
  {const w=localStorage.getItem('sp_pf')||'';pf=profiles().some(p=>p.id===w)?w:''}
  if(['list','menu','add','hist','rec'].includes(view)&&!getL(lid))view='home';
  try{$('#app').innerHTML=tr(views[view]())}catch(e){view='home';$('#app').innerHTML='<p class=bad>خطا: '+esc(e.message)+'</p><button data-a=home>خانه</button>';return}
  {const nv=$('#nav');if(nv){nv.hidden=view==='quiz';nv.innerHTML=tr(navHTML())}document.body.classList.toggle('inq',view==='quiz')}
  if(uiState.lastView!==null&&view!==uiState.lastView&&!fromPop)try{history.pushState({view,lid},'')}catch(e){};
  uiState.lastView=view;
  inkInit();
  if(view==='quiz'){const a=$('#ans');if(a)a.focus();const c=cfg();
    if(c.t>0&&!Q.fb){let r=c.t;tmr=setInterval(()=>{r--;const e=$('#tm');if(e)e.textContent=r;if(r<=0){clearInterval(tmr);H.check(0,0,true)}},1000)}}
}

// ===== Diff, mistake types, quiz styles =====
const KL={double:'حروف دوتایی',silent:'حروف بی‌صدا',vowel:'حروف صدادار',ending:'پایان کلمه',other:'سایر'};
const UKUS={},USUK={};
'colour:color,favourite:favorite,honour:honor,neighbour:neighbor,behaviour:behavior,labour:labor,flavour:flavor,humour:humor,rumour:rumor,harbour:harbor,centre:center,theatre:theater,metre:meter,litre:liter,fibre:fiber,organise:organize,realise:realize,recognise:recognize,apologise:apologize,criticise:criticize,analyse:analyze,defence:defense,licence:license,offence:offense,grey:gray,cheque:check,tyre:tire,programme:program,aluminium:aluminum,jewellery:jewelry,plough:plow,pyjamas:pajamas,catalogue:catalog,dialogue:dialog,travelling:traveling,travelled:traveled,cancelled:canceled,labelled:labeled,modelling:modeling,fuelled:fueled,enrol:enroll,fulfil:fulfill,skilful:skillful,ageing:aging,mould:mold,sceptical:skeptical,whilst:while,towards:toward,learnt:learned,practise:practice'.split(',').forEach(p=>{const [u,a]=p.split(':');UKUS[u]=a;USUK[a]=u});
const spark=a=>a.map(p=>'▁▂▃▄▅▆▇█'[Math.min(7,Math.floor(p*8))]).join('');
const rx=w=>new RegExp('\\b'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','ig');
function diff(w,a){
  const x=w.toLowerCase(),y=a.toLowerCase(),n=x.length,m=y.length,T=Array.from({length:n+1},()=>Array(m+1).fill(0));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)T[i][j]=x[i]===y[j]?T[i+1][j+1]+1:Math.max(T[i+1][j],T[i][j+1]);
  let i=0,j=0,A='',B='',d=[];
  while(i<n||j<m){
    if(i<n&&j<m&&x[i]===y[j]){A+=`<b class=ok>${esc(w[i])}</b>`;B+=`<b class=ok>${esc(a[j])}</b>`;i++;j++}
    else if(j>=m||(i<n&&T[i+1][j]>=T[i][j+1])){A+=`<b class=bad style="text-decoration:underline">${esc(w[i])}</b>`;d.push(x[i]);i++}
    else{B+=`<s class=bad>${esc(a[j])}</s>`;d.push(y[j]);j++}
  }
  return [A,B,d];
}
function kind(w,a){
  const d=diff(w,a)[2],dbl=s=>(s.match(/(.)\1/g)||[]).length;
  if(dbl(w.toLowerCase())!==dbl(a.toLowerCase()))return 'double';
  if(/^(kn|wr|gn|ps)|mb$|gh/i.test(w))return 'silent';
  if(d.length&&d.every(c=>'aeiou'.includes(c)))return 'vowel';
  if(w.slice(-2).toLowerCase()!==a.slice(-2).toLowerCase())return 'ending';
  return 'other';
}
const HOMO=["their,there,they're","to,too,two","your,you're","its,it's","here,hear","write,right","see,sea","buy,by,bye","know,no","knew,new","wear,where","whether,weather","principal,principle","piece,peace","break,brake","plain,plane","steal,steel","week,weak","which,witch","whole,hole","sun,son","flower,flour","night,knight","one,won","pair,pear","accept,except","affect,effect","weight,wait","road,rode","meet,meat"].map(g=>g.split(','));
const homo=w=>{const g=HOMO.find(g=>g.includes(w.toLowerCase()));return g?g.filter(x=>x!==w.toLowerCase()):[]};
const vow=w=>[...w].map(ch=>/[aeiou]/i.test(ch)?`<b style="color:#2563eb">${esc(ch)}</b>`:esc(ch)).join('');
const syl=w=>(w.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy]*$|[^aeiouy](?=[^aeiouy]))?/gi)||[w]).join('-');
function wsGrid(words,n=12){
  const g=Array.from({length:n},()=>Array(n).fill('')),DR=[[0,1],[1,0],[1,1],[0,-1],[-1,0],[-1,-1],[1,-1],[-1,1]],R=m=>Math.floor(Math.random()*m),placed=[];
  words.map(w=>w.toUpperCase().replace(/[^A-Z]/g,'')).filter(w=>w.length>1&&w.length<=n).sort((a,b)=>b.length-a.length).forEach(w=>{
    for(let t=0;t<200;t++){const [dy,dx]=DR[R(8)],y=R(n),x=R(n),ey=y+dy*(w.length-1),ex=x+dx*(w.length-1);
      if(ey<0||ey>=n||ex<0||ex>=n)continue;
      if([...w].every((c,k)=>!g[y+dy*k][x+dx*k]||g[y+dy*k][x+dx*k]===c)){[...w].forEach((c,k)=>{g[y+dy*k][x+dx*k]=c});placed.push(w);break}}});
  g.forEach(r=>r.forEach((_,i)=>{if(!r[i])r[i]='ABCDEFGHIJKLMNOPQRSTUVWXYZ'[R(26)]}));
  return {g,placed};
}
function inkInit(){
  if(view==='quiz'&&Q&&!Q.fb&&!Q.t0)Q.t0=Date.now();
  if(view!=='quiz'||!Q)return;
  if(Q.t==='lcwc'&&Q.st&&!Q.fb){clearTimeout(Q.sto);Q.sto=setTimeout(()=>{if(Q&&Q.st&&view==='quiz'){Q.st=false;render()}},6000)}
  const cv=$('#cv');if(!cv)return;
  const g=cv.getContext('2d');g.lineWidth=3;g.lineCap='round';g.strokeStyle=getComputedStyle(document.body).color;let d=0;
  const p=e=>{const r=cv.getBoundingClientRect();return [(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height]};
  cv.onpointerdown=e=>{d=1;g.beginPath();g.moveTo(...p(e))};cv.onpointermove=e=>{if(d){g.lineTo(...p(e));g.stroke()}};cv.onpointerup=cv.onpointerleave=()=>{d=0};
}
let WL=null;
const inWL=x=>{if(!WL)return false;let lo=0,hi=WL.length;while(lo<hi){const m=(lo+hi)>>1;if(WL[m]<x)lo=m+1;else hi=m}return WL[lo]===x};
const PFXS=['under','over','inter','super','anti','mis','dis','non','pre','sub','un','re','in','im','il','ir','de','en'],SFXS=['ness','ment','tion','sion','able','ible','less','ful','ing','est','ous','ive','ity','ly','ed','er','al','y','s'];
function morph(w){
  let r=w.toLowerCase(),pf='',sf='';
  const p=PFXS.find(x=>r.startsWith(x)&&r.length-x.length>=4);if(p){pf=p;r=r.slice(p.length)}
  const s=SFXS.find(x=>r.endsWith(x)&&r.length-x.length>=3);
  if(s){sf=s;r=r.slice(0,-s.length);if(/(.)\1$/.test(r)&&/^(ing|ed|er|est|y)$/.test(s))r=r.slice(0,-1);if(/i$/.test(r)&&s!=='ing')r=r.slice(0,-1)+'y'}
  return (pf||sf)&&inWL(r)?[pf,r,sf].filter(Boolean):[];
}
function sched(w,ok,now=Date.now(),fast=false){const c=cfg();return c.alg==='simple'?schedOld(w,ok,now):fsrs(w,ok,now,fast,c.ret||.9)}
function schedOld(w,ok,now=Date.now()){
  w.ez=w.ez||2.5;w.iv=w.iv||0;
  if(ok){w.iv=w.iv<1?1:Math.round(w.iv*w.ez*10)/10;w.ez=Math.min(3,w.ez+.05)}else{w.iv=0;w.ez=Math.max(1.3,w.ez-.2)}
  w.due=now+w.iv*DAY;
}
function fx(ok){
  if(!cfg().fx)return;
  try{navigator.vibrate&&navigator.vibrate(ok?20:[60,40,60]);if(window.speechSynthesis&&speechSynthesis.speaking)return;
    AC=AC||new (window.AudioContext||window.webkitAudioContext)();const o=AC.createOscillator(),g=AC.createGain();o.connect(g);g.connect(AC.destination);o.frequency.value=ok?880:220;g.gain.value=.05;o.start();o.stop(AC.currentTime+.12)}catch(e){}
}
function fxOld(ok){
  if(!cfg().fx)return;
  try{navigator.vibrate&&navigator.vibrate(ok?20:[60,40,60]);const a=new (window.AudioContext||window.webkitAudioContext)(),o=a.createOscillator(),g=a.createGain();
    o.connect(g);g.connect(a.destination);o.frequency.value=ok?880:220;g.gain.value=.05;o.start();o.stop(a.currentTime+.12)}catch(e){}
}
const wo=(q,w)=>getL(q.listId==='*'?q.map[w]:q.listId)?.words.find(x=>x.t===w);
const trOf=(q,w)=>wo(q,w)?.tr;


const hwOk=l=>l.hw&&sessions().some(s=>s.listId===l.id&&s.d>=(l.hw.s||0)&&s.total>0&&s.score/s.total*100>=l.hw.p);
const PACKS={fry:['کلمات پرتکرار Fry','the,of,and,a,to,in,is,you,that,it,he,was,for,on,are,as,with,his,they,I,at,be,this,have,from,or,one,had,by,word,but,not,what,all,were,we,when,your,can,said,there,use,an,each,which,she,do,how,their,if,will,up,other,about,out,many,then,them,these,so,some,her,would,make,like,him,into,time,has,look,two,more,write,go,see,number,no,way,could,people,my,than,first,water,been,call,who,oil,its,now,find,long,down,day,did,get,come,made,may,part'.split(',')],dolch:['کلمات دیداری Dolch','a,and,away,big,blue,can,come,down,find,for,funny,go,help,here,I,in,is,it,jump,little,look,make,me,my,not,one,play,red,run,said,see,the,three,to,two,up,we,where,yellow,you,all,am,are,at,ate,be,black,brown,but,came,did,do,eat,four,get,good,have,he,into,like,must,new,no,now,on,our,out,please,pretty,ran,ride,saw,say,she,so,soon,that,there,they,this,too,under,want,was,well,went,what,white,who,will,with,yes,after,again,an,any,as,ask,by,could,every,fly,from,give,going,had,has,her,him,his,how,just,know,let,live,may,of,old,once,open,over,put,round,some,stop,take,thank,them,then,think,walk,were,when,always,around,because,been,before,best,both,buy,call,cold,does,don\'t,fast,first,five,found,gave,goes,green,its,made,many,off,or,pull,read,right,sing,sit,sleep,tell,their,these,those,upon,us,use,very,wash,which,why,wish,work,would,write,your,about,better,bring,carry,clean,cut,done,draw,drink,eight,fall,far,full,got,grow,hold,hot,hurt,if,keep,kind,laugh,light,long,much,myself,never,only,own,pick,seven,shall,show,six,small,start,ten,today,together,try,warm'.split(',')],dolchn:['اسم‌های Dolch','apple,baby,back,ball,bear,bed,bell,bird,birthday,boat,box,boy,bread,brother,cake,car,cat,chair,chicken,children,Christmas,coat,corn,cow,day,dog,doll,door,duck,egg,eye,farm,farmer,father,feet,fire,fish,floor,flower,game,garden,girl,goodbye,grass,ground,hand,head,hill,home,horse,house,kitty,leg,letter,man,men,milk,money,morning,mother,name,nest,night,paper,party,picture,pig,rabbit,rain,ring,robin,Santa,Claus,school,seed,sheep,shoe,sister,snow,song,squirrel,stick,street,sun,table,thing,time,top,toy,tree,watch,water,way,wind,window,wood'.split(',')],dict:['املای جمله کامل (۱۲ جمله)',DICT],mis:['پرغلط‌ترین کلمات (۴۰ کلمه)','accommodate,achieve,address,argument,calendar,committee,conscience,definitely,embarrass,environment,exaggerate,foreign,government,guarantee,harass,immediately,independent,knowledge,library,maintenance,necessary,occasion,parallel,privilege,pronunciation,receive,recommend,restaurant,rhythm,separate,successful,tomorrow,truly,unfortunately,vacuum,weird,Wednesday,height,business,February'.split(',')],
  uk:['املای بریتانیایی (جفت‌های UK/US)',Object.keys(UKUS)],hom:['کلمات هم‌آوا',[...new Set(HOMO.flat())]],days:['روزهای هفته','Monday=دوشنبه,Tuesday=سه‌شنبه,Wednesday=چهارشنبه,Thursday=پنجشنبه,Friday=جمعه,Saturday=شنبه,Sunday=یکشنبه'.split(',')],
  months:['ماه‌های میلادی','January=ژانویه,February=فوریه,March=مارس,April=آوریل,May=مه,June=ژوئن,July=ژوئیه,August=اوت,September=سپتامبر,October=اکتبر,November=نوامبر,December=دسامبر'.split(',')],
  colours:['رنگ‌ها (املای بریتانیایی)','red=قرمز,blue=آبی,green=سبز,yellow=زرد,orange=نارنجی,purple=بنفش,pink=صورتی,brown=قهوه‌ای,black=سیاه,white=سفید,grey=خاکستری,colour=رنگ'.split(',')],
  family:['خانواده','mother=مادر,father=پدر,sister=خواهر,brother=برادر,grandmother=مادربزرگ,grandfather=پدربزرگ,aunt=عمه یا خاله,uncle=عمو یا دایی,cousin=فرزند عمو یا خاله,daughter=دختر,son=پسر,husband=شوهر,wife=همسر'.split(',')],
  animals:['حیوانات','elephant=فیل,giraffe=زرافه,monkey=میمون,rabbit=خرگوش,butterfly=پروانه,crocodile=تمساح,dolphin=دلفین,penguin=پنگوئن,tiger=ببر,squirrel=سنجاب,hedgehog=جوجه‌تیغی,kangaroo=کانگورو'.split(',')],
  uk3:['کلمات آموزشی انگلستان (سال ۳ و ۴)','accident,actual,address,answer,appear,arrive,believe,bicycle,breath,breathe,build,business,calendar,caught,centre,century,certain,circle,complete,consider,continue,decide,describe,different,difficult,disappear,early,earth,enough,exercise,experience,experiment,extreme,famous,favourite,February,forward,fruit,grammar,group,guard,guide,heard,heart,height,history,imagine,increase,important,interest,island,knowledge,learn,length,library,material,medicine,mention,minute,natural,naughty,notice,occasion,often,opposite,ordinary,particular,peculiar,perhaps,popular,position,possess,possible,potatoes,pressure,probably,promise,purpose,quarter,question,recent,regular,reign,remember,sentence,separate,special,straight,strange,strength,suppose,surprise,therefore,though,thought,through,various,weight,woman,women'.split(',')],
  hs:['هم‌آوا در جمله (۲۶ مورد)',SENT]};
function tip(w,k){
  if(/ie|ei/i.test(w))return 'قاعده: «i قبل از e، مگر بعد از c» (مثل believe و receive)';
  return {double:'به حروف دوتایی دقت کن؛ بعد از مصوت کوتاه معمولاً حرف بی‌صدا دوتا می‌شود (مثل running).',silent:'این کلمه حرف بی‌صدا دارد (مثل knife یا climb)؛ آن را جدا و با صدا تکرار کن.',vowel:'کلمه را هجا به هجا بخوان و صدای هر مصوت را جدا بنویس.',ending:'به پسوند و پایان کلمه دقت کن (-tion, -ous, -able, -ible).'}[k]||'';
}
function quizType(q,w){
  if(q.t)return q.t;
  if(q.mode==='practise')return q.t='practise';
  const i=info(w),c=cfg();let t=c.style==='mixed'?['listen','cloze','scramble','meaning','missing'][q.i%5]:c.style;
  const o=wo(q,w);q.sx=o&&o.sx||(i&&i.x)||'';if(o&&o.sx)t='cloze';
  if(t==='cloze'&&!(q.sx&&rx(w).test(q.sx)))t='listen';
  if(t==='scramble'&&w.length<4)t='listen';
  if(t==='meaning'&&!trOf(q,w))t='listen';
  if(t==='missing')q.ms=makeMissingPattern(w);
  if(t==='lcwc'&&q.st===undefined)q.st=true;
  if(t==='scramble')q.sc=scrambleWord(w);
  if(w.includes(' '))t='listen';return q.t=t;
}

// ===== Actions =====
function begin(listId,words,i=0,res=[],map,mode='test'){
  Q={listId,words,i,res,map,mode,fb:false};view='quiz';
  words.slice(i,i+4).forEach(info);put('P',{listId,words,i,res,map,mode});render();say(words[i]);
}
function finish(){
  const q=Q,score=q.res.filter(r=>r.ok).length,k='S_'+day(Date.now())+'_'+uid();
  put(k,[{d:Date.now(),mode:q.mode,wr:q.res.filter(r=>!r.ok).map(r=>r.w),listId:q.listId,name:q.listId==='*'?'تمرین هدفمند':getL(q.listId)?.name||'',score,total:q.res.length,kinds:q.res.filter(r=>!r.ok&&r.k).map(r=>r.k)}]);
  put('P',null);flush();view='result';render();pubBoard();chPost(q,score);if(q.res.length&&q.res.filter(r=>r.ok).length/q.res.length>=.9)confetti();
}
function addTo(l,t,tr,sx,nt){t=String(t||'').trim().slice(0,200);if(t&&!l.words.some(w=>w.t.toLowerCase()===t.toLowerCase()))l.words.push({t,tr:(tr||'').trim(),sx,nt:(nt||'').trim()||undefined,miss:0,pend:false,box:0,due:0})}
const H={
  home(){view='home';render()},
  dictimp(){$('#dfi').click()},
  async dictclr(){XW=[];try{await dbSet('xwords',[])}catch(e){}WLP=null;WL=null;WLD={};await loadWL();toast('دیکشنری اضافی پاک شد');render()},
  challenge(v){if(!cloud||!user){alert('ابتدا با Google وارد شو');return}
    const l=getL(v),ws=l.words.map(w=>w.t).sort(()=>Math.random()-.5).slice(0,10);if(!ws.length)return;
    cloud.chNew({fromUid:user.uid,fromName:(cfg().lbn||user.displayName||'').slice(0,24),words:ws,scores:{},at:Date.now()}).then(r=>{
      const url=location.origin+location.pathname+'#c='+r.id;
      (navigator.share?navigator.share({text:url}):navigator.clipboard.writeText(url).then(()=>toast('لینک چالش کپی شد؛ برای دوستت بفرست'))).catch(()=>prompt('لینک چالش',url));
      begin('*',ws,0,[],{},'test');Q.ch=r.id}).catch(()=>toast('ارسال انجام نشد'))},
  chstart(id){if(!cloud||!user){PCH=id;toast('ابتدا با Google وارد شو تا چالش باز شود');return}
    cloud.chGet(id).then(sn=>{if(!sn.exists()){toast('چالش پیدا نشد');return}begin('*',(sn.data().words||[]).slice(0,20),0,[],{},'test');Q.ch=id}).catch(()=>toast('چالش پیدا نشد'))},
  mmore(){uiState.menuPageSize+=100;render()},
  vtest(){say('colour')},
  async remind(){try{const p=await Notification.requestPermission();if(p!=='granted'){toast('اجازه‌ی اعلان داده نشد');return}
    const reg=await navigator.serviceWorker.ready;if('periodicSync' in reg){await reg.periodicSync.register('daily-practice',{minInterval:864e5});toast('یادآوری فعال شد (زمان دقیق تضمین‌شده نیست)')}else toast('مرورگر شما از یادآوری پس‌زمینه پشتیبانی نمی‌کند')}catch(e){toast('یادآوری فعال نشد')}},
  shpick(v){let l;if(v==='new'){const id=uid();l={id,name:'Shared',c:Date.now(),words:[]}}else l=getL(v);if(!l)return;
    uiState.sharedWords.forEach(w=>addTo(l,w));put('L_'+l.id,l);autoTr(l.id,uiState.sharedWords.slice(0,30));uiState.sharedWords=[];H.closesheet();lid=l.id;view='menu';render();loadWL()},
  inext(){IN++;if(IN>2)H.iclose();else drawIntro()},iclose(){localStorage.setItem('sp_seen','1');const e=$('#intro');if(e)e.hidden=true},install(){if(uiState.installPrompt){uiState.installPrompt.prompt();uiState.installPrompt.userChoice.finally(()=>{uiState.installPrompt=null;render()})}},
  col(v){const l=getL(lid);l.col=v;put('L_'+l.id,l);render()},ico(v){const l=getL(lid);l.ic=v;put('L_'+l.id,l);render()},
  qadd(){const l=getL(Q.listId),i=$('#qa'),v=((i&&i.value)||'').trim();if(l&&v){addTo(l,v);put('L_'+l.id,l);autoTr(l.id,[v]);i.value='';toast('✓ '+v)}},
  board(){if(!cloud||!user){alert('ابتدا با Google وارد شو');return}cloud.board().then(sn=>{$('#lbx').innerHTML=tr(sn.docs.map((d,i)=>{const x=d.data();return `<div class=w><span>${['🥇','🥈','🥉'][i]||i+1} ${U(x.name)}</span><small>${x.w7} · ⭐ ${x.xp}</small></div>`}).join('')||'—')}).catch(()=>toast('خطا در دریافت جدول'))},
  accept(v){const x=INBOX.find(i=>i.id===v);if(!x)return;const id=uid(),l={id,name:String(x.name||'').slice(0,80),c:Date.now(),words:[]};(x.words||[]).slice(0,500).forEach(w=>addTo(l,String(w.t||'').slice(0,200),String(w.tr||'').slice(0,200)));put('L_'+id,l);cloud&&cloud.drop(v);INBOX=INBOX.filter(i=>i.id!==v);render()},
  decline(v){if(confirm('این لیست رد شود؟')){cloud&&cloud.drop(v);INBOX=INBOX.filter(i=>i.id!==v);render()}},
  sendto(v){if(!cloud||!user){alert('ابتدا با Google وارد شو');return}
    const l=getL(v),e=(prompt('ایمیل Google گیرنده')||'').trim().toLowerCase();if(!/^\S+@\S+\.\S+$/.test(e))return;
    cloud.send(e,{name:l.name.slice(0,80),words:l.words.slice(0,500).map(w=>({t:w.t,tr:w.tr||''}))}).then(()=>alert('برای کاربر ارسال شد؛ بعد از تأیید او به لیستش اضافه می‌شود')).catch(()=>alert('ارسال انجام نشد'))},
  anki(v){const l=getL(v),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([l.words.map(w=>w.t+'\t'+(w.tr||'')).join('\n')],{type:'text/plain'}));a.download=l.name+'-anki.txt';a.click()},
  recv(){view='rec';render()},
  rec(v){recToggle(getL(lid).words[+v].t,document.querySelector('[data-a=rec][data-v="'+v+'"]'))},
  playw(v){say(getL(lid).words[+v].t)},
  delrec(v){recDel(getL(lid).words[+v].t.toLowerCase()).then(render)},
  vsearch(){const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){toast('مرورگر شما پخش صدا را پشتیبانی نمی‌کند');return}
    const r=new R();r.lang='en-GB';r.onresult=e=>{const w=e.results[0][0].transcript.trim().split(/\s+/)[0].toLowerCase();AS.q=w;const i=$('#sq');if(i)i.value=w;AS.n=80;refreshRes()};r.onerror=()=>toast('اجازه‌ی میکروفون داده نشد');r.start()},
  hw(v){const l=getL(v),d=prompt('تاریخ تحویل (YYYY-MM-DD)؛ خالی = حذف تکلیف',l.hw?.d||'');if(d===null)return;
    if(!d.trim())delete l.hw;else{const p=+prompt('حداقل نمره (٪)',l.hw?.p||80)||80;l.hw={d:d.trim(),p,s:Date.now()}}put('L_'+l.id,l);render()},
  cert(v){const l=getL(v),n=(profiles().find(p=>p.id===pf)||{}).name,h=`<html dir=rtl><meta charset=utf-8><title>گواهی</title><body style="font-family:Georgia,serif;text-align:center;padding:60px;border:12px double #4f46e5;margin:20px"><h1 style="font-size:48px">گواهی پیشرفت</h1><p style="font-size:24px">این گواهی به</p><h2 style="font-size:40px">${esc(n)}</h2><p style="font-size:24px">به‌خاطر تسلط کامل بر لیست «${esc(l.name)}» (${l.words.length} کلمه) تقدیم می‌شود.</p><p>${new Date().toLocaleDateString(LOC[lang])}</p><script>onload=()=>print()<\/script>`;
    const x=window.open('','_blank');if(!x){alert('پنجره‌ی جدید مسدود شد');return}x.document.write(tr(h).replace('dir=rtl',lang==='fa'?'dir=rtl':'dir=ltr'));x.document.close()},
  daily(){let r=[...day(Date.now())].reduce((a,c)=>(a*31+c.charCodeAt(0))|0,7);const rnd=()=>{r=(r*1664525+1013904223)|0;return (r>>>0)/4294967296},a=[],m={};
    lists().forEach(l=>l.words.forEach(w=>a.push({t:w.t,l:l.id,k:rnd()})));a.sort((x,y)=>x.k-y.k);const b=a.slice(0,10);b.forEach(x=>{m[x.t]=x.l});if(b.length)begin('*',b.map(x=>x.t),0,[],m)},
  cover(){Q.st=false;render();const a=$('#ans');a&&a.focus()},
  wsearch(v){const l=getL(v),r=wsGrid(l.words.map(w=>w.t)),h=`<html dir=ltr><meta charset=utf-8><title>${esc(l.name)}</title><body style="font-family:monospace;padding:24px"><h2>${esc(l.name)}</h2><table style="border-collapse:collapse;font-size:22px">${r.g.map(row=>`<tr>${row.map(c=>`<td style="width:34px;height:34px;text-align:center;border:1px solid #ccc">${c}</td>`).join('')}</tr>`).join('')}</table><p>${r.placed.join(' · ')}</p><script>onload=()=>print()<\/script>`;
    const x=window.open('','_blank');if(!x){alert('پنجره‌ی جدید مسدود شد');return}x.document.write(tr(h).replace('dir=rtl',lang==='fa'?'dir=rtl':'dir=ltr'));x.document.close()},
  copy(v){const ps=profiles().filter(p=>p.id!==pf);if(!ps.length){alert('پروفایل دیگری نیست');return}
    const p=ps[+prompt('کپی به کدام پروفایل؟\n'+ps.map((p,i)=>(i+1)+') '+p.name).join('\n'))-1];if(!p)return;
    const l=getL(v),id=uid();put((p.id?p.id+'.':'')+'L_'+id,{id,name:l.name,c:Date.now(),words:l.words.map(w=>({t:w.t,tr:w.tr||'',sx:w.sx,nt:w.nt,miss:0,pend:false,box:0,due:0}))},1);alert('کپی شد')},
  slow(){tts(Q.words[Q.i],.5)},
  sayw(v){say(getL(lid).words[+v].t)},
  pack(v){const [n,ws]=PACKS[v],id=uid(),l={id,name:tr(n),c:Date.now(),words:[]};ws.forEach(w=>{if(Array.isArray(w))addTo(l,w[0],'',w[1]);else{const [a,b]=w.split('=');addTo(l,a,mlang()==='fa'?b:mlang()==='en'?'':((MEAN[mlang()]||{})[a]??b))}});put('L_'+id,l);lid=id;view='menu';render();if(mlang()!=='en'&&!ws.some(w=>typeof w==='string'&&w.includes('=')))autoTr(id,ws.slice(0,40).map(w=>Array.isArray(w)?w[0]:w))},
  report(){const ss=sessions().filter(s=>Date.now()-s.d<7*DAY),t=ss.reduce((a,s)=>a+s.total,0),c=ss.reduce((a,s)=>a+s.score,0),n=(profiles().find(p=>p.id===pf)||{}).name,hard=[];
    lists().forEach(l=>l.words.forEach(w=>{if(w.miss>=2)hard.push(w.t)}));
    const txt=`گزارش هفتگی ${n}\nآزمون‌ها: ${ss.length}\nکلمات: ${t} (درست: ${c}${t?' · '+Math.round(c/t*100)+'٪':''})\nروز پیاپی: ${streak()}\nکلمات دشوار: ${hard.slice(0,10).join(', ')||'—'}`;
    (navigator.share?navigator.share({text:tr(txt)}):navigator.clipboard.writeText(tr(txt)).then(()=>alert('گزارش کپی شد'))).catch(()=>prompt('گزارش',tr(txt)))},
  plan(){const m={},c=cfg(),now=Date.now();let a=[];lists().forEach(l=>l.words.forEach(w=>{if(w.due<=now)a.push({t:w.t,d:w.due,l:l.id})}));a.sort((x,y)=>x.d-y.d);a=a.slice(0,c.n||c.goal);a.forEach(x=>m[x.t]=x.l);if(a.length)begin('*',a.map(x=>x.t),0,[],m);else toast('امروز کلمه‌ای برای مرور نیست 🎉')},
  mic(){const R=window.SpeechRecognition||window.webkitSpeechRecognition,o=$('#mic');if(!R){o.textContent='مرورگر پشتیبانی نمی‌کند';return}
    const r=new R(),w=Q.words[Q.i].toLowerCase();r.lang='en-GB';r.maxAlternatives=3;o.textContent='…';
    r.onresult=e=>{const a=[...e.results[0]].map(x=>x.transcript.toLowerCase().trim());o.textContent=a.includes(w)?'✅ تلفظ درست':'🗣 شنیده شد: '+a[0]};
    r.onerror=()=>{o.textContent='خطا یا میکروفون مجاز نیست'};r.start()},
  ocr(){$('#of').click()},
  sheet(v){const l=getL(v),h=`<html dir=rtl><meta charset=utf-8><title>${esc(l.name)}</title><body style="font-family:sans-serif;padding:24px"><h2>${esc(l.name)}</h2><p>نام: ____________ تاریخ: __________</p><ol>${l.words.map(w=>`<li style="margin:14px 0">________________ <small>(${w.t.length} حرف${w.tr?' · '+esc(w.tr):''})</small></li>`).join('')}</ol><div style="page-break-before:always"><h3>پاسخ‌نامه</h3><ol dir=ltr>${l.words.map(w=>`<li>${esc(w.t)}</li>`).join('')}</ol></div><script>onload=()=>print()<\/script>`;
    const x=window.open('','_blank');if(!x){alert('پنجره‌ی جدید مسدود شد');return}x.document.write(tr(h).replace('dir=rtl',lang==='fa'?'dir=rtl':'dir=ltr'));x.document.close()},
  addpf(){const n=prompt('نام پروفایل');if(n&&n.trim()){const id=uid();put('PF',[...(get('PF',1)||[]),{id,name:n.trim()}],1);localStorage.setItem('sp_pf',id);render()}},
  delpf(){if(pinOK()&&confirm('این پروفایل و همه‌ی داده‌هایش حذف شود؟')){const p=pf;Object.keys(D).filter(k=>k.startsWith(p+'.')).forEach(k=>put(k,null,1));put('PF',(get('PF',1)||[]).filter(x=>x.id!==p),1);localStorage.setItem('sp_pf','');render()}},
  kq(k){const m={},c=cfg();let ws=[];lists().forEach(l=>l.words.forEach(w=>{if(w.k===k&&w.miss>0){m[w.t]=l.id;ws.push(w.t)}}));ws=ws.sort(()=>Math.random()-.5);if(c.n)ws=ws.slice(0,c.n);if(!ws.length){alert('کلمه‌ای با این نوع اشتباه نیست');return}begin('*',ws,0,[],m)},
  ics(){const [h,m]=($('#rt').value||'18:00').split(':'),d=new Date(),p=n=>String(n).padStart(2,'0'),ds=d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+'T'+h+m+'00';
    const t=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Spelling//EN','BEGIN:VEVENT','UID:spelling-daily@app','DTSTAMP:'+ds,'DTSTART:'+ds,'DURATION:PT15M','RRULE:FREQ=DAILY','SUMMARY:Spelling practice','BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:Spelling practice','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/calendar'}));a.download='spelling.ics';a.click()},login(){cloud&&cloud.login()},logout(){cloud&&cloud.logout();toast('داده‌های تو روی حساب Google باقی می‌ماند')},
  settings(){if(!pinOK())return;view='settings';render()},stats(){view='stats';render()},
  newlist(){const n=$('#nl').value.trim();if(!n)return;const id=uid();put('L_'+id,{id,name:n,c:Date.now(),words:[]});lid=id;AS={q:'',n:80,sug:[],busy:false,more:false};view='add';render();suggest();loadWL().then(refreshRes)},
  open(v){lid=v;uiState.menuPageSize=100;view='menu';render();loadWL()},
  edit(){view='list';render()},
  hist(v){lid=v;view='hist';render()},
  addw(){AS={q:'',n:80,sug:[],busy:false,more:false};view='add';render();suggest();loadWL().then(refreshRes)},
  more(){AS.n+=80;refreshRes()},def(v){showDef(v)},noop(){},closesheet(){const e=$('#sheet');if(e)e.hidden=true},sayx(v){say(v)},
  automean(v){const l=getL(v);toast('در حال گرفتن معنی…');autoTr(v,l.words.filter(w=>!w.tr).slice(0,60).map(w=>w.t))},
  addone(v){const l=getL(lid);addTo(l,v);put('L_'+l.id,l);autoTr(l.id,[v]);const sh=$('#sheet');if(sh)sh.hidden=true;[...document.querySelectorAll('[data-a=addone]')].filter(b=>b.dataset.v===v).forEach(b=>{b.outerHTML='<span class=ok>✓</span>'})},
  addall(){const l=getL(lid),ws=AS.q.trim()?[]:AS.sug;ws.forEach(w=>addTo(l,w));put('L_'+l.id,l);refreshRes();autoTr(l.id,ws)},
  exp(v){const l=getL(v),a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+l.words.map(w=>[w.t,w.tr||''].map(csvq).join(',')).join('\n')],{type:'text/csv'}));a.download=l.name+'.csv';a.click()},
  del(v){if(pinOK()&&confirm('این لیست حذف شود؟')){const sn=getL(v);put('L_'+v,null);if(get('P')?.listId===v)put('P',null);view='home';render();undoToast('لیست حذف شد',()=>{put('L_'+v,sn);render()})}},
  addwords(){
    const l=getL(lid);
    $('#aw').value.split('\n').forEach(line=>{if(line.includes('=')){const [a,...b]=line.split('='),[tr,nt]=b.join('=').split('|');addTo(l,a,tr,undefined,nt)}else line.split(/[,;،]+/).forEach(a=>addTo(l,a))});
    put('L_'+l.id,l);render();
  },
  delword(v){const l=getL(lid),[x]=l.words.splice(+v,1);put('L_'+l.id,l);render();undoToast('کلمه حذف شد',()=>{const l2=getL(l.id);if(l2){l2.words.splice(+v,0,x);put('L_'+l.id,l2);render()}})},
  editword(v){const l=getL(lid),w=l.words[+v],n=prompt('ویرایش (کلمه = معنی | ترفند حافظه)',w.t+(w.tr||w.nt?' = '+(w.tr||'')+(w.nt?' | '+w.nt:''):''));
    if(n&&n.trim()){const [a,...b]=n.split('='),[tr,nt]=b.join('=').split('|');w.t=a.trim();w.tr=(tr||'').trim();w.nt=(nt||'').trim()||undefined;put('L_'+l.id,l);render()}},
  share(v){const l=getL(v),j=btoa(unescape(encodeURIComponent(JSON.stringify({n:l.name,w:l.words.map(w=>[w.t,w.tr||''])})))),url=location.origin+location.pathname+'#s='+j;
    (navigator.clipboard?navigator.clipboard.writeText(url).then(()=>alert('لینک کپی شد')):Promise.reject()).catch(()=>prompt('این لینک را کپی کن',url))},
  quiz(v,m){
    const l=getL(v),c=cfg(),now=Date.now();
    let ws=l.words.filter(w=>m==='wrong'?w.pend:m==='due'?w.due<=now:true);
    ws=m==='due'?ws.sort((a,b)=>a.due-b.due):ws.sort(()=>Math.random()-.5);
    if(c.n)ws=ws.slice(0,c.n);
    if(!ws.length){alert('کلمه‌ای برای این حالت نیست');return}
    begin(v,ws.map(w=>w.t),0,[],undefined,m==='practise'?'practise':'test');
  },
  resume(){const p=get('P');if(p.i>=p.words.length){Q={...p};finish();return}begin(p.listId,p.words,p.i,p.res,p.map,p.mode)},
  say(){say(Q.words[Q.i])},
  sent(){const i=info(Q.words[Q.i]);i&&i.x&&tts(i.x)},
  hint(){Q.hint=true;const v=$('#ans').value;render();$('#ans').value=v},
  check(a,b,to){
    const q=Q,w=q.words[q.i],val=$('#ans').value.trim()||(to?'—':'');if(!val)return;clearInterval(tmr);
    const nz=x=>w.includes(' ')?x.toLowerCase().replace(/[^\w'\s]/g,'').replace(/\s+/g,' ').trim():x.toLowerCase();
    q.val=val;q.ok=cfg().cs?val===w:nz(val)===nz(w);
    const L2=w.toLowerCase(),V=val.toLowerCase();q.am=false;
    if(!q.ok){if(cfg().spell==='any'&&(V===UKUS[L2]||V===USUK[L2]))q.ok=true;else if(UKUS[L2]===V)q.am=true}
    fx(q.ok);
    const kd=q.ok||q.am?'':kind(w,val);q.kd=kd&&KL[kd];q.k=kd;q.res.push({w,ok:q.ok,a:val,k:kd});
    const l=getL(q.listId==='*'?q.map[w]:q.listId),wd=l&&l.words.find(x=>x.t===w);
    if(wd&&q.mode!=='practise'){if(q.ok){wd.pend=false;wd.box=Math.min((wd.box||0)+1,5)}else{wd.miss=(wd.miss||0)+1;wd.pend=true;wd.box=0}
      wd.h=((wd.h||'')+(q.ok?'✓':'✗')).slice(-6);if(q.ok){const ms=Date.now()-(q.t0||Date.now());wd.ms=Math.round(wd.ms?wd.ms*.7+ms*.3:ms)}if(!q.ok)wd.k=kd;sched(wd,q.ok,Date.now(),!!q.t0&&Date.now()-q.t0<2500);put('L_'+l.id,l);q.tr=wd.tr;q.nt=wd.nt}
    q.fb=true;put('P',{listId:q.listId,words:q.words,i:q.i+1,res:q.res,map:q.map,mode:q.mode});render();
  },
  next(){const q=Q;if(cfg().bee&&!q.ok&&q.res.filter(r=>!r.ok).length>=(cfg().lives||1)){finish();return}q.i++;q.fb=false;q.hint=false;q.tr='';q.nt='';q.t='';q.st=undefined;q.t0=0;if(q.i>=q.words.length){finish();return}
    q.words.slice(q.i,q.i+4).forEach(info);render();say(q.words[q.i])},
  retry(){begin(Q.listId,Q.res.filter(r=>!r.ok).map(r=>r.w),0,[],Q.map,Q.mode)},
  export(){localStorage.setItem('sp_bk',Date.now());const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(D)],{type:'application/json'}));a.download='spelling-backup-'+day(Date.now())+'.json';a.click()},
  imp(){$('#fi').click()},csv(){$('#cf').click()}
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&H[b.dataset.a])H[b.dataset.a](b.dataset.v,b.dataset.m)});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='ans'&&Q){Q.fb?H.next():H.check()}
  if(view==='quiz'&&e.altKey&&Q){if(e.code==='KeyR'){e.preventDefault();H.say()}if(e.code==='KeyS'){e.preventDefault();H.slow()}}});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='wsort'){uiState.wordSort=t.value;render();return}
  if(t.id==='lng'){lang=t.value;localStorage.setItem('sp_lang',lang);render();return}
  if(t.id==='pfs'){localStorage.setItem('sp_pf',t.value);view='home';render();return}
  if(t.id==='rn'&&getL(lid)&&t.value.trim()){const l=getL(lid);l.name=t.value.trim();put('L_'+l.id,l)}
  else if(t.dataset.s==='pin'){put('C',{...cfg(),pin:hp(t.value.trim())});t.value=''}
  else if(t.dataset.s){put('C',{...cfg(),[t.dataset.s]:t.type==='checkbox'?t.checked:(t.tagName==='SELECT'||t.type==='text')?t.value:+t.value});if(['theme','dys','fs'].includes(t.dataset.s))render();if(t.dataset.s==='voice'&&window.speechSynthesis)pickVoice()}
  else if(t.id==='dfi'&&t.files[0]){t.files[0].text().then(async tx=>{await loadWL();const lines=tx.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&x.length<=40&&/^[A-Za-z][A-Za-z'-]*$/.test(x)),n0=WL.length;
    mergeWL(lines);XW=[...new Set([...XW,...lines])];try{await dbSet('xwords',XW)}catch(e){}toast('✓ '+(WL.length-n0)+' کلمه');render()})}
  else if(t.id==='of'&&t.files[0])ocrRun(t.files[0]);
  else if(t.id==='cf'&&t.files[0]){const r=new FileReader(),l=getL(lid);r.onload=()=>{r.result.split(/\r?\n/).forEach(ln=>{const p=csvRow(ln);addTo(l,p[0],p[1])});put('L_'+l.id,l);render()};r.readAsText(t.files[0])}
  else if(t.id==='fi'&&t.files[0]){const r=new FileReader();r.onload=()=>{try{const o=JSON.parse(r.result);let n=0;
    for(const k in o)if(o[k]&&typeof o[k].u==='number'&&(!D[k]||o[k].u>D[k].u)){D[k]=o[k];n++;push(k)}
    persist();alert(n+' مورد بازیابی شد');render()}catch(x){alert('فایل نامعتبر است')}};r.readAsText(t.files[0])}
});
const recs={};let mr=null;
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open('sp_rec',1);r.onupgradeneeded=()=>r.result.createObjectStore('r');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function recLoad(){try{const db=await idb(),st=db.transaction('r').objectStore('r'),rq=st.getAll(),kq=st.getAllKeys();
  await new Promise(r=>{rq.onsuccess=r});await new Promise(r=>{kq.onsuccess=r});kq.result.forEach((k,i)=>{recs[k]=URL.createObjectURL(rq.result[i])})}catch(e){}}
async function recSave(w,b){const db=await idb();db.transaction('r','readwrite').objectStore('r').put(b,w);recs[w]=URL.createObjectURL(b)}
async function recDel(w){const db=await idb();db.transaction('r','readwrite').objectStore('r').delete(w);delete recs[w]}
async function recToggle(w,btn){
  if(mr&&mr.state==='recording'){mr.stop();return}
  try{const st=await navigator.mediaDevices.getUserMedia({audio:true});mr=new MediaRecorder(st);const ch=[];mr.ondataavailable=e=>ch.push(e.data);
    mr.onstop=async()=>{st.getTracks().forEach(t=>t.stop());await recSave(w.toLowerCase(),new Blob(ch,{type:mr.mimeType||'audio/mp4'}));render()};mr.start();if(btn)btn.textContent='⏹'}
  catch(e){toast('اجازه‌ی میکروفون داده نشد')}
}
function recView(){
  const l=getL(lid);
  return `<button class=link data-a=open data-v="${l.id}">← ${U(l.name)}</button><h1>ضبط صدا</h1><p class=mut><small>ضبط‌ها فقط روی همین دستگاه ذخیره می‌شوند.</small></p>`
   +l.words.map((w,i)=>`<div class=w><span dir=ltr>${esc(w.t)}</span><span><button class=sec data-a=rec data-v="${i}">🎙</button>${recs[w.t.toLowerCase()]?`<button class=link data-a=playw data-v="${i}" aria-label="پخش صدا">▶</button><button class=link data-a=delrec data-v="${i}" aria-label="حذف">🗑</button>`:''}</span></div>`).join('');
}
const hp=x=>x?'h'+[...('sp'+x)].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,7):'';
const pinOK=()=>{const p=cfg().pin;if(!p)return true;const x=(prompt('رمز والد')||'').trim();return p[0]==='h'?hp(x)===p:x===String(p)};
document.addEventListener('input',e=>{const t=e.target;if(t.id==='sq'){AS.q=t.value;AS.n=80;refreshRes();clearTimeout(AS.tm);AS.tm=setTimeout(()=>onlineSearch(AS.q),350)}else if(t.id==='wq'){const q=t.value.trim().toLowerCase();document.querySelectorAll('#wl .w').forEach(r=>{r.hidden=!!q&&!(r.dataset.t||'').includes(q)})}});
function checkShare(){
  const m=location.hash.match(/^#s=(.+)/);if(!m)return;
  try{const o=JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    if(confirm('لیست «'+o.n+'» ('+o.w.length+' کلمه) اضافه شود؟')){const id=uid(),l={id,name:o.n,c:Date.now(),words:[]};o.w.slice(0,500).forEach(x=>addTo(l,String(x[0]).slice(0,200),String(x[1]||'').slice(0,200)));put('L_'+id,l)}}catch(e){}
  history.replaceState(null,'',location.pathname);
}
async function ocrRun(f){ // free in-browser OCR (Tesseract.js from CDN)
  const a=$('#aw');a.placeholder='در حال خواندن عکس (بار اول ممکن است چند دقیقه طول بکشد)…';
  try{const T=await import('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js'),r=await (T.default||T).recognize(f,'eng');
    a.value=[...new Set((r.data.text.match(/[A-Za-z][A-Za-z'-]{2,}/g)||[]).map(x=>x.toLowerCase()))].join('\n');
    a.placeholder='کلمات را بررسی و ویرایش کن، بعد «افزودن» را بزن'}
  catch(e){a.placeholder='خواندن عکس ممکن نشد: '+e.message}
}
if('serviceWorker' in navigator&&location.protocol.startsWith('http')){
  const had=!!navigator.serviceWorker.controller;navigator.serviceWorker.register('sw.js');
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had)$('#upd').hidden=false});
}
loadNS('guest');if('speechSynthesis' in window)pickVoice();migrate();{const sp=new URLSearchParams(location.search||''),st=[sp.get('title'),sp.get('text'),sp.get('url')].filter(Boolean).join('\n');if(location.hash.startsWith('#c=')){PCH=location.hash.slice(3);history.replaceState(null,'',location.pathname)}else if(st){history.replaceState(null,'',location.pathname);setTimeout(()=>handleShareText(st),200)}}checkShare();render();if(!localStorage.getItem('sp_seen')&&!lists().length)drawIntro();if(location.hash==='#plan'){history.replaceState(null,'',location.pathname);H.plan()}recLoad();initCloud().catch(()=>{});
