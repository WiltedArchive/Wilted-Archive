// ══════════════════════════════════════════════════════
//  WILTED — script.js  (Firebase Firestore backend)
// ══════════════════════════════════════════════════════

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const THREADS_COL  = db.collection('threads');
const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

function cutoff() {
  return firebase.firestore.Timestamp.fromMillis(Date.now() - TWO_WEEKS_MS);
}

// ── Auto-mod ──────────────────────────────────────────
const BLOCKED = ['fuck','shit','bitch','asshole','bastard','cunt','dick',
  'pussy','cock','nigger','nigga','faggot','retard','whore','slut',
  'motherfucker','kys','kill yourself'];
function blocked(text) {
  return BLOCKED.some(w => new RegExp(`\\b${w.replace(/ /g,'\\s+')}\\b`,'i').test(text));
}

// ── Utils ─────────────────────────────────────────────
function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function ago(ts) {
  const ms = ts?.toMillis ? ts.toMillis() : Number(ts);
  const d  = Date.now()-ms, m=Math.floor(d/60000);
  if(m<1) return 'just now';
  if(m<60) return m+'m ago';
  const h=Math.floor(m/60);
  if(h<24) return h+'h ago';
  const dy=Math.floor(h/24);
  if(dy<7) return dy+'d ago';
  return new Date(ms).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
}

let allThreads = [];

// ══════════════════════════════════════════════════════
//  NAV
// ══════════════════════════════════════════════════════
document.querySelectorAll('.nav-link').forEach(l => l.addEventListener('click', e => {
  e.preventDefault();
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(x=>x.classList.remove('active'));
  document.getElementById('view-'+l.dataset.view)?.classList.add('active');
  l.classList.add('active');
  if(l.dataset.view==='social') renderStats();
}));

// ══════════════════════════════════════════════════════
//  MODAL
// ══════════════════════════════════════════════════════
const modal   = document.getElementById('thread-modal');
const mInner  = document.getElementById('thread-modal-inner');
const mClose  = document.getElementById('modal-close');
const mOverlay= document.getElementById('modal-overlay');

function openModal(t) {
  const tags = [...(t.tags||[]),...(t.grades||[])];
  mInner.innerHTML = `
    <div class="post-meta">${esc(t.author||'Anonymous')} · ${ago(t.ts)}</div>
    <div class="modal-title">${esc(t.title)}</div>
    <div class="post-divider"></div>
    <div class="modal-body">${esc(t.body)}</div>
    <div class="post-divider"></div>
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <div class="post-tags">${tags.map(x=>`<span class="tag ${x.startsWith('Grade')?'grade-tag':''}">${esc(x)}</span>`).join('')}</div>
      ${t.fileName?`<div class="modal-attachment">⊕ ${esc(t.fileName)}</div>`:''}
    </div>`;
  modal.style.display='flex'; document.body.style.overflow='hidden';
}
function closeModal() { modal.style.display='none'; document.body.style.overflow=''; }
mClose.addEventListener('click',closeModal);
mOverlay.addEventListener('click',closeModal);
document.addEventListener('keydown',e=>{ if(e.key==='Escape') closeModal(); });

// ══════════════════════════════════════════════════════
//  BUILD ELEMENTS
// ══════════════════════════════════════════════════════
function threadRow(t) {
  const el=document.createElement('div'); el.className='thread-row';
  const st=(t.tags||[]).map(x=>`<span class="thread-tag">${esc(x)}</span>`).join('');
  const gt=(t.grades||[]).map(x=>`<span class="thread-tag grade">${esc(x)}</span>`).join('');
  el.innerHTML=`<div><div class="thread-title">${esc(t.title)}</div><div class="post-meta" style="margin-top:4px">${esc(t.author||'Anonymous')}</div><div class="thread-tags">${st}${gt}</div>${t.fileName?`<div class="thread-attachment">⊕ ${esc(t.fileName)}</div>`:''}</div><div class="thread-info">${ago(t.ts)}<br>${(t.tags||[])[0]||'General'}</div>`;
  el.addEventListener('click',()=>openModal(t));
  return el;
}

