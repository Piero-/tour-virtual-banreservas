import {useEffect,useRef,useState} from 'react';
import {Copy,Users,X} from 'lucide-react';
import {copySocialReportImage} from './report-clipboard.js';

export default function FinalPairings(){
  const dialog=useRef(null),[data,setData]=useState(null),[available,setAvailable]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const seen=useRef(new Map());
  useEffect(()=>{
    let pending=null,stopped=false;
    const read=()=>{
      const next=window.getFinalPairingsContext?.()||null;setAvailable(next);
      if(!next){pending=null;setData(null);dialog.current?.close();return;}
      let saved=seen.current.get(next.key);try{saved=localStorage.getItem(next.key)||saved;}catch{}
      if(saved!==next.signature)pending=next;
    };
    const show=()=>{
      if(stopped||!pending||document.querySelector('dialog[open]')||document.querySelector('.modal-backdrop:not([hidden])'))return;
      const latest=window.getFinalPairingsContext?.();if(!latest||latest.key!==pending.key){pending=null;return;}
      const next=pending;pending=null;seen.current.set(next.key,next.signature);try{localStorage.setItem(next.key,next.signature);}catch{}
      setData(next);setNotice('');
    };
    read();show();const timer=setInterval(show,250);
    window.addEventListener('tour:final-cut-changed',read);
    return()=>{stopped=true;clearInterval(timer);window.removeEventListener('tour:final-cut-changed',read);};
  },[]);
  useEffect(()=>{if(data&&!dialog.current.open)dialog.current.showModal();},[data]);
  function copy(){
    if(busy)return;setBusy(true);setNotice('');
    try {copySocialReportImage(structuredClone(data),{render:snapshot=>import('./final-pairings-image.js').then(module=>module.createFinalPairingsImage(snapshot))}).then(()=>setNotice('Imagen de duplas copiada')).catch(error=>setNotice(error.message||'No se pudo copiar la imagen.')).finally(()=>setBusy(false));}
    catch(error){setNotice(error.message);setBusy(false);}
  }
  return <><button type="button" className="button secondary final-pairings-open admin-only" hidden={!available} onClick={()=>{setData(available);setNotice('');}}><Users size={15}/>Duplas de la final</button>
    <dialog ref={dialog} className="hole-score-modal final-pairings-modal" aria-labelledby="finalPairingsTitle" onClose={()=>setData(null)}>
      {data&&<><header><div><small>GRAN FINAL · BACK 9</small><h2 id="finalPairingsTitle">Duplas de la final</h2><p>Top {data.qualified.length} · Categoría {data.category}</p></div><button type="button" className="icon-button" aria-label="Cerrar duplas" title="Cerrar" onClick={()=>dialog.current.close()}><X size={18}/></button></header>
      <ol className="final-pairings-list">{data.pairs.map((pair,i)=><li key={i}>{pair.map(team=><div key={team.id}><span>{team.place}º</span><strong>{team.name}</strong><b>{team.score}</b></div>)}{pair.length===1&&<small>Sin pareja</small>}</li>)}</ol>
      {data.rows.length>data.qualified.length&&<p className="final-cut-caption">{data.rows.length-data.qualified.length} equipos fuera del corte</p>}
      {notice&&<p role="status" className="final-cut-caption">{notice}</p>}
      <footer><button type="button" className="button primary" disabled={busy} onClick={copy}><Copy size={16}/>{busy?'Copiando…':'Copiar imagen'}</button></footer></>}
    </dialog>
  </>;
}
