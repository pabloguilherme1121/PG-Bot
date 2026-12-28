import assert from 'node:assert/strict';
import test from 'node:test';

let run=0;
async function mountApp(search) {
  const nodes=new Map();
  const modeButtons=[];
  const historyCalls=[];
  const makeNode=(dataset={})=>{
    const attrs=new Map();
    const listeners=new Map();
    return {
      value:'',
      textContent:'',
      href:'',
      dataset,
      firstChild:{textContent:''},
      append(){},
      replaceChildren(){},
      focus(){},
      setAttribute(k,v){attrs.set(k,String(v));},
      getAttribute(k){return attrs.get(k);},
      addEventListener(type,fn){
        if(!listeners.has(type))listeners.set(type,[]);
        listeners.get(type).push(fn);
      },
      click(){for(const fn of listeners.get('click')||[])fn({preventDefault(){}});},
    };
  };
  for(const mode of ['arcade','estrategia'])modeButtons.push(makeNode({mode}));
  const values={
    document:{
      getElementById(id){if(!nodes.has(id))nodes.set(id,makeNode());return nodes.get(id);},
      querySelectorAll(sel){return sel==='[data-mode]'?modeButtons:[];},
      createElement:()=>makeNode(),
    },
    location:new URL(search,'http://127.0.0.1/'),
    history:{replaceState(_s,_t,url){historyCalls.push(url);}},
    navigator:{}
  };
  const before=Object.fromEntries(Object.keys(values).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  try {
    for(const [key,value] of Object.entries(values))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
    await import('../app.mjs?scenario='+ ++run);
    return {
      nodes,
      modeButtons,
      historyCalls,
      cleanup(){
        for(const [key,descriptor] of Object.entries(before)) {
          if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
        }
      }
    };
  } catch (err) {
    for(const [key,descriptor] of Object.entries(before)) {
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
    }
    throw err;
  }
}

async function link(search) {
  const app=await mountApp(search);
  try { return app.nodes.get('context-link').href; }
  finally { app.cleanup(); }
}

test('link de Estratégia volta à missão do contexto',async()=>{
  assert.equal(await link('?product=estrategia&mission=est-001'),'https://pabloguilherme1121.github.io/PG-Estrategia/#est-001');
});
test('missão inexistente cai na página de Estratégia',async()=>{
  assert.equal(await link('?product=estrategia&mission=est-999'),'https://pabloguilherme1121.github.io/PG-Estrategia/');
});
test('link do Arcade mantém o jogo do contexto',async()=>{
  assert.equal(await link('?product=arcade&game=snake'),'https://pabloguilherme1121.github.io/PG-Arcade/#/jogar/snake');
});
test('missão com família e ID gera deep-link sem perder contexto',async()=>{
  assert.equal(
    await link('?product=estrategia&mission=Conquista%20territorial%3A%20Aurora%20(est-001)'),
    'https://pabloguilherme1121.github.io/PG-Estrategia/#est-001'
  );
  assert.equal(
    await link('?product=estrategia&missionId=est-042&mission=Rota%20cr%C3%ADtica%3A%20Vale'),
    'https://pabloguilherme1121.github.io/PG-Estrategia/#est-042'
  );
});
test('jogo inválido no Arcade cai na página base do Arcade',async()=>{
  assert.equal(await link('?product=arcade&game=toString'),'https://pabloguilherme1121.github.io/PG-Arcade/');
});
test('trocar de produto limpa contexto anterior, atualiza aria-pressed e limpa URL',async()=>{
  const app=await mountApp('?product=estrategia&mission=est-001&missionId=est-001&turn=2/5&progress=1/3');
  try {
    const [arcadeBtn, stratBtn]=app.modeButtons;
    assert.equal(arcadeBtn.getAttribute('aria-pressed'),'false');
    assert.equal(stratBtn.getAttribute('aria-pressed'),'true');
    assert.match(app.nodes.get('context-banner').textContent,/missão informada: est-001/);

    arcadeBtn.click();

    assert.equal(arcadeBtn.getAttribute('aria-pressed'),'true');
    assert.equal(stratBtn.getAttribute('aria-pressed'),'false');
    assert.equal(app.nodes.get('context-link').href,'https://pabloguilherme1121.github.io/PG-Arcade/');
    assert.equal(app.nodes.get('context-banner').textContent,'Modo: PG Arcade');
    const lastUrl=app.historyCalls.at(-1);
    assert.equal(lastUrl,'/?product=arcade');
  } finally {
    app.cleanup();
  }
});
