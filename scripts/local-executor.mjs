import {executeLocal as core} from './local-executor-core.mjs';
import {readFile,realpath,access} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
const here=dirname(fileURLToPath(import.meta.url));
const busy='Tarefa ocupada ou interrompida; reconcilie o guardião antes de recuperar.';
async function present(p){try{await access(p);return true}catch(e){if(e.code==='ENOENT')return false;throw e}}
export async function executeLocal(input){
 const command=input.command??'run';
 if(!['run','retry','status','recover','reconcile'].includes(command))throw Error('Comando desconhecido.');
 const previous=await core({...input,command:'status'});
 const root=await realpath(input.stateDirectory),job=join(root,input.request.id),marker=join(job,'recovery.json');
 if(command==='reconcile'){
  if(!await present(marker))return previous;
  const {spawnSync}=await import('node:child_process');
  const checked=spawnSync(join(here,'tree-guard.exe'),['--reconcile',marker],{windowsHide:true,stdio:'ignore',timeout:5000});
  if(checked.status!==0)throw Error(busy+' Evidência de encerramento ausente ou inválida.');
  return core({...input,command:'status'});
 }
 if(command==='recover')return core({...input,command});
 if(command==='status'){
  if(await present(marker))return {...previous,status:'guarded',guardActiveOrUnreconciled:true};
  return previous;
 }
 if(process.platform!=='win32')throw Error('Guardião Windows obrigatório nesta cópia.');
 if(await present(marker))throw Error(busy);
 if(previous.guardAborted)throw Error('Tarefa interrompida pelo guardião; novo identificador exige revisão.');
 if(command==='run'&&previous.status!=='not-started'&&previous.status!=='succeeded')throw Error('Tarefa já registrada; use retry explicitamente após revisar a falha.');
 // Pass the already validated request via a fresh, exclusively created local file.
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises');
 const tmp=await mkdtemp(join(root,'guard-request-'));
 const request=join(tmp,'request.json');
 try{
  await writeFile(request,JSON.stringify(input.request),{flag:'wx'});
  const args=[marker,process.execPath,join(here,'local-executor-core.mjs'),command,'--policy',input.policyFile,'--state',root,'--request',request];
  const result=await new Promise((resolve,reject)=>{
   const c=spawn(join(here,'tree-guard.exe'),args,{windowsHide:true,detached:true,stdio:'ignore'});
   let error='';
   c.on('error',reject);c.on('close',code=>resolve({code,error}));
  });
  if(result.code!==0&&result.code!==1)throw Error(busy+' '+result.error);
  if(await present(marker))throw Error(busy);
  const receipt=await core({...input,command:'status'});
  if(result.code===0&&receipt.status==='succeeded')return receipt;
  if(result.code===1&&['failed','interrupted'].includes(receipt.status)&&receipt.attempt> (previous.attempt??0))return receipt;
  throw Error('Executor não concluiu a solicitação; consulte o estado.');
 }finally{await rm(tmp,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [command,...args]=process.argv.slice(2);const options={};
  if(args.length!==6)throw Error('Uso: run|retry|status|recover|reconcile --policy ... --state ... --request ...');
  for(let i=0;i<args.length;i+=2){if(!['--policy','--state','--request'].includes(args[i])||options[args[i]])throw Error('Argumentos inválidos.');options[args[i]]=args[i+1];}
  const result=await executeLocal({command,policyFile:options['--policy'],stateDirectory:options['--state'],request:JSON.parse(await readFile(options['--request'],'utf8'))});
  console.log(JSON.stringify(result,null,2));if(['failed','interrupted','guarded'].includes(result.status))process.exitCode=1;
 }catch(e){console.error(e.message);process.exitCode=1;}
}