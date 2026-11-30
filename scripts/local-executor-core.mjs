import {spawnSync} from 'node:child_process';
import { mkdir, readFile, realpath, open, rename, unlink, link, access } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { gitDiagnostic } from './git-diagnostic.mjs';

const codeRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(value);
const within = (child, parent) => { const r = relative(parent, child); return r === '' || (!isAbsolute(r) && r !== '..' && !r.startsWith('..' + sep)); };
const json = async file => JSON.parse(await readFile(file, 'utf8'));
const maybeJson = async file => { try { return await json(file); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };
const exactKeys = (object, keys) => object && typeof object === 'object' && !Array.isArray(object) && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));

async function prospectiveRealpath(directory) {
  try { return await realpath(directory); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = dirname(directory);
    if (parent === directory) throw error;
    return resolve(await prospectiveRealpath(parent), relative(parent, directory));
  }
}

function validateReceipt(receipt) {
  if (!receipt) return;
  if (receipt.version !== 1 || !exactKeys(receipt.request, ['id','repository','operation','directory']) ||
      !Number.isSafeInteger(receipt.attempt) || receipt.attempt < 0 ||
      !['running','succeeded','failed','interrupted'].includes(receipt.status)) throw Error('Recibo inválido; execução recusada.');
  if (receipt.status === 'succeeded' && (!receipt.result || receipt.result.operation !== receipt.request.operation ||
      receipt.result.directory !== receipt.request.directory || typeof receipt.result.output !== 'string' ||
      !Number.isFinite(Date.parse(receipt.result.observedAt)))) throw Error('Recibo de sucesso sem resultado válido.');
}

async function atomicJson(file, value) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(JSON.stringify(value, null, 2) + '\n'); await handle.sync(); }
  finally { await handle.close(); }
  try { await rename(temporary, file); }
  catch (error) { await unlink(temporary).catch(() => {}); throw error; }
}

// A complete, synced owner record is linked atomically: there is no empty-lock window.
async function claim(file) {
  const temporary = file + '.' + randomUUID() + '.owner';
  await atomicJson(temporary, {pid:process.pid, token:randomUUID(), createdAt:new Date().toISOString()});
  try { await link(temporary, file); }
  catch (error) { if (error.code === 'EEXIST') throw Error('Tarefa ocupada ou interrompida; consulte status/recover antes de tentar novamente.'); throw error; }
  finally { await unlink(temporary); }
}

function processExists(pid) {
  if (!Number.isSafeInteger(pid) || pid < 1) throw Error('Registro de processo inválido; recuperação automática recusada.');
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw error; }
}

async function configuration(policyFile, stateDirectory) {
  if (!isAbsolute(policyFile) || !isAbsolute(stateDirectory)) throw Error('Política e estado precisam de caminhos absolutos.');
  const policy = await json(policyFile);
  if (!exactKeys(policy, ['version', 'repositories']) || policy.version !== 1 || !policy.repositories || Array.isArray(policy.repositories) || typeof policy.repositories !== 'object') throw Error('Política inválida.');
  const repositories = new Map();
  for (const [alias, entry] of Object.entries(policy.repositories)) {
    if (!validId(alias) || !exactKeys(entry, ['directory', 'operations']) || !isAbsolute(entry.directory) || !Array.isArray(entry.operations) || entry.operations.some(operation => operation !== 'git-status')) throw Error('Permissão inválida: ' + alias);
    repositories.set(alias, {directory:await realpath(entry.directory), operations:entry.operations});
  }
  const canonicalCode = await realpath(codeRoot);
  const roots = [canonicalCode, ...[...repositories.values()].map(repo => repo.directory)];
  const proposed = await prospectiveRealpath(stateDirectory);
  if (roots.some(root => within(proposed, root))) throw Error('Estado deve ficar fora dos repositórios e do site publicado.');
  await mkdir(stateDirectory, {recursive:true});
  const state = await realpath(stateDirectory);
  if (roots.some(root => within(state, root))) throw Error('Estado deve ficar fora dos repositórios e do site publicado.');
  return {repositories, state};
}

