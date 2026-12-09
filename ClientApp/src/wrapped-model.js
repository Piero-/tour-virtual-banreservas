export const WRAPPED_TYPES = { cover:"Portada", numbers:"El tour en cifras", quiz:"Quiz", ranking:"Podio", race:"La carrera", reveal:"Revelaci\u00f3n", cards:"Tarjetas de equipo", awards:"Premios", text:"Historia libre", finale:"Cierre" };
export const WRAPPED_STORY_TYPES = {text:"Clásica","story-impact":"Impacto tipográfico","story-photo":"Foto inmersiva","story-sequence":"Historia en tres tiempos"};
Object.entries(WRAPPED_STORY_TYPES).filter(([type])=>type!=="text").forEach(([type,label])=>{WRAPPED_TYPES[type]=`Historia · ${label}`;});
export const wrappedStoryLines = text => String(text||"").split(/\n+/).map(line=>line.trim()).filter(Boolean);
export const WRAPPED_HOLE_TYPES = {eagles:"Eagles",birdies:"Birdies",aces:"Hoyos en uno",pars:"Pares",doubles:"Dobles bogeys",triples:"Triples bogeys"};
Object.assign(WRAPPED_TYPES,{"hole-stats":"Resultados de hoyos",money:"Premios del tour"});
export const wrappedMoneyAmount = value => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1e10 ? Math.round(value * 100) / 100 : null;
export const wrappedPrizeTotal = (slide, source) => wrappedMoneyAmount(slide.prizeTotal) ?? wrappedMoneyAmount(source.transferredTotal) ?? 0;
export function visibleWrappedHoleMetrics(stats) {
  return Object.entries(WRAPPED_HOLE_TYPES).flatMap(([type,label])=>{
    const metric=stats.holeMetrics[type];
    return metric?.knownHoles>0&&metric.count>0?[{type,label,...metric}]:[];
  });
}
export const WRAPPED_TONES = { forest:"Verde", gold:"Dorado", cream:"Marfil", clay:"Terracota" };
export const WRAPPED_FONT_ROLES = { title:"Título", body:"Texto", kicker:"Antetítulo", data:"Cifras", teams:"Nombres de equipos" };
export function wrappedTypography(slide) {
  return Object.fromEntries(Object.keys(WRAPPED_FONT_ROLES).map(role=>{
    const value=slide.typography?.[role];
    return [role,typeof value==="number"&&Number.isFinite(value)?Math.min(180,Math.max(50,value)):100];
  }));
}
export const relativeScore = value => value === "E" ? 0 : /^[+-]?\d{1,2}$/.test(String(value)) ? Number(value) : null;
export const scoreLabel = value => value === null ? "\u2014" : value === 0 ? "E" : value > 0 ? `+${value}` : String(value);
export const wrappedNumber = value => Number(value || 0).toLocaleString("es-DO", { maximumFractionDigits:2 });
export function wrappedHoles(input) {
  const seen=new Set();
  return (Array.isArray(input)?input:[]).slice(0,18).flatMap(item=>{
    if(!item||!Number.isInteger(item.hole)||item.hole<1||item.hole>18||seen.has(item.hole))return [];
    const delta=Number.isInteger(item.delta)&&item.delta>=-5&&item.delta<=9?item.delta:null;
    const par=Number.isInteger(item.par)&&item.par>=3&&item.par<=6?item.par:null;
    const strokes=Number.isInteger(item.strokes)&&item.strokes>=1&&item.strokes<=12&&(delta===null||item.strokes-delta>=3&&item.strokes-delta<=6)&&(par===null||delta===null||item.strokes-par===delta)?item.strokes:null;
    if(delta===null&&strokes===null)return [];
    seen.add(item.hole);
    return [{hole:item.hole,par,delta,strokes}];
  });
}

export function sanitizeWrappedSource(source) {
  return { name:String(source?.name || "Tour actual"), category:String(source?.category || "A, B y C"),
    transferredTotal:wrappedMoneyAmount(source?.transferredTotal),
    weeks:(source?.weeks || []).slice(0,11).map(week=>String(typeof week === "string" ? week : week.name)),
    teams:(source?.results || source?.teams || []).slice(0,20).map(team=>({ id:String(team.id), name:String(team.name),
      weeks:(team.weeks || []).slice(0,(source?.weeks || []).length).map(week=>({ score:relativeScore(week.score) === null ? "" : scoreLabel(relativeScore(week.score)),
        points:Number(week.points)||0, money:Number(week.money)||0, place:Number(week.place)>0?Number(week.place):null,holes:wrappedHoles(week.holes) })) })) };
}

