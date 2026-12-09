import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowLeft, Share2, Link, RotateCcw, Play, Pause, Check, X, FlipHorizontal } from "lucide-react";
import { wrappedStats, wrappedRankings, wrappedNumber, scoreLabel, wrappedTypography, wrappedStoryLines, visibleWrappedHoleMetrics, wrappedPrizeTotal } from "./wrapped-model.js";
import { fitWrappedContent } from "./wrapped-fit.js";

function FittedSlideContent({children,slide,source,answer,revealed,teamId}) {
  const frame=useRef(null),content=useRef(null),last=useRef('');
  const signature=()=>`${frame.current.clientWidth}:${frame.current.clientHeight}:${content.current.offsetHeight}:${content.current.scrollWidth}`;
  const fit=()=>{if(!frame.current||!content.current)return;fitWrappedContent(frame.current,content.current);last.current=signature();};
  useLayoutEffect(fit,[slide,source,answer,revealed,teamId]);
  useLayoutEffect(()=>{
    let pending=0,force=false;
    const schedule=changed=>{
      force||=changed;if(pending)return;
      pending=requestAnimationFrame(()=>{pending=0;if(force||signature()!==last.current)fit();force=false;});
    };
    const resize=new ResizeObserver(()=>schedule(false));resize.observe(frame.current);resize.observe(content.current);
    const mutations=new MutationObserver(records=>{
      if(records.some(record=>{const element=record.target.nodeType===1?record.target:record.target.parentElement;return !element?.closest('.wrapped-count');}))schedule(true);
    });
    mutations.observe(content.current,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['open']});
    return()=>{resize.disconnect();mutations.disconnect();cancelAnimationFrame(pending);};
  },[]);
  return <div ref={frame} className="wrapped-slide-main"><div ref={content} className="wrapped-slide-content">{children}</div></div>;
}

function Count({ value, active }) {
  const [shown,setShown]=useState(value);
  useEffect(()=>{
    if(!active||matchMedia("(prefers-reduced-motion: reduce)").matches){setShown(value);return;}
    let frame,start;const tick=time=>{start??=time;const p=Math.min(1,(time-start)/850);setShown(p===1?value:Math.round(value*(1-(1-p)**3)));if(p<1)frame=requestAnimationFrame(tick);};
    frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
  },[value,active]);
  return <span className="wrapped-count" data-final-value={wrappedNumber(value)}>{wrappedNumber(shown)}</span>;
}

