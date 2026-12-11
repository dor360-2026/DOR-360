/*
  D'OR 360 - Service worker (funcionamento offline)
  Desenvolvido por MG IA STUDIO - Maria Giovanardi

  Papel deste arquivo: guardar uma copia do aplicativo no aparelho para que
  ele abra mesmo sem internet (subsolo, galpao, imovel sem sinal).

  Regras de entrega:
  - Pagina do app (index.html): tenta a rede primeiro (4 s); sem resposta, usa a copia local.
  - Logos, icone, manifesto e fontes: entrega a copia na hora e atualiza em segundo plano.
  - Nuvem (Supabase): nunca passa pelo cache - dados sao sempre ao vivo.
*/

const VERSAO = 'dor360-2026-12-11d';
const ARQUIVOS_BASE = [
  './',
  'index.html',
  'manifest.json?v=2',
  'icon.png?v=2',
  'logo-full.png',
  'logo-mini.png',
  'logo-celula.png'
];
/* Modelo da apresentacao para a diretoria e o gerador de PowerPoint.
   Se algum falhar, a instalacao segue: o app baixa de novo na hora de usar. */
const ARQUIVOS_APRESENTACAO = [
  'apresentacao/capa.jpg',
  'apresentacao/fundo-localizacao.jpg',
  'apresentacao/fundo-padrao.png',
  'apresentacao/fundo-analise.png',
  'apresentacao/encerramento.jpg',
  'apresentacao/icone-titulo.png',
  'apresentacao/mapa-brasil.json',
  'https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js'
];

/* Instalacao: baixa e guarda a base do app */
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSAO).then(c => c.addAll(ARQUIVOS_BASE).then(() =>
      Promise.all(ARQUIVOS_APRESENTACAO.map(u =>
        c.add(new Request(u, { mode: u.startsWith('http') ? 'cors' : 'same-origin' })).catch(() => null)
      ))
    ))
  );
});

/* Ativacao: descarta caches de versoes antigas */
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(nomes =>
      Promise.all(nomes.filter(n => n !== VERSAO).map(n => caches.delete(n)))
    ).then(() => self.clients.claim())
  );
});

/* O aviso "nova versao" do app manda esta mensagem quando a pessoa toca em atualizar */
self.addEventListener('message', e => {
  if (e.data === 'ativar-agora') self.skipWaiting();
});

function ehNavegacao(req) {
  return req.mode === 'navigate' || (req.destination === 'document');
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // Nuvem e autenticacao: sempre ao vivo, nunca cache
  if (url.hostname.endsWith('supabase.co')) return;

  // So tratamos GET
  if (e.request.method !== 'GET') return;

  // Pagina do app: rede primeiro com limite de 4 s, senao a copia local
  if (ehNavegacao(e.request) || url.pathname.endsWith('/index.html')) {
    e.respondWith((async () => {
      const cache = await caches.open(VERSAO);
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 4000);
        const resp = await fetch(e.request, { signal: ctl.signal });
        clearTimeout(t);
        if (resp && resp.ok) cache.put('index.html', resp.clone());
        return resp;
      } catch (_) {
        const guardada = await cache.match('index.html');
        if (guardada) return guardada;
        throw _;
      }
    })());
    return;
  }

  // Demais arquivos (logos, fontes, manifesto): copia na hora + atualizacao em segundo plano
  e.respondWith((async () => {
    const cache = await caches.open(VERSAO);
    const guardada = await cache.match(e.request);
    const atualiza = fetch(e.request).then(resp => {
      if (resp && (resp.ok || resp.type === 'opaque')) cache.put(e.request, resp.clone());
      return resp;
    }).catch(() => null);
    return guardada || (await atualiza) || Response.error();
  })());
});
