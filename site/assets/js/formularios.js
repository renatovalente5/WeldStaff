// Os dois formulários do site, ligados ao Worker que já existe (weld-staff-api): «Pedir equipa» → POST /contact (JSON)
// e «Candidatura» → POST /apply (multipart, até 3 ficheiros de 5 MB). O Turnstile só carrega quando a pessoa começa a
// preencher, fica invisível e só aparece se a Cloudflare pedir um clique (o mesmo modo do site antigo).
const raiz = document.documentElement;
const API = raiz.dataset.api;
const CHAVE = raiz.dataset.turnstile;
const T = JSON.parse(document.getElementById('textos-form')?.textContent || '{}');
const MAX_FICHEIROS = 3;
const MAX_BYTES = 5 * 1024 * 1024;
const TIPOS = new Set(['pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'pages', 'jpg', 'jpeg', 'png', 'heic', 'heif', 'webp']);
const valor = (form, nome) => (form.elements[nome]?.value || '').trim();
const comTempo = (promessa, ms) => Promise.race([promessa, new Promise((_, falha) => setTimeout(() => falha(new Error('robo: tempo')), ms))]);

// ── Turnstile ──
let turnstile = null;
function carregarTurnstile() {
  if (turnstile) return turnstile;
  turnstile = new Promise((ok, falha) => {
    window.__turnstileCarregado = () => ok(window.turnstile);
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__turnstileCarregado';
    s.async = true;
    s.onerror = () => { turnstile = null; falha(new Error('robo: não carregou')); };
    document.head.append(s);
  });
  return turnstile;
}

function robo(form) {
  if (form._robo) return form._robo;
  const caixa = form.querySelector('[data-turnstile]');
  form._robo = carregarTurnstile().then((ts) => {
    let espera = null;
    const id = ts.render(caixa, {
      sitekey: CHAVE, theme: 'light', size: 'flexible', appearance: 'interaction-only', execution: 'execute',
      callback: (token) => espera?.ok(token),
      'error-callback': () => espera?.falha(new Error('robo: erro')),
      'timeout-callback': () => espera?.falha(new Error('robo: tempo')),
      'before-interactive-callback': () => caixa.classList.add('a-pedir'),
      'after-interactive-callback': () => caixa.classList.remove('a-pedir'),
    });
    return {
      token: () => new Promise((ok, falha) => { espera = { ok, falha }; ts.reset(id); ts.execute(id); }),
      reset: () => ts.reset(id),
    };
  }).catch((e) => { form._robo = null; throw e; });
  return form._robo;
}

// ── Os ficheiros da candidatura (as mesmas regras do Worker) ──
function erroDosFicheiros(lista) {
  const ficheiros = [...(lista || [])];
  if (ficheiros.length > MAX_FICHEIROS) return T.erroMuitos;
  for (const f of ficheiros) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!TIPOS.has(ext)) return T.erroTipo.replace('{f}', f.name);
    if (f.size >= MAX_BYTES) return T.erroGrande.replace('{f}', f.name);
  }
  return '';
}

// ── O que segue para o Worker (os rótulos em português: é a geral@ que lê) ──
function enviarPedido(form, token) {
  const perfis = [...form.querySelectorAll('input[name="perfis"]:checked')].map((x) => x.value);
  const linhas = [
    `Empresa: ${valor(form, 'ped-empresa')}`,
    perfis.length ? `Perfis: ${perfis.join(', ')}` : '',
    valor(form, 'ped-local') ? `Local da obra: ${valor(form, 'ped-local')}` : '',
    valor(form, 'ped-inicio') ? `Início: ${valor(form, 'ped-inicio')}` : '',
    `Língua do site: ${T.lingua}`,
  ].filter(Boolean);
  const pormenores = valor(form, 'mensagem');
  return fetch(`${API}/contact`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: valor(form, 'ped-nome'), email: valor(form, 'ped-email'), phone: valor(form, 'ped-telefone'),
      subject: `Pedido de equipa · ${valor(form, 'ped-empresa')}`.slice(0, 290),
      message: `${linhas.join('\n')}\n\n${pormenores || '(sem mais pormenores)'}`,
      turnstileToken: token, website: valor(form, 'website'),
    }),
  });
}

function enviarCandidatura(form, token) {
  const dados = new FormData();
  dados.append('name', valor(form, 'cand-nome'));
  dados.append('email', valor(form, 'cand-email'));
  dados.append('phone', valor(form, 'cand-telefone'));
  dados.append('jobTitle', form.elements.vaga?.selectedOptions[0]?.dataset.pt || 'Candidatura espontânea');
  dados.append('message', `Língua do site: ${T.lingua}`);
  dados.append('turnstileToken', token);
  dados.append('website', valor(form, 'website'));
  for (const f of form.querySelector('input[type="file"]')?.files || []) dados.append('files', f, f.name);
  return fetch(`${API}/apply`, { method: 'POST', body: dados });
}

// ── Cada formulário ──
document.querySelectorAll('form[data-formulario]').forEach((form) => {
  const estado = form.querySelector('.formulario__estado');
  const botao = form.querySelector('button[type="submit"]');
  const ficheiros = form.querySelector('input[type="file"]');
  const dizer = (texto, tipo = '') => { estado.textContent = texto; estado.dataset.tipo = tipo; };

  form.addEventListener('focusin', () => robo(form).catch(() => {}), { once: true });
  ficheiros?.addEventListener('change', () => { ficheiros.setCustomValidity(erroDosFicheiros(ficheiros.files)); ficheiros.reportValidity(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.dataset.aEnviar) return;
    if (ficheiros) ficheiros.setCustomValidity(erroDosFicheiros(ficheiros.files));
    if (!form.reportValidity()) return;
    form.dataset.aEnviar = '1';
    botao.disabled = true;
    dizer(T.aVerificar);
    try {
      const r = await robo(form);
      const token = await comTempo(r.token(), 20000);
      dizer(T.aEnviar);
      const resposta = form.dataset.formulario === 'pedido' ? await enviarPedido(form, token) : await enviarCandidatura(form, token);
      const json = await resposta.json().catch(() => ({}));
      if (!resposta.ok || json.ok === false) throw new Error(`api: ${resposta.status} ${json.error || ''}`);
      const ok = document.createElement('div');
      ok.className = 'formulario__ok';
      ok.tabIndex = -1;
      ok.setAttribute('role', 'status');
      ok.innerHTML = '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></svg>';
      const p = document.createElement('p');
      p.textContent = form.dataset.formulario === 'pedido' ? T.okPedido : T.okCand;
      ok.append(p);
      form.replaceWith(ok);
      ok.focus();
    } catch (erro) {
      console.log('formulário:', erro.message);
      dizer(erro.message.startsWith('robo') ? T.erroBot : T.erro, 'erro');
      form._robo?.then((r) => r.reset()).catch(() => {});
      botao.disabled = false;
      delete form.dataset.aEnviar;
    }
  });
});
