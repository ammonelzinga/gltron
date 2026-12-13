import{defineConfig}from'@playwright/test';
import base from'./playwright.ranked.config.js';
export default defineConfig({...base,testMatch:'reliability.spec.js',projects:[base.projects[0]]});
