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
    await waitFor(() => visible(ana, 'Jogadores (3)'), 'Ana vê 3 jogadores');

    // --- Ana modera
    await ana.getByRole('button', { name: 'Eu vou moderar' }).click();
    await ana.getByLabel('Palavra sorteada no dicionário').fill('Abstruso');
    await ana.getByRole('button', { name: 'Anunciar para todos' }).click();
    await ana.getByLabel('Definição verdadeira').fill('Difícil de compreender.');
    await ana.getByRole('button', { name: /Guardar/ }).click();
    await shot(ana, '03-moderator-writing');

    // --- Bia escreve, recarrega a página e continua na sala
    await waitFor(() => visible(bia, 'Abstruso'), 'Bia vê a palavra');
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

    // --- Leitura
    await ana.getByRole('button', { name: '3. Começar a leitura' }).click();
    await waitFor(() => visible(bia, 'Definição 3'), 'Bia vê as 3 definições numeradas');
    await shot(ana, '05-moderator-reading');
    await shot(bia, '06-player-reading');

    // --- Pontuação
    await ana.getByRole('button', { name: 'Pontuar e encerrar rodada' }).click();
    for (let i = 0; i < 3; i++) await ana.getByRole('button', { name: 'Aumentar pontos de Bia' }).click();
    await ana.getByRole('button', { name: 'Aumentar pontos de Ana' }).click();
    await shot(ana, '07-scoring');
    await ana.getByRole('button', { name: 'Encerrar rodada 1' }).click();
    await ana.getByRole('dialog').getByRole('button', { name: 'Encerrar rodada' }).click();
    await waitFor(() => visible(bia, 'Rodada 2'), 'Bia na rodada 2');
    await waitFor(() => visible(bia, 'é a vez de você'), 'rodízio sugere a Bia');
    console.log('✓ rodada encerrada para todos e rodízio sugere o próximo');

    await bia.getByRole('button', { name: /Placar/ }).click();
    await waitFor(() => visible(bia, 'Rodada 1 · Abstruso'), 'histórico no placar');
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
    await waitFor(() => visible(ana, 'Jogadores (4)'), 'Ana vê a Duda');
    console.log('✓ servidor reiniciado sem dados: estado restaurado pelos aparelhos');

    // --- Duda abre de novo com o mesmo nome em outro "aparelho": é reconhecida
    const duda2 = await phone('Duda2');
    await duda2.goto(`${BASE}#/sala/${code}`);
    await waitFor(() => visible(duda2, 'Duda'), 'lista de jogadores');
    await duda2.getByRole('button', { name: 'Duda' }).click();
    await waitFor(() => visible(duda2, 'Rodada 2'), 'Duda retoma a sessão');
    await waitFor(() => visible(ana, 'Jogadores (4)'), 'sem jogador duplicado');
    console.log('✓ retomar sessão em outro aparelho sem duplicar jogador');

    // --- Bia assume a moderação; Ana tenta sair e vê o aviso adequado
    await bia.getByRole('button', { name: /Rodada 2/ }).click();
    await bia.getByRole('button', { name: 'Eu vou moderar' }).click();
    await waitFor(() => visible(ana, 'Moderador: Bia'), 'Ana vê a Bia moderando');
    await bia.getByRole('button', { name: 'Mais opções' }).click();
    await bia.getByRole('menuitem', { name: 'Sair da sala' }).click();
    await waitFor(() => visible(bia, 'Largar moderação e sair'), 'aviso ao moderador que tenta sair');
    await shot(bia, '09-moderator-leave-warning');
    await bia.getByRole('button', { name: 'Cancelar' }).click();
    console.log('✓ moderador não sai sem decidir o que fazer com a rodada');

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
