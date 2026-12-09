import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import WrappedPlayer from "./WrappedPlayer";
import { consolidateWrappedHoleSlides } from "./wrapped-model.js";
import "./wrapped.css";

export default function WrappedPage({ apiBase="" }) {
  const category=location.pathname.startsWith("/tour-c")?"C":"A",base=`/tour-${category.toLowerCase()}`;
  const id=location.pathname.split("/")[3]||"";
  const [data,setData]=useState(null),[error,setError]=useState("");
  useEffect(()=>{if(data)document.title=`${data.project.title} | Hoyo 20`;},[data]);
  useEffect(()=>{
    const controller=new AbortController();
    fetch(`${apiBase}/api/wrapped/${category}/view/${id}`,{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw new Error(response.status===404?"Este Wrapped todavía no está publicado.":"No se pudo cargar el Wrapped.");
      const document=await response.json();setData({...document,project:consolidateWrappedHoleSlides(document.project)});
    }).catch(e=>{if(e.name!=="AbortError")setError(e.message);});
    return()=>controller.abort();
  },[apiBase,category,id]);
  if(!data)return <main className="wrapped-unavailable"><img src="/assets/pnglogo.png" alt="Hoyo 20"/><h1>{error||"Preparando tu Wrapped..."}</h1><a href={base}>Volver al tour</a></main>;
  const shareUrl=`${location.origin}${base}/wrapped/${data.id}`;
  return <main className="wrapped-public"><a className="wrapped-back wrapped-icon" href={base} title="Volver al tour" aria-label="Volver al tour"><ArrowLeft size={20}/></a><WrappedPlayer project={data.project} publicationId={data.id} shareUrl={shareUrl} selectedId={location.hash.slice(1)} teamId={new URLSearchParams(location.search).get("equipo")||""}/></main>;
}
