import {defineConfig,devices} from "@playwright/test";
export default defineConfig({
 testDir:"./e2e",testMatch:/strategy-bridge\.local\.spec\.mjs/,timeout:30000,workers:2,retries:0,
 use:{baseURL:"http://127.0.0.1:56661/PG-Estrategia/",trace:"retain-on-failure"},
 projects:[
  {name:"chromium",use:{...devices["Pixel 5"],viewport:{width:320,height:844}}},
  {name:"webkit",use:{...devices["iPhone 13"],viewport:{width:390,height:844}}}
 ],
 webServer:{command:"node scripts/serve.mjs",cwd:"C:/Users/Pablo/Projetos/PG-Estrategia-Remote-QA",url:"http://127.0.0.1:56661/PG-Estrategia/",reuseExistingServer:false,timeout:45000,env:{PORT:"56661"}}
});