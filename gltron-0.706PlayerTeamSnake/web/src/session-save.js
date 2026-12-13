const ACTIVE='gltrof-active-session-v1',CACHE='gltrof-checkpoint-v1:';
const read=key=>{try{return JSON.parse(sessionStorage.getItem(key));}catch{return null;}};
const write=(key,value)=>{try{sessionStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
export function tabId(key='gltrof-browser-id'){let id=read(key);if(typeof id!=='string'){id=crypto.randomUUID();write(key,id);}return id;}
export function rememberSession(room,browserId,uid,players,password){write(ACTIVE,{code:room.meta.code,browserId,uid,ids:players.map(p=>p.id),password,at:Date.now()});}
export function savedSession(){const value=read(ACTIVE);return value&&Date.now()-value.at<86400000?value:null;}
export function forgetSession(){try{sessionStorage.removeItem(ACTIVE);for(const key of Object.keys(sessionStorage))if(key.startsWith(CACHE))sessionStorage.removeItem(key);}catch{}}
const savedAt=new Map();
export function rememberCheckpoint(code,checkpoint,force=false){
  const key=CACHE+code+':'+checkpoint.id,now=Date.now();if(!force&&now-(savedAt.get(key)||0)<1500)return;
  if(!(checkpoint.raw instanceof Uint8Array)||checkpoint.raw.length>160000)return;
  savedAt.set(key,now);
  let text='';for(let i=0;i<checkpoint.raw.length;i+=8192)text+=String.fromCharCode(...checkpoint.raw.subarray(i,i+8192));
  const {id,players,seq,term,build}=checkpoint;write(key,{id,players,seq,term,build,raw:btoa(text),at:now});
}
export function savedCheckpoints(code){
  const result=[];try{for(const key of Object.keys(sessionStorage))if(key.startsWith(CACHE+code+':')){
    const value=read(key);if(!value||Date.now()-value.at>86400000||typeof value.raw!=='string'||value.raw.length>214000)continue;
    value.raw=Uint8Array.from(atob(value.raw),c=>c.charCodeAt(0));if(value.raw.length<=160000)result.push(value);
  }}catch{}return result;
}
