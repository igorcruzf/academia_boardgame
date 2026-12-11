// Teste ponta a ponta: vários "celulares" jogando uma rodada completa contra um broker local.
// Uso: npm run e2e   (gera build com o broker local, sobe o preview e roda o cenário)
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { startBroker } from './broker.mjs';

const require = createRequire(import.meta.url);
const { chromium, expect } = loadPlaywright();

const BROKER_PORT = 3901;
const PREVIEW_PORT = 4173;
const BASE = `http://localhost:${PREVIEW_PORT}/academia_boardgame/`;
const SHOTS = process.env.E2E_SHOTS ?? 'test-results/e2e';
mkdirSync(SHOTS, { recursive: true });

function loadPlaywright() {
  try {
    const pw = require('playwright');
    const { expect } = require('@playwright/test');
    return { chromium: pw.chromium, expect };
  } catch {
    const pw = require('playwright');
    return { chromium: pw.chromium, expect: undefined };
  }
}

async function waitFor(fn, label, timeout = 15000) {
  const start = Date.now();
  for (;;) {
    try {
      if (await fn()) return;
    } catch {
      /* tenta de novo */
    }
    if (Date.now() - start > timeout) throw new Error(`Timeout esperando: ${label}`);
    await new Promise((r) => setTimeout(r, 150));
  }
}

const page_wait = (ms) => new Promise((r) => setTimeout(r, ms));
const visible = (page, text) => page.getByText(text, { exact: false }).first().isVisible();