function libraryCard(t) {
  const el=document.createElement('div'); el.className='library-card';
  const st=(t.tags||[]).map(x=>`<span class="thread-tag">${esc(x)}</span>`).join('');
  const gt=(t.grades||[]).map(x=>`<span class="thread-tag grade">${esc(x)}</span>`).join('');
  el.innerHTML=`<div class="library-card-title">${esc(t.title)}</div><div class="library-card-body">${esc(t.body)}</div><div class="library-card-footer"><div class="post-tags" style="margin-bottom:4px">${st}${gt}</div>${t.fileName?`<div class="thread-attachment">⊕ ${esc(t.fileName)}</div>`:''}<div class="library-card-meta">${esc(t.author||'Anonymous')} · ${ago(t.ts)}</div></div>`;
  el.addEventListener('click',()=>openModal(t));
  return el;
}

function hideLoad(id) { const e=document.getElementById(id); if(e) e.style.display='none'; }

// ══════════════════════════════════════════════════════
//  LIVE FIRESTORE LISTENER — auto-refreshes all views
// ══════════════════════════════════════════════════════
THREADS_COL
  .where('ts','>',cutoff())
  .orderBy('ts','desc')
  .onSnapshot(snap => {
    allThreads = snap.docs.map(d=>({id:d.id,...d.data()}));
    renderHome(); renderQuestions(); renderLibrary(); renderStats();
  }, err => {
    console.error(err);
    ['home-loading','questions-loading','library-loading'].forEach(hideLoad);
    document.getElementById('home-thread-list').innerHTML=
      '<div class="empty-state">Could not connect. Check your Firebase config in firebase-config.js.</div>';
  });

function renderHome() {
  hideLoad('home-loading');
  const el=document.getElementById('home-thread-list'); el.innerHTML='';
  const s=allThreads.slice(0,8);
  if(!s.length){el.innerHTML='<div class="empty-state">No threads yet. Be the first to post.</div>';return;}
  s.forEach(t=>el.appendChild(threadRow(t)));
}
function renderQuestions() {
  hideLoad('questions-loading');
  const el=document.getElementById('questions-thread-list');
  const em=document.getElementById('questions-empty');
  el.innerHTML='';
  if(!allThreads.length){em.style.display='block';return;}
  em.style.display='none';
  allThreads.forEach(t=>el.appendChild(threadRow(t)));
}

let libSearch='', libFilter='all';
function renderLibrary() {
  hideLoad('library-loading');
  const grid=document.getElementById('library-grid');
  const empty=document.getElementById('library-empty');
  grid.innerHTML='';
  let list=[...allThreads];
  if(libFilter!=='all') list=list.filter(t=>(t.tags||[]).includes(libFilter)||(t.grades||[]).includes(libFilter));
  if(libSearch.trim()){const q=libSearch.toLowerCase(); list=list.filter(t=>t.title.toLowerCase().includes(q)||(t.body||'').toLowerCase().includes(q)||(t.author||'').toLowerCase().includes(q)||(t.tags||[]).some(x=>x.toLowerCase().includes(q))||(t.grades||[]).some(x=>x.toLowerCase().includes(q)));}
  if(!list.length){empty.style.display='block';return;}
  empty.style.display='none';
  list.forEach(t=>grid.appendChild(libraryCard(t)));
}
document.getElementById('library-search').addEventListener('input',function(){libSearch=this.value;renderLibrary();});
document.querySelectorAll('.filter-btn').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.filter-btn').forEach(x=>x.classList.remove('active'));
  b.classList.add('active'); libFilter=b.dataset.filter; renderLibrary();
}));