function Race({ source, active, slideId }) {
  const [week,setWeek]=useState(Math.max(0,source.weeks.length-1)),[playing,setPlaying]=useState(false);
  const lanes=useRef(null),positions=useRef(new Map()),previousSource=useRef(source);
  function rememberPositions(){
    if(!lanes.current)return;const bounds=lanes.current.getBoundingClientRect(),scale=lanes.current.offsetHeight?bounds.height/lanes.current.offsetHeight:1;
    positions.current=new Map([...lanes.current.children].map(row=>[row.dataset.teamId,(row.getBoundingClientRect().top-bounds.top)/(scale||1)]));
  }
  useLayoutEffect(()=>{
    if(!lanes.current)return;
    const rows=[...lanes.current.children],old=positions.current;
    const animate=active&&old.size>0&&previousSource.current===source&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next=new Map(rows.map(row=>[row.dataset.teamId,row.offsetTop])),animations=[];
    if(animate)for(const row of rows){
      const before=old.get(row.dataset.teamId),after=next.get(row.dataset.teamId);
      if(before!==undefined&&Math.abs(before-after)<1)continue;
      animations.push(row.animate(before===undefined?[{opacity:0,transform:"translateY(12px)"},{opacity:1,transform:"translateY(0)"}]:[{transform:`translateY(${before-after}px)`},{transform:"translateY(0)"}],{duration:480,easing:"cubic-bezier(.22,.61,.36,1)"}));
    }
    positions.current=next;previousSource.current=source;
    return()=>animations.forEach(animation=>animation.cancel());
  },[week,source,active]);
  useEffect(()=>{setWeek(Math.max(0,source.weeks.length-1));setPlaying(false);},[source]);
  useEffect(()=>{if(!active)setPlaying(false);},[active]);
  useEffect(()=>{
    if(!playing)return;
    const timer=setInterval(()=>{rememberPositions();setWeek(value=>{if(value>=source.weeks.length-1){setPlaying(false);return value;}return value+1;});},950);
    return()=>clearInterval(timer);
  },[playing,source.weeks.length]);
  if(!source.weeks.length)return <p className="wrapped-empty">Aún no hay semanas completadas.</p>;
  const selectedWeek=Math.min(week,source.weeks.length-1),weekLabel=`Semana ${selectedWeek+1}`,name=source.weeks[selectedWeek];
  const rows=wrappedRankings(source,selectedWeek+1).slice(0,5),max=Math.max(1,...rows.map(row=>row.points));
  return <div className="wrapped-race">
    <div className="wrapped-race-label"><strong>Puntos acumulados</strong><button type="button" className="wrapped-icon" aria-label={playing?"Pausar carrera":"Reproducir carrera"} title={playing?"Pausar":"Reproducir"} onClick={()=>{if(!playing){rememberPositions();setWeek(0);}setPlaying(!playing);}}>{playing?<Pause size={18}/>:<Play size={18}/>}</button></div>
    <div className="wrapped-race-lanes" ref={lanes}>{rows.map(row=><div className="wrapped-lane" key={row.id} data-team-id={row.id}><div><span className="wrapped-race-position">{String(row.rank).padStart(2,"0")}</span><b>{row.name}</b><strong>{wrappedNumber(row.points)}</strong></div><div className="wrapped-track"><span style={{width:`${row.points/max*100}%`}}/></div></div>)}</div>
    <div className="wrapped-race-controls"><div className="wrapped-race-selection"><output id={`race-week-${slideId}`} aria-live={playing?"off":"polite"}><strong>{weekLabel}</strong>{name!==weekLabel&&<small>{name}</small>}</output><span>{selectedWeek+1} / {source.weeks.length}</span></div>
      <input type="range" min="0" max={source.weeks.length-1} value={selectedWeek} disabled={source.weeks.length===1} aria-label="Semana de la carrera" aria-describedby={`race-week-${slideId}`} aria-valuetext={`${weekLabel}${name!==weekLabel?` · ${name}`:""}, de ${source.weeks.length}`} onChange={event=>{rememberPositions();setPlaying(false);setWeek(Number(event.target.value));}}/>
      <div className="wrapped-race-endpoints" aria-hidden="true"><span>1</span><span>{source.weeks.length}</span></div>
    </div>
  </div>;
}

function TeamCards({ stats, teamId }) {
  const [index,setIndex]=useState(Math.max(0,stats.teams.findIndex(team=>team.id===teamId))),[flipped,setFlipped]=useState(false);
  useEffect(()=>{setIndex(Math.max(0,stats.teams.findIndex(team=>team.id===teamId)));setFlipped(false);},[stats,teamId]);
  const team=stats.teams[index];if(!team)return <p className="wrapped-empty">No hay equipos registrados.</p>;
  const club=team.wins>=2?"Dominante":team.played>0&&team.played===stats.weeks?"Siempre presente":team.best!==null&&team.best<=-6?"Bajo par":team.podiums?"En el podio":"En carrera";
  return <div className="wrapped-team-cards">
    <button type="button" className={`wrapped-trading-card${flipped?" is-flipped":""}`} aria-label={`Girar tarjeta de ${team.name}`} onClick={()=>setFlipped(!flipped)}>
      <span className="wrapped-card-top"><b>HOYO 20</b><FlipHorizontal size={20}/></span>
      <span className="wrapped-card-name">{team.name}</span>
      <span className="wrapped-card-face" key={`${team.id}:${flipped}`}>{!flipped?<><span className="wrapped-card-rank">{String(team.rank).padStart(2,"0")}</span><span className="wrapped-card-bottom"><strong>{wrappedNumber(team.points)} <small>PTS</small></strong><span>{club}</span></span></>
        :<span className="wrapped-card-facts"><span>Mejor ronda <b>{scoreLabel(team.best)}</b></span><span>Rondas jugadas <b>{team.played}</b></span><span>Victorias <b>{team.wins}</b></span><span>Podios <b>{team.podiums}</b></span></span>}</span>
    </button>
    <div className="wrapped-card-nav"><button type="button" className="wrapped-icon" aria-label="Equipo anterior" title="Anterior" disabled={index===0} onClick={()=>{setIndex(index-1);setFlipped(false);}}><ArrowLeft size={20}/></button><span>{index+1} / {stats.teams.length}</span><button type="button" className="wrapped-icon" aria-label="Siguiente equipo" title="Siguiente" disabled={index===stats.teams.length-1} onClick={()=>{setIndex(index+1);setFlipped(false);}}><ArrowLeft size={20} style={{transform:"rotate(180deg)"}}/></button></div>
  </div>;
}