export function wrappedRankings(source, through = source.weeks.length) {
  const rows=source.teams.map(team=>({...team,points:team.weeks.slice(0,through).reduce((sum,w)=>sum+w.points,0),money:team.weeks.slice(0,through).reduce((sum,w)=>sum+w.money,0)}))
    .sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name,"es"));
  return rows.map((row,i)=>({...row,rank:rows.findIndex(other=>other.points===row.points)+1}));
}

export function wrappedStats(source) {
  const ranking=wrappedRankings(source);
  const teams=ranking.map(team=>{
    const rounds=team.weeks.map((w,i)=>({...w,index:i,delta:relativeScore(w.score)})).filter(w=>w.delta!==null);
    const average=rounds.length?rounds.reduce((sum,w)=>sum+w.delta,0)/rounds.length:null;
    return {...team,rounds,played:rounds.length,wins:rounds.filter(w=>w.place===1).length,podiums:rounds.filter(w=>w.place!==null&&w.place<=3).length,
      best:rounds.length?Math.min(...rounds.map(w=>w.delta)):null,average,
      deviation:rounds.length>=2?Math.sqrt(rounds.reduce((sum,w)=>sum+(w.delta-average)**2,0)/rounds.length):null};
  });
  const rounds=teams.flatMap(team=>team.rounds.map(round=>({...round,teamId:team.id,name:team.name})));
  const best=rounds.length?Math.min(...rounds.map(round=>round.delta)):null;
  const records=rounds.filter(round=>round.delta===best);
  const consistent=teams.filter(team=>team.deviation!==null).sort((a,b)=>a.deviation-b.deviation||b.played-a.played);
  const mostWins=teams.length?Math.max(...teams.map(team=>team.wins)):0;
  const events=teams.flatMap(team=>team.weeks.flatMap((week,index)=>wrappedHoles(week.holes).map(hole=>({...hole,teamId:team.id,name:team.name,index}))));
  const recordedHoleRounds=new Set(events.map(h=>`${h.teamId}:${h.index}`)).size;
  const holeRoundCount=teams.reduce((sum,team)=>sum+team.weeks.filter(week=>relativeScore(week.score)!==null||wrappedHoles(week.holes).length>0).length,0);
  const holeMetrics=Object.fromEntries(Object.keys(WRAPPED_HOLE_TYPES).map(type=>{
    const delta={eagles:-2,birdies:-1,pars:0,doubles:2,triples:3}[type];
    const known=type==="aces"?events.filter(h=>h.strokes!==null):events.filter(h=>h.delta!==null);
    const matching=known.filter(h=>type==="aces"?h.strokes===1:h.delta===delta);
    const contributors=teams.map(team=>({id:team.id,name:team.name,count:matching.filter(h=>h.teamId===team.id).length})).filter(team=>team.count>0).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,"es"));
    return [type,{count:matching.length,knownHoles:known.length,coveredRounds:new Set(known.map(h=>`${h.teamId}:${h.index}`)).size,contributors}];
  }));
  const moneyTeams=teams.map(team=>({...team,money:team.weeks.reduce((sum,w)=>sum+Math.round(w.money*100),0)/100})).sort((a,b)=>b.money-a.money||a.name.localeCompare(b.name,"es"));
  const moneyRanking=moneyTeams.map(team=>({...team,moneyRank:moneyTeams.findIndex(other=>other.money===team.money)+1}));
  return {teams,rounds:rounds.length,weeks:source.weeks.length,points:teams.reduce((sum,t)=>sum+t.points,0),
    best,records,consistent,mostWins,winners:mostWins?teams.filter(t=>t.wins===mostWins):[],holeMetrics,moneyRanking,recordedHoleCount:events.length,recordedHoleRounds,holeRoundCount,
    money:moneyTeams.reduce((sum,t)=>sum+Math.round(t.money*100),0)/100};
}