function renderStats() {
  const tags={}; allThreads.forEach(t=>(t.tags||[]).forEach(tag=>{tags[tag]=(tags[tag]||0)+1;}));
  const top=Object.entries(tags).sort((a,b)=>b[1]-a[1])[0];
  const el=document.getElementById('more-stats'); if(!el)return;
  el.innerHTML=`<div class="stat-item"><div class="stat-num">${allThreads.length}</div><div class="stat-label">Active Threads</div></div><div class="stat-item"><div class="stat-num">${Object.keys(tags).length}</div><div class="stat-label">Subjects Covered</div></div>${top?`<div class="stat-item"><div class="stat-num" style="font-size:1rem;padding-top:.5rem">${top[0]}</div><div class="stat-label">Top Subject</div></div>`:''}`;
}

// ══════════════════════════════════════════════════════
//  UPLOAD
// ══════════════════════════════════════════════════════
let selTags=[], selGrades=[], selFile=null;

document.querySelectorAll('.tag-btn').forEach(b=>b.addEventListener('click',()=>{
  const t=b.dataset.tag;
  if(selTags.includes(t)){selTags=selTags.filter(x=>x!==t);b.classList.remove('selected');}
  else{selTags.push(t);b.classList.add('selected');}
}));
document.querySelectorAll('.grade-btn').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.grade-btn').forEach(x=>x.classList.remove('selected'));
  const g=b.dataset.grade;
  if(selGrades[0]===g){selGrades=[];}else{selGrades=[g];b.classList.add('selected');}
}));

const fileDrop=document.getElementById('file-drop'),fileInput=document.getElementById('file-input'),filePreview=document.getElementById('file-preview'),fileDropInner=document.getElementById('file-drop-inner');
fileDrop.addEventListener('click',()=>fileInput.click());
fileDrop.addEventListener('dragover',e=>{e.preventDefault();fileDrop.style.borderColor='rgba(200,191,207,.6)';});
fileDrop.addEventListener('dragleave',()=>fileDrop.style.borderColor='');
fileDrop.addEventListener('drop',e=>{e.preventDefault();fileDrop.style.borderColor='';setFile(e.dataTransfer.files[0]);});
fileInput.addEventListener('change',()=>setFile(fileInput.files[0]));
function setFile(f){if(!f)return;selFile=f;fileDropInner.style.display='none';filePreview.style.display='block';filePreview.textContent=`⊕  ${f.name}  (${(f.size/1024).toFixed(1)} KB)`;}

document.getElementById('upload-submit').addEventListener('click', async()=>{
  const title=document.getElementById('upload-title').value.trim();
  const body=document.getElementById('upload-body').value.trim();
  const author=document.getElementById('upload-author').value.trim();
  if(!title){feedback('Please enter a title.',false);return;}
  if(!body){feedback('Please enter a body.',false);return;}
  if(blocked(title)||blocked(body)||blocked(author)){feedback('Your post contains language that is not permitted.',false);return;}

  const btn=document.getElementById('upload-submit');
  btn.disabled=true; btn.textContent='Posting…';
  try {
    await THREADS_COL.add({
      title, body,
      author: author||'Anonymous',
      tags:   [...selTags],
      grades: [...selGrades],
      fileName: selFile?selFile.name:null,
      ts:       firebase.firestore.FieldValue.serverTimestamp(),
      // expiresAt drives the Firestore TTL policy — documents are auto-deleted after 14 days
      expiresAt: firebase.firestore.Timestamp.fromMillis(Date.now()+TWO_WEEKS_MS),
    });
    feedback('Thread posted successfully.',true);
    clearForm();
    setTimeout(()=>{
      document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
      document.querySelectorAll('.nav-link').forEach(x=>x.classList.remove('active'));
      document.getElementById('view-home').classList.add('active');
      document.querySelector('[data-view="home"]').classList.add('active');
    },1200);
  } catch(e) {
    console.error(e); feedback('Failed to post. Check your Firebase config.',false);
  } finally { btn.disabled=false; btn.textContent='Post Thread ✦'; }
});

