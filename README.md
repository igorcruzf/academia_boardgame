# Academia — auxiliar para o jogo de tabuleiro

App web (mobile-first) para jogar **Academia**: cada jogador escreve sua definição inventada no
próprio celular, o moderador recebe todas, lê em voz alta (em ordem sorteada) e marca a pontuação.

Publicado em: https://igorcruzf.github.io/academia_boardgame

## Como se joga com o app

1. Alguém toca em **Criar sala nova**, escolhe de onde vêm as palavras (**baralho do app** ou
   **dicionário/tabuleiro**) e compartilha o código (ou o link) com a mesa.
2. Os outros entram pelo link ou digitando o código.
3. A cada rodada, uma pessoa toca em **Eu vou moderar** (o app sugere o próximo pelo rodízio).
4. O moderador **sorteia a palavra** do baralho do app — a definição verdadeira já vem junto, e dá
   para sortear outra se ele conhecer a palavra — ou digita uma palavra do dicionário. A palavra
   aparece no celular de todos.
5. Os jogadores enviam suas definições (podem editar até a leitura começar).
6. O moderador **começa a leitura**: as definições aparecem numeradas, em ordem sorteada, e cada
   jogador **vota tocando na definição** que acha verdadeira (no voto falado, anunciando em voz alta na sua vez da roda).
7. O moderador **revela o resultado** (todos veem autores e votos), confere a **pontuação
   calculada pelos votos**, ajusta se precisar e **encerra a rodada**.

Detalhes que evitam confusão:

- **Recarregar a página não tira ninguém da sala** — nem o moderador da moderação.
- A moderação é um estado compartilhado: todos veem quem está moderando. Para sair da sala, o
  moderador precisa largar a moderação (com confirmação), e qualquer um pode **assumir a
  moderação** se o moderador sumir.
- Entrou em outro aparelho? Na tela da sala, toque no seu nome para continuar com a sua pontuação.
- Pontuação errada? **Placar → Corrigir**. **Placar → Ver** mostra o resultado de cada rodada.
  **Nova partida** zera o placar mantendo os jogadores.
- A aba **Sala** mostra quem está com o app aberto (bolinha verde); se o moderador ficar offline,
  os jogadores recebem a sugestão de assumir a moderação.
- Depois da primeira visita o app abre mesmo sem internet (service worker); o que for feito
  offline é sincronizado quando a conexão voltar.
- Rascunhos de definição e a pontuação em andamento também sobrevivem a recarregar a página.

## Pontuação automática

Com os votos feitos pelo app, a pontuação de cada rodada é calculada assim (valores padrão,
ajustáveis em **Sala → Regras da sala**):

| Situação | Pontos |
| --- | --- |
| Votou na definição verdadeira | +2 |
| Por voto recebido no seu blefe | +1 |
| Escreveu uma definição igual/muito próxima da verdadeira (não é lida e o autor não vota) | +3 |
| Moderador, se ninguém acertou | +3 |

Na criação da sala você escolhe as cartas: **do app** (o moderador sorteia uma carta por rodada, com 5 palavras na frente e as definições no verso, e escolhe uma delas — como no jogo físico) ou **físicas / livre** (o moderador digita a palavra ou pergunta e a resposta certa; serve até para outros jogos de blefe, como perguntas difíceis). O moderador sempre pode reescrever a definição verdadeira com as próprias palavras para ela não se destacar.

Regras do manual que o app segue:

- **Leitura em voz alta:** por padrão os jogadores só veem as letras A, B, C… e votam pelo celular depois de ouvir o moderador ler. Assim o blefe continua no jeito de ler. Dá para mostrar os textos no celular em *Sala → Regras da sala*.
- **3 ou 4 jogadores:** o moderador também escreve uma definição falsa. Votos nela não dão ponto por voto; ele só ganha os +3 se ninguém acertar.
- **Mais de uma definição certa:** a rodada é anulada. Cada autor ganha +3 e o mesmo moderador sorteia outra palavra.
- **Jeito de votar** (escolhido ao criar a sala; dá para trocar em *Sala → Regras da sala*, vale a partir da próxima leitura):
  - **Voto falado na roda** (padrão): seguindo a roda da mesa a partir de quem está ao lado do moderador, cada um anuncia o voto em voz alta e toca na letra. Os votos ficam abertos na tela e não dá para trocar (o moderador corrige um toque errado). Vale votar na própria definição para blefar — esse voto não dá ponto.
  - **Voto secreto no celular:** cada um vota escondido, quando quiser, e pode trocar até o resultado. Ninguém vota na própria definição.

Quem votou fora do app (levantando a mão) pode ter o voto registrado pelo moderador na tela de
resultado, e qualquer pontuação pode ser ajustada antes de encerrar a rodada.

## Baralho de palavras do app

As palavras ficam em [`src/data/palavras.json`](src/data/palavras.json): uma lista de **cartas**, cada
uma com 5 palavras e suas definições, como no jogo físico:

```json
[
  [
    { "palavra": "Ergofobia", "definicao": "Horror ao trabalho." },
    { "palavra": "Trânsfuga", "definicao": "Desertor." },
    { "palavra": "Sinistrógrado", "definicao": "Diz-se da escrita orientada da direita para a esquerda." },
    { "palavra": "Opíparo", "definicao": "Esplêndido; pomposo." },
    { "palavra": "Bicame", "definicao": "Calha por onde correm as águas do telhado." }
  ]
]
```

- O moderador sorteia **uma carta por rodada** (fica registrado na sala; recarregar não libera outra),
  vira a carta para ler as definições e escolhe uma das 5 palavras.
- O sorteio não repete cartas que já saíram na sala (nem entre partidas). Quando todas saírem,
  o baralho recomeça.
- A carta é identificada pela posição no arquivo: acrescente cartas novas **no final**.
- O arquivo é carregado só quando necessário, então pode ter milhares de palavras.
- O baralho tem **300 cartas (1500 palavras)**: as 50 primeiras são as do jogo físico; as outras 250
  foram montadas com palavras raras do português (filtradas por frequência de uso), com definições
  curtas revisadas à mão — parte delas adaptada do [Wikcionário](https://pt.wiktionary.org)
  (CC BY-SA 4.0). Achou alguma definição errada? É só corrigir no arquivo.
- `npm test` valida o arquivo: toda carta com 5 palavras, todas com definição, sem repetição e
  dentro dos limites (palavra até 200 caracteres, definição até 600).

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

Limitações conhecidas: como o jogo roda inteiro nos aparelhos, alguém que abrir as ferramentas
de desenvolvedor do navegador consegue ver a definição verdadeira e os votos antes da hora — não
há como esconder isso sem um servidor que guarde segredos. Brokers públicos não têm garantia de disponibilidade (por isso usamos
mais de um); a Web Crypto exige `https` ou `localhost` (abrir o dev server pelo IP da rede local
não funciona — use `npm run build && npm run preview -- --host` com um túnel https, ou teste
no navegador do computador).

```
src/
  data/      baralho de palavras (palavras.json)
  game/      eventos, validação, derivação do estado, pontuação e sorteio (puro, com testes)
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

Teste ponta a ponta (Playwright, vários "celulares" jogando uma rodada completa — sorteio do
baralho, votação, revelação e pontuação — recarregando a página e com o servidor reiniciando no
meio):

```bash
npm run e2e
```

## Deploy

```bash
npm run deploy
```

Gera o build em `dist/` e publica no GitHub Pages (branch `gh-pages`). As rotas usam hash
(`#/sala/ABCD`), então recarregar qualquer tela funciona no GitHub Pages.
