import {useEffect,useState} from 'react';
import {Eye} from 'lucide-react';

export default function WrappedAudience({endpoint,published}) {
  const [count,setCount]=useState(null);
  useEffect(()=>{
    let stopped=false;const controller=new AbortController();
    const refresh=async()=>{
      if(document.visibilityState!=='visible')return;
      try {
        const response=await fetch(endpoint,{headers:{Authorization:`Bearer ${localStorage.getItem('tour-admin-token')||''}`},signal:controller.signal,cache:'no-store'});
        if(!response.ok)throw new Error();const data=await response.json();
        if(!stopped)setCount(Number.isInteger(data.count)&&data.count>=0?data.count:null);
      }catch { if(!stopped)setCount(null); }
    };
    refresh();const timer=setInterval(refresh,10000);document.addEventListener('visibilitychange',refresh);
    return()=>{stopped=true;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[endpoint,published]);
  return <div className="wrapped-audience" title="Personas viendo la publicación ahora" aria-label={count===null?'Espectadores en vivo no disponibles':`${count} personas viendo el Wrapped ahora`}><Eye size={16}/><b>{count??'—'}</b><span>en vivo</span></div>;
}
