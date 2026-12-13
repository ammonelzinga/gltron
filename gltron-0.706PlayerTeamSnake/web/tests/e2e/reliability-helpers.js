import {expect} from '@playwright/test';
import {openHost,openAdvanced} from './landing-helpers.js';
export const call=(page,name,args=[])=>page.evaluate(({name,args})=>window.__gltrof.module.ccall(name,'number',args.map(()=> 'number'),args),{name,args});
export async function hostRoom(page,locals=1,name='Remember This Rider'){
  await page.goto('/');await page.locator('#player-name').fill(name);await page.locator('#local-players').selectOption(String(locals));await openHost(page);await page.locator('#create-form [name=visibility]').selectOption('private');await page.locator('#create-form [name=gridSize]').selectOption('960');await page.locator('#create-form [name=speed]').selectOption('6');await page.locator('#create-form [name=matchPoints]').fill('99');await openAdvanced(page);await page.locator('#create-form [name=password]').fill('private-grid');await page.getByRole('button',{name:'Create lobby',exact:true}).click();await expect(page.locator('#lobby')).toBeVisible();return page.locator('#room-code').textContent();
}
export async function join(page,code,name){await page.goto('/?room='+code);await page.locator('#player-name').fill(name);await page.locator('#join-password summary').click();await page.locator('#join-form [name=password]').fill('private-grid');await page.getByRole('button',{name:'Join lobby',exact:true}).click();await expect(page.locator('#lobby')).toBeVisible();}
export async function loaded(page){await expect(page.locator('#game')).toBeVisible({timeout:45000});await expect(page.locator('#game-loading')).toBeHidden({timeout:45000});}
