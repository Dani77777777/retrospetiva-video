# Retrospetiva em Vídeo

App de computador (Windows e Mac) que gera o **vídeo animado da retrospetiva da época** de um clube de Desbravadores, a partir dos dados do site do clube (Supabase), com as **fotos e os vídeos dos eventos** do ano e música à escolha.

- **Transferir:** [última versão](https://github.com/Dani77777777/retrospetiva-video/releases/latest) (Windows: `RetrospetivaVideo-Setup-x.y.z.exe`; Mac: `RetrospetivaVideo-x.y.z-mac-universal.dmg`)
- **Guia para os admins** (instalar, gerar o vídeo, fotos e IA): [GUIA-INSTALACAO.md](GUIA-INSTALACAO.md)

## O que faz

- Lê a retrospetiva da época (RPC `ranking_season_retrospective`) do site do clube. Só entra quem é da **coordenação** (`get_my_real_role() = 'coordenador'`). Épocas fechadas e a época aberta (esta com a marca **PROVISÓRIA**).
- Três versões: **horizontal** 1920×1080 (TV/projetor, 2–3 min, ou 3–5 min com fotos), **vertical** 1080×1920 (Reels/stories) e **vertical curto** (45–58 s, para o estado do WhatsApp). MP4 H.264 + AAC, 30 fps.
- Cenas com interruptores: Abertura, O clube em números, **O nosso ano** (fotos e vídeos dos eventos), Jogos, Recordes, Melhor de cada classe, Famílias, Pódio, **Direção do clube** e Fecho.
- Uma ou várias músicas do computador (MP3/M4A), pela ordem que quiseres e misturadas nas passagens, com entrada e saída suaves e, se quiseres, os cortes das cenas **acertados ao ritmo** da música. A lista fica lembrada neste computador, por clube (só o caminho dos ficheiros, a ordem e o ritmo).
- Pré-visualização na app e exportação com progresso e cancelar.
- Atualizações: automáticas no Windows; aviso de versão nova no Mac.

### "Direção do clube"

Cada pessoa da direção do ano com a foto de perfil e a função, e depois uma foto de grupo com os nomes:

- **Do site:** os mandatos do ano (`club_mandates`: Diretor, Vice-Diretor…) e os coordenadores que ainda não têm nenhum mandato registado. Se o clube não tiver essa tabela ou não houver mandatos nesse ano, os coordenadores (`profiles.role`). O admin pode tirar pessoas.
- **Do computador:** uma foto de grupo, mostrada inteira. Guarda-se só o caminho, por clube e por ano; nunca é enviada para o site.
- A cena aparece com uma das duas coisas ou com as duas; não entra no vertical curto. Teste: `node scripts/smoke-board.mjs`.

### "O nosso ano": fotos e vídeos dos eventos

As fotos e os vídeos vêm **só do computador** (ficheiros ou pastas; fotos JPG, PNG, WebP e HEIC do iPhone; vídeos MP4, MOV, M4V, 3GP, MKV, WebM e AVI, incluindo 4K HEVC e HDR). A app guarda apenas onde estão e o evento de cada um; nunca os envia para o site.

1. **Marcar eventos:** a app sugere o evento de cada foto pela data (EXIF ou, nas fotos do WhatsApp, a data no nome do ficheiro) e o admin confirma.
2. **Escolher para o vídeo:** a app dá uma nota a cada foto e pré-escolhe as melhores de cada evento; o admin revê sempre (ordem, capa, frase do evento).

**Vídeos.** Tudo com o ffmpeg que já vem com o Remotion (a app não instala nada):

- Ao importar: `ffprobe` (duração, tamanho com a rotação, som, data de gravação; no WhatsApp a data do nome) e uma miniatura.
- Análise: nitidez, luz e movimento ao longo do vídeo (2 amostras/s nos vídeos leves; nos 4K/HEVC só os fotogramas-chave, ~15× mais rápido) → o **melhor trecho** (6 s por omissão) e uma nota. A pré-seleção junta o melhor vídeo de cada evento (1 por omissão, nota ≥ 4).
- O admin pode mudar o trecho (editor com o vídeo original, linha do tempo e curva da análise), a duração (3–15 s) e ligar o **som do vídeo** (a música baixa para 20 % durante o trecho).
- Só os trechos escolhidos são convertidos, uma vez, para H.264 1080p a 30 fps (HDR convertido para BT.709), em `userData/videos-trechos`, e servidos pelo servidor local. Na cena, os vídeos ficam com a duração do trecho (as fotos é que esticam) e nunca são prolongados quando os cortes acertam ao compasso.
- Testes: `npm test` (`video.test.ts`, `ourYearLayout.test.ts`) e `node scripts/smoke-videos.mjs "<pasta>" [- música]` (importar, analisar, cortar, exportar).

A nota das fotos tem três níveis, à escolha:

| Nível | Onde corre | O que faz |
|---|---|---|
| **Básica** (sem IA) | No computador | Nitidez, exposição, fotos repetidas (dHash) e caras (MediaPipe BlazeFace). |
| **IA local** (Ollama) | No computador | Se o [Ollama](https://ollama.com) já estiver instalado com um modelo de visão, a IA dá uma nota de 1 a 10 e uma razão. A app **nunca instala** o Ollama nem descarrega modelos. |
| **IA na nuvem** | Anthropic (Claude), Google (Gemini) ou OpenAI (ChatGPT) | O mesmo, com a **chave de API do admin**. As fotos só saem do computador depois de o admin confirmar o aviso. |

Com IA, a nota final é 40 % da básica + 60 % da IA. Às IA vão só as fotos candidatas de cada evento, reduzidas (1024 px na nuvem, 768 px no Ollama) e **sem EXIF nem localização**. As chaves ficam cifradas no computador (safeStorage) e só o processo principal da app as lê; nunca vão para o repositório nem para os registos.

## Clubes

A lista de clubes vem de [`clubs/clubs.json`](clubs/clubs.json):

```json
[
  {
    "nome": "Desbravadores de …",
    "supabaseUrl": "https://xxxxxxxx.supabase.co",
    "anonKey": "eyJ…",
    "siteUrl": "clube.vercel.app",
    "logo": "clube.png",
    "fusoHorario": "Atlantic/Azores"
  }
]
```

`anonKey` é a chave **pública** (anon) do Supabase; **nunca** se usa a service role. `logo` (em `clubs/logos/`) e `fusoHorario` (para sugerir o evento das fotos; por omissão `Europe/Lisbon`) são opcionais. Na app, "Outro clube…" acrescenta um clube só nesse computador.

## Desenvolvimento

Precisa do Node.js 22+.

```sh
npm install
npm run dev          # app em modo de desenvolvimento (tem "Usar dados de exemplo" no login)
npm test             # testes (vitest)
npm run typecheck    # TypeScript
npm run lint         # oxlint (regra dos hooks do React)
```

Outros comandos:

- `npm run smoke`: teste da interface com o Playwright.
- `npm run smoke:entry`: entrar com a conta do site pelo link `retrospetiva-video://`, com o site e o Supabase simulados.
- `npm run test:ai`: testa a IA contra um **servidor falso** que imita as APIs do Ollama, da Anthropic, da Gemini e da OpenAI (`scripts/mock-ai.mjs`). Não instala nada e não usa chaves verdadeiras.
- `node scripts/smoke-ai.mjs "<pasta com fotos>"`: a IA de ponta a ponta na app, com o mesmo servidor falso.
- `node scripts/smoke-ouryear.mjs "<pasta com fotos>"`: importar, analisar e exportar um MP4 com fotos.
- `node scripts/smoke-music-memory.mjs`: as músicas continuam lá, pela mesma ordem, ao reabrir a app.
- `node scripts/smoke-music.mjs`: várias músicas (juntar, ordenar, tirar) com músicas geradas, e confirma a ordem no som exportado.
- `node scripts/smoke-videos.mjs "<pasta com fotos e vídeos>" [- música]`: o mesmo com vídeos (marca tudo no acampamento dos dados de exemplo, abre o editor do trecho, liga o som e exporta só a abertura e "O nosso ano").
- `npm run stills`: fotogramas de verificação em `exports/stills/` (`--portrait`, `--short`, `--fotos "<pasta>"`).
- `npm run bundle:remotion && npm run render:test`: exportação de teste.

Para testar com outros endereços de IA (ex.: o servidor falso), há as variáveis `RETRO_OLLAMA_URL`, `RETRO_ANTHROPIC_URL`, `RETRO_GEMINI_URL` e `RETRO_OPENAI_URL`.

### Instaladores e versões

- Local: `npm run dist:win` (NSIS x64) ou `npm run dist:mac` (dmg universal, assinatura ad-hoc).
- Versões: muda a `version` do `package.json`, faz commit e cria a tag `vX.Y.Z`. O GitHub Actions compila o Windows e o Mac e publica no Release; as apps instaladas veem a versão nova sozinhas.

## Licenças

O código desta app é MIT. O [Remotion](https://www.remotion.dev/) tem licença própria (gratuita para pessoas e organizações sem fins lucrativos): ver https://www.remotion.dev/license. Para as fotos HEIC usa-se o `libheif-js` (LGPL-3.0) e, para as caras, o MediaPipe (Apache-2.0).