document.getElementById('upload-clear').addEventListener('click',clearForm);
function clearForm(){
  ['upload-title','upload-body','upload-author'].forEach(id=>document.getElementById(id).value='');
  selTags=[];selGrades=[];selFile=null;
  document.querySelectorAll('.tag-btn,.grade-btn').forEach(b=>b.classList.remove('selected'));
  filePreview.style.display='none';fileDropInner.style.display='block';fileInput.value='';
}
function feedback(msg,ok){
  const el=document.getElementById('upload-feedback');
  el.textContent=msg; el.className='upload-feedback '+(ok?'success':'error'); el.style.display='block';
  setTimeout(()=>el.style.display='none',3500);
}

// ══════════════════════════════════════════════════════
//  TILT CARD
// ══════════════════════════════════════════════════════
const card=document.getElementById('tilt-card'),shimmer=document.getElementById('shimmer'),MT=14;
document.addEventListener('mousemove',e=>{
  if(!card)return;
  const r=card.getBoundingClientRect(),dx=(e.clientX-(r.left+r.width/2))/(window.innerWidth/2),dy=(e.clientY-(r.top+r.height/2))/(window.innerHeight/2);
  card.style.transform=`rotateX(${-dy*MT}deg) rotateY(${dx*MT}deg) translateZ(10px)`;
  card.style.boxShadow=`${-dx*MT*1.5}px ${dy*MT*1.5}px 40px rgba(0,0,0,.8),0 0 60px rgba(139,26,26,.08)`;
  if(shimmer)shimmer.style.background=`radial-gradient(ellipse 50% 45% at ${((e.clientX-r.left)/r.width*100).toFixed(1)}% ${((e.clientY-r.top)/r.height*100).toFixed(1)}%,rgba(200,191,207,.09) 0%,transparent 70%)`;
});
card?.addEventListener('mouseleave',()=>{card.style.transform='rotateX(0) rotateY(0) translateZ(0)';card.style.boxShadow='0 0 60px rgba(0,0,0,.6)';});

// ══════════════════════════════════════════════════════
//  CURSOR
// ══════════════════════════════════════════════════════
const cur=document.getElementById('cursor'),curR=document.getElementById('cursor-ring');
document.addEventListener('mousemove',e=>{cur.style.left=curR.style.left=e.clientX+'px';cur.style.top=curR.style.top=e.clientY+'px';});

