let cached;
export function requirePeerSupport(){if(typeof RTCPeerConnection!=='function')throw Error('This browser cannot join online matches. Open the link in an updated Chrome, Safari, Firefox or Edge browser.');}
export function gameCapabilities(){
  if(cached)return cached;
  if(typeof WebAssembly!=='object')throw Error('This browser cannot run the game. Open the link in an updated browser.');
  const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl',{alpha:false});
  if(!gl)throw Error('This device could not start WebGL graphics. Close other games/tabs and retry in your browser.');
  const limit=Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),gl.getParameter(gl.MAX_TEXTURE_SIZE));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  if(limit<1024)throw Error('This device has insufficient graphics capacity for the game.');
  return cached={tileWidth:Math.min(1024,Math.floor(limit/2)),limit};
}
