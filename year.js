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
const pc=e=>Math.round(100*e.s/e.n)+'%';
const fmtH=s=>{const h=s/3600;return h>=100?String(Math.round(h)):h.toFixed(1)};

const PALY=['#e8c27a','#7aa2f0','#5fb36b','#c95a5a','#8e6bbf','#2a9d8f'];
const RES={w:['WIN','w'],l:['LOSS','l'],d:['DRAW','d']};
const ENDW={mate:'checkmate',resign:'resignation',time:'on time',stalemate:'stalemate',draw:'draw'};
const TR=['GM','WGM','IM','WIM','FM','WFM','CM','WCM','NM','WNM','LM'],tr=t=>{const i=TR.indexOf(t);return i<0?99:i};

// One game as a card: who you were, both ratings, the result, then the details.
const mc=(g,note)=>{
  const [rt,rc]=RES[g.res]||RES.d,opp=g.color==='white'?'black':'white';
  return `<div class="mc"><div class="mc-top"><span class="res ${rc}">${rt}</span><span class="mc-date">${when(g.t)}</span></div>
  <div class="mc-vs"><div class="side"><div class="chip ${g.color}" title="you played ${g.color}"></div><div class="nm">${esc(g.user)} ${siteTag(g.src)}</div><div class="rt">${g.r||'–'}</div></div>
  <div class="x">vs</div>
  <div class="side"><div class="chip ${opp}"></div><div class="nm">${esc(g.opp||'Unknown')} ${badge(titleOf(g))}</div><div class="rt">${g.or||'–'}</div></div></div>
  ${note?`<div class="mc-note">${note}</div>`:''}
  <div class="mc-meta">${esc(disp(full(g)))}${g.pl?` · ${Math.ceil(g.pl/2)} moves`:''}${ENDW[g.end]?` · ${ENDW[g.end]}`:''}${g.tc?` · ${tcLabel(g.tc)} ${g.speed}`:''}</div>${glink(g)}</div>`;
};
const cols=(vals,labels,hi)=>{const mx=Math.max(1,...vals);return `<div class="months">${vals.map((v,i)=>`<div><i class="${i===hi?'':'dim'}" style="height:${Math.round(100*v/mx)}%" title="${v} games"></i><span>${labels[i]}</span></div>`).join('')}</div>`};
const obar=(e,mx)=>`<div class="bar"><div>${esc(disp(e.k))}</div><div class="bt"><i style="width:${Math.max(2,100*e.n/mx).toFixed(1)}%"></i></div><div class="bv">${e.n} · <span class="sc ${e.s/e.n>=.5?'good':'bad'}">${pc(e)}</span></div></div>`;

