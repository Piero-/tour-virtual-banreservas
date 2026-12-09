import "./wrapped-loading.css";

export default function WrappedLoading({label="Preparando tu Wrapped"}) {
  return <main className="wrapped-loading" role="status" aria-busy="true" aria-label="Cargando Tour Hoyo 20 Wrapped">
    <div className="wrapped-loading-grain" aria-hidden="true"/>
    <div className="wrapped-loading-stage">
      <div className="wrapped-loading-brand"><img src="/assets/pnglogo.png" alt="Hoyo 20"/><div><span>TOUR VIRTUAL</span><strong>HOYO 20</strong></div></div>
      <h1 className="wrapped-loading-title" aria-label="Tour Hoyo 20 WRAPPED"><span>WRAP</span><span>PED<b aria-hidden="true">20</b></span></h1>
      <div className="wrapped-loading-status"><span>{label}</span><span aria-hidden="true">HOYO 20 / WRAPPED</span></div>
      <div className="wrapped-loading-progress" aria-hidden="true"><span/></div>
    </div>
    <div className="wrapped-loading-footer" aria-hidden="true"><span>TOUR HOYO 20</span><span>WRAPPED</span></div>
  </main>;
}