export async function executeLocal({command = 'run', policyFile, stateDirectory, request}) {
  if (!['run', 'retry', 'status', 'recover'].includes(command)) throw Error('Comando desconhecido.');
  if (!exactKeys(request, ['id', 'repository', 'operation']) || !validId(request.id) || !validId(request.repository) || request.operation !== 'git-status') throw Error('Solicitação inválida.');
  const {repositories, state} = await configuration(policyFile, stateDirectory);
  const permission = repositories.get(request.repository);
  if (!permission || !permission.operations.includes(request.operation)) throw Error('Operação não autorizada pela política local.');
  const job = join(state, request.id);
  await mkdir(job, {recursive:true});
  if (await realpath(job) !== job) throw Error('Diretório de tarefa redirecionado.');
  const lock = join(job, 'owner.json'), receiptFile = join(job, 'receipt.json');
  const identity = {id:request.id, repository:request.repository, operation:request.operation, directory:permission.directory};
  const match = receipt => {
    validateReceipt(receipt);
    return !receipt || Object.keys(identity).every(key => receipt.request[key] === identity[key]);
  };
  const previous = await maybeJson(receiptFile);
  if (!match(previous)) throw Error('Identificador já pertence a outra solicitação.');
  const aborted=await maybeJson(join(job,'guard-aborted.json'));
  if(aborted){
    if(!/^[a-f0-9]{32}$/.test(aborted.jobId)||aborted.activeProcesses!==0||![124,125].includes(aborted.exitCode)||!Number.isSafeInteger(aborted.guardPid))throw Error('Marcador de aborto inválido.');
    if(command==='status'||command==='recover')return {...(previous??{version:1,request:identity,attempt:0}),status:'interrupted',result:undefined,error:'Interrupção da árvore confirmada; use novo identificador após revisão.',guardAborted:true};
    throw Error('Tarefa interrompida pelo guardião; novo identificador exige revisão.');
  }
  if (command === 'status') return previous ?? {status:'not-started', request:identity};
  if (command === 'recover') {
    // Serialize recovery separately; a live/reused PID always blocks recovery.
    const recoveryLock = join(job, 'recovery.json');
    await claim(recoveryLock);
    try {
      const owner = await maybeJson(lock);
      if (!owner) return previous ?? {status:'not-started', request:identity};
      if (processExists(owner.pid)) throw Error('Processo proprietário ainda existe; não é seguro recuperar.');
      const current = await maybeJson(receiptFile);
      if (!match(current)) throw Error('Identidade alterada durante recuperação.');
      const finalized = current?.attempt > 0 ? await maybeJson(join(job, `attempt-${current.attempt}.json`)) : null;
      if (finalized && (!match(finalized) || finalized.attempt !== current.attempt || !['succeeded','failed','interrupted'].includes(finalized.status))) throw Error('Tentativa finalizada inválida; recuperação recusada.');
      // A crash after attempt-N was committed must not repeat completed work.
      const recovered = finalized ?? (current && current.status !== 'running' ? current : {
        ...(current ?? {version:1, request:identity, attempt:0}), status:'interrupted', finishedAt:new Date().toISOString(),
        error:'Processo proprietário ausente. Nenhuma tarefa foi repetida automaticamente.'
      });
      if (!finalized && recovered.attempt > 0) await atomicJson(join(job, `attempt-${recovered.attempt}.json`), recovered);
      await atomicJson(receiptFile, recovered);
      await unlink(lock);
      return recovered;
    } finally { await unlink(recoveryLock); }
  }
  const verification=spawnSync(join(dirname(fileURLToPath(import.meta.url)),'tree-guard.exe'),['--verify',join(job,'recovery.json')],{windowsHide:true,stdio:'ignore',timeout:5000});
  if(verification.status!==0)throw Error('Execução recusada: guardião nativo obrigatório.');
  await claim(lock);
  let release = true;
  try {
    const latest = await maybeJson(receiptFile);
    if (!match(latest)) throw Error('Identificador já pertence a outra solicitação.');
    if (latest?.status === 'succeeded') return latest;
    if (latest && command !== 'retry') throw Error('Tarefa já registrada; use retry explicitamente após revisar a falha.');
    if (command === 'retry' && !['failed', 'interrupted'].includes(latest?.status)) throw Error('Retry exige uma tentativa falha ou interrompida.');
    const receipt = {version:1, request:identity, attempt:(latest?.attempt ?? 0) + 1, status:'running', startedAt:new Date().toISOString()};
    // Keep ownership evidence if persisting a receipt fails. After this process
    // exits, recover can identify the interrupted attempt rather than rerun it.
    release = false;
    await atomicJson(receiptFile, receipt);
    try {
      await access(join(permission.directory, '.git'));
      receipt.result = await gitDiagnostic(permission.directory);
      receipt.status = 'succeeded';
    } catch (error) {
      receipt.status = 'failed'; receipt.error = String(error.message).slice(0,4000);
    }
    receipt.finishedAt = new Date().toISOString();
    await atomicJson(join(job, `attempt-${receipt.attempt}.json`), receipt);
    await atomicJson(receiptFile, receipt);
    release = true;
    return receipt;
  } finally { if (release) await unlink(lock); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2);
  const options = {};
  try {
    if (args.length !== 6) throw Error('Uso: local-executor.mjs run|retry|status|recover --policy <absoluto> --state <absoluto> --request <arquivo>');
    for (let i = 0; i < args.length; i += 2) {
      if (!['--policy', '--state', '--request'].includes(args[i]) || options[args[i]]) throw Error('Argumentos inválidos.');
      options[args[i]] = args[i+1];
    }
    const result = await executeLocal({command, policyFile:options['--policy'], stateDirectory:options['--state'], request:await json(options['--request'])});
    console.log(JSON.stringify(result, null, 2));
    if (['failed', 'interrupted'].includes(result.status)) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
