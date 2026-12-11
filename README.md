# Academia — auxiliar para o jogo de tabuleiro

App web (mobile-first) para jogar **Academia**: cada jogador escreve sua definição inventada no
próprio celular, o moderador recebe todas, lê em voz alta (em ordem sorteada) e marca a pontuação.

Publicado em: https://igorcruzf.github.io/academia_boardgame

## Como se joga com o app

1. Alguém toca em **Criar sala nova** e compartilha o código (ou o link) com a mesa.
2. Os outros entram pelo link ou digitando o código.
3. A cada rodada, uma pessoa toca em **Eu vou moderar** (o app sugere o próximo pelo rodízio).
4. O moderador **anuncia a palavra** (aparece no celular de todos) e guarda a **definição verdadeira**.
5. Os jogadores enviam suas definições (podem editar até a leitura começar).
6. O moderador **começa a leitura**: as definições aparecem numeradas, em ordem sorteada, no
   celular do moderador e no de todos os jogadores (sem autores), para facilitar a votação.
7. O moderador **pontua e encerra a rodada**. O placar atualiza para todos.

Detalhes que evitam confusão:

- **Recarregar a página não tira ninguém da sala** — nem o moderador da moderação.
- A moderação é um estado compartilhado: todos veem quem está moderando. Para sair da sala, o
  moderador precisa largar a moderação (com confirmação), e qualquer um pode **assumir a
  moderação** se o moderador sumir.
- Entrou em outro aparelho? Na tela da sala, toque no seu nome para continuar com a sua pontuação.
- Pontuação errada? **Placar → Corrigir**. **Nova partida** zera o placar mantendo os jogadores.
- Rascunhos de definição e a pontuação em andamento também sobrevivem a recarregar a página.

## Arquitetura: o front é a fonte da verdade

Não existe mais banco de dados nem API REST. Cada sala é um **log de eventos** (`player_joined`,
`moderator_claimed`, `card_submitted`, `round_closed`, …) que:

- fica salvo no `localStorage` de **cada aparelho** da sala;
- é mesclado por união (id único por evento), então ordem de chegada e duplicatas não importam;
- gera o estado do jogo por uma função pura (`src/game/reducer.ts`), igual em todos os aparelhos.

Para os celulares conversarem é preciso algum canal — um site 100% estático não consegue falar
com outro aparelho sozinho. O app usa **MQTT sobre WebSocket** como um retransmissor "burro":

- conecta **a vários brokers ao mesmo tempo** e publica em todos (se um cair, os outros seguram);
- por padrão usa brokers públicos gratuitos (EMQX e HiveMQ) **e**, opcionalmente, o broker
  próprio do repositório [`academia_boardgame_backend`](https://github.com/igorcruzf/academia_boardgame_backend);
- as mensagens são **cifradas (AES-GCM) com o código da sala**, e o tópico é um hash — quem não
  sabe o código não lê nem injeta nada;
- cada broker guarda um snapshot retido para quem entra depois; se um broker reiniciar e perder
  tudo, os aparelhos reenviam o estado ao reconectar.

Ou seja: **funciona só com o front** (GitHub Pages + brokers públicos). O backend próprio é
redundância opcional. Os brokers ficam em `src/sync/config.ts` e podem ser trocados por variável
de ambiente:

```bash
VITE_MQTT_BROKERS="wss://broker.emqx.io:8084/mqtt,wss://broker.hivemq.com:8884/mqtt" npm run build
```

Limitações conhecidas: brokers públicos não têm garantia de disponibilidade (por isso usamos
mais de um); a Web Crypto exige `https` ou `localhost` (abrir o dev server pelo IP da rede local
não funciona — use `npm run build && npm run preview -- --host` com um túnel https, ou teste
no navegador do computador).

```
src/
  game/      eventos, validação e derivação do estado (puro, com testes)
  sync/      sincronização: MQTT, criptografia, merge do log
  room/      contexto da sala, casca com navegação, notificações, wake lock
  screens/   Início, Entrar, Rodada (jogador/moderador), Placar, Jogadores
  ui/        componentes visuais, toasts e diálogos de confirmação
```

## Desenvolvimento

Requer Node 20+.

```bash
npm install
```

```bash
npm run dev
```

Para jogar localmente sem internet, suba um broker local e aponte o app para ele:

```bash
node e2e/broker.mjs
```

```bash
VITE_MQTT_BROKERS=ws://localhost:3901/mqtt npm run dev
```

### Testes

```bash
npm test
```

Teste ponta a ponta (Playwright, vários "celulares" jogando uma rodada completa, recarregando
a página e com o servidor reiniciando no meio):

```bash
npm run e2e
```

## Deploy

```bash
npm run deploy
```

Gera o build em `dist/` e publica no GitHub Pages (branch `gh-pages`). As rotas usam hash
(`#/sala/ABCD`), então recarregar qualquer tela funciona no GitHub Pages.
