import { useEffect, useRef, useState } from "react";
import { Check, X, Save } from "lucide-react";

const fields=[['par','Par',3,6],['strokes','Golpes',1,12],['delta','± Par',-5,9]];
const numeric=value=>value===''?null:Number(value);

export default function HoleRegister(){
  const dialog=useRef(null),[context,setContext]=useState(null),[rows,setRows]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const open=event=>{
      const next=window.getHoleRegisterContext?.(event.detail);if(!next)return;
      setContext(next);setRows(next.rows.map(row=>({...row,par:row.par??'',strokes:row.strokes??'',delta:row.delta??''})));setError('');
    };
    window.addEventListener('tour:hole-register',open);return()=>window.removeEventListener('tour:hole-register',open);
  },[]);
  useEffect(()=>{if(context&&!dialog.current.open)dialog.current.showModal();},[context]);
  function change(index,field,value){
    setRows(previous=>previous.map((old,i)=>{
      if(i!==index)return old;
      const row={...old,[field]:value,source:'manual',verified:true,updatedAt:new Date().toISOString()};
      const valid=v=>v!==''&&Number.isInteger(Number(v));
      if(value!==''&&valid(value)){
        if(field==='delta'&&valid(row.par))row.strokes=Number(row.par)+Number(value);
        else if(field==='delta'&&valid(row.strokes))row.par=Number(row.strokes)-Number(value);
        else if(valid(row.par)&&valid(row.strokes))row.delta=Number(row.strokes)-Number(row.par);
        else if(field==='par'&&valid(row.delta))row.strokes=Number(value)+Number(row.delta);
        else if(field==='strokes'&&valid(row.delta))row.par=Number(value)-Number(row.delta);
      }
      row.played=row.strokes!==''||row.delta!==''?true:null;
      return row;
    }));
  }
  async function save(event){
    event.preventDefault();setBusy(true);setError('');
    try{await window.saveHoleRegister(context,rows.map(row=>({...row,par:numeric(row.par),strokes:numeric(row.strokes),delta:numeric(row.delta)})));dialog.current.close();}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const known=rows.filter(row=>row.strokes!==''||row.delta!==''),confirmed=known.filter(row=>row.verified).length;
  const total=known.reduce((sum,row)=>sum+(row.delta===''?0:Number(row.delta)),0);
  return <dialog ref={dialog} className="hole-score-modal hole-register-modal" aria-labelledby="holeRegisterTitle" onCancel={event=>{if(busy)event.preventDefault();}} onClose={()=>setContext(null)}>
    {context&&<form onSubmit={save}><header className="hole-register-header"><div><span>SEMANA {context.week}</span><h2 id="holeRegisterTitle">{context.teamName}</h2></div><button type="button" className="hole-register-icon" title="Cerrar" aria-label="Cerrar registro de hoyos" disabled={busy} onClick={()=>dialog.current.close()}><X size={20}/></button></header>
      <div className="hole-register-summary"><span>{known.length} hoyos con resultado · {confirmed} confirmados</span><span>Parcial: <b>{known.some(row=>row.delta!=='')?(total===0?'E':total>0?`+${total}`:total):'—'}</b> · General: <b>{context.score||'—'}</b></span>{confirmed<known.length&&<button type="button" className="button secondary hole-register-confirm" disabled={busy} onClick={()=>setRows(previous=>previous.map(row=>row.strokes!==''||row.delta!==''?{...row,verified:true,updatedAt:new Date().toISOString()}:row))}><Check size={14}/>Confirmar lectura</button>}</div>
      <fieldset disabled={busy} className="hole-register-fields"><div className="hole-register-columns" aria-hidden="true"><span>Hoyo</span><span>Par</span><span>Golpes</span><span>± Par</span><Check size={14}/></div>
      {rows.map((row,index)=><div key={row.hole} className={`hole-register-row${!row.verified&&(row.strokes!==''||row.delta!=='')?' is-pending':''}`}><div><b>{row.hole}</b><small>{row.source==='ocr'?'OCR':row.strokes!==''||row.delta!==''?'Manual':''}</small></div>
        {fields.map(([field,label,min,max])=><input key={field} type="number" step="1" min={min} max={max} inputMode={min<0?'text':'numeric'} placeholder="—" aria-label={`${label}, hoyo ${row.hole}`} value={row[field]} onChange={e=>change(index,field,e.target.value)}/>)}
        <input type="checkbox" aria-label={`Confirmar hoyo ${row.hole}`} title="Dato confirmado" checked={row.verified&&known.includes(row)} disabled={row.strokes===''&&row.delta===''} onChange={e=>setRows(previous=>previous.map((old,i)=>i===index?{...old,verified:e.target.checked,updatedAt:new Date().toISOString()}:old))}/>
      </div>)}</fieldset>
      {error&&<p className="hole-register-error" role="alert">{error}</p>}
      <footer className="hole-register-actions"><button className="button secondary" type="button" disabled={busy} onClick={()=>dialog.current.close()}>Cancelar</button><button className="button primary" type="submit" disabled={busy}><Save size={16}/>{busy?'Guardando...':'Guardar hoyos'}</button></footer>
    </form>}
  </dialog>;
}
