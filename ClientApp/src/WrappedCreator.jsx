import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUp, ArrowDown, Plus, X, Trash2, Eye, EyeOff, Save, Copy, ExternalLink, Upload, RefreshCw, Check, CloudOff } from "lucide-react";
import WrappedPlayer from "./WrappedPlayer";
import WrappedLoading from "./WrappedLoading";
import WrappedAudience from "./WrappedAudience";
import { WRAPPED_TYPES, WRAPPED_STORY_TYPES, WRAPPED_TONES, WRAPPED_FONT_ROLES, wrappedTypography, createWrappedProject, createWrappedSlide, moveWrappedSlide, sanitizeWrappedSource, consolidateWrappedHoleSlides, wrappedPrizeTotal } from "./wrapped-model.js";
import "./wrapped.css";
import { PHOTO_ACCEPT, normalizeMobilePhoto } from "./mobile-photo.js";

export default function WrappedCreator({ apiBase="" }) {
  const category=location.pathname.startsWith("/tour-c")?"C":"A",base=`/tour-${category.toLowerCase()}`,endpoint=`${apiBase}/api/wrapped/${category}`;
  const backupKey=`hoyo-wrapped-draft:${category}`;
  const [project,setProject]=useState(null),[sources,setSources]=useState([]),[selected,setSelected]=useState(""),[view,setView]=useState("edit"),[status,setStatus]=useState("Cargando"),[error,setError]=useState(""),[notice,setNotice]=useState(""),[published,setPublished]=useState(null),[busy,setBusy]=useState(false),[addType,setAddType]=useState("text"),[recovery,setRecovery]=useState(null),[previewTeam,setPreviewTeam]=useState("");
  const latest=useRef(null),revision=useRef(""),saved=useRef(""),queue=useRef(Promise.resolve()),blocked=useRef(false),mounted=useRef(true);
  const headers=()=>({"Content-Type":"application/json",Authorization:`Bearer ${localStorage.getItem("tour-admin-token")||""}`});
  async function request(path,options={}) {
    const response=await fetch(endpoint+path,{...options,headers:headers()});
    if(response.status===204)return null;
    let body;try{body=await response.json();}catch{throw new Error("El servidor necesita actualizarse para abrir Wrapped.");}
    if(!response.ok){if(response.status===409)blocked.current=true;throw new Error(body?.error||(response.status===401?"Inicia sesión desde el tour para editar.":"No se pudo guardar el Wrapped."));}
    return body;
  }
  useEffect(()=>{
    mounted.current=true;let cancelled=false,timer;const started=Date.now();
    const start=async()=>{
      if(!window.getWrappedSources){if(Date.now()-started>15000){setError("No se pudo cargar el tour. Recarga para volver a intentarlo.");return;}timer=setTimeout(start,150);return;}
      if(!window.TOUR_USER){setError("Inicia sesión desde el tour para crear tu Wrapped.");return;}
      try{
        const options=window.getWrappedSources();if(cancelled)return;setSources(options);
        const draft=await request("/draft");if(cancelled)return;
        const initial=consolidateWrappedHoleSlides(draft.project||createWrappedProject(options[0]||{weeks:[],results:[]}));
        if(initial.source.transferredTotal==null){const source=options.find(item=>item.id===initial.sourceId);if(source)initial.source={...initial.source,transferredTotal:source.transferredTotal};}
        revision.current=draft.revision;latest.current=initial;saved.current=draft.project?JSON.stringify(draft.project):"";
        setProject(initial);setSelected(initial.slides[0]?.id||"");setPublished(draft.publishedId||null);setStatus(draft.project?"Guardado":"Sin guardar");
        try{const local=JSON.parse(localStorage.getItem(backupKey)||"null");if(local?.project){const recovered=consolidateWrappedHoleSlides(local.project);if(JSON.stringify(recovered)!==JSON.stringify(initial))setRecovery(recovered);}}catch{/* Ignore an unavailable recovery copy. */}
      }catch(e){if(!cancelled)setError(e.message);}
    };
    start();return()=>{cancelled=true;mounted.current=false;clearTimeout(timer);};
  },[endpoint]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(""),4000);return()=>clearTimeout(timer);},[notice]);
  function update(next){latest.current=next;setProject(next);setStatus("Sin guardar");try{localStorage.setItem(backupKey,JSON.stringify({project:next}));}catch{/* Server save still works without local storage. */}}
  function save(){
    const job=queue.current.catch(()=>{}).then(async()=>{
      if(blocked.current)throw new Error("Recarga esta página: el borrador cambió en otra sesión.");
      const snapshot=latest.current,json=JSON.stringify(snapshot);if(!snapshot||json===saved.current)return;
      if(mounted.current)setStatus("Guardando");
      const draft=await request("/draft",{method:"PUT",body:JSON.stringify({revision:revision.current,project:snapshot})});
      revision.current=draft.revision;saved.current=json;
      if(mounted.current){setStatus(JSON.stringify(latest.current)===json?"Guardado":"Sin guardar");setError("");}
      if(JSON.stringify(latest.current)===json)try{localStorage.removeItem(backupKey);}catch{}
    });
    queue.current=job;return job;
  }
  useEffect(()=>{
    if(!project||JSON.stringify(project)===saved.current)return;
    const timer=setTimeout(()=>save().catch(e=>{if(mounted.current){setStatus("No guardado");setError(e.message);}}),850);return()=>clearTimeout(timer);
  },[project]);
  useEffect(()=>{
    const warn=e=>{if(latest.current&&JSON.stringify(latest.current)!==saved.current){e.preventDefault();e.returnValue="";}};
    window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);
  },[]);
  const visible=useCallback(id=>setSelected(id),[]);
  const slide=project?.slides.find(item=>item.id===selected);
  function editSlide(patch){update({...project,slides:project.slides.map(item=>item.id===selected?{...item,...patch}:item)});}
  async function publish(){setBusy(true);try{await save();const result=await request("/publish",{method:"POST",body:JSON.stringify({revision:revision.current})});setPublished(result.id);setNotice("Wrapped publicado");}catch(e){setError(e.message);}finally{setBusy(false);}}
  async function unpublish(){if(!confirm("¿Retirar el Wrapped público? El borrador se conserva."))return;setBusy(true);try{await queue.current.catch(()=>{});await request("/publish",{method:"DELETE"});setPublished(null);setNotice("Publicación retirada");}catch(e){setError(e.message);}finally{setBusy(false);}}
  async function photo(file){
    if(!file)return;setBusy(true);
    try{
      const normalized=await normalizeMobilePhoto(file);
      const bitmap=await createImageBitmap(normalized),scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement("canvas");
      canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
      let image=canvas.toDataURL("image/jpeg",.82);if(image.length>650000)image=canvas.toDataURL("image/jpeg",.55);
      if(image.length>650000)throw new Error("La foto sigue siendo muy grande. Usa una versión más pequeña.");editSlide({image});
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  if(!project&&!error)return <WrappedLoading label="Preparando el estudio"/>;
  const publicUrl=published?`${location.origin}${base}/wrapped/${published}?v=wrapped-20261209`:"";
  return <main className="wrapped-studio">
    <header className="wrapped-studio-header"><a href={base} className="wrapped-icon" title="Volver al tour" aria-label="Volver al tour"><ArrowLeft size={20}/></a><img src="/assets/pnglogo.png" alt="Hoyo 20"/><div><span>ESTUDIO · {category==="A"?"A, B Y C":"C"}</span><h1>Tour Wrapped</h1></div><div className="wrapped-studio-actions"><span className="wrapped-save-state" role="status">{status==="Guardado"?<Check size={14}/>:status==="No guardado"?<CloudOff size={14}/>:null}{status}</span><button type="button" className="wrapped-icon" disabled={!project||busy} title="Guardar borrador" aria-label="Guardar borrador" onClick={()=>save().catch(e=>setError(e.message))}><Save size={19}/></button>{publicUrl&&<a className="wrapped-icon" href={publicUrl} target="_blank" rel="noreferrer" title="Abrir publicación" aria-label="Abrir publicación"><ExternalLink size={19}/></a>}<button className="wrapped-command primary" type="button" disabled={!project||busy||!project.slides.some(s=>s.enabled)} onClick={publish}><Upload size={16}/>{busy?"Un momento...":published?"Actualizar publicación":"Publicar"}</button></div><WrappedAudience endpoint={`${endpoint}/audience`} published={published}/></header>
    {error&&<div className="wrapped-alert" role="alert">{error}<button type="button" className="wrapped-icon" title="Cerrar aviso" aria-label="Cerrar aviso" onClick={()=>setError("")}><X size={16}/></button></div>}
    {recovery&&<div className="wrapped-recovery"><span>Hay un borrador local sin guardar.</span><button type="button" onClick={()=>{update(recovery);setSelected(recovery.slides[0].id);setRecovery(null);}}>Recuperar</button><button type="button" onClick={()=>{setRecovery(null);localStorage.removeItem(backupKey);}}>Descartar</button></div>}
    {!project?<div className="wrapped-studio-loading"><p>{error?"":"Preparando el estudio..."}</p><a href={base}>Volver al tour</a></div>:<>
    <div className="wrapped-mobile-tabs" role="tablist" aria-label="Estudio"><button type="button" role="tab" aria-selected={view==="edit"} onClick={()=>setView("edit")}>Editar</button><button type="button" role="tab" aria-selected={view==="preview"} onClick={()=>setView("preview")}>Vista previa</button></div>
    <div className={`wrapped-studio-layout view-${view}`}>
      <aside className="wrapped-slide-list"><div className="wrapped-list-heading"><h2>Slides <small>{project.slides.length}/30</small></h2></div><ol>{project.slides.map((item,index)=><li key={item.id} className={selected===item.id?"is-selected":""}><button type="button" className="wrapped-slide-select" onClick={()=>{setSelected(item.id);setView("edit");}}><span className={`wrapped-slide-number tone-${item.tone}`}>{String(index+1).padStart(2,"0")}</span><span><b>{WRAPPED_TYPES[item.type]}</b><small>{item.title||"Sin título"}</small></span>{!item.enabled&&<EyeOff size={14}/>}</button></li>)}</ol><div className="wrapped-add-slide"><select aria-label="Tipo de nuevo slide" value={addType} onChange={e=>setAddType(e.target.value)}>{Object.entries(WRAPPED_TYPES).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select><button type="button" className="wrapped-icon" disabled={busy||project.slides.length>=30} title="Agregar slide" aria-label="Agregar slide" onClick={()=>{const item=createWrappedSlide(addType,project.source);update({...project,slides:[...project.slides,item]});setSelected(item.id);}}><Plus size={20}/></button></div></aside>
      <fieldset className="wrapped-editor" disabled={busy}><legend className="sr-only">Contenido del Wrapped</legend><div className="wrapped-source"><label>Tour<select value={project.sourceId} onChange={e=>{const source=sources.find(s=>s.id===e.target.value);if(source&&confirm("¿Cambiar los datos del tour? Tus textos se conservan; revisa las respuestas de los quizzes.")){update({...project,sourceId:source.id,source:sanitizeWrappedSource(source)});}}}>{!sources.some(s=>s.id===project.sourceId)&&<option value={project.sourceId}>{project.source.name}</option>}{sources.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><button type="button" className="wrapped-icon" title="Actualizar datos del tour" aria-label="Actualizar datos del tour" onClick={()=>{const options=window.getWrappedSources?.()||[];setSources(options);const source=options.find(s=>s.id===project.sourceId);if(source&&confirm("¿Actualizar las cifras? Revisa los quizzes si cambió el ranking."))update({...project,source:sanitizeWrappedSource(source)});}}><RefreshCw size={18}/></button></div>
        <label>Nombre del Wrapped<input maxLength={100} value={project.title} onChange={e=>update({...project,title:e.target.value})}/></label>
        {slide&&<><div className="wrapped-edit-heading"><h2>{WRAPPED_TYPES[slide.type]}</h2><div><button type="button" className="wrapped-icon" title={slide.enabled?"Ocultar slide":"Mostrar slide"} aria-label={slide.enabled?"Ocultar slide":"Mostrar slide"} aria-pressed={slide.enabled} onClick={()=>editSlide({enabled:!slide.enabled})}>{slide.enabled?<Eye size={18}/>:<EyeOff size={18}/>}</button><button type="button" className="wrapped-icon" title="Mover arriba" aria-label="Mover arriba" disabled={project.slides[0].id===selected} onClick={()=>update(moveWrappedSlide(project,selected,-1))}><ArrowUp size={18}/></button><button type="button" className="wrapped-icon" title="Mover abajo" aria-label="Mover abajo" disabled={project.slides.at(-1).id===selected} onClick={()=>update(moveWrappedSlide(project,selected,1))}><ArrowDown size={18}/></button><button type="button" className="wrapped-icon" title="Duplicar slide" aria-label="Duplicar slide" disabled={project.slides.length>=30} onClick={()=>{const copy={...slide,id:crypto.randomUUID()};const index=project.slides.indexOf(slide);update({...project,slides:[...project.slides.slice(0,index+1),copy,...project.slides.slice(index+1)]});setSelected(copy.id);}}><Copy size={18}/></button><button type="button" className="wrapped-icon danger" title="Eliminar slide" aria-label="Eliminar slide" disabled={project.slides.length===1} onClick={()=>{if(confirm("¿Eliminar este slide?")){const slides=project.slides.filter(s=>s.id!==selected);update({...project,slides});setSelected(slides[0].id);}}}><Trash2 size={18}/></button></div></div>
        {Object.hasOwn(WRAPPED_STORY_TYPES,slide.type)&&<label>Formato de historia<select aria-label="Formato de historia" value={slide.type} onChange={e=>editSlide({type:e.target.value})}>{Object.entries(WRAPPED_STORY_TYPES).map(([type,label])=><option key={type} value={type}>{label}</option>)}</select></label>}
        <label>Antetítulo<input maxLength={80} value={slide.kicker} onChange={e=>editSlide({kicker:e.target.value})}/></label><label>Título<textarea rows={2} maxLength={120} value={slide.title} onChange={e=>editSlide({title:e.target.value})}/></label><label>{slide.type==="story-sequence"?"Texto por líneas":"Texto"}<textarea rows={3} maxLength={360} value={slide.body} onChange={e=>editSlide({body:e.target.value})}/></label>
        <div className="wrapped-font-controls"><div className="wrapped-font-heading"><h3>Tamaño de letra</h3><button type="button" className="wrapped-icon" title="Restablecer tamaños" aria-label="Restablecer tamaños" onClick={()=>editSlide({typography:wrappedTypography({})})}><RefreshCw size={15}/></button></div>{Object.entries(WRAPPED_FONT_ROLES).map(([role,label])=><label key={role}><span>{label}</span><input type="range" min="50" max="180" step="5" aria-label={`Tamaño: ${label}`} value={wrappedTypography(slide)[role]} onChange={e=>editSlide({typography:{...wrappedTypography(slide),[role]:Number(e.target.value)}})}/><output>{wrappedTypography(slide)[role]}%</output></label>)}</div>
        <div className="wrapped-tone-picker" aria-label="Paleta">{Object.entries(WRAPPED_TONES).map(([key,label])=><button key={key} type="button" className={`wrapped-swatch tone-${key}`} title={label} aria-label={label} aria-pressed={slide.tone===key} onClick={()=>editSlide({tone:key})}>{slide.tone===key&&<Check size={19}/>}</button>)}</div>
        {slide.type==="quiz"&&<div className="wrapped-quiz-editor"><h3>Respuestas</h3>{slide.options.map((option,i)=><div key={i}><input type="radio" name="quiz-answer" aria-label={`Respuesta correcta ${i+1}`} checked={slide.answer===i} onChange={()=>editSlide({answer:i})}/><input aria-label={`Opción ${i+1}`} value={option} maxLength={100} onChange={e=>editSlide({options:slide.options.map((v,j)=>j===i?e.target.value:v)})}/><button type="button" className="wrapped-icon" title="Quitar respuesta" aria-label={`Quitar respuesta ${i+1}`} disabled={slide.options.length<=2} onClick={()=>editSlide({options:slide.options.filter((_,j)=>j!==i),answer:slide.answer===i?0:slide.answer>i?slide.answer-1:slide.answer})}><X size={16}/></button></div>)}<button className="wrapped-command" type="button" disabled={slide.options.length===4} onClick={()=>editSlide({options:[...slide.options,""]})}><Plus size={15}/>Respuesta</button><label>Texto al revelar<textarea rows={2} maxLength={200} value={slide.revealText} onChange={e=>editSlide({revealText:e.target.value})}/></label></div>}
        {(slide.type==="text"||slide.type==="story-photo")&&<div className="wrapped-photo-field"><label>Foto<input type="file" accept={PHOTO_ACCEPT} onChange={e=>{photo(e.target.files[0]);e.target.value="";}}/></label>{slide.image&&<button type="button" className="wrapped-command" onClick={()=>editSlide({image:""})}><Trash2 size={15}/>Quitar foto</button>}</div>}
        {slide.type==="money"&&<label>Premios del tour · DOP<input type="number" min="0" max="10000000000" step="0.01" value={slide.prizeTotal??wrappedPrizeTotal(slide,project.source)} onChange={e=>{if(e.target.value==="")editSlide({prizeTotal:null});else if(e.target.validity.valid)editSlide({prizeTotal:Number(e.target.value)});}}/><button type="button" className="wrapped-command" onClick={()=>editSlide({prizeTotal:null})}><RefreshCw size={15}/>Usar transferencias realizadas</button></label>}
        {slide.type==="cards"&&<label>Tarjeta en vista previa<select value={previewTeam} onChange={e=>setPreviewTeam(e.target.value)}><option value="">Primer equipo</option>{project.source.teams.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label>}
        </>}
        {published&&<div className="wrapped-publication"><a href={publicUrl} target="_blank" rel="noreferrer">Ver Wrapped publicado <ExternalLink size={14}/></a><button type="button" className="wrapped-command danger" onClick={unpublish}>Retirar publicación</button></div>}
      </fieldset>
      <aside className="wrapped-preview"><div className="wrapped-preview-heading"><span>VISTA PREVIA</span><small>{project.source.weeks.length} semanas · {project.source.teams.length} equipos</small></div><div className="wrapped-preview-frame"><WrappedPlayer project={project} preview selectedId={selected} onVisible={visible} teamId={previewTeam}/></div></aside>
    </div></>}
    {notice&&<div className="wrapped-toast" role="status">{notice}</div>}
  </main>;
}
