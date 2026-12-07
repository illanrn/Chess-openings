/* Shared helpers for index.html and year-review.html (storage, names, formatting). */
const $=id=>document.getElementById(id);

// ---------- IndexedDB cache (all accounts in one store) ----------
const dbp=new Promise((res,rej)=>{const r=indexedDB.open('lot',2);
  r.onupgradeneeded=()=>{const db=r.result;
    if(!db.objectStoreNames.contains('games'))db.createObjectStore('games',{keyPath:'key'}).createIndex('user','user');
    if(!db.objectStoreNames.contains('tourneys'))db.createObjectStore('tourneys',{keyPath:'key'})};
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const rq=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const dbEvery=async()=>rq((await dbp).transaction('games').objectStore('games').getAll());
const dbTx=async(fn,store='games')=>{const db=await dbp;return new Promise((res,rej)=>{const tx=db.transaction(store,'readwrite');fn(tx.objectStore(store));tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})};
const dbPut=arr=>dbTx(s=>arr.forEach(g=>s.put(g)));
const dbDel=keys=>dbTx(s=>keys.forEach(k=>s.delete(k)));
// tournaments live in their own store of the same database, so backups and the year page share them
const dbAllT=async()=>rq((await dbp).transaction('tourneys').objectStore('tourneys').getAll());
const dbPutT=arr=>dbTx(s=>arr.forEach(t=>s.put(t)),'tourneys');
const dbDelT=keys=>dbTx(s=>keys.forEach(k=>s.delete(k)),'tourneys');

// ---------- Opening names: one canonical key per opening, whatever the site calls it ----------
// Lichess says "Caro-Kann Defense", Chess.com says "Caro Kann Defense": both map to the same key.
const canon=n=>String(n).toLowerCase().replace(/['’:,]/g,'').replace(/-/g,' ').replace(/\s+/g,' ').trim();
const DISP={'caro kann defense':'Caro-Kann Defense','nimzo indian defense':'Nimzo-Indian Defense','kings indian defense':"King's Indian Defense",'queens indian defense':"Queen's Indian Defense",
  'queens gambit':"Queen's Gambit",'queens gambit declined':"Queen's Gambit Declined",'queens gambit accepted':"Queen's Gambit Accepted",'kings gambit':"King's Gambit",
  'petrovs defense':"Petrov's Defense",'semi slav defense':'Semi-Slav Defense','grunfeld defense':'Grünfeld Defense'},DL={};
// Known family names. Grows with every Lichess family seen, so Chess.com names can be matched to them.
const FAMS=new Set(['ruy lopez','sicilian defense','french defense','caro kann defense','italian game','scotch game','queens gambit declined','queens gambit accepted','queens gambit','london system','kings indian defense','nimzo indian defense','queens indian defense','english opening','reti opening','pirc defense','modern defense','scandinavian defense','alekhine defense','dutch defense','slav defense','semi slav defense','vienna game','kings gambit','four knights game','petrovs defense','philidor defense','benoni defense','grunfeld defense','catalan opening','bird opening','trompowsky attack','colle system','torre attack','evans gambit','danish gambit','bishops opening','center game','budapest defense','benko gambit','old indian defense','zukertort opening']);
let fcache={};
const note=(c,raw,src)=>{if(src==='lichess'){if(!DL[c]){DL[c]=1;DISP[c]=raw}}else if(!DISP[c])DISP[c]=raw;return c};
function primeNames(arr){
  const n=FAMS.size;
  arr.forEach(g=>{if(g.src!=='chesscom'&&g.name){const f=g.name.split(':')[0],c=canon(f);FAMS.add(c);note(c,f,'lichess')}});
  if(FAMS.size!==n)fcache={};
}
const fam=g=>{
  const raw=g.name||'Unknown';
  if(g.src!=='chesscom'){const f=raw.split(':')[0];return note(canon(f),f,g.src)}
  if(fcache[raw])return fcache[raw];
  const c=canon(raw);let best='';
  for(const f of FAMS)if((c===f||c.startsWith(f+' '))&&f.length>best.length)best=f;
  if(!best){const m=raw.match(/^(.*?(?:Defense|Opening|Game|Attack|System|Gambit(?: Declined| Accepted)?))(?: |$)/),f=m?m[1]:raw;best=note(canon(f),f,'chesscom')}
  return fcache[raw]=best;
};
const full=g=>{const r=g.name||'Unknown';return note(canon(r),r,g.src)};
const disp=k=>DISP[k]||(/\d\./.test(k)?k:k.replace(/\b\w/g,c=>c.toUpperCase()));

// ---------- Formatting ----------
const accKey=g=>g.src+':'+g.user;
const esc=x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const normTc=x=>{const m=String(x||'').match(/^(\d+)(?:\+(\d+))?$/);return m?m[1]+'+'+(m[2]||0):''};
const tcLabel=tc=>{if(!tc)return 'Daily / none';const [a,b]=tc.split('+').map(Number),m=a/60,ms=m===.25?'¼':m===.5?'½':m===.75?'¾':String(+m.toFixed(2));return ms+'+'+b};
const real=g=>g.opp&&g.ot!=='BOT'&&!['Stockfish AI','Anonymous','?'].includes(g.opp);
const dkey=d=>d.getFullYear()+'-'+d.getMonth()+'-'+d.getDate();
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const oLink=(name,src)=>`<a href="${src==='lichess'?'https://lichess.org/@/':'https://www.chess.com/member/'}${encodeURIComponent(name)}" target="_blank" rel="noopener">${esc(name)}</a> <span class="src ${src==='lichess'?'li':'cc'}">${src==='lichess'?'Lichess':'Chess.com'}</span>`;
const gameUrl=g=>g.src==='lichess'?'https://lichess.org/'+g.id:(g.u||'');
// game duration in seconds when the site gives start and end times; undefined otherwise
const okDur=s=>s>0&&s<28800?Math.round(s):undefined;
const pgnStart=(d,t)=>{const [Y,M,D]=(d||'').split('.').map(Number),[h,m,s]=(t||'').split(':').map(Number);return Date.UTC(Y,M-1,D,h,m,s)};

// ---------- Tournaments (best effort: a site that does not answer is skipped) ----------
// keys: ["lichess:name","chesscom:name"]. Options: year (only that year), limit (Chess.com tournaments to read), onProgress(text).
async function getJson(u){const r=await fetch(u);if(!r.ok)throw new Error(r.status);return r.json()}
async function tourneys(keys,{year=null,limit=60,onProgress=()=>{},known=null}={}){
  const out=[],ok=ts=>ts&&(year==null||new Date(ts).getFullYear()===year);
  for(const k of keys){
    const src=k.split(':')[0],user=k.split(':').slice(1).join(':');
    try{
      if(src==='lichess'){
        onProgress(`Lichess ${user}: reading tournaments…`);
        const r=await fetch(`https://lichess.org/api/user/${encodeURIComponent(user)}/tournament/played?nb=500&performance=true`,{headers:{Accept:'application/x-ndjson'}});
        if(!r.ok)continue;
        (await r.text()).split('\n').filter(Boolean).forEach(l=>{
          const o=JSON.parse(l),t=o.tournament||{},p=o.player||{},ts=new Date(t.startsAt).getTime();
          if(!ok(ts))return;
          out.push({key:'lichess:'+user+':'+t.id,src,user,name:t.fullName||t.name||'Arena',url:'https://lichess.org/tournament/'+t.id,rank:p.rank,of:t.nbPlayers,score:p.score,games:p.games,perf:p.performance,speed:(t.perf&&(t.perf.name||t.perf.key))||'',date:ts});
        });
      }else{
        const dd=await getJson(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/tournaments`),list=(dd.finished||[]).slice(0,limit);
        for(const [i,f] of list.entries()){   // one extra request each, to learn the date
          onProgress(`Chess.com ${user}: tournament ${i+1}/${list.length}…`);
          try{
            const id=(f['@id']||f.url||'').split('/').pop();if(known&&known.has('cc:'+user+':'+id))continue;const t=await getJson('https://api.chess.com/pub/tournament/'+id),ts=(t.finish_time||t.start_time||0)*1000;
            if(!ok(ts))continue;
            out.push({key:'cc:'+user+':'+id,src,user,name:t.name||id,url:f.url||t.url,rank:f.placement,of:f.total_players,score:f.points_awarded,games:(f.wins||0)+(f.draws||0)+(f.losses||0),wins:f.wins,draws:f.draws,losses:f.losses,speed:f.time_class||'',date:ts});
          }catch(e){}
        }
      }
    }catch(e){}
  }
  return out;
}

// Provisional ratings (the "?" on Lichess) are not real ratings yet. Lichess flags them (g.prov, stored on sync);
// without a flag (older cache, Chess.com) the first 10 games per account and time control are treated as provisional.
function provSet(arr){
  const set=new Set(),seq={};
  arr.slice().sort((a,b)=>a.t-b.t).forEach(g=>{
    if(g.prov===1){set.add(g.key);return}
    if(g.prov===0)return;
    const k=g.src+g.user+'|'+g.speed;seq[k]=(seq[k]||0)+1;if(seq[k]<=10)set.add(g.key);
  });
  return set;
}
