// Corre antes de `wrangler deploy` (ver "deploy" no package.json). Recusa publicar se
// faltar um segredo ou a ligação de email de que o Worker precisa: sem eles, os dois
// formulários davam 502.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/** JSON com comentários, sem estragar os "//" que vivem dentro das strings (URLs). */
function lerJsonc(texto) {
    let saida = '', dentro = false, escape = false;
    for (let i = 0; i < texto.length; i++) {
        const c = texto[i], n = texto[i + 1];
        if (dentro) {
            saida += c;
            if (escape) escape = false;
            else if (c === '\\') escape = true;
            else if (c === '"') dentro = false;
        } else if (c === '"') { dentro = true; saida += c; }
        else if (c === '/' && n === '/') { while (i < texto.length && texto[i] !== '\n') i++; saida += '\n'; }
        else if (c === '/' && n === '*') { i += 2; while (i < texto.length && !(texto[i] === '*' && texto[i + 1] === '/')) i++; i++; }
        else saida += c;
    }
    return JSON.parse(saida.replace(/,(\s*[}\]])/g, '$1'));
}

const config = lerJsonc(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
const PRECISA = ['TURNSTILE_SECRET'];
for (const nome of ['EMAIL_SENDER', 'EMAIL_RECIPIENT']) {
    if (config.vars?.[nome]) continue;
    console.error(`✗ Falta ${nome} nas vars do wrangler.jsonc.`);
    process.exit(1);
}
const ligacao = (config.send_email ?? []).find((l) => l.name === 'EMAIL');
if (!ligacao?.allowed_destination_addresses?.includes(config.vars.EMAIL_RECIPIENT)) {
    console.error('✗ A ligação EMAIL (send_email) do wrangler.jsonc tem de existir e de deixar escrever para EMAIL_RECIPIENT.');
    process.exit(1);
}

let nomes;
try {
    const bruto = execFileSync('npx', ['--no-install', 'wrangler', 'secret', 'list', '--format', 'json'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    nomes = JSON.parse(bruto.slice(bruto.indexOf('['))).map((s) => s.name);
} catch (erro) {
    console.error('✗ Não consegui ler os segredos do Worker (wrangler secret list). Publicar às cegas não.');
    console.error(String(erro.stderr || erro.message).split('\n').slice(-5).join('\n'));
    process.exit(1);
}

const faltam = PRECISA.filter((n) => !nomes.includes(n));
if (faltam.length) {
    console.error(`✗ Faltam segredos no Worker: ${faltam.join(', ')}`);
    console.error(`  Pôr primeiro, por exemplo: pbpaste | npx wrangler secret put ${faltam[0]}`);
    process.exit(1);
}
// O Resend saiu em 30 set 2026 e a API do Hostinger em 24 dez 2026, dia em que o destino passou
// para o wrangler.jsonc. Estes segredos já não fazem nada aqui, e o do Hostinger lê e apaga tudo
// nas caixas que abrange.
const antigos = ['RESEND_API_KEY', 'CONTACT_FROM_EMAIL', 'CONTACT_TO_EMAIL', 'HOSTINGER_API_TOKEN', 'HOSTINGER_API_BASE'].filter((n) => nomes.includes(n));
if (antigos.length) console.warn(`⚠ ${antigos.join(', ')} ainda existe(m) no Worker e já não é usado(s): apagar com npx wrangler secret delete.`);

console.log(`✓ Email da Cloudflare (${config.vars.EMAIL_SENDER} → ${config.vars.EMAIL_RECIPIENT}); segredos presentes: ${PRECISA.join(', ')}`);
