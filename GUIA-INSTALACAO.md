# Guia da Retrospetiva em Vídeo

Para a coordenação do clube: como instalar a app, gerar o vídeo da retrospetiva e escolher as fotos e os vídeos dos eventos (com ou sem IA).

**Índice:** [1. Instalar](#1-instalar) · [2. Entrar](#2-entrar) · [3. Gerar o vídeo](#3-gerar-o-vídeo) · [4. Fotos e vídeos dos eventos](#4-fotos-e-vídeos-dos-eventos-o-nosso-ano) · [5. IA local (Ollama)](#5-ia-local-com-o-ollama) · [6. IA na nuvem](#6-ia-na-nuvem-claude-gemini-ou-chatgpt) · [7. Problemas comuns](#7-problemas-comuns)

---

## 1. Instalar

Transfere a versão mais recente em **https://github.com/Dani77777777/retrospetiva-video/releases/latest** (em "Assets").

No site do clube, em **Gestão → Ferramentas**, a coordenação também tem um cartão para a instalar e, depois de instalada, para a abrir.

### Windows

1. Transfere `RetrospetivaVideo-Setup-x.y.z.exe` e abre-o.
2. Pode aparecer um aviso azul **"O Windows protegeu o PC"** (a app não tem um certificado pago). Carrega em **Mais informações** e depois em **Executar mesmo assim**.
3. Segue o instalador. A app fica no menu Iniciar como **Retrospetiva em Vídeo**.

As atualizações são **automáticas**: quando há uma versão nova, a app descarrega-a e mostra um aviso para reiniciar.

### Mac

1. Transfere `RetrospetivaVideo-x.y.z-mac-universal.dmg` (serve para Macs Intel e Apple Silicon), abre-o e arrasta a app para **Aplicações**.
2. Como a app não é assinada pela Apple, o Mac vai dizer que "não pode ser aberta" ou que "está danificada". Para a desbloquear, abre o **Terminal** (Aplicações → Utilitários → Terminal), cola esta linha e carrega em Enter:

   ```sh
   xattr -cr /Applications/RetrospetivaVideo.app
   ```

3. Abre a app normalmente. É preciso repetir o passo 2 sempre que instalares uma versão nova.

No Mac as atualizações não são automáticas: quando há uma versão nova, a app mostra um aviso com o link para a transferir.

---

## 2. Entrar

**A partir do site do clube** (se o site tiver o cartão da app): em **Gestão → Ferramentas**, carrega em **Abrir a app**. A app pergunta "Entrar como …?" com o teu nome; confirma em **Entrar**. Não precisas de escolher o clube nem de escrever a palavra-passe. Se o nome não for o teu, carrega em **Não sou eu**.

**Diretamente na app:**

1. **Escolhe o clube.** Se o teu clube não estiver na lista, usa **Outro clube…** e preenche:
   - nome do clube e, se quiseres, o site e o logo;
   - **URL do Supabase** e **chave anon (pública)** do projeto do site do clube (no Supabase: Project Settings → API). **Nunca** uses a chave `service_role`.
2. **Entra** com o email e a palavra-passe da tua conta no site do clube. Só a **coordenação** pode gerar a retrospetiva.

A sessão fica guardada neste computador. Para trocar de conta, usa **Sair**.

---

## 3. Gerar o vídeo

1. **Época:** escolhe o ano. A época ainda aberta tem a marca "aberta" e o vídeo sai com a marca **PROVISÓRIA** (os dados ainda podem mudar). O vídeo final faz-se depois de a época fechar.
2. **Formato:**
   - **Horizontal**: TV e projetor (16:9), 2 a 3 minutos (3 a 5 com as fotos dos eventos).
   - **Vertical**: Reels e stories (9:16), as mesmas cenas.
   - **Vertical curto**: estado do WhatsApp, até 60 segundos (só abertura, números, pódio e fecho).
3. **Cenas:** liga ou desliga cada cena. **Esconder fotos (mostra as iniciais)** troca as fotos de perfil dos membros pelas iniciais.
4. **Direção do clube:** mostra a direção do ano, antes do fecho. Os nomes, as funções e as fotos de perfil vêm do site; tira o visto a quem não deve aparecer. Para juntar uma foto vossa em grupo, carrega em **Escolher foto de grupo…**. Se quiseres só essa, liga **Mostrar só a foto de grupo**. As funções (Diretor, Secretário…) são as registadas no site, em Membros → Gerir → Cargo; quem não tiver nenhuma aparece como "Coordenação".
5. **Música:** carrega em **Escolher música…** e escolhe um ou vários MP3 ou M4A do computador. A música entra e sai suavemente. Se uma não chegar para o vídeo todo, carrega em **+ Juntar música**: tocam umas a seguir às outras, e mudas a ordem a arrastar ou com as setas. Com **Sincronizar com o ritmo**, as trocas de cena caem no ritmo da música. Se as músicas não chegarem ao fim do vídeo, a app diz quanto falta e avisa antes de exportar. A app **lembra-se das músicas e da ordem** quando a voltas a abrir (cada clube tem as suas). Não mudes os ficheiros de sítio: se um desaparecer, a app avisa qual e basta juntá-lo outra vez.
6. **Pré-visualização:** vê o vídeo na app antes de exportar.
7. **Exportar MP4:** escolhe onde guardar. Demora alguns minutos (mais com fotos). Podes cancelar a qualquer momento.

Usa só músicas que o clube possa usar (por exemplo, músicas sem direitos de autor ou com autorização).

---

## 4. Fotos e vídeos dos eventos ("O nosso ano")

A cena **O nosso ano** mostra as melhores fotos e trechos de vídeo de cada evento da época, pela ordem do calendário. Vêm **só deste computador**: a app guarda apenas onde estão e nunca os envia para o site.

### Passo 1: marcar eventos

1. No separador **Fotos dos eventos**, carrega em **Importar pasta…** (ou **Importar ficheiros…**). Aceita fotos JPG, PNG, WebP e HEIC (iPhone) e vídeos MP4, MOV (iPhone), M4V, 3GP, MKV, WebM e AVI, incluindo 4K e HEVC. Os vídeos aparecem com ▶ e a duração.
2. A app sugere o evento de cada foto e vídeo pela data em que foi tirado. No WhatsApp, que perde essa informação, a app usa a data que vem no nome do ficheiro (ex.: `IMG-20261114-WA0201.jpg`, `VID-20261114-WA0007.mp4`).
3. Revê as sugestões e carrega em **Confirmar as N sugestões**, ou escolhe ficheiros e usa **Marcar como…**. Só entra no vídeo o que tem o evento confirmado.

Se mudares as fotos ou os vídeos de pasta, importa a pasta nova: a app volta a encontrá-los.

### Passo 2: escolher para o vídeo

1. Em **2. Escolher para o vídeo**, a app analisa as fotos no computador (nitidez, luz, fotos repetidas e caras) e os vídeos (nitidez, luz e movimento ao longo do vídeo, para achar o **melhor momento**).
2. Para cada evento, a app pré-escolhe as melhores fotos (por omissão 4, em **Fotos por evento no vídeo**), espalhadas pelo início, meio e fim do evento, e o melhor vídeo (por omissão 1, em **Vídeos por evento no vídeo**; um vídeo escuro ou tremido não entra sozinho).
3. **Revê sempre:**
   - clica numa candidata para a pôr no vídeo;
   - arrasta para mudar a ordem;
   - ★ marca a foto de capa do evento;
   - ✕ tira a foto do vídeo.
   As fotos tremidas, escuras, queimadas ou repetidas ficam em **Postas de parte**.
4. **Vídeos:** de cada vídeo entra só um **trecho** (por omissão 6 segundos, no melhor momento). No vídeo escolhido:
   - ✂ abre o editor do trecho: vês o vídeo, arrastas a janela amarela na linha do tempo (a linha dourada mostra onde o vídeo está melhor), escolhes a duração (3 a 15 s) e carregas em **Usar este trecho**;
   - 🔇/🔊 liga o **som do vídeo** (por omissão só se ouve a música; com o som ligado, a música baixa durante o trecho).
   Os outros vídeos do evento aparecem em **Vídeos**, pela nota do melhor momento.
5. **Frase do evento** (opcional): aparece no cartão do evento no vídeo. Podes escrevê-la ou, com IA, usar **Sugerir com IA**.

### Seleção automática: com ou sem IA

Em **Seleção automática** escolhes como a app dá a nota às fotos:

- **Básica**: sem IA, tudo neste computador. Já funciona bem para tirar as tremidas e as repetidas.
- **IA local (Ollama)**: uma IA corre neste computador e dá uma nota de 1 a 10 e uma razão a cada foto. As fotos não saem do computador. Ver a secção 5.
- **IA na nuvem**: o mesmo com o Claude, o Gemini ou o ChatGPT, com a tua chave. As fotos são enviadas para o serviço, **só depois de confirmares**. Ver a secção 6.

Com IA, carrega em **Avaliar N fotos com IA**. Só vão à IA as candidatas de cada evento (até 30). A nota final junta as duas (40 % básica + 60 % IA). Cada foto mostra a nota com ✦ e a razão da IA por baixo. Nos eventos em que já mexeste à mão, a escolha fica como estava; usa **Refazer a pré-seleção** para a refazer.

---

## 5. IA local com o Ollama

O [Ollama](https://ollama.com) é um programa grátis que corre modelos de IA **no próprio computador**. As fotos não saem dali. A app não o instala: se o quiseres usar, instala-o tu.

### Precisas de

- Um computador com **pelo menos 8 GB de memória**. Uma placa gráfica (NVIDIA) ou um Mac com chip Apple (M1 ou mais recente) torna-o muito mais rápido.
- Cerca de 4 GB livres no disco para o modelo.

### Instalar

1. Vai a **https://ollama.com/download** e instala o Ollama para o teu sistema.
2. Descarrega um **modelo que veja fotos**. Na janela do Ollama, escolhe o modelo e escreve uma mensagem para ele se descarregar; ou abre o Terminal (Mac) ou a Linha de comandos (Windows) e escreve:

   ```sh
   ollama pull qwen2.5vl:3b
   ```

   Que modelo escolher:
   - **8 GB de memória** ou uma placa gráfica com 4 GB: `qwen2.5vl:3b` (cerca de 3 GB). Foi o modelo testado com a app.
   - **16 GB ou mais**: um modelo maior dá razões e frases melhores, por exemplo `qwen2.5vl:7b` ou `gemma3:12b`.
3. Deixa o Ollama aberto (no Windows fica um ícone ao pé do relógio).
4. Na app, em **Seleção automática**, escolhe **IA local (Ollama)** e o modelo. Se a opção estiver desativada, carrega em **Verificar outra vez**.

### Dicas

- No primeiro pedido, o modelo demora uns 20 segundos a carregar; depois, cada foto leva alguns segundos com placa gráfica e um minuto ou mais sem ela.
- Com pouca memória, **fecha o browser** e outros programas enquanto a IA avalia. Se aparecer "O Ollama ficou sem memória", fecha programas e tenta outra vez, ou usa um modelo mais pequeno.
- No fim de cada avaliação, a app tira o modelo da memória para libertar o computador para a exportação.
- Os modelos pequenos são bons a separar as fotos boas das más, mas as razões são simples e as frases do evento podem sair fracas ou "à brasileira": revê-as sempre.

---

## 6. IA na nuvem (Claude, Gemini ou ChatGPT)

Dá os melhores resultados, sem precisar de um computador potente. As fotos vão para o serviço escolhido, **reduzidas e sem localização nem outros dados da câmara**, e só depois de confirmares o aviso "As fotos vão ser enviadas para…".

### Arranjar uma chave de API

| Serviço | Onde criar a chave |
|---|---|
| **Claude** (Anthropic) | https://platform.claude.com/settings/keys |
| **Gemini** (Google) | https://aistudio.google.com/apikey |
| **ChatGPT** (OpenAI) | https://platform.openai.com/api-keys |

A conta da API é diferente da assinatura do chat (ex.: ter o ChatGPT Plus não dá acesso à API). É preciso ativar a faturação ou comprar créditos na página do serviço.

> **Importante:** usa a chave de um **plano pago**. Nas versões grátis, o serviço pode usar as fotos para treinar a IA, e estas fotos têm jovens do clube.

### Na app

1. Em **Seleção automática**, escolhe **IA na nuvem** e o serviço.
2. Cola a chave e carrega em **Guardar e testar**. A app testa a chave pedindo só a lista de modelos (não envia fotos) e guarda-a **cifrada neste computador**. Para a tirar, usa **Apagar chave**.
3. Escolhe o modelo. A app sugere um; podes escolher outro da lista da tua conta (os mais pequenos, como o Claude Haiku, o Gemini Flash-Lite ou os "mini", são mais baratos).
4. Carrega em **Avaliar N fotos com IA**, lê o aviso e carrega em **Enviar e avaliar**.

### Quanto custa

Cada foto custa normalmente **uns cêntimos ou menos**, conforme o modelo. Um ano com 10 eventos e 30 candidatas por evento (300 fotos) fica, em geral, entre alguns cêntimos e alguns euros. Confirma o preço do modelo na página do serviço. Podes cancelar a avaliação a qualquer momento.

---

## 7. Problemas comuns

| Problema | O que fazer |
|---|---|
| Não consigo entrar | Confirma o email e a palavra-passe no site do clube. Só a coordenação entra. |
| "Não consegui entrar com a conta do site" | O pedido do site só serve durante 2 minutos e uma vez. Carrega outra vez em **Abrir a app** no site, ou entra com o email e a palavra-passe. |
| A época não aparece | A retrospetiva só existe para épocas com dados no ranking do site. |
| A exportação é lenta | É normal demorar vários minutos, sobretudo com fotos e vídeos. Fecha outros programas. |
| "A preparar os vídeos…" demora | A app converte só os trechos escolhidos, uma vez. Nos vídeos 4K de telemóvel pode levar uns segundos por trecho; depois fica guardado. |
| "Este computador não consegue mostrar este vídeo aqui" | Acontece com alguns vídeos HEVC em computadores sem descodificação por hardware. Escolhe o trecho pelas imagens da linha do tempo: no vídeo final fica igual. |
| Uma foto aparece "em falta" | O ficheiro mudou de sítio ou foi apagado. Importa outra vez a pasta onde está agora. |
| "A IA parou: … recusou a chave" | A chave está errada, foi apagada ou não tem permissão. Apaga-a e cria uma nova. |
| "… não tem saldo ou créditos" | Ativa a faturação ou compra créditos na página do serviço. |
| "… está a limitar os pedidos" | Fizeste muitos pedidos seguidos. Espera uns minutos e carrega outra vez em **Avaliar**; as fotos já avaliadas ficam guardadas. |
| A opção IA local está desativada | O Ollama não está aberto ou não tem um modelo que veja fotos (ver a secção 5). |
| "O Ollama ficou sem memória" | Fecha o browser e outros programas, ou usa um modelo mais pequeno. |
| No Mac: "a app está danificada" | Corre o comando `xattr -cr` da secção 1. |

Dúvidas ou erros: abre um "issue" em https://github.com/Dani77777777/retrospetiva-video/issues.
