const pending=new Map();
let seq=0;
function request(op, params={}) {
  return new Promise((resolve,reject)=>{
    const id=++seq;
    if (!window.webkit?.messageHandlers?.station) {
      reject(new Error('The desktop bridge is unavailable. Open HostScope from your applications menu.'));
      return;
    }
    pending.set(id,{resolve,reject});
    window.webkit.messageHandlers.station.postMessage(JSON.stringify({id,op,...params}));
  });
}
window.stationReceive = (msg,id) => {
  if (!id && msg.kind==='page') { navigate(msg.name);return }
  if (!id && msg.kind==='snapshot') { onSample(msg); return; }
  const call=pending.get(id);
  if (!call) return;
  pending.delete(id);
  if (msg.kind==='error') call.reject(new Error(msg.notice || 'This action failed.'));
  else call.resolve(msg);
};
