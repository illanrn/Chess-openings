/* Year in review: story-style pages from the same IndexedDB cache as the main page. */
let all=[],picked=new Set(),Y=0,slides=[],cur=0;
const cct=(()=>{try{return JSON.parse(localStorage.getItem('cct')||'{}').map||{}}catch{return {}}})();
const titleOf=g=>g.ot||(g.src==='chesscom'?cct[(g.opp||'').toLowerCase()]||'':'');
const yrOf=g=>new Date(g.t).getFullYear(),now=new Date();
const allowed=y=>y<now.getFullYear()||(y===now.getFullYear()&&now.getMonth()===11);
const scr=g=>g.res==='w'?1:g.res==='d'?.5:0;
const LONG=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const siteTag=src=>`<span class="src ${src==='lichess'?'li':'cc'}">${src==='lichess'?'Lichess':'Chess.com'}</span>`;
const aLabel=k=>{const [s,...u]=k.split(':');return `${esc(u.join(':'))} ${siteTag(s)}`};
const when=t=>new Date(t).toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
const resWord=g=>g.res==='w'?'you won':g.res==='d'?'a draw':'you lost';
const badge=t=>t?`<span class="tag title">${esc(t)}</span>`:'';
const glink=g=>{const u=gameUrl(g);return u?`<a class="pill" href="${u}" target="_blank" rel="noopener">View game ↗</a>`:''};
const cnt=(arr,f)=>{const o={};arr.forEach(g=>{const k=f(g);if(k==null)return;const e=o[k]??={k,n:0,w:0,d:0,s:0,g0:g};e.n++;e.s+=scr(g);if(g.res==='w')e.w++;if(g.res==='d')e.d++});return Object.values(o).sort((a,b)=>b.n-a.n)};
const bars=(rows,total)=>rows.map(r=>`<div class="bar"><div>${r.l}</div><div class="bt"><i style="width:${Math.max(1,100*r.v/total).toFixed(1)}%"></i></div><div class="bv">${r.t}</div></div>`).join('');
const rowsHtml=(arr,f)=>arr.length?arr.map(x=>`<div class="li-row">${f(x)}</div>`).join(''):'<div class="mut">–</div>';
const gameCard=g=>`<div class="gc"><div class="opp">${esc(g.opp||'Unknown opponent')} ${badge(titleOf(g))} ${siteTag(g.src)}</div>
  <div class="meta">${g.or?'rated '+g.or:''}${g.r?(g.or?' · ':'')+'you '+g.r:''}${g.or||g.r?' · ':''}you played ${g.color} · ${resWord(g)}</div>
  <div class="meta">${esc(disp(full(g)))}</div><div class="meta">${when(g.t)}</div>${glink(g)}</div>`;
const pc=e=>Math.round(100*e.s/e.n)+'%';
const fmtH=s=>{const h=s/3600;return h>=100?String(Math.round(h)):h.toFixed(1)};

