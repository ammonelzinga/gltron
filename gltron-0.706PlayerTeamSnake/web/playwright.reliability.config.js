import{defineConfig}from'@playwright/test';
import base from'./playwright.config.js';
export default defineConfig({...base,testMatch:'reliability.spec.js',projects:[...base.projects,{name:'WebKit',use:{browserName:'webkit'}}]});
