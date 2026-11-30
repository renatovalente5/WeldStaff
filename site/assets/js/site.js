// O que as três propostas fazem no browser (sem bibliotecas): o cabeçalho ao descer, o menu do telemóvel, os vídeos
// que só tocam quando se veem, os filtros das obras, a galeria em grande, as filas com setas e os formulários da
// pré-visualização (que não enviam nada).
const reduzir = matchMedia('(prefers-reduced-motion: reduce)');
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ── Cabeçalho ──
const marcarTopo = () => document.documentElement.toggleAttribute('data-desceu', scrollY > 8);
addEventListener('scroll', marcarTopo, { passive: true });
// Quem chega a meio da página (/contactos#pedir, o «Voltar» do browser) nem sempre dispara um «scroll»: sem isto o
// cabeçalho ficava transparente — e o logótipo branco invisível — por cima de uma secção branca
for (const ev of ['load', 'pageshow', 'hashchange']) addEventListener(ev, marcarTopo);
marcarTopo();
requestAnimationFrame(marcarTopo);

// ── Menu do telemóvel (um <dialog>: o foco fica lá dentro e o Esc fecha) ──
const menu = document.getElementById('menu');
const abrirMenu = document.querySelector('[data-menu-abrir]');
if (menu && abrirMenu) {
  abrirMenu.addEventListener('click', () => { menu.showModal(); abrirMenu.setAttribute('aria-expanded', 'true'); });
  menu.addEventListener('close', () => abrirMenu.setAttribute('aria-expanded', 'false'));
  $$('[data-menu-fechar], a', menu).forEach((b) => b.addEventListener('click', () => menu.close()));
}

// ── Vídeos: ligam-se depois do «load» e só enquanto aparecem ──
const videos = $$('video[data-src]');
if (videos.length && !reduzir.matches) {
  const io = new IntersectionObserver((es) => es.forEach(({ target: v, isIntersecting }) => {
    if (isIntersecting) { if (!v.getAttribute('src')) v.src = v.dataset.src; v.play().catch(() => {}); }
    else v.pause();
  }), { rootMargin: '120px' });
  const comecar = () => setTimeout(() => videos.forEach((v) => io.observe(v)), 150);
  document.readyState === 'complete' ? comecar() : addEventListener('load', comecar, { once: true });
}

// ── Vídeo da capa: a versão ao alto no telemóvel, a deitada no computador; liga-se depois do «load», pára fora do
// ecrã, e a legenda segue o trecho que está a passar. Com «reduzir movimento» fica a imagem parada.
const capaV = document.querySelector('video[data-capa]');
if (capaV && !reduzir.matches) {
  const ligar = () => { capaV.src = matchMedia('(max-aspect-ratio: 4/5)').matches ? capaV.dataset.retrato : capaV.dataset.paisagem; capaV.play().catch(() => {}); };
  const comecar = () => setTimeout(ligar, 150);
  document.readyState === 'complete' ? comecar() : addEventListener('load', comecar, { once: true });
  new IntersectionObserver(([e]) => { if (capaV.getAttribute('src')) e.isIntersecting ? capaV.play().catch(() => {}) : capaV.pause(); }).observe(capaV);
  const caixa = document.querySelector('[data-legendas]');
  const texto = caixa?.querySelector('[data-legenda]');
  const legendas = caixa ? JSON.parse(caixa.dataset.legendas) : [];
  const inicios = (capaV.dataset.inicios || '0').split(',').map(Number);
  let atual = 0;
  capaV.addEventListener('timeupdate', () => {
    const t = capaV.currentTime + 0.4;              // muda a meio da transição entre trechos
    let k = 0; inicios.forEach((x, j) => { if (t >= x) k = j; });
    if (k === atual || !texto) return;
    atual = k; caixa.classList.add('a-mudar');
    setTimeout(() => { texto.textContent = legendas[k] || ''; caixa.classList.remove('a-mudar'); }, 250);
  });
}

// ── Filtros das obras ──
$$('[data-filtros]').forEach((caixa) => {
  const alvo = document.getElementById(caixa.dataset.filtros);
  const contagem = document.querySelector(`[data-contagem="${caixa.dataset.filtros}"]`);
  const escolha = {};
  const aplicar = () => {
    let n = 0;
    $$('[data-obra]', alvo).forEach((el) => {
      const ok = Object.entries(escolha).every(([g, v]) => !v || el.dataset[g] === v);
      el.hidden = !ok; if (ok) n++;
    });
    if (contagem) contagem.textContent = n === 1 ? (contagem.dataset.um || '1 obra') : (contagem.dataset.varios || '{n} obras').replace('{n}', n);
  };
  $$('button[data-grupo]', caixa).forEach((b) => b.addEventListener('click', () => {
    const g = b.dataset.grupo;
    escolha[g] = b.dataset.valor || '';
    $$(`button[data-grupo="${g}"]`, caixa).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    aplicar();
  }));
});