async function main() {
  if (!process.env.E2E_SKIP_BUILD) {
    execSync('npx vite build', {
      stdio: 'inherit',
      env: {
        ...process.env,
        VITE_MQTT_BROKERS: [`ws://localhost:${BROKER_PORT}/mqtt`, process.env.E2E_EXTRA_BROKERS].filter(Boolean).join(","),
      },
    });
  }
  let broker = await startBroker(BROKER_PORT);
  const preview = spawn('npx', ['vite', 'preview', '--port', String(PREVIEW_PORT), '--strictPort'], {
    stdio: 'ignore',
  });
  await waitFor(async () => (await fetch(BASE)).ok, 'preview no ar');

  const browser = await chromium.launch();
  const errors = [];
  const phone = async (label) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
    page.on('dialog', (d) => d.dismiss());
    return page;
  };
  const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

  try {
    // --- Ana cria a sala
    const ana = await phone('Ana');
    await ana.goto(BASE);
    await shot(ana, '01-home');
    await ana.getByLabel('Seu nome').fill('Ana');
    await ana.getByRole('button', { name: 'Criar sala nova' }).click();
    await waitFor(() => /#\/sala\/[A-Z]{4}$/.test(ana.url()), 'Ana na sala');
    const code = ana.url().split('/').pop();
    console.log('Sala criada:', code);

    // --- Bia e Caio entram pelo link
    const join = async (label) => {
      const page = await phone(label);
      await page.goto(`${BASE}#/sala/${code}`);
      await waitFor(() => visible(page, 'Ana'), `${label} vê a Ana na sala`);
      await page.getByLabel('Seu nome').fill(label);
      await page.getByRole('button', { name: 'Entrar na sala' }).click();
      await waitFor(() => visible(page, 'Quem vai moderar?'), `${label} entrou`);
      return page;
    };
    const bia = await join('Bia');
    await shot(bia, '02-join-done');
    const caio = await join('Caio');
    await waitFor(() => visible(ana, 'Sala (3)'), 'Ana vê 3 jogadores');

    // --- Ana modera sorteando do baralho do app
    await ana.getByRole('button', { name: 'Eu vou moderar' }).click();
    await ana.getByRole('button', { name: 'Sortear carta' }).click();
    // Uma carta por rodada: o botão de sortear some e não volta nem após recarregar
    await waitFor(() => ana.getByRole('radio', { name: /^1: / }).first().isVisible(), 'carta sorteada');
    await shot(ana, '03-moderator-card');
    await ana.getByRole('button', { name: 'Virar carta (ver definições)' }).click();
    await page_wait(900);
    await shot(ana, '03b-moderator-card-back');
    await ana.getByRole('button', { name: 'Ver as palavras' }).click();
    const firstLabel = await ana.getByRole('radio', { name: /^2: / }).first().getAttribute('aria-label');
    const word = firstLabel.replace(/^2: /, '');
    await ana.getByRole('radio', { name: `2: ${word}` }).click();
    await ana.getByRole('button', { name: `Escolher “${word}” e anunciar` }).click();
    await waitFor(() => visible(ana, `“${word}” anunciada`), 'palavra escolhida da carta');
    await ana.reload();
    await waitFor(() => visible(ana, `“${word}” anunciada`), 'carta continua após F5');
    if (await visible(ana, 'Sortear carta')) throw new Error('não deveria dar para sortear outra carta');
    await ana.getByRole('button', { name: 'Editar definição verdadeira' }).click();
    await ana.getByLabel('Definição verdadeira').fill('Que é difícil de entender.');
    await shot(ana, '03c-rewrite');
    await ana.getByRole('button', { name: 'Guardar (só você vê)' }).click();
    await waitFor(() => visible(ana, 'Que é difícil de entender.'), 'definição verdadeira reescrita');
    await waitFor(() => visible(ana, 'Reescrever com suas palavras'), 'dá para reescrever de novo');
    console.log(`✓ palavra sorteada do baralho do app: ${word}`);
    await waitFor(() => visible(ana, '3. Sua definição falsa'), 'com 3 jogadores o moderador pode blefar');

    // --- Bia escreve, recarrega a página e continua na sala
    await waitFor(async () => (await bia.getByTestId('word').first().innerText()) === word, 'Bia vê a palavra');
    await bia.getByLabel('Sua definição').fill('Peixe raro da Amazônia.');
    await bia.getByRole('button', { name: 'Enviar definição' }).click();
    await waitFor(() => visible(bia, 'Definição enviada'), 'Bia enviou');
    await shot(bia, '04-player-sent');
    await bia.reload();
    await waitFor(() => visible(bia, 'Definição enviada'), 'Bia continua após F5');
    console.log('✓ recarregar a página mantém a sessão do jogador');

    // --- Ana recarrega no meio da moderação e continua moderando
    await ana.reload();
    await waitFor(() => visible(ana, 'Você modera'), 'Ana continua moderando após F5');
    console.log('✓ recarregar a página mantém o moderador');

    await caio.getByLabel('Sua definição').fill('Instrumento musical antigo.');
    await caio.getByRole('button', { name: 'Enviar definição' }).click();
    await waitFor(() => visible(ana, 'Enviaram: 2 de 2'), 'Ana vê 2 de 2');

    await ana.getByRole('button', { name: 'Conferir definições' }).click();
    await waitFor(() => visible(ana, 'Igual ou muito próxima da verdadeira'), 'moderador confere as definições');
    await shot(ana, '04b-moderator-review');

    // --- Leitura e votação pelo celular
    await ana.getByRole('button', { name: 'Começar a leitura' }).click();
    // Por padrão os jogadores só veem as letras: o moderador lê em voz alta.
    await waitFor(() => bia.getByRole('radio', { name: 'Definição C' }).isVisible(), 'Bia vê as letras A, B, C');
    if (await visible(bia, 'Peixe raro')) throw new Error('texto das definições não deveria aparecer para jogadores');
    await ana.getByRole('button', { name: 'Lista' }).click();
    const letterOf = (text) =>
      ana.evaluate((t) => {
        const labels = [...document.querySelectorAll('span')].filter((e) => /^Definição [A-Z]$/.test(e.textContent.trim()));
        const label = labels.find((l) => l.closest('div').parentElement.textContent.includes(t));
        return label?.textContent.trim().slice(-1);
      }, text);
    const caioLetter = await letterOf('Instrumento musical antigo');
    const biaLetter = await letterOf('Peixe raro');
    await waitFor(() => visible(bia, `A sua é a ${biaLetter}`), 'Bia sabe qual é a dela');
    await bia.getByRole('radio', { name: `Definição ${caioLetter}` }).click();
    await caio.getByRole('radio', { name: `Definição ${biaLetter}` }).click();
    await waitFor(() => visible(ana, 'Votaram: 2 de 2'), 'Ana vê os votos chegando');
    await shot(ana, '05-moderator-reading');
    await shot(bia, '06-player-voting');
    console.log('✓ jogadores votam pelo celular');

    // --- Revelação e pontuação automática (ninguém acertou: moderador +3, cada blefe +1)
    await ana.getByRole('button', { name: 'Revelar resultado' }).click();
    await waitFor(() => visible(bia, 'Resultado revelado'), 'Bia vê o resultado');
    await waitFor(() => ana.getByLabel('Ana: 3 pontos').isVisible(), 'Ana +3');
    await waitFor(() => ana.getByLabel('Bia: 1 pontos').isVisible(), 'Bia +1');
    await waitFor(() => ana.getByLabel('Caio: 1 pontos').isVisible(), 'Caio +1');
    await shot(ana, '07-reveal-scoring');
    await shot(bia, '07b-player-reveal');
    console.log('✓ pontuação calculada pelos votos');
    await ana.getByRole('button', { name: 'Encerrar rodada 1' }).click();
    await ana.getByRole('dialog').getByRole('button', { name: 'Encerrar rodada' }).click();
    await waitFor(() => visible(bia, 'Rodada 2'), 'Bia na rodada 2');
    await waitFor(() => visible(bia, 'é a vez de você'), 'rodízio sugere a Bia');
    await waitFor(() => visible(bia, 'Você fez +1 ponto'), 'resumo da rodada anterior');
    console.log('✓ rodada encerrada para todos, com resumo e rodízio');

    await bia.getByRole('button', { name: /Placar/ }).click();
    await waitFor(() => visible(bia, `Rodada 1 · ${word}`), 'histórico no placar');
    await shot(bia, '08-score');

    // --- O servidor reinicia e perde tudo; os aparelhos restauram o estado
    await broker.close();
    broker = await startBroker(BROKER_PORT);
    await waitFor(() => visible(ana, 'Rodada 2'), 'Ana ainda na rodada 2');
    const duda = await phone('Duda');
    await duda.goto(`${BASE}#/sala/${code}`);
    await waitFor(() => visible(duda, 'Caio'), 'Duda encontra a sala após o servidor perder tudo', 25000);
    await duda.getByLabel('Seu nome').fill('Duda');
    await duda.getByRole('button', { name: 'Entrar na sala' }).click();
    await waitFor(() => visible(duda, 'Rodada 2'), 'Duda vê a rodada 2');
    await waitFor(() => visible(ana, 'Sala (4)'), 'Ana vê a Duda');
    console.log('✓ servidor reiniciado sem dados: estado restaurado pelos aparelhos');

    // --- Duda abre de novo com o mesmo nome em outro "aparelho": é reconhecida
    const duda2 = await phone('Duda2');
    await duda2.goto(`${BASE}#/sala/${code}`);
    await waitFor(() => visible(duda2, 'Duda'), 'lista de jogadores');
    await duda2.getByRole('button', { name: 'Duda' }).click();
    await waitFor(() => visible(duda2, 'Rodada 2'), 'Duda retoma a sessão');
    await waitFor(() => visible(ana, 'Sala (4)'), 'sem jogador duplicado');
    console.log('✓ retomar sessão em outro aparelho sem duplicar jogador');

    // --- Bia assume a moderação; Ana tenta sair e vê o aviso adequado
    await bia.getByRole('button', { name: /Rodada 2/ }).click();
    await bia.getByRole('button', { name: 'Eu vou moderar' }).click();
    await waitFor(() => visible(ana, 'Moderador: Bia'), 'Ana vê a Bia moderando');
    await bia.getByRole('button', { name: 'Prefiro digitar a palavra (cartas físicas)' }).click();
    await bia.getByLabel('Palavra', { exact: true }).fill('Zarabatana');
    await bia.getByRole('button', { name: 'Anunciar para todos' }).click();
    await waitFor(async () => (await ana.getByTestId('word').first().innerText()) === 'Zarabatana', 'palavra manual');
    console.log('✓ modo manual (dicionário/tabuleiro) continua disponível');
    await bia.getByRole('button', { name: 'Mais opções' }).click();
    await bia.getByRole('menuitem', { name: 'Sair da sala' }).click();
    await waitFor(() => visible(bia, 'Largar moderação e sair'), 'aviso ao moderador que tenta sair');
    await shot(bia, '09-moderator-leave-warning');
    await bia.getByRole('button', { name: 'Cancelar' }).click();
    console.log('✓ moderador não sai sem decidir o que fazer com a rodada');

    await ana.getByRole('button', { name: /Sala \(/ }).click();
    await waitFor(() => visible(ana, 'Regras da sala'), 'aba Sala');
    await shot(ana, '10-room-tab');

    if (errors.length) throw new Error('Erros no navegador:\n' + errors.join('\n'));
    console.log('\nE2E OK');
  } finally {
    await browser.close();
    preview.kill();
    await broker.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
