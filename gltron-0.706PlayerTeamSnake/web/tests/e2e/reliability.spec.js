import {test,expect} from '@playwright/test';
import {call,hostRoom,join,loaded} from './reliability-helpers.js';
let supportsPeers=true;
test.beforeAll(async({browser})=>{const page=await browser.newPage();try{await page.goto('/');supportsPeers=await page.evaluate(()=>typeof RTCPeerConnection==='function');}finally{await page.close();}});
test('five peers include Android-style small GPU and missing compression streams',async({browser},info)=>{
  test.skip(!supportsPeers,'This test-browser port has no WebRTC implementation.');
  const contexts=await Promise.all([0,1,2,3,4].map(()=>browser.newContext({viewport:{width:412,height:915},hasTouch:true}))),pages=[];
  try{
    for(const context of contexts)pages.push(await context.newPage());
    await pages[4].addInitScript(()=>{
      window.CompressionStream=undefined;window.DecompressionStream=undefined;
      const get=WebGLRenderingContext.prototype.getParameter;WebGLRenderingContext.prototype.getParameter=function(key){return key===this.MAX_RENDERBUFFER_SIZE||key===this.MAX_TEXTURE_SIZE?2048:get.call(this,key);};
    });
    const code=await hostRoom(pages[0]);for(let i=1;i<5;i++)await join(pages[i],code,'Phone '+i);
    await pages[0].locator('#start-game').click();for(const page of pages)await loaded(page);
    expect(await pages[4].locator('#gltron-canvas').evaluate(canvas=>canvas.width)).toBeLessThanOrEqual(2048);
    const before=await call(pages[0],'web_player_direction',[4]);await pages[4].keyboard.press('ArrowLeft');await expect.poll(()=>call(pages[0],'web_player_direction',[4])).toBe((before+3)%4);
    await pages[4].screenshot({path:`visual-review/android-compatibility-${info.project.name}.png`});
  }finally{await Promise.all(contexts.map(c=>c.close()));}
});

test('one failed phone does not freeze ready peers; retry rejoins the live game',async({browser})=>{
  test.skip(!supportsPeers,'This test-browser port has no WebRTC implementation.');
  const contexts=await Promise.all([0,1,2].map(()=>browser.newContext()));
  try{
    const [host,good,bad]=await Promise.all(contexts.map(c=>c.newPage())),code=await hostRoom(host);await join(good,code,'Healthy phone');await join(bad,code,'Failed phone');
    await bad.route('**/game/gltron.mjs*',route=>route.fulfill({status:503,body:'Temporarily unavailable'}));
    await host.evaluate(()=>window.__gltrof.network.readyTimeoutMs=1500);await host.locator('#start-game').click();await loaded(host);await loaded(good);
    await expect(bad.getByRole('button',{name:'Retry on this device'})).toBeVisible({timeout:15000});
    await expect.poll(()=>host.evaluate(()=>{const m=window.__gltrof.module;m.ccall('web_snapshot_save','number',[],[]);return new DataView(m.webSnapshot.buffer).getInt32(24,true);})).toBe(1);
    expect(await bad.evaluate(()=>window.__gltrof.network.canHost)).toBe(false);
    await bad.unroute('**/game/gltron.mjs*');await Promise.all([bad.waitForEvent('domcontentloaded'),bad.getByRole('button',{name:'Retry on this device'}).click()]);await loaded(bad);
    await expect.poll(()=>bad.evaluate(()=>window.__gltrof?.network?.canHost)).toBe(true);
  }finally{await Promise.all(contexts.map(c=>c.close()));}
});

