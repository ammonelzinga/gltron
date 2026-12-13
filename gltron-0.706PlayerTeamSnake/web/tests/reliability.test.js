import test from 'node:test';
import assert from 'node:assert/strict';
import {pack,unpack,PeerMesh} from '../src/peer-mesh.js';
import {PeerSession} from '../src/peer-session.js';
import {tabId,rememberSession,savedSession,rememberCheckpoint,savedCheckpoints,forgetSession} from '../src/session-save.js';
import {gzipSync} from 'fflate';
import {seal,open,randomSalt} from '../src/crypto.js';

test('gzip fallback interoperates with native streams and rejects oversized state',async()=>{
  const compress=globalThis.CompressionStream,decompress=globalThis.DecompressionStream,input=new Uint8Array(8192).map((_,i)=>i%251);
  try{
    const native=await pack(input);globalThis.DecompressionStream=undefined;assert.deepEqual(await unpack(native),input);
    globalThis.CompressionStream=undefined;const fallback=await pack(input);globalThis.DecompressionStream=decompress;assert.deepEqual(await unpack(fallback),input);
    globalThis.DecompressionStream=undefined;await assert.rejects(()=>pack(new Uint8Array(160001)),/too large/);
    await assert.rejects(()=>unpack(gzipSync(new Uint8Array(200000))),/too large/);
  }finally{globalThis.CompressionStream=compress;globalThis.DecompressionStream=decompress;}
});
test('private peer introductions derive their session key once',async()=>{
  const original=crypto.subtle.deriveKey;let count=0;crypto.subtle.deriveKey=function(...args){count++;return original.apply(this,args);};
  try{const salt=randomSalt(),envelopes=await Promise.all([1,2,3].map(value=>seal({value},'private',salt)));assert.equal((await open(envelopes[1],'private',salt)).value,2);assert.equal(count,1);}
  finally{crypto.subtle.deriveKey=original;}
});
test('one throwing data channel cannot prevent other peers receiving the frame',()=>{
  const delivered=[],mesh=Object.create(PeerMesh.prototype);mesh.packet=0;mesh.peers=new Map([
    ['broken',{id:'broken',world:{readyState:'open',bufferedAmount:0,send(){throw Error('closed');}}}],
    ['healthy',{id:'healthy',world:{readyState:'open',bufferedAmount:0,send:message=>delivered.push(message)}}]
  ]);mesh.world({type:'world'},new Uint8Array(64));assert.equal(delivered.length,1);
});
test('relay credentials use only a same-origin endpoint and are cached briefly',async()=>{
  const originalFetch=globalThis.fetch,originalLocation=globalThis.location;let requests=0;
  globalThis.location={origin:'https://game.example',href:'https://game.example/digitalhive/gltrof/'};
  const create=()=>Object.assign(Object.create(PeerMesh.prototype),{store:{auth:{currentUser:{getIdToken:async()=>'test-token'}}}});
  globalThis.fetch=async(url,options)=>{requests++;assert.equal(url.origin,globalThis.location.origin);assert.equal(options.headers.Authorization,'Bearer test-token');return {ok:true,json:async()=>({iceServers:[{urls:'turns:relay.example:443',username:'temporary',credential:'temporary'}],expiresAt:Date.now()+60000})};};
  try{
    const mesh=create();assert.equal((await mesh.iceConfiguration('/relay')).iceServers.length,2);await mesh.iceConfiguration('/relay');assert.equal(requests,1);
    assert.equal((await create().iceConfiguration('https://other.example/relay')).iceServers.length,1);assert.equal(requests,1);
  }finally{globalThis.fetch=originalFetch;globalThis.location=originalLocation;}
});
test('unavailable player reaches a bounded startup timeout without cancelling healthy players',async()=>{
  const session=Object.create(PeerSession.prototype);session.browserId='host';session.readyTimeoutMs=10;session.readies=new Map([['single',new Set(['ready'])]]);session.loadFailures=new Map();session.blocked=new Set();session.room={players:{a:{browserId:'host'},b:{browserId:'ready'},c:{browserId:'stalled'}}};
  assert.deepEqual(await session.waitReady('single',Object.values(session.room.players)),['stalled']);assert.ok(session.blocked.has('single:stalled'));assert.ok(!session.blocked.has('single:ready'));
});
test('abandoned lobby seats expire after reconnect grace without deleting live seats',async()=>{
  const session=Object.create(PeerSession.prototype),writes=[];session.code='ABCDEF';session.browserId='host';session.isLeader=true;session.now=()=>100000;session.seen=new Map([['gone',1000],['live',99000]]);session.firstSeen=new Map();
  session.room={meta:{started:false},authority:{browserId:'host',term:1},players:{h:{id:'h',browserId:'host'},g:{id:'g',browserId:'gone'},l:{id:'l',browserId:'live'}}};
  session.store={uid:'account',set:async(path,value)=>writes.push([path,value]),transact:async(_,change)=>change(session.room.authority)};
  await session.beat();assert.ok(writes.some(([path,value])=>path==='rooms/ABCDEF/players/g'&&value===null));assert.ok(!writes.some(([path,value])=>path==='rooms/ABCDEF/players/l'&&value===null));
});
test('refresh preserves private seat identity and bounded native checkpoints; Leave clears them',()=>{
  const original=globalThis.sessionStorage,map=new Map();globalThis.sessionStorage={getItem:key=>map.get(key)||null,setItem:(key,value)=>{map.set(key,value);Object.defineProperty(globalThis.sessionStorage,key,{value,writable:true,enumerable:true,configurable:true});},removeItem:key=>{map.delete(key);delete globalThis.sessionStorage[key];}};
  try{
    const id=tabId();assert.equal(tabId(),id);rememberSession({meta:{code:'ABCDEF'}},id,'account',[{id:'rider'}],'private-password');
    assert.equal(savedSession().password,'private-password');const checkpoint={id:'single',raw:new Uint8Array([1,2,3]),players:[],seq:5,term:1,build:'engine'};rememberCheckpoint('ABCDEF',checkpoint,true);
    assert.deepEqual(savedCheckpoints('ABCDEF')[0].raw,checkpoint.raw);forgetSession();assert.equal(savedSession(),null);assert.deepEqual(savedCheckpoints('ABCDEF'),[]);
  }finally{globalThis.sessionStorage=original;}
});