function build(){
  const mine=all.filter(g=>picked.has(accKey(g))),G=mine.filter(g=>yrOf(g)===Y).sort((a,b)=>a.t-b.t);
  const before=mine.filter(g=>yrOf(g)<Y),lastY=mine.filter(g=>yrOf(g)===Y-1),n=G.length,out=[],sum={};
  primeNames(mine);
  const W=G.filter(g=>g.res==='w').length,D=G.filter(g=>g.res==='d').length,L=n-W-D,score=Math.round(100*(W+D/2)/n);
  const accs=cnt(G,accKey),plat=cnt(G,g=>g.src);
  sum.games=n;sum.wdl=`${W} / ${D} / ${L}`;sum.score=score;sum.accs=accs.length;

  out.push(`<div class="kick">Opening Trends presents</div><h1>${Y}</h1><div class="lead">your year in chess</div><div class="n mid" data-count="${n}">${n}</div><div class="l">games across ${accs.length} account${accs.length>1?'s':''} on ${plat.length} platform${plat.length>1?'s':''}</div>`);

  const mon=Array(12).fill(0);G.forEach(g=>mon[new Date(g.t).getMonth()]++);const mm=Math.max(...mon);
  out.push(`<div class="kick">Games played</div><h2>${n} games, ${score}% score</h2>
    ${bars(accs.map(e=>({l:aLabel(e.k),v:e.n,t:`${e.n} · ${Math.round(100*e.n/n)}%`})),n)}
    ${accs.length>1?`<div class="mut small" style="margin-top:10px">By platform: ${plat.map(e=>`${e.k==='lichess'?'Lichess':'Chess.com'} ${e.n}`).join(' · ')}</div>`:''}
    <div class="strip"><i class="w" style="flex:${W}"></i><i class="d" style="flex:${D}"></i><i class="l" style="flex:${L}"></i></div>
    <div class="mut small">${W} wins · ${D} draws · ${L} losses</div>
    <div class="months">${mon.map((v,i)=>`<div><i style="height:${Math.round(100*v/mm)}%" title="${v} games"></i><span>${MON[i]}</span></div>`).join('')}</div>`);

  // time spent: measured durations when stored, otherwise initial + 40 x increment (the formula Lichess uses for game length)
  let tot=0,nM=0,nE=0,longest=null;const per={};
  G.forEach(g=>{
    let s=null,m=false;
    if(g.dur>0){s=g.dur;m=true}else if(g.tc){const [a,b]=g.tc.split('+').map(Number);s=a+40*b}
    if(s==null)return;tot+=s;m?nM++:nE++;per[accKey(g)]=(per[accKey(g)]||0)+s;if(m&&(!longest||s>longest.s))longest={g,s};
  });
  const wd=Array(7).fill(0),hr=Array(24).fill(0),dayN={};
  G.forEach(g=>{const d=new Date(g.t);wd[(d.getDay()+6)%7]++;hr[d.getHours()]++;const k=dkey(d);dayN[k]=(dayN[k]||0)+1});
  const am=a=>a.indexOf(Math.max(...a)),dayList=Object.keys(dayN).map(k=>{const [a,b,c]=k.split('-').map(Number);return new Date(a,b,c).getTime()}).sort((a,b)=>a-b);
  let streak=1,run=1;for(let i=1;i<dayList.length;i++){run=Math.round((dayList[i]-dayList[i-1])/864e5)===1?run+1:1;if(run>streak)streak=run}
  const topDay=Object.entries(dayN).sort((a,b)=>b[1]-a[1])[0],[ty,tm,td]=topDay[0].split('-').map(Number);
  sum.hours=fmtH(tot);
  out.push(`<div class="kick">Time at the board</div><h2>About ${fmtH(tot)} hours</h2>
    <div class="n mid">${fmtH(tot)}<span class="l"> hours${tot/3600>=48?` · ${(tot/86400).toFixed(1)} days`:''}</span></div>
    <div class="mut small" style="margin:6px 0 16px">${nM?`Measured from real game durations for ${Math.round(100*nM/(nM+nE))}% of games; `:'Estimated: '}${nE?'the rest use initial time + 40 × increment, the formula Lichess uses for game length. ':''}Daily games are not counted.</div>
    ${bars(Object.entries(per).sort((a,b)=>b[1]-a[1]).map(([k,v])=>({l:aLabel(k),v,t:fmtH(v)+' h'})),tot||1)}
    <div class="two" style="margin-top:18px"><div><h3>Rhythm</h3>${rowsHtml([`Busiest weekday: <b>${LONG[am(wd)]}</b>`,`Busiest hour: <b>${am(hr)}:00</b>`,`Days played: <b>${dayList.length}</b> (longest run ${streak} days)`,`Busiest day: <b>${topDay[1]} games</b> on ${new Date(ty,tm,td).toDateString()}`],x=>x)}</div>
    <div><h3>Longest game</h3>${longest?`<div class="li-row">${Math.round(longest.s/60)} minutes against ${esc(longest.g.opp||'an opponent')}</div>`:'<div class="mut">Needs measured durations (games synced after the latest update).</div>'}</div></div>`);

  // first game
  const g1=G[0];sum.first=when(g1.t);
  out.push(`<div class="kick">Where it began</div><h2>Your first game of ${Y}</h2>${gameCard(g1)}`);

  // best victory / worst defeat
  const H=G.filter(g=>g.or&&real(g)),wins=H.filter(g=>g.res==='w').sort((a,b)=>b.or-a.or),los=H.filter(g=>g.res==='l'&&g.r).sort((a,b)=>(a.or-a.r)-(b.or-b.r));
  if(wins.length){sum.best=wins[0];out.push(`<div class="kick">High point</div><h2>Best victory</h2>${gameCard(wins[0])}<p class="mut">Highest-rated opponent you beat.${wins[0].r?` ${wins[0].or-wins[0].r>0?'+':''}${wins[0].or-wins[0].r} rating points from you.`:''}</p>`)}
  if(los.length){out.push(`<div class="kick">Low point</div><h2>Worst defeat</h2>${gameCard(los[0])}<p class="mut">The loss with the biggest rating gap in your favour: ${los[0].r-los[0].or} points.</p>`)}

  // rival
  const opp=cnt(G.filter(real),g=>g.src+':'+g.opp.toLowerCase());
  if(opp.length&&opp[0].n>=2){const r=opp[0];sum.rival=r;
    out.push(`<div class="kick">Rivalry</div><h2>Most played opponent</h2><div class="gc"><div class="opp">${esc(r.g0.opp)} ${badge(titleOf(r.g0))} ${siteTag(r.g0.src)}</div><div class="meta">${r.n} games · ${r.w} wins, ${r.d} draws, ${r.n-r.w-r.d} losses · ${pc(r)} score</div></div>
      <div style="margin-top:20px;max-width:560px">${rowsHtml(opp.slice(1,5).filter(e=>e.n>=2),e=>`${esc(e.g0.opp)} ${siteTag(e.g0.src)} <small>${e.n} games · ${pc(e)} score</small>`)}</div>`)}

  // new accounts
  const firstT={};mine.forEach(g=>{const k=accKey(g);if(!(k in firstT)||g.t<firstT[k])firstT[k]=g.t});
  const newAcc=Object.entries(firstT).filter(([k,t])=>yrOf({t})===Y);
  if(before.length&&newAcc.length){sum.newAcc=newAcc.length;out.push(`<div class="kick">Fresh start</div><h2>New account${newAcc.length>1?'s':''}</h2>${rowsHtml(newAcc,([k,t])=>`${aLabel(k)} <small>first game ${new Date(t).toDateString()} · ${accs.find(a=>a.k===k)?.n||0} games this year</small>`)}`)}

  // openings
  const prevFam=new Set(before.map(fam)),famsNow=cnt(G,fam);
  const fresh=famsNow.filter(o=>!prevFam.has(o.k)&&o.n>=3);
  if(before.length>=30&&fresh.length){sum.newOp=fresh.length;out.push(`<div class="kick">Explorer</div><h2>New openings</h2><p class="mut">Families you had never played before ${Y}.</p>${rowsHtml(fresh.slice(0,6),e=>`${esc(disp(e.k))} <small>${e.n} games · ${pc(e)} score</small>`)}`)}
  const col=c=>cnt(G.filter(g=>g.color===c),fam).slice(0,3);
  sum.white=col('white')[0];sum.black=col('black')[0];
  out.push(`<div class="kick">Repertoire</div><h2>Most played by colour</h2><div class="two"><div><h3>As White</h3>${rowsHtml(col('white'),e=>`${esc(disp(e.k))} <small>${e.n} games · ${pc(e)}</small>`)}</div><div><h3>As Black</h3>${rowsHtml(col('black'),e=>`${esc(disp(e.k))} <small>${e.n} games · ${pc(e)}</small>`)}</div></div>`);
  const nowFam=new Set(famsNow.filter(o=>o.n>=2).map(o=>o.k)),quiet=cnt(lastY,fam).filter(o=>o.n>=10&&!nowFam.has(o.k));
  if(quiet.length){sum.dropped=quiet.length;out.push(`<div class="kick">Moving on</div><h2>Openings you dropped</h2><p class="mut">Played at least 10 times in ${Y-1}, barely or never in ${Y}.</p>${rowsHtml(quiet.slice(0,6),e=>`${esc(disp(e.k))} <small>${e.n} games in ${Y-1}</small>`)}`)}
  const lines=new Set(G.map(g=>g.moves.split(' ').slice(0,6).join(' ')).filter(Boolean)).size,famsPrev=cnt(lastY,fam).length,top3=famsNow.slice(0,3).reduce((s,e)=>s+e.n,0);
  sum.fams=famsNow.length;
  out.push(`<div class="kick">Variety</div><h2>Different openings</h2><div class="two"><div><div class="n mid" data-count="${famsNow.length}">${famsNow.length}</div><div class="l">opening families${famsPrev?` (${famsPrev} in ${Y-1})`:''}</div></div><div><div class="n mid" data-count="${lines}">${lines}</div><div class="l">distinct lines in the first three moves each</div></div></div>
    <p class="mut" style="margin-top:18px">Your top three families made up ${Math.round(100*top3/n)}% of your games. Family names differ between sites, so the line count (based on the moves, not the names) is the more reliable measure.</p>`);

  // ratings
  const rt={};G.filter(g=>g.r>0).forEach(g=>{const k=accKey(g)+'|'+g.speed,e=rt[k]??={k,sp:g.speed,n:0,a:g.r,b:g.r,pk:g.r,t0:g.t,t1:g.t};e.n++;if(g.t<e.t0){e.t0=g.t;e.a=g.r}if(g.t>=e.t1){e.t1=g.t;e.b=g.r}if(g.r>e.pk)e.pk=g.r});
  const rr=Object.values(rt).filter(e=>e.n>=20).sort((a,b)=>b.n-a.n).slice(0,8);
  if(rr.length){sum.rating=rr[0];out.push(`<div class="kick">Progress</div><h2>Rating journey</h2><table><tr><th>Account</th><th>Speed</th><th class="r">Games</th><th class="r">Start</th><th class="r">End</th><th class="r">Change</th><th class="r">Peak</th></tr>${rr.map(e=>`<tr><td>${aLabel(e.k.split('|')[0])}</td><td>${e.sp}</td><td class="r">${e.n}</td><td class="r">${e.a}</td><td class="r">${e.b}</td><td class="r">${e.b-e.a>0?'+':''}${e.b-e.a}</td><td class="r">${e.pk}</td></tr>`).join('')}</table>`)}

  // summary
  const tile=(h,v,s)=>`<div class="tile"><h4>${h}</h4><div class="v">${v}</div><div class="s">${s||''}</div></div>`;
  const tiles=[tile('Games',n,`${sum.wdl} · ${score}% score`),tile('Time',fmtH(tot)+' h',nM?'measured + estimated':'estimated'),tile('Accounts',accs.length,plat.map(e=>e.k==='lichess'?'Lichess':'Chess.com').join(' + ')),
    tile('First game',new Date(g1.t).toLocaleDateString(undefined,{day:'numeric',month:'short'}),esc(g1.opp||'')),
    sum.best?tile('Best victory',sum.best.or,esc(sum.best.opp)+' '+badge(titleOf(sum.best))):'',
    sum.rival?tile('Top rival',esc(sum.rival.g0.opp),`${sum.rival.n} games · ${pc(sum.rival)}`):'',
    sum.white?tile('Favourite as White',esc(disp(sum.white.k)),sum.white.n+' games'):'',sum.black?tile('Favourite as Black',esc(disp(sum.black.k)),sum.black.n+' games'):'',
    sum.newOp?tile('New openings',sum.newOp,'first played this year'):'',sum.dropped?tile('Dropped',sum.dropped,'openings you moved on from'):'',sum.newAcc?tile('New accounts',sum.newAcc,''):'',
    tile('Variety',famsNow.length,`families · ${lines} distinct lines`),
    sum.rating?tile('Rating',(sum.rating.b-sum.rating.a>0?'+':'')+(sum.rating.b-sum.rating.a),`${sum.rating.sp}, peak ${sum.rating.pk}`):'',
    tile('Rhythm',LONG[am(wd)],`around ${am(hr)}:00 · ${dayList.length} days played`)].join('');
  out.push(`<div class="kick">${Y} in summary</div><h2>The year at a glance</h2><div class="poster">${tiles}</div><div class="noprint" style="margin-top:20px"><button onclick="window.print()">Print / save as PDF</button> <span class="exp"><button onclick="exportHtml()">Download as one HTML file</button></span></div>`);
  return out;
}