// ── Filas com setas ──
$$('[data-fila]').forEach((b) => {
  const fila = document.getElementById(b.getAttribute('aria-controls'));
  b.addEventListener('click', () => fila.scrollBy({ left: (b.dataset.fila === 'seguinte' ? 1 : -1) * fila.clientWidth * 0.8, behavior: reduzir.matches ? 'auto' : 'smooth' }));
});

// ── Galeria em grande ──
const lupa = document.getElementById('lupa');
if (lupa) {
  const img = lupa.querySelector('img');
  const legenda = lupa.querySelector('.lupa__legenda');
  const conta = lupa.querySelector('.lupa__conta');
  let lista = [], i = 0;
  const mostrar = (k) => {
    i = (k + lista.length) % lista.length;
    const a = lista[i];
    img.src = a.href; img.alt = a.dataset.legenda || '';
    legenda.textContent = a.dataset.legenda || '';
    conta.textContent = `${i + 1} / ${lista.length}`;
  };
  $$('[data-galeria]').forEach((g) => $$('a[data-lupa]', g).forEach((a, k, todas) => a.addEventListener('click', (e) => {
    e.preventDefault(); lista = todas; mostrar(k); lupa.showModal();
  })));
  lupa.querySelector('[data-lupa-anterior]').addEventListener('click', () => mostrar(i - 1));
  lupa.querySelector('[data-lupa-seguinte]').addEventListener('click', () => mostrar(i + 1));
  lupa.querySelector('[data-lupa-fechar]').addEventListener('click', () => lupa.close());
  lupa.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') mostrar(i + 1); if (e.key === 'ArrowLeft') mostrar(i - 1); });
  let x0 = null;
  lupa.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  lupa.addEventListener('pointerup', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 50) mostrar(i + (e.clientX < x0 ? 1 : -1)); x0 = null; });
}

// ── Formulários da pré-visualização: confere os campos e não envia nada ──
$$('form[data-previa]').forEach((f) => f.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!f.reportValidity()) return;
  let aviso = document.querySelector('.aviso-previa');
  if (!aviso) { aviso = document.createElement('p'); aviso.className = 'aviso-previa'; aviso.setAttribute('role', 'status'); document.body.append(aviso); }
  aviso.textContent = 'Pré-visualização: o formulário não envia. No site a sério, o pedido chega à geral@weldstaff.pt.';
  clearTimeout(aviso._t); aviso._t = setTimeout(() => aviso.remove(), 5000);
}));

// ── Escolher a vaga no formulário da candidatura (com um clique na lista, ou vindo do início com «?vaga=») ──
$$('[data-vaga]').forEach((b) => b.addEventListener('click', () => {
  const sel = document.getElementById('cand-vaga');
  if (sel) sel.value = b.dataset.vaga;
}));
{
  const sel = document.getElementById('cand-vaga');
  const pedida = new URLSearchParams(location.search).get('vaga');
  if (sel && pedida && [...sel.options].some((o) => o.value === pedida)) sel.value = pedida;
}

// ── Separadores (os serviços no início): clique e setas do teclado, um painel de cada vez ──
$$('[role="tablist"]').forEach((lista) => {
  const sep = $$('[role="tab"]', lista);
  const escolher = (i, focar) => sep.forEach((b, j) => {
    b.setAttribute('aria-selected', String(i === j));
    b.tabIndex = i === j ? 0 : -1;
    document.getElementById(b.getAttribute('aria-controls')).hidden = i !== j;
    if (i === j && focar) b.focus();
  });
  sep.forEach((b, i) => {
    b.addEventListener('click', () => escolher(i, false));
    b.addEventListener('keydown', (e) => {
      const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (k) { e.preventDefault(); escolher((i + k + sep.length) % sep.length, true); }
      if (e.key === 'Home') { e.preventDefault(); escolher(0, true); }
      if (e.key === 'End') { e.preventDefault(); escolher(sep.length - 1, true); }
    });
  });
});

// ── A barra das propostas sai de cena quando a última linha do rodapé lhe chega ──
const barra = document.querySelector('.barra-propostas');
const ultima = document.querySelector('[data-ultima-linha]');
if (barra && ultima) {
  const ver = () => {
    const descanso = innerHeight - barra.offsetHeight - 14;
    const r = ultima.getBoundingClientRect();
    barra.classList.toggle('no-fim', r.top < descanso + barra.offsetHeight + 12 && r.bottom > 0);
  };
  addEventListener('scroll', ver, { passive: true });
  addEventListener('resize', ver);
  new ResizeObserver(ver).observe(document.body);
  ver();
}
