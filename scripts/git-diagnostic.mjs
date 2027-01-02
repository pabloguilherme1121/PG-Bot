import { spawn } from 'node:child_process';
import { realpath, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// One explicit status operation, with no shell, queue or arbitrary arguments.
export async function gitDiagnostic(directory) {
  if (typeof directory !== 'string' || !directory.trim()) throw Error('Informe o diretório do repositório.');
  const cwd = await realpath(directory);
  if (!(await stat(cwd)).isDirectory()) throw Error('O caminho não é um diretório.');
  return new Promise((resolve, reject) => {
    // Inherited Git variables can redirect the operation to a different repository or
    // inject configuration. Disable them and repository-configured fsmonitor hooks.
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_')));
    Object.assign(env, {GIT_TERMINAL_PROMPT:'0', GIT_OPTIONAL_LOCKS:'0', GIT_CONFIG_NOSYSTEM:'1'});
    const child = spawn('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', 'status', '--short', '--branch', '--ignore-submodules=all'], {
      cwd, shell: false, windowsHide: true, env
    });
    let stdout = '', stderr = '', exceeded = false;
    const append = (target, data) => {
      if (stdout.length + stderr.length + data.length > 1024 * 1024) { exceeded = true; child.kill(); return; }
      if (target === 'out') stdout += data; else stderr += data;
    };
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', data => append('out', data));
    child.stderr.on('data', data => append('err', data));
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, 10000);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      if (timedOut || exceeded || code !== 0) return reject(Error(timedOut ? 'Diagnóstico excedeu 10 segundos.' : exceeded ? 'Saída excedeu o limite.' : `Git falhou (${code}): ${stderr.trim()}`));
      resolve({operation:'git-status', directory:cwd, observedAt:new Date().toISOString(), output:stdout});
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3) { console.error('Uso: node scripts/git-diagnostic.mjs <diretório>'); process.exitCode = 1; }
  else gitDiagnostic(process.argv[2]).then(result => console.log(JSON.stringify(result, null, 2)), error => { console.error(error.message); process.exitCode = 1; });
}