// ---------- navigation ----------
// player() only uses the DOM, so the exported single-file version can reuse it as is.
function player(slides,onExit){
  if(player.cleanup)player.cleanup();
  const $=id=>document.getElementById(id),el=$('slide'),dots=$('dots');
  let cur=0,tx=null;
  dots.innerHTML=slides.map((_,i)=>`<button data-i="${i}" aria-label="Page ${i+1}"></button>`).join('');
  const countUp=n=>{const to=+n.dataset.count,t0=performance.now(),step=t=>{const k=Math.min(1,(t-t0)/900);n.textContent=Math.round(to*(1-Math.pow(1-k,3)));if(k<1)requestAnimationFrame(step)};requestAnimationFrame(step)};
  function show(i){
    cur=Math.max(0,Math.min(slides.length-1,i));
    el.className='slide';void el.offsetWidth;el.classList.add('in');
    el.dataset.glyph='♔♕♖♗♘♙'[cur%6];el.innerHTML=slides[cur];
    el.querySelectorAll('[data-count]').forEach(countUp);
    $('count').textContent=String(cur+1).padStart(2,'0')+' / '+String(slides.length).padStart(2,'0');
    dots.querySelectorAll('button').forEach((b,j)=>b.classList.toggle('on',j===cur));
    $('prev').disabled=cur===0;$('next').disabled=cur===slides.length-1;
    $('prog').style.width=(100*(cur+1)/slides.length)+'%';
  }
  $('prev').onclick=()=>show(cur-1);$('next').onclick=()=>show(cur+1);
  dots.onclick=e=>{const b=e.target.closest('button');if(b)show(+b.dataset.i)};
  if($('exit'))$('exit').onclick=onExit;
  const key=e=>{if(e.key==='ArrowRight'||e.key===' '){e.preventDefault();show(cur+1)}else if(e.key==='ArrowLeft')show(cur-1);else if(e.key==='Escape'&&onExit)onExit()};
  const ts=e=>tx=e.touches[0].clientX,te=e=>{if(tx==null)return;const dx=e.changedTouches[0].clientX-tx;if(Math.abs(dx)>60)show(cur+(dx<0?1:-1));tx=null};
  document.addEventListener('keydown',key);document.addEventListener('touchstart',ts);document.addEventListener('touchend',te);
  player.cleanup=()=>{document.removeEventListener('keydown',key);document.removeEventListener('touchstart',ts);document.removeEventListener('touchend',te)};
  show(0);
}
function begin(){
  Y=+$('yy').value;if(!Y||!picked.size)return;
  slides=build();$('setup').hidden=true;$('stage').hidden=false;
  player(slides,()=>{$('stage').hidden=true;$('setup').hidden=false});
}
$('begin').onclick=begin;