function AwardNames({ teams, empty }) {
  if(!teams.length)return <strong>{empty}</strong>;
  if(teams.length===1)return <strong>{teams[0].name}</strong>;
  return <details className="wrapped-award-ties"><summary><strong>{teams[0].name}</strong><span>+{teams.length-1} {teams.length===2?"equipo":"equipos"}</span></summary><ul>{teams.slice(1).map(team=><li key={team.id}>{team.name}</li>)}</ul></details>;
}

function SlideBody({ slide, source, stats, active, answers, answer, revealed, reveal, teamId }) {
  switch(slide.type){
    case "hole-stats": {
      const coverage=stats.holeMetrics.eagles,aces=stats.holeMetrics.aces;
      const metrics=visibleWrappedHoleMetrics(stats);
      if(!metrics.length)return <p className="wrapped-empty">Sin resultados registrados.</p>;
      return <div className="wrapped-hole-overview"><div className="wrapped-hole-grid">{metrics.map(metric=><div key={metric.type}><strong><Count value={metric.count} active={active}/></strong><span>{metric.label}</span></div>)}</div><small className="wrapped-stat-coverage">{`${stats.recordedHoleCount} hoyos registrados · ${stats.recordedHoleRounds} de ${stats.holeRoundCount} rondas`}{coverage.knownHoles>0&&stats.recordedHoleCount>coverage.knownHoles&&<span>Resultado contra par conocido: {coverage.knownHoles} hoyos.</span>}{metrics.some(metric=>metric.type==="aces")&&stats.recordedHoleCount>aces.knownHoles&&<span>Hoyos en uno: {aces.knownHoles} hoyos con golpes verificados.</span>}</small></div>;
    }
    case "eagles": case "birdies": case "aces": case "pars": case "doubles": case "triples": {
      const metric=stats.holeMetrics[slide.type];
      return <div className="wrapped-hole-stat"><strong className="wrapped-hole-total">{metric.knownHoles?<Count value={metric.count} active={active}/>:"—"}</strong><span className="wrapped-hole-unit">{({eagles:"EAGLES",birdies:"BIRDIES",aces:"HOYOS EN UNO",pars:"PARES",doubles:"DOBLES BOGEYS",triples:"TRIPLES BOGEYS"})[slide.type]}</span>
        {metric.contributors.length>0&&<ol className="wrapped-hole-contributors">{metric.contributors.slice(0,3).map(team=><li key={team.id}><span>{team.name}</span><b>{team.count}</b></li>)}</ol>}
        <small className="wrapped-stat-coverage">{metric.knownHoles?`${metric.knownHoles} hoyos registrados · ${metric.coveredRounds} de ${stats.rounds} rondas`:slide.type==="aces"?"Sin golpes individuales registrados.":"Sin tarjetas de hoyos registradas."}</small>
      </div>;
    }
    case "money": { const total=wrappedPrizeTotal(slide,source);return <div className="wrapped-money"><span className="wrapped-money-label">EN PREMIOS DEL TOUR · DOP</span><strong className={`wrapped-money-total${wrappedNumber(total).length>8?" is-long":""}`}>$<Count value={total} active={active}/></strong>{stats.money>0?<ol className="wrapped-money-podium">{stats.moneyRanking.filter(team=>team.money>0).slice(0,3).map((team,i)=><li key={team.id} className={`place-${i}`}><span>{String(team.moneyRank).padStart(2,"0")}</span><strong>{team.name}</strong><b>${wrappedNumber(team.money)}</b></li>)}</ol>:<p className="wrapped-empty">Aún no hay premios registrados.</p>}</div>; }
    case "cover": return <div className="wrapped-cover-word" aria-label="Wrapped">WRAP<br/>PED<span>20</span></div>;
    case "numbers": return <div className="wrapped-numbers"><div><strong><Count value={stats.rounds} active={active}/></strong><span>resultados registrados</span></div><div><strong><Count value={stats.teams.length} active={active}/></strong><span>equipos</span></div><div><strong><Count value={stats.weeks} active={active}/></strong><span>semanas</span></div></div>;
    case "quiz": {
      const picked=answers[slide.id],done=Number.isInteger(picked),correct=picked===slide.answer;
      return <div className="wrapped-quiz"><div className="wrapped-choices">{slide.options.map((option,i)=><button type="button" key={i} disabled={done} className={`wrapped-choice${done&&i===slide.answer?" is-correct":""}${done&&i===picked&&!correct?" is-wrong":""}`} onClick={()=>answer(slide.id,i)}><span>{String.fromCharCode(65+i)}</span><b>{option}</b>{done&&i===slide.answer?<Check size={20}/>:done&&i===picked?<X size={20}/>:null}</button>)}</div>{done&&<p className="wrapped-answer" role="status"><strong>{correct?"\u00a1Correcto!":"Casi..."}</strong> {slide.revealText} {!correct&&slide.options[slide.answer]}</p>}</div>;
    }
    case "ranking": return stats.rounds?<div className="wrapped-podium">{stats.teams.slice(0,3).map((team,i)=><div key={team.id} className={`wrapped-podium-team place-${i}`}><span>{String(team.rank).padStart(2,"0")}</span><div><strong>{team.name}</strong><small>{team.wins} {team.wins===1?"victoria":"victorias"}</small></div><b>{wrappedNumber(team.points)}<small>PTS</small></b></div>)}</div>:<p className="wrapped-empty">Aún no hay resultados para el podio.</p>;
    case "race": return <Race source={source} active={active} slideId={slide.id}/>;
    case "reveal": return <div className="wrapped-reveal">{!revealed?<button type="button" className="wrapped-reveal-button" onClick={reveal}><span>?</span>Revelar récord</button>:<div className="wrapped-record" role="status"><strong>{scoreLabel(stats.best)}</strong><p>{stats.records.length?stats.records.slice(0,3).map(record=>`${record.name} \u00b7 ${source.weeks[record.index]}`).join(" / "):"Todav\u00eda no hay scores registrados."}</p>{stats.records.length>3&&<small>Y {stats.records.length-3} resultados más con ese score.</small>}</div>}</div>;
    case "cards": return <TeamCards stats={stats} teamId={teamId}/>;
    case "awards": return <div className="wrapped-awards">
      <div><span>MÁS VICTORIAS</span><AwardNames teams={stats.winners} empty="Por definir"/><small>{stats.mostWins} {stats.mostWins===1?"victoria":"victorias"}</small></div>
      <div><span>LA CONSISTENCIA</span><AwardNames teams={stats.consistent.filter(t=>Math.abs(t.deviation-stats.consistent[0].deviation)<.00001)} empty="Faltan rondas"/><small>{stats.consistent.length?"Menor variaci\u00f3n entre scores registrados":"Se necesitan al menos dos scores por equipo"}</small></div>
    </div>;
    case "text": return slide.image?<img className="wrapped-story-photo" src={slide.image} alt={slide.title}/>:<div className="wrapped-editorial-mark" aria-hidden="true">20<span>HOYO</span></div>;
    case "story-impact": return <div className="wrapped-impact-signature" aria-hidden="true"><span>HOYO</span><b>20</b></div>;
    case "story-photo": return null;
    case "story-sequence": return <div className="wrapped-story-sequence">{wrappedStoryLines(slide.body).map((line,i)=><div className="wrapped-story-beat" key={i} style={{"--beat-delay":`${Math.min(i,8)*180+150}ms`}}><span aria-hidden="true">{String(i+1).padStart(2,"0")}</span><p>{line}</p></div>)}</div>;
    case "finale": return <div className="wrapped-finale"><span>TOUR HOYO 20</span><strong>{stats.teams.length}<small>equipos</small></strong><div><b>{stats.weeks}</b> semanas <span>·</span> <b>{stats.rounds}</b> resultados</div><img src="/assets/pnglogo.png" alt="Hoyo 20"/></div>;
    default:return null;
  }
}

