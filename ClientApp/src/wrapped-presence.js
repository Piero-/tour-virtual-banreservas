export function trackWrappedPresence(endpoint, {interval=15000}={}) {
  const sessionId=crypto.randomUUID();let viewerId=sessionId;
  try { viewerId=localStorage.getItem('wrapped-viewer-id')||sessionId;localStorage.setItem('wrapped-viewer-id',viewerId); } catch { /* Presence also works without storage. */ }
  const send=active=>fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId,viewerId,active}),keepalive:true}).catch(()=>{});
  const heartbeat=()=>send(document.visibilityState==='visible');
  heartbeat();const timer=setInterval(heartbeat,interval);
  document.addEventListener('visibilitychange',heartbeat);
  const leave=()=>send(false);window.addEventListener('pagehide',leave);
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',heartbeat);window.removeEventListener('pagehide',leave);leave();};
}