export function createWrappedSlide(type, source) {
  const stats=wrappedStats(source);
  const leader=stats.teams[0];
  const quizTeams=leader?[leader,...stats.teams.filter(team=>team.id!==leader.id&&team.points!==leader.points).slice(0,3)]:[];
  const choices=quizTeams.length>=2?quizTeams.map(team=>team.name):["Sin resultados","Pendiente"];
  const defaults={
    cover:["TOUR HOYO 20","Una temporada para recordar.","Esto fue nuestro tour."],
    numbers:["EN CIFRAS","Los n\u00fameros tambi\u00e9n cuentan historias.",""],
    quiz:["ANTES DE SEGUIR","\u00bfQui\u00e9n termin\u00f3 con m\u00e1s puntos?","Elige antes de ver el resultado."],
    ranking:["LOS PROTAGONISTAS","El podio es suyo.",""],
    race:["SEMANA A SEMANA","Nada estaba escrito.",""],
    reveal:["EL R\u00c9CORD","\u00bfTe acuerdas de esta ronda?",""],
    cards:["CADA EQUIPO, UNA HISTORIA","Tambi\u00e9n dejaron su marca.",""],
    awards:["LOS QUE SE HICIERON NOTAR","M\u00e1s que una posici\u00f3n.",""],
    text:["UN MOMENTO DEL TOUR","Aqu\u00ed va tu historia.",""],
    "story-impact":["ESTO MERECE CONTARSE","Hubo un antes. Y un después.","Escribe ese momento que cambió el tour."],
    "story-photo":["FUERA DEL SCORE","Esta imagen lo dice todo.","Los momentos que también cuentan."],
    "story-sequence":["ASÍ LO VIVIMOS","Una historia en tres tiempos.","Todo empezó con una idea.\nDespués llegó el momento.\nY el resto ya es historia."],
    eagles:["DOS BAJO PAR","Eagles que dejaron huella.",""],
    "hole-stats":["EL TOUR, GOLPE A GOLPE","Cada golpe cuenta.",""],
    birdies:["UNO BAJO PAR","Los birdies del tour.",""],
    aces:["UN SOLO GOLPE","El hoyo perfecto.",""],
    pars:["EN SU PUNTO","Los pares también cuentan.",""],
    doubles:["DOS SOBRE PAR","Los dobles del tour.",""],
    triples:["TRES SOBRE PAR","Los triples también fueron parte.",""],
    money:["PREMIOS DEL TOUR","Así se repartió el dinero.",""],
    finale:["ESTO FUE HOYO 20","Nos vemos en el pr\u00f3ximo tour.",""],
  };
  const [kicker,title,body]=defaults[type]||defaults.text;
  return {id:crypto.randomUUID(),type,kicker,title,body,tone:({cover:"forest",numbers:"cream",quiz:"clay",ranking:"gold",race:"forest",reveal:"cream",cards:"forest",awards:"gold",text:"clay","story-impact":"gold","story-photo":"forest","story-sequence":"cream",eagles:"gold",birdies:"forest",aces:"cream",pars:"cream",doubles:"clay",triples:"clay",money:"gold",finale:"forest"})[type]||"forest",
    enabled:type!=="quiz"||quizTeams.length>=2,options:type==="quiz"?choices:[],answer:0,revealText:type==="quiz"&&leader?`${leader.name} sumó ${wrappedNumber(leader.points)} puntos.`:"\u00a1Ese fue el resultado!",image:""};
}

export function createWrappedProject(source, sourceId = "current") {
  const clean=sanitizeWrappedSource(source);
  return {title:"Tour Hoyo 20 Wrapped",sourceId,source:clean,slides:["cover","numbers","quiz","ranking","race","reveal","cards","awards","text","finale"].map(type=>createWrappedSlide(type,clean))};
}

export function moveWrappedSlide(project, id, direction) {
  const index=project.slides.findIndex(slide=>slide.id===id),next=index+direction;
  if(index<0||next<0||next>=project.slides.length)return project;
  const slides=[...project.slides];[slides[index],slides[next]]=[slides[next],slides[index]];
  return {...project,slides};
}

export function consolidateWrappedHoleSlides(project) {
  const old=project.slides.filter(slide=>Object.hasOwn(WRAPPED_HOLE_TYPES,slide.type));
  if(!old.length)return project;
  const existing=project.slides.find(slide=>slide.type==="hole-stats"),first=old[0];
  const summary=existing||{...first,type:"hole-stats",kicker:"EL TOUR, GOLPE A GOLPE",
    title:first.title===createWrappedSlide(first.type,project.source).title?"Cada golpe cuenta.":first.title,
    enabled:old.some(slide=>slide.enabled)};
  return {...project,slides:project.slides.flatMap(slide=>Object.hasOwn(WRAPPED_HOLE_TYPES,slide.type)?(!existing&&slide.id===first.id?[summary]:[]):[slide])};
}