async function captureSlide(element) {
  await document.fonts?.ready;
  await Promise.all([...element.querySelectorAll("img")].map(img=>img.decode().catch(()=>{})));
  const {default:html2canvas}=await import("html2canvas");
  const canvas=await html2canvas(element,{scale:2,backgroundColor:null,useCORS:true,logging:false,ignoreElements:el=>el.hasAttribute("data-no-capture"),onclone:doc=>{
    const style=doc.createElement("style");style.textContent=".wrapped-slide *,.wrapped-slide::before,.wrapped-slide::after{animation:none!important;transition:none!important}.wrapped-slide::after{background-position:50% 50%!important}";doc.head.appendChild(style);
    doc.querySelectorAll(".wrapped-count").forEach(counter=>{counter.textContent=counter.dataset.finalValue;});
    doc.querySelectorAll(".wrapped-slide-main").forEach(frame=>fitWrappedContent(frame,frame.querySelector('.wrapped-slide-content')));
  }});
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("No se pudo crear la imagen.")),"image/png"));
}

export default function WrappedPlayer({ project, preview=false, selectedId, onVisible, publicationId, shareUrl, teamId="" }) {
  const stats=useMemo(()=>wrappedStats(project.source),[project.source]);
  const slides=useMemo(()=>project.slides.filter(slide=>preview||slide.enabled&&(slide.type!=="hole-stats"||visibleWrappedHoleMetrics(stats).length>0)),[project.slides,preview,stats]);
  const root=useRef(null),sections=useRef(new Map()),activeRef=useRef(null);
  const [active,setActive]=useState(0),[answers,setAnswers]=useState({}),[reveals,setReveals]=useState({}),[notice,setNotice]=useState(""),[sharing,setSharing]=useState(false);
  useEffect(()=>{
    if(!publicationId)return;
    try{const saved=JSON.parse(sessionStorage.getItem(`wrapped-answers:${publicationId}`)||"{}");setAnswers(saved);}catch{/* Start a fresh local quiz. */}
  },[publicationId]);
  const answer=(id,value)=>setAnswers(old=>{
    if(Number.isInteger(old[id]))return old;const next={...old,[id]:value};
    if(publicationId)try{sessionStorage.setItem(`wrapped-answers:${publicationId}`,JSON.stringify(next));}catch{/* Session-only state remains usable. */}
    return next;
  });
  useEffect(()=>{
    const observer=new IntersectionObserver(entries=>{
      const visible=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];
      if(!visible)return;const id=visible.target.dataset.slideId,index=slides.findIndex(slide=>slide.id===id);
      activeRef.current=id;setActive(Math.max(0,index));onVisible?.(id);
    },{root:root.current,threshold:[.6,.8]});
    sections.current.forEach(el=>observer.observe(el));
    return()=>observer.disconnect();
  },[slides,onVisible]);
  const go=index=>{
    const slide=slides[Math.max(0,Math.min(slides.length-1,index))],el=slide&&sections.current.get(slide.id);
    if(el)root.current.scrollTo({top:el.offsetTop,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  };
  useEffect(()=>{if(selectedId&&selectedId!==activeRef.current){const i=slides.findIndex(slide=>slide.id===selectedId);if(i>=0)go(i);}},[selectedId,slides]);
  useEffect(()=>{if(!preview)root.current?.focus({preventScroll:true});},[preview]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(""),3500);return()=>clearTimeout(timer);},[notice]);
  function copyImage(){
    if(sharing)return;const element=sections.current.get(slides[active]?.id);if(!element)return;
    setSharing(true);const image=captureSlide(element);image.catch(()=>{});
    if(navigator.clipboard?.write&&globalThis.ClipboardItem){
      try{navigator.clipboard.write([new ClipboardItem({"image/png":image})]).then(()=>setNotice("Slide copiado")).catch(()=>setNotice("No se pudo copiar. Revisa el permiso del portapapeles.")).finally(()=>setSharing(false));}
      catch{setSharing(false);setNotice("Este navegador no permite copiar im\u00e1genes.");}
    }else image.then(blob=>{const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download="hoyo-20-wrapped.png";link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);setNotice("Imagen descargada");}).catch(()=>setNotice("No se pudo crear la imagen.")).finally(()=>setSharing(false));
  }
  async function copyLink(){try{await navigator.clipboard.writeText(`${shareUrl}#${slides[active]?.id||""}`);setNotice("Enlace copiado");}catch{setNotice("No se pudo copiar el enlace.");}}
  const reset=()=>{setAnswers({});setReveals({});if(publicationId)try{sessionStorage.removeItem(`wrapped-answers:${publicationId}`);}catch{}go(0);};
  if(!slides.length)return <div className="wrapped-player"><p className="wrapped-empty">Sin resultados disponibles.</p></div>;
  return <div className={`wrapped-player${preview?" is-preview":""}`}>
    <div className="wrapped-player-tools"><span>{String(active+1).padStart(2,"0")} / {String(slides.length).padStart(2,"0")}</span><div>
      <button type="button" className="wrapped-icon" title="Reiniciar recorrido" aria-label="Reiniciar recorrido" onClick={reset}><RotateCcw size={18}/></button>
      {shareUrl&&<button type="button" className="wrapped-icon" title="Copiar enlace" aria-label="Copiar enlace del Wrapped" onClick={copyLink}><Link size={18}/></button>}
      <button type="button" className="wrapped-icon" disabled={sharing} title="Copiar slide como imagen" aria-label="Copiar slide como imagen" onClick={copyImage}><Share2 size={18}/></button>
    </div></div>
    <div ref={root} className="wrapped-feed" tabIndex={0} aria-label="Tour Hoyo 20 Wrapped" onKeyDown={event=>{
      if(event.target.matches("input,textarea,select")||event.target.isContentEditable)return;
      if(event.key==="ArrowDown"||event.key==="PageDown"){event.preventDefault();go(active+1);}else if(event.key==="ArrowUp"||event.key==="PageUp"){event.preventDefault();go(active-1);}
    }}>
      {slides.map((slide,index)=><section key={slide.id} ref={el=>{if(el)sections.current.set(slide.id,el);else sections.current.delete(slide.id);}} data-slide-id={slide.id} style={Object.fromEntries(Object.entries(wrappedTypography(slide)).map(([role,value])=>[`--wrapped-${role}-scale`,value/100]))} className={`wrapped-slide tone-${slide.tone} type-${slide.type}${active===index?" is-active":""}`} aria-labelledby={`wrapped-title-${slide.id}`}>
        {slide.type==="story-photo"&&<div className={`wrapped-photo-backdrop${slide.image?"":" is-empty"}`} aria-hidden="true"><img src={slide.image||"/assets/pnglogo.png"} alt=""/></div>}
        <div className="wrapped-slide-brand"><img src="/assets/pnglogo.png" alt="Hoyo 20"/><span>TOUR<br/><b>WRAPPED</b></span><small>{preview&&!slide.enabled?"OCULTO":project.source.category}</small></div>
        <FittedSlideContent slide={slide} source={project.source} answer={answers[slide.id]} revealed={reveals[slide.id]} teamId={teamId}><p className="wrapped-kicker">{slide.kicker}</p><h2 id={`wrapped-title-${slide.id}`} className={`wrapped-title${slide.title.length>60?" is-long":""}`}>{slide.type==="story-impact"?slide.title.split(/\s+/).filter(Boolean).map((word,i)=><span className="wrapped-impact-word" style={{"--word-delay":`${Math.min(i,10)*65}ms`}} key={i}>{word}{" "}</span>):slide.title}</h2>
          {slide.body&&slide.type!=="story-sequence"&&<p className="wrapped-body">{slide.body}</p>}
          <SlideBody slide={slide} source={project.source} stats={stats} active={active===index} answers={answers} answer={answer} revealed={reveals[slide.id]} reveal={()=>setReveals(old=>({...old,[slide.id]:true}))} teamId={teamId}/>
        </FittedSlideContent>
        <div className="wrapped-slide-footer"><span>{project.source.name}</span><span>HOYO 20</span></div>
      </section>)}
    </div>
    <div className="wrapped-player-nav"><button type="button" className="wrapped-icon" aria-label="Slide anterior" title="Anterior" disabled={active===0} onClick={()=>go(active-1)}><ArrowUp size={18}/></button><div className="wrapped-progress" aria-label={`Slide ${active+1} de ${slides.length}`}>{slides.map((slide,index)=><button key={slide.id} type="button" className={index===active?"is-active":""} aria-label={`Ir al slide ${index+1}`} title={`Slide ${index+1}`} aria-current={index===active?"step":undefined} onClick={()=>go(index)}/>)}</div><button type="button" className="wrapped-icon" aria-label="Siguiente slide" title="Siguiente" disabled={active===slides.length-1} onClick={()=>go(active+1)}><ArrowDown size={18}/></button></div>
    {notice&&<div className="wrapped-toast" role="status">{notice}</div>}
  </div>;
}