// Year calendar with three views (win rate / activity / by account), switched with plain HTML so the exported file needs no extra code.
function heatBlock(G,accKeys){
  const col=k=>PALY[accKeys.indexOf(k)%PALY.length],day={};
  G.forEach(g=>{const o=day[dkey(new Date(g.t))]??={n:0,w:0,a:{}};o.n++;o.w+=scr(g);const a=accKey(g);o.a[a]=(o.a[a]||0)+1});
  const dm=Math.max(1,...Object.values(day).map(o=>o.n));
  const paint=(o,mode)=>{
    const x=Math.round(25+75*Math.sqrt(o.n/dm));
    if(mode==='score')return `hsl(${Math.round(120*o.w/o.n)} 60% 45% / ${Math.min(1,.4+.15*o.n).toFixed(2)})`;
    if(mode==='account'){const e=Object.entries(o.a).sort();if(e.length===1)return `color-mix(in srgb,${col(e[0][0])} ${x}%,transparent)`;
      let acc=0;return 'linear-gradient(90deg,'+e.map(([k,v])=>{const a=acc/o.n*100;acc+=v;return `color-mix(in srgb,${col(k)} ${x}%,transparent) ${a.toFixed(1)}% ${(acc/o.n*100).toFixed(1)}%`}).join(',')+')'}
    return `color-mix(in srgb,var(--gold) ${x}%,transparent)`;
  };
  const jan1=new Date(Y,0,1),start=new Date(Y,0,1-((jan1.getDay()+6)%7)),end=new Date(Y,11,31);
  const cal=mode=>{
    let cells='',k2=0;const lab=[];
    for(let i=0;;i++){
      const d=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i);if(d>end)break;k2++;
      if(d.getFullYear()!==Y){cells+='<i style="visibility:hidden"></i>';continue}
      if(d.getDate()===1)lab[Math.floor(i/7)]=MON[d.getMonth()];
      const o=day[dkey(d)];
      cells+=o?`<i title="${d.toDateString()}: ${o.n} games, score ${Math.round(100*o.w/o.n)}%" style="background:${paint(o,mode)}"></i>`:`<i title="${d.toDateString()}"></i>`;
    }
    const nc=Math.ceil(k2/7);
    return `<div class="tw"><div style="display:flex;gap:6px"><div class="cald"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span></span></div><div><div class="calm">${Array.from({length:nc},(_,i)=>`<span>${lab[i]||''}</span>`).join('')}</div><div class="cal">${cells}</div></div></div></div>`;
  };
  const used=[...new Set(G.map(accKey))].sort();
  const seg=(m,t,on)=>`<button class="${on?'on':''}" onclick="var w=this.closest('.hmw');w.dataset.mode='${m}';w.querySelectorAll('.seg button').forEach(b=>b.classList.toggle('on',b===this))">${t}</button>`;
  return `<div class="hmw" data-mode="score"><div class="seg">${seg('score','Win rate',1)}${seg('activity','Activity')}${used.length>1?seg('account','By account'):''}</div>
    <div class="v v-score">${cal('score')}<div class="small mut">Green = winning day, red = losing day. Faint = few games.</div></div>
    <div class="v v-activity">${cal('activity')}</div>
    <div class="v v-account">${cal('account')}<div class="row">${used.map(k=>`<span class="small"><span class="sw" style="background:${col(k)}"></span>${aLabel(k)}</span>`).join('')}</div></div></div>`;
}

// Rating lines as inline SVG (no chart library, so the exported single file stays self-contained).
function ratingSvg(series){
  const W=720,H=260,pl=44,pr=16,pt=14,pb=26,all=series.flatMap(s=>s.pts.map(p=>p[1])),lo=Math.floor((Math.min(...all)-20)/50)*50,hi=Math.ceil((Math.max(...all)+20)/50)*50;
  const x=m=>pl+(W-pl-pr)*m/11,y=r=>pt+(H-pt-pb)*(1-(r-lo)/((hi-lo)||1));
  let s=`<svg viewBox="0 0 ${W} ${H}" class="rsvg" role="img">`;
  for(let i=0;i<=4;i++){const r=lo+(hi-lo)*i/4;s+=`<line x1="${pl}" x2="${W-pr}" y1="${y(r).toFixed(1)}" y2="${y(r).toFixed(1)}" class="gl"/><text x="${pl-6}" y="${(y(r)+4).toFixed(1)}" text-anchor="end" class="gt">${Math.round(r)}</text>`}
  MON.forEach((m,i)=>s+=`<text x="${x(i).toFixed(1)}" y="${H-8}" text-anchor="middle" class="gt">${m}</text>`);
  series.forEach(se=>{
    s+=`<polyline points="${se.pts.map(p=>x(p[0]).toFixed(1)+','+y(p[1]).toFixed(1)).join(' ')}" fill="none" stroke="${se.color}" stroke-width="2.5" stroke-linejoin="round"/>`;
    se.pts.forEach(p=>s+=`<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="3" fill="${se.color}"><title>${MON[p[0]]}: ${p[1]}</title></circle>`);
  });
  return s+'</svg>';
}