// ══════════════════════════════════════════════════════
//  PIXEL CITY
// ══════════════════════════════════════════════════════
(function(){
  const cv=document.getElementById('pixel-city'),ctx=cv.getContext('2d'),PX=4,STRIP=2400;
  function resize(){cv.width=window.innerWidth;cv.height=140;} resize(); window.addEventListener('resize',resize);
  const C={sky:'#0e0c1e',skyMid:'#161228',far:['#1c1830','#191528','#211d38'],near:['#252040','#2a2550','#1e1a3a'],winL:['#b8b0f0','#9890d8','#fffff0','#c8e0ff','#e0d0ff'],winO:'#181430',ground:'#0a081a',gLine:'#14102a',star:'#e8e0ff'};
  function genS(minH,maxH,minW,maxW,cols,wd,gOff){
    const oc=document.createElement('canvas');oc.width=STRIP;oc.height=140;const c2=oc.getContext('2d');
    let x=0;
    while(x<STRIP+maxW){
      const bw=minW+Math.floor(Math.random()*(maxW-minW+1)),bh=minH+Math.floor(Math.random()*(maxH-minH+1));
      const rx=Math.floor(x/PX)*PX,rw=Math.ceil(bw/PX)*PX,ry=Math.floor((140-gOff-bh)/PX)*PX,rh=Math.ceil(bh/PX)*PX;
      c2.fillStyle=cols[Math.floor(Math.random()*cols.length)];c2.fillRect(rx,ry,rw,rh);
      for(let wy=ry+PX;wy<ry+rh-PX;wy+=PX*2)for(let wx=rx+PX;wx<rx+rw-PX;wx+=PX*2){c2.fillStyle=Math.random()<wd?C.winL[Math.floor(Math.random()*C.winL.length)]:C.winO;c2.fillRect(wx,wy,PX,PX);}
      x+=bw+Math.floor(Math.random()*6)+2;
    }return oc;
  }
  const stars=Array.from({length:30},()=>({x:Math.random()*STRIP,y:Math.random()*55,r:Math.random()>.7?2:1,a:.3+Math.random()*.6}));
  const far=genS(14,36,16,36,C.far,0.45,18),near=genS(28,64,24,56,C.near,0.55,10);
  let fo=0,no=0;
  function draw(){
    const W=cv.width,H=cv.height;ctx.clearRect(0,0,W,H);
    const s=ctx.createLinearGradient(0,0,0,H);s.addColorStop(0,C.sky);s.addColorStop(1,C.skyMid);ctx.fillStyle=s;ctx.fillRect(0,0,W,H);
    const mx=80,my=28,mr=22;
    ctx.fillStyle='rgba(200,190,255,0.12)';ctx.beginPath();ctx.arc(mx,my,mr+14,0,Math.PI*2);ctx.fill();
    for(let py=my-mr;py<my+mr;py+=PX)for(let px2=mx-mr;px2<mx+mr;px2+=PX){const d=Math.sqrt((px2+PX/2-mx)**2+(py+PX/2-my)**2);if(d<mr){ctx.fillStyle=d<mr*.6?'#e0d8ff':d<mr*.85?'#ccc4f4':'#bab0e8';ctx.fillRect(Math.floor(px2/PX)*PX,Math.floor(py/PX)*PX,PX,PX);}}
    const sOff=fo*.3;stars.forEach(s2=>{const sx=((s2.x-sOff%STRIP)+STRIP)%STRIP;if(sx<W&&s2.y<60){ctx.globalAlpha=s2.a;ctx.fillStyle=C.star;ctx.fillRect(Math.floor(sx/PX)*PX,Math.floor(s2.y/PX)*PX,s2.r,s2.r);}});ctx.globalAlpha=1;
    const ff=((fo%STRIP)+STRIP)%STRIP,nf=((no%STRIP)+STRIP)%STRIP;
    ctx.drawImage(far,-ff,0,STRIP,H);ctx.drawImage(far,STRIP-ff,0,STRIP,H);
    ctx.drawImage(near,-nf,0,STRIP,H);ctx.drawImage(near,STRIP-nf,0,STRIP,H);
    ctx.fillStyle=C.gLine;ctx.fillRect(0,H-18,W,2);ctx.fillStyle=C.ground;ctx.fillRect(0,H-16,W,16);
    const fade=ctx.createLinearGradient(0,0,0,30);fade.addColorStop(0,'rgba(3,2,6,1)');fade.addColorStop(1,'rgba(3,2,6,0)');ctx.fillStyle=fade;ctx.fillRect(0,0,W,30);
    fo+=0.25;no+=0.55;requestAnimationFrame(draw);
  }
  draw();
})();

// ══════════════════════════════════════════════════════
//  PARTICLES, DRIPS, CORNERS
// ══════════════════════════════════════════════════════
const pC=document.getElementById('particles');
for(let i=0;i<28;i++){const p=document.createElement('div');p.className='particle';const b=Math.random()>.7?2:1;p.style.cssText=`left:${Math.random()*100}%;bottom:-10px;animation-duration:${15+Math.random()*20}s;animation-delay:-${Math.random()*20}s;--dx:${(Math.random()-.5)*80}px;width:${b}px;height:${b}px;opacity:${.3+Math.random()*.5};`;pC.appendChild(p);}
const dC=document.getElementById('drips');
for(let i=0;i<12;i++){const d=document.createElement('div');d.className='drip';d.style.cssText=`left:${Math.random()*100}%;height:${60+Math.random()*200}px;animation-duration:${6+Math.random()*10}s;animation-delay:-${Math.random()*8}s;opacity:${.1+Math.random()*.2};`;dC.appendChild(d);}
const tlH=document.querySelector('.corner-tl').innerHTML;
['.corner-tr','.corner-bl','.corner-br'].forEach(s=>{document.querySelector(s).innerHTML=tlH;});