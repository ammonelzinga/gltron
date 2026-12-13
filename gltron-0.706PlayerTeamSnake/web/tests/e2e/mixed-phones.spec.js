import {test,expect,firefox} from '@playwright/test';
import {call,hostRoom,join,loaded} from './reliability-helpers.js';

test('five private-match peers interoperate across browser engines and Android-style constraints',async({browser,baseURL})=>{
  test.setTimeout(150000);const other=await firefox.launch({channel:undefined}),contexts=[];
  try{
    for(const engine of [other,browser,other,browser,browser])contexts.push(await engine.newContext({baseURL,viewport:{width:412,height:915},hasTouch:true}));
    const pages=await Promise.all(contexts.map(context=>context.newPage()));
    await pages[4].addInitScript(()=>{
      window.CompressionStream=undefined;window.DecompressionStream=undefined;
      const get=WebGLRenderingContext.prototype.getParameter;WebGLRenderingContext.prototype.getParameter=function(key){return key===this.MAX_RENDERBUFFER_SIZE||key===this.MAX_TEXTURE_SIZE?2048:get.call(this,key);};
    });
    const code=await hostRoom(pages[0]);for(let i=1;i<5;i++)await join(pages[i],code,'Mixed Phone '+i);
    await pages[0].locator('#start-game').click();for(const page of pages)await loaded(page);
    const before=await call(pages[0],'web_player_direction',[4]);await pages[4].keyboard.press('ArrowRight');await expect.poll(()=>call(pages[0],'web_player_direction',[4])).toBe((before+1)%4);
    await pages[4].reload();await loaded(pages[4]);expect(await pages[4].evaluate(()=>window.__gltrof.localPlayers[0].name)).toBe('Mixed Phone 4');
  }finally{await Promise.all(contexts.map(context=>context.close()));await other.close();}
});

test('1024-pixel graphics limits still render a local game',async({page})=>{
  await page.addInitScript(()=>{const get=WebGLRenderingContext.prototype.getParameter;WebGLRenderingContext.prototype.getParameter=function(key){return key===this.MAX_RENDERBUFFER_SIZE||key===this.MAX_TEXTURE_SIZE?1024:get.call(this,key);};});
  await hostRoom(page,2);await page.locator('#start-game').click();await loaded(page);
  expect(await page.locator('#gltron-canvas').evaluate(canvas=>Math.max(canvas.width,canvas.height))).toBeLessThanOrEqual(1024);
  expect(await page.locator('#player-view').evaluate(canvas=>{const c=document.createElement('canvas');c.width=64;c.height=64;const ctx=c.getContext('2d');ctx.drawImage(canvas,0,0,64,64);const data=ctx.getImageData(0,0,64,64).data;let lit=0;for(let i=0;i<data.length;i+=4)if(data[i]+data[i+1]+data[i+2]>80)lit++;return lit;})).toBeGreaterThan(100);
});