// ---------- export: the whole review as ONE self-contained html file ----------
async function cssText(){
  try{const r=await fetch('style.css');if(r.ok)return await r.text()}catch(e){}
  try{return [...document.styleSheets].map(s=>[...s.cssRules].map(r=>r.cssText).join('\n')).join('\n')}catch(e){}
  return null;
}
async function exportHtml(){
  const css=await cssText();
  const data=JSON.stringify(slides.map(s=>s.replace(/<span class="exp">[\s\S]*?<\/span>/,''))).replace(/</g,'\\u003c');
  const doc=`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>My ${Y} in chess</title>${css?`<style>${css}</style>`:'<link rel="stylesheet" href="style.css">'}</head><body class="year"><div id="prog"></div><div class="wrap"><div id="stage"><div id="slide" class="slide"></div><div class="nav"><button id="prev" aria-label="Previous">←</button><div id="dots"></div><span id="count"></span><button id="next" aria-label="Next">→</button></div></div></div><script>const slides=${data};(${player.toString()})(slides);<\/script></body></html>`;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([doc],{type:'text/html'}));a.download=`chess-${Y}-in-review.html`;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  if(!css)alert('Could not read style.css, so the file links to it. Keep both files in the same folder (or open this page from a web server to embed the styles).');
}

// ---------- setup ----------
function years(){
  const ys=[...new Set(all.filter(g=>picked.has(accKey(g))).map(yrOf))].filter(allowed).sort((a,b)=>b-a);
  $('yy').innerHTML=ys.map(y=>`<option>${y}</option>`).join('');
  $('begin').disabled=!ys.length;
  $('ynote').textContent=!all.length?'No games found in this browser yet.':ys.length?'':`No complete year yet for the ticked accounts. ${now.getFullYear()} unlocks in December.`;
}
function setup(){
  const accs=[...new Set(all.map(accKey))].sort();
  if(!picked.size)accs.forEach(a=>picked.add(a));
  $('yacc').innerHTML=accs.map(k=>`<label class="chk"><input type="checkbox" value="${esc(k)}" ${picked.has(k)?'checked':''}> ${aLabel(k)}</label>`).join('');
  $('yacc').querySelectorAll('input').forEach(i=>i.onchange=()=>{i.checked?picked.add(i.value):picked.delete(i.value);years()});
  years();
}
$('yfile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{
    const d=JSON.parse(await f.text()),arr=(Array.isArray(d)?d:d.games||[]).filter(g=>g&&g.key&&g.user&&g.t&&typeof g.moves==='string').map(g=>({...g,src:g.src||'lichess'}));
    await dbPut(arr);all=await dbEvery();all.forEach(g=>g.src??='lichess');setup();$('ynote').textContent=`Loaded ${arr.length} games.`;
  }catch(err){$('ynote').textContent='Could not read that file: '+err.message}
};
(async()=>{all=await dbEvery();all.forEach(g=>g.src??='lichess');setup()})();