// Tournaments (best effort: if a site does not answer, the page is simply skipped).
async function getJson(u){const r=await fetch(u);if(!r.ok)throw new Error(r.status);return r.json()}
async function tourneys(keys){
  const out=[];
  for(const k of keys){
    const src=k.split(':')[0],user=k.split(':').slice(1).join(':');
    try{
      if(src==='lichess'){
        const r=await fetch(`https://lichess.org/api/user/${encodeURIComponent(user)}/tournament/played?nb=300&performance=true`,{headers:{Accept:'application/x-ndjson'}});
        if(!r.ok)continue;
        (await r.text()).split('\n').filter(Boolean).forEach(l=>{
          const o=JSON.parse(l),t=o.tournament||{},p=o.player||{},ts=new Date(t.startsAt).getTime();
          if(!ts||new Date(ts).getFullYear()!==Y)return;
          out.push({src,user,name:t.fullName||t.name||'Arena',url:'https://lichess.org/tournament/'+t.id,rank:p.rank,of:t.nbPlayers,score:p.score,games:p.games,perf:p.performance,speed:(t.perf&&(t.perf.name||t.perf.key))||'',date:ts});
        });
      }else{
        const dd=await getJson(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/tournaments`);
        for(const f of (dd.finished||[]).slice(0,60)){   // one extra request each, to learn the date
          try{
            const id=(f['@id']||f.url||'').split('/').pop(),t=await getJson('https://api.chess.com/pub/tournament/'+id),ts=(t.finish_time||t.start_time||0)*1000;
            if(!ts||new Date(ts).getFullYear()!==Y)continue;
            out.push({src,user,name:t.name||id,url:f.url||t.url,rank:f.placement,of:f.total_players,score:f.points_awarded,games:(f.wins||0)+(f.draws||0)+(f.losses||0),wins:f.wins,draws:f.draws,losses:f.losses,speed:f.time_class||'',date:ts});
          }catch(e){}
        }
      }
    }catch(e){}
  }
  return out;
}

async function build(){
  const mine=all.filter(g=>picked.has(accKey(g))),G=mine.filter(g=>yrOf(g)===Y).sort((a,b)=>a.t-b.t);
  const before=mine.filter(g=>yrOf(g)<Y),lastY=mine.filter(g=>yrOf(g)===Y-1),n=G.length,out=[];
  primeNames(mine);
  const accKeys=[...new Set(mine.map(accKey))].sort(),accs=cnt(G,accKey),plat=cnt(G,g=>g.src);
  const W=G.filter(g=>g.res==='w').length,D=G.filter(g=>g.res==='d').length,L=n-W-D,score=Math.round(100*(W+D/2)/n);

  // 1. hello
  out.push(`<div class="kick">Opening Trends presents</div><h1>${Y}</h1><div class="lead">in chess</div><div class="mut">Stats for ${accs.map(e=>aLabel(e.k)).join(' · ')}</div>`);

  // 2. games, win rate, heatmap
  const days=new Set(G.map(g=>dkey(new Date(g.t)))).size,wo=G.filter(g=>g.or),avgOr=wo.length?Math.round(wo.reduce((s,g)=>s+g.or,0)/wo.length):0;
  out.push(`<div class="kick">Games played</div><div class="n mid" data-count="${n}">${n}</div><div class="l">games · ${score}% score · ${days} days at the board</div>
    <div class="strip"><i class="w" style="flex:${W}"></i><i class="d" style="flex:${D}"></i><i class="l" style="flex:${L}"></i></div>
    <div class="mut small">${W} wins · ${D} draws · ${L} losses${avgOr?` · average opponent rating ${avgOr}`:''}${accs.length>1?` · ${accs.map(e=>`${esc(e.k.split(':').slice(1).join(':'))} ${e.n}`).join(', ')}`:''}</div>
    <div style="margin-top:18px">${heatBlock(G,accKeys)}</div>`);

  // 3. time
  let tot=0,nM=0,nE=0;
  G.forEach(g=>{let s=null;if(g.dur>0){s=g.dur;nM++}else if(g.tc){const [a,b]=g.tc.split('+').map(Number);s=a+40*b;nE++}if(s!=null)tot+=s});
  const hrs=tot/3600,sp=cnt(G,g=>g.speed),fav=sp[0]&&sp[0].k,fm=cnt(G.filter(g=>g.tc),g=>tcLabel(g.tc)+' '+g.speed);
  const QUIP={ultraBullet:'You play like the clock owes you money.',bullet:'You live fast: most of your games were over before the kettle boiled.',blitz:'A blitz person: thinking time is a luxury you rent by the minute.',rapid:'Rapid is your pace: enough time to think, never enough to stop second-guessing.',classical:'Classical at heart: you actually sit with a position. Respect.',correspondence:'Correspondence: your chess is a long-distance relationship.'};
  const hr=Array(24).fill(0),wd=Array(7).fill(0);G.forEach(g=>{const d=new Date(g.t);hr[d.getHours()]++;wd[(d.getDay()+6)%7]++});
  const part=[0,1,2,3].map(i=>hr.slice(i*6,i*6+6).reduce((a,b)=>a+b,0)),hb=part.indexOf(Math.max(...part)),ph=hr.indexOf(Math.max(...hr)),pw=wd.indexOf(Math.max(...wd));
  const PART=['night owl (after midnight)','morning player','afternoon player','evening regular'];
  out.push(`<div class="kick">Time at the board</div><div class="lead">${QUIP[fav]||'Every clock counts.'}</div>
    <div class="n mid">${fmtH(tot)}<span class="l"> hours</span></div>
    <div class="l">${hrs>=48?`${(hrs/24).toFixed(1)} days non-stop`:`about ${Math.max(1,Math.round(hrs/2))} feature film${hrs>=3?'s':''} back to back`}</div>
    <div class="two" style="margin-top:22px"><div><h3>Time controls</h3>${bars(sp.map(e=>({l:e.k,v:e.n,t:`${e.n} · ${Math.round(100*e.n/n)}%`})),n)}
      <div class="mut small" style="margin-top:8px">Favourite formats: ${fm.slice(0,3).map(e=>`${esc(e.k)} (${e.n})`).join(' · ')||'–'}</div></div>
    <div><h3>When you play</h3><div class="mut" style="margin-bottom:6px">A ${PART[hb]}. Busiest: ${LONG[pw]}s around ${ph}:00.</div>
      ${cols(hr,hr.map((_,i)=>i%3?'':i),ph)}${cols(wd,DAYS,pw)}</div></div>
    <div class="mut small" style="margin-top:12px">${nM?`Measured from real durations for ${Math.round(100*nM/(nM+nE))}% of games; `:''}${nE?'the rest estimated as initial time + 40 × increment. ':''}Daily games are not counted.</div>`);

  // 4. first game
  out.push(`<div class="kick">Where it began</div><h2>Your first game of ${Y}</h2>${mc(G[0])}`);

  // 5. surprises
  const H=G.filter(g=>g.or&&real(g)),bw=H.filter(g=>g.res==='w').sort((a,b)=>b.or-a.or)[0],tl=H.filter(g=>g.res==='l'&&g.r).sort((a,b)=>(a.or-a.r)-(b.or-b.r))[0];
  if(bw||tl)out.push(`<div class="kick">Surprises</div><h2>The best win and the toughest loss</h2><div class="two">${bw?`<div><h3>Best win</h3>${mc(bw,bw.r?`Highest-rated opponent you beat, ${bw.or-bw.r>=0?'+':''}${bw.or-bw.r} points from you`:'Highest-rated opponent you beat')}</div>`:''}${tl?`<div><h3>Toughest loss</h3>${mc(tl,`The loss with the biggest rating gap in your favour: ${tl.r-tl.or} points`)}</div>`:''}</div>`);

  // 6. extremes (in moves; resignations are left out because people cancel games on move 1)
  const P=G.filter(g=>g.pl>0&&g.end),pick=(arr,f)=>arr.slice().sort(f)[0],byLen=(a,b)=>a.pl-b.pl;
  const longG=pick(P,(a,b)=>b.pl-a.pl),sW=pick(P.filter(g=>g.end==='mate'&&g.res==='w'),byLen),sL=pick(P.filter(g=>g.end==='mate'&&g.res==='l'),byLen),sD=pick(P.filter(g=>g.res==='d'&&g.pl>=10),byLen);
  const it=(t,g)=>g?`<div><h3>${t}</h3>${mc(g)}</div>`:'';
  if(longG)out.push(`<div class="kick">Extremes</div><h2>Marathons and miniatures</h2><div class="two">${it('Longest game',longG)}${it('Shortest win (checkmate)',sW)}${it('Shortest loss (checkmate)',sL)}${it('Shortest draw (5+ moves)',sD)}</div><div class="mut small" style="margin-top:12px">Resignations and time-outs are left out of the shortest games.</div>`);

  // 7. openings: repertoire by colour
  const famsNow=cnt(G,fam),col=c=>cnt(G.filter(g=>g.color===c),fam);
  const cw=col('white'),cb=col('black'),side=(t,arr)=>`<div><h3>${t} · ${arr.reduce((s,e)=>s+e.n,0)} games</h3>${arr.slice(0,6).map(e=>obar(e,arr[0].n)).join('')||'<div class="mut">–</div>'}</div>`;
  out.push(`<div class="kick">Repertoire</div><h2>What you played</h2><div class="two">${side('As White',cw)}${side('As Black',cb)}</div><div class="mut small" style="margin-top:12px">Bar = number of games, percentage = score.</div>`);

  // 8. openings: movers compared with last year
  const prevN=cnt(lastY,fam),pm=Object.fromEntries(prevN.map(e=>[e.k,e.n])),beforeSet=new Set(before.map(fam));
  const sh=(a,t)=>t?100*a/t:0;
  const fresh=before.length>=30?famsNow.filter(e=>!beforeSet.has(e.k)&&e.n>=3):[];
  const delta=famsNow.map(e=>({e,d:sh(e.n,n)-sh(pm[e.k]||0,lastY.length),p:pm[e.k]||0})).filter(x=>lastY.length>=30);
  const risers=delta.filter(x=>x.d>=3&&x.e.n>=8&&x.p>0).sort((a,b)=>b.d-a.d).slice(0,4),fallers=delta.filter(x=>x.d<=-3&&x.p>=8).sort((a,b)=>a.d-b.d).slice(0,4);
  const nowSet=Object.fromEntries(famsNow.map(e=>[e.k,e.n])),dropped=prevN.filter(e=>e.n>=10&&(nowSet[e.k]||0)<=1).slice(0,4);
  const lst=(t,arr,f)=>`<div><h3>${t}</h3>${rowsHtml(arr,f)}</div>`;
  if(fresh.length||risers.length||fallers.length||dropped.length)out.push(`<div class="kick">Movement</div><h2>New, rising, fading, gone</h2><div class="two">
    ${lst('New this year',fresh.slice(0,4),e=>`${esc(disp(e.k))} <small>${e.n} games · ${pc(e)} score</small>`)}
    ${lst(`Rising vs ${Y-1}`,risers,x=>`${esc(disp(x.e.k))} <small>${sh(x.p,lastY.length).toFixed(0)}% → ${sh(x.e.n,n).toFixed(0)}% of games</small>`)}
    ${lst(`Fading vs ${Y-1}`,fallers,x=>`${esc(disp(x.e.k))} <small>${sh(x.p,lastY.length).toFixed(0)}% → ${sh(x.e.n,n).toFixed(0)}% of games</small>`)}
    ${lst('Dropped',dropped,e=>`${esc(disp(e.k))} <small>${e.n} games in ${Y-1}, ${nowSet[e.k]||0} now</small>`)}</div>`);

  // 9. openings: variety and the best / worst
  const lines=new Set(G.map(g=>g.moves.split(' ').slice(0,6).join(' ')).filter(Boolean)).size,top3=famsNow.slice(0,3).reduce((s,e)=>s+e.n,0);
  const ranked=famsNow.filter(e=>e.n>=10).sort((a,b)=>b.s/b.n-a.s/a.n),bestO=ranked[0],worstO=ranked.length>1?ranked[ranked.length-1]:null;
  out.push(`<div class="kick">Variety</div><h2>How wide is your repertoire?</h2><div class="two"><div><div class="n mid" data-count="${famsNow.length}">${famsNow.length}</div><div class="l">opening families${prevN.length?` (${prevN.length} in ${Y-1})`:''}</div></div>
    <div><div class="n mid" data-count="${lines}">${lines}</div><div class="l">distinct lines in the first three moves</div></div></div>
    <p class="mut" style="margin-top:16px">Your top three families made up ${Math.round(100*top3/n)}% of your games.</p>
    ${bestO?`<div class="two" style="margin-top:8px"><div><h3>Treated you best</h3><div class="li-row">${esc(disp(bestO.k))} <small>${pc(bestO)} score over ${bestO.n} games</small></div></div>${worstO?`<div><h3>Gave you the most trouble</h3><div class="li-row">${esc(disp(worstO.k))} <small>${pc(worstO)} score over ${worstO.n} games</small></div></div>`:''}</div>`:''}
    <div class="mut small" style="margin-top:10px">Family names differ between sites; the line count uses the moves, not the names.</div>`);

  // 10. people
  const opp=cnt(G.filter(real),g=>g.src+':'+g.opp.toLowerCase()).filter(e=>e.n>=2),tit=cnt(G.filter(g=>real(g)&&titleOf(g)),g=>g.src+':'+g.opp.toLowerCase()).sort((a,b)=>tr(titleOf(a.g0))-tr(titleOf(b.g0))||b.n-a.n);
  if(opp.length||tit.length)out.push(`<div class="kick">People to remember</div><h2>${opp.length?'Your regular opponents':'Titled opponents'}</h2><div class="two">
    ${opp.length?`<div><h3>Most played</h3>${opp.slice(0,5).map(e=>`<div class="bar"><div>${esc(e.g0.opp)} ${siteTag(e.g0.src)}</div><div class="bt"><i style="width:${(100*e.n/opp[0].n).toFixed(1)}%"></i></div><div class="bv">${e.n} · ${e.w}W ${e.d}D ${e.n-e.w-e.d}L</div></div>`).join('')}</div>`:''}
    ${tit.length?`<div><h3>Titled players you faced</h3>${rowsHtml(tit.slice(0,6),e=>`${esc(e.g0.opp)} ${badge(titleOf(e.g0))} <small>${e.n} game${e.n>1?'s':''} · ${e.w}W ${e.d}D ${e.n-e.w-e.d}L</small>`)}</div>`:''}</div>`);

  // 11. tournaments (skipped when nothing comes back)
  const tour=(await tourneys(accs.map(e=>e.k))).sort((a,b)=>(b.perf||0)-(a.perf||0)||(a.rank||1e9)-(b.rank||1e9));
  if(tour.length){
    const bestR=tour.filter(t=>t.rank&&t.of).sort((a,b)=>a.rank/a.of-b.rank/b.of)[0],bestP=tour.filter(t=>t.perf).sort((a,b)=>b.perf-a.perf)[0],pts=tour.reduce((s,t)=>s+(+t.score||0),0);
    out.push(`<div class="kick">Tournaments</div><h2>${tour.length} tournament${tour.length>1?'s':''} played</h2><div class="poster">
      ${bestR?`<div class="tile"><h4>Best finish</h4><div class="v">${bestR.rank} of ${bestR.of}</div><div class="s">${esc(bestR.name)}</div></div>`:''}
      ${bestP?`<div class="tile"><h4>Best performance</h4><div class="v">${bestP.perf}</div><div class="s">${esc(bestP.name)}</div></div>`:''}
      <div class="tile"><h4>Points scored</h4><div class="v">${pts}</div><div class="s">across all tournaments</div></div></div>
      <div style="margin-top:16px">${rowsHtml(tour.slice(0,6),t=>`<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.name)}</a> ${siteTag(t.src)} <small>${t.rank&&t.of?`${t.rank} of ${t.of} · `:''}${t.score!=null?`${t.score} pts · `:''}${t.perf?`performance ${t.perf} · `:''}${esc(t.speed)}</small>`)}</div>`);
  }

  // 12. rating graph
  const rt={};
  G.filter(g=>g.r>0).forEach(g=>{const k=accKey(g)+'|'+g.speed,e=rt[k]??={k,sp:g.speed,n:0,a:g.r,b:g.r,pk:g.r,t0:g.t,t1:g.t,m:{}};e.n++;if(g.t<e.t0){e.t0=g.t;e.a=g.r}if(g.t>=e.t1){e.t1=g.t;e.b=g.r}if(g.r>e.pk)e.pk=g.r;e.m[new Date(g.t).getMonth()]=[g.t,g.r]});
  const rr=Object.values(rt).filter(e=>e.n>=20).sort((a,b)=>b.n-a.n).slice(0,4);
  if(rr.length){
    const series=rr.map((e,i)=>({color:PALY[i],pts:Object.entries(e.m).map(([m,v])=>[+m,v[1]]).sort((a,b)=>a[0]-b[0])}));
    out.push(`<div class="kick">Progress</div><h2>Rating journey</h2>${ratingSvg(series)}
      <div style="margin-top:8px">${rr.map((e,i)=>`<div class="li-row"><span class="sw" style="background:${PALY[i]}"></span>${aLabel(e.k.split('|')[0])} · ${e.sp} <small>${e.a} → ${e.b} (${e.b-e.a>0?'+':''}${e.b-e.a}) · peak ${e.pk} · ${e.n} games</small></div>`).join('')}</div>`);
  }

  // 13. summary, with a character
  const NOUN={ultraBullet:'Speed Demon',bullet:'Bullet Sprinter',blitz:'Blitz Specialist',rapid:'Rapid Strategist',classical:'Classical Thinker',correspondence:'Slow-Burn Correspondent'}[fav]||'Chess Player';
  const title=`The ${['Night-Owl','Early-Bird','Daytime','Evening'][hb]} ${NOUN}`;
  const trait=famsNow.length>=25?'Opening explorer':top3/n>=.7?'Opening loyalist':'';
  const sig=(arr)=>arr[0]?esc(disp(arr[0].k)):'';
  const tile=(h,v,s)=>`<div class="tile"><h4>${h}</h4><div class="v">${v}</div><div class="s">${s||''}</div></div>`;
  const tiles=[tile('Games',n,`${score}% score`),tile('At the board',fmtH(tot)+' h',`${days} days played`),bw?tile('Best win',bw.or,esc(bw.opp)):'',opp[0]?tile('Top rival',esc(opp[0].g0.opp),`${opp[0].n} games`):'',tour.length?tile('Tournaments',tour.length,'played'):''].join('');
  out.push(`<div class="kick">${Y} in one line</div><div class="sum-title">${title}</div>
    <div class="lead">${trait?trait+' · ':''}${sig(cw)?`${sig(cw)} with White`:''}${sig(cw)&&sig(cb)?', ':''}${sig(cb)?`${sig(cb)} with Black`:''}.</div>
    <div class="poster">${tiles}</div>
    <div class="noprint" style="margin-top:22px"><button onclick="window.print()">Print / save as PDF</button> <span class="exp"><button onclick="exportHtml()">Download as one HTML file</button></span></div>`);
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
async function begin(){
  Y=+$('yy').value;if(!Y||!picked.size)return;
  $('begin').disabled=true;$('ynote').textContent='Building your review…';slides=await build();$('begin').disabled=false;$('ynote').textContent='';$('setup').hidden=true;$('stage').hidden=false;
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