test('private host and guest refresh recover the same seats, scores and names',async({browser})=>{
  test.skip(!supportsPeers,'This test-browser port has no WebRTC implementation.');
  const a=await browser.newContext(),b=await browser.newContext();
  try{
    const host=await a.newPage(),guest=await b.newPage(),code=await hostRoom(host);await join(guest,code,'Guest Name');await host.locator('#start-game').click();await loaded(host);await loaded(guest);
    const id=await guest.evaluate(()=>window.__gltrof.player.id);await guest.reload();await loaded(guest);expect(await guest.evaluate(()=>window.__gltrof.player.id)).toBe(id);await expect(guest.locator('#player-name')).toHaveValue('Guest Name');
    const hostId=await host.evaluate(()=>window.__gltrof.player.id);await host.reload();await loaded(host);expect(await host.evaluate(()=>window.__gltrof.player.id)).toBe(hostId);await expect(host.locator('#player-name')).toHaveValue('Remember This Rider');
    await expect(host.locator('#scoreboard > span')).toHaveCount(2);await expect.poll(()=>guest.evaluate(()=>window.__gltrof.network.checkpoints.get('single')?.seq||0)).toBeGreaterThan(0);
  }finally{await a.close();await b.close();}
});

test('a lone host restores native match scores after refresh',async({page})=>{
  await hostRoom(page,2);await page.locator('#start-game').click();await loaded(page);
  await page.evaluate(()=>{const m=window.__gltrof.module;m.ccall('web_snapshot_save','number',[],[]);const bytes=m.webSnapshot.slice(),v=new DataView(bytes.buffer);v.setInt32(24,3,true);v.setInt32(60,7,true);m.webSnapshot=bytes;if(!m.ccall('web_snapshot_load','number',[],[]))throw Error('Fixture rejected');});
  await expect.poll(()=>call(page,'web_player_survival',[0])).toBe(7);await page.waitForTimeout(1700);const id=await page.evaluate(()=>window.__gltrof.player.id);
  await page.reload();await loaded(page);expect(await page.evaluate(()=>window.__gltrof.player.id)).toBe(id);expect(await call(page,'web_player_survival',[0])).toBe(7);
  await page.locator('#exit-game').click();await expect(page.locator('#landing')).toBeVisible();await page.reload();await expect(page.locator('#landing')).toBeVisible();await expect(page.locator('#player-name')).toHaveValue('Remember This Rider');
});

test('a host graphics failure hands the game to a healthy peer',async({browser})=>{
  test.skip(!supportsPeers,'This test-browser port has no WebRTC implementation.');
  const contexts=await Promise.all([0,1,2].map(()=>browser.newContext()));
  try{
    const [host,a,b]=await Promise.all(contexts.map(c=>c.newPage())),code=await hostRoom(host);await join(a,code,'Backup One');await join(b,code,'Backup Two');
    await host.locator('#start-game').click();for(const page of [host,a,b])await loaded(page);
    const term=await a.evaluate(()=>window.__gltrof.room.authority.term);
    await host.evaluate(()=>window.__gltrof.module.webClock.onerror({message:'Simulated graphics interruption'}));
    await expect(host.getByRole('button',{name:'Retry on this device'})).toBeVisible();
    await expect.poll(()=>a.evaluate(()=>window.__gltrof.room.authority.term),{timeout:15000}).toBeGreaterThan(term);
    await expect.poll(async()=>(await a.evaluate(()=>window.__gltrof.network.readyAuthority))||(await b.evaluate(()=>window.__gltrof.network.readyAuthority)),{timeout:15000}).toBe(true);
    expect(await host.evaluate(()=>window.__gltrof.network.canHost)).toBe(false);
  }finally{await Promise.all(contexts.map(c=>c.close()));}
});

test('refresh preserves group membership and quoted game names stay literal',async({page})=>{
  await page.goto('/');await page.locator('#local-players').selectOption('4');await page.locator('#party-create').click();await expect(page.locator('#party-active')).toBeVisible();const code=await page.locator('#party-label').textContent();
  await page.reload();await expect(page.locator('#party-active')).toBeVisible();await expect(page.locator('#party-label')).toHaveText(code);await expect(page.locator('#party-size')).toHaveText('4/6 riders');
  await page.locator('#party-leave').click();await expect(page.locator('#party-active')).toBeHidden();
  await hostRoom(page,2,'Rider "Ace"');await page.locator('#start-game').click();await loaded(page);
  await expect(page.locator('#mobile-scoreboard [aria-label="Leading score"]')).toHaveAttribute('title','Rider "Ace"');
});
