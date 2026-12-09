import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import WrappedPlayer from "./WrappedPlayer";
import WrappedLoading from "./WrappedLoading";
import {trackWrappedPresence} from "./wrapped-presence.js";
import { consolidateWrappedHoleSlides } from "./wrapped-model.js";
import "./wrapped.css";

export default function WrappedPage({ apiBase="" }) {
  const category=location.pathname.startsWith("/tour-c")?"C":"A",base=`/tour-${category.toLowerCase()}`;
  const id=location.pathname.split("/")[3]||"";
  const [data,setData]=useState(null),[error,setError]=useState("");
  useEffect(()=>{if(data)document.title=`Tour Hoyo 20 WRAPPED · ${data.project.source.name}`;},[data]);
  useEffect(()=>{if(data?.id)return trackWrappedPresence(`${apiBase}/api/wrapped/${category}/view/${data.id}/presence`);},[apiBase,category,data?.id]);
  useEffect(()=>{
    const controller=new AbortController();
    fetch(`${apiBase}/api/wrapped/${category}/view/${id}`,{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw new Error(response.status===404?"Este Wrapped todavía no está publicado.":"No se pudo cargar el Wrapped.");
      const document=await response.json();setData({...document,project:consolidateWrappedHoleSlides(document.project)});
    }).catch(e=>{if(e.name!=="AbortError")setError(e.message);});
    return()=>controller.abort();
  },[apiBase,category,id]);
  if(!data&&!error)return <WrappedLoading/>;
  if(!data)return <main className="wrapped-unavailable"><img src="/assets/pnglogo.png" alt="Hoyo 20"/><h1>{error}</h1><a href={base}>Volver al tour</a></main>;
  const shareUrl=`${location.origin}${base}/wrapped/${data.id}?v=wrapped-20261209`;
  return <main className="wrapped-public"><a className="wrapped-back wrapped-icon" href={base} title="Volver al tour" aria-label="Volver al tour"><ArrowLeft size={20}/></a><WrappedPlayer project={data.project} publicationId={data.id} shareUrl={shareUrl} selectedId={location.hash.slice(1)} teamId={new URLSearchParams(location.search).get("equipo")||""}/></main>;
}
