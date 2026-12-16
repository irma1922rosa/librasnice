# LibrasNice

Envia um SRT e gera um MP4 H.264 com o avatar original do VLibras, gestos e
legendas sincronizados. A interface mostra **Enviar SRT** e, depois de gerar,
**Download Video**, sem prévia do vídeo.

## Atualizar o site

Leia `LEIA-ME_TERMUX.txt`. O script `atualizar-termux.sh` usa o login existente
do Git/GitHub CLI, confere o repositório de destino, preserva a pasta `.git` e se
recusa a sobrescrever uma árvore de trabalho com alterações pendentes.

```bash
unzip -o ~/storage/downloads/librasnice.zip -d ~/librasnice-corrigido
bash ~/librasnice-corrigido/atualizar-termux.sh
```

Para outro dono/nome: `bash atualizar-termux.sh USUARIO/REPOSITORIO`.

Cloudflare Pages: **None**, comando de build vazio, saída **.**, raiz do
repositório. Mantenha o projeto e o ramo de produção atuais. As Pages Functions
em `functions/api/` devem estar incluídas no deploy. Apenas copiar arquivos
estáticos para uma hospedagem sem Functions não ativa o tradutor.

## Correções

- O dicionário agora usa `/api/bundles/` no próprio domínio. O proxy incluído no
  ZIP antigo existia, mas o player continuava consultando a URL externa.
- O início e o fim são confirmados pelos eventos reais do Unity. Neste build,
  `isLoading` pode continuar verdadeiro durante os gestos: o contador de glosas
  confirma quando a fila de animações está pronta.
- Foram removidos os encerramentos arbitrários após 5–18 segundos que podiam
  cortar o download e a execução de sinais. Timeouts agora produzem um erro,
  sem reaproveitar uma imagem imóvel como se fosse uma interpretação.
- Cada frase é capturada inteira, com verificação de movimento no peito/braços.
  Só depois seus quadros são ajustados ao intervalo correspondente do SRT.
- Os quadros intermediários são JPEGs comprimidos. Não se mantém uma coleção
  de centenas de canvas RGBA grandes por frase na memória do celular.
- O arquivo final tem MP4/H.264 real. Não há fallback que simplesmente renomeie
  WebM como MP4. O contêiner e os metadados são validados antes do download.
- O muxer vem no ZIP, sem importação obrigatória de JavaScript de um CDN.
- O tempo inicial, as lacunas e o fim usam posições absolutas de quadros,
  evitando acumular arredondamentos em cada legenda. Saída: 480×854, 24 fps;
  a resolução temporal é de aproximadamente 42 ms.

## Sinais disponíveis

O APK anexado contém o player WebGL e um conjunto pequeno de sinais locais
(alfabeto, números, pontuação e recepção). Ele **não contém todos os sinais
do dicionário** dentro do instalador. Os sinais de palavras são baixados pelo
próprio VLibras conforme necessários.

Esta versão mantém esse funcionamento: usa o catálogo completo disponível no
serviço `dicionario2.vlibras.gov.br`, por intermédio das Pages Functions. A
listagem pública consultada em 16/12/2026, com 24.355 identificadores, está em
`catalogo-vlibras.json`, para referência. Essa listagem não é uma cópia de todas
as animações e não limita futuras atualizações do serviço. Não há chave de API.

Sinais próprios são usados quando disponíveis; nomes e termos sem sinal podem
ser soletrados pelo motor original. Não se fabricam gestos para palavras
ausentes. A qualidade linguística é a da tradução automática do VLibras.
O texto das legendas é encaminhado ao tradutor público para obter a glosa.

## Tempos e uso no celular

Use HTTPS e o Chrome atualizado. Mantenha a aba em primeiro plano e a tela
ligada; o site solicita Wake Lock quando disponível. Se a aba for escondida,
a geração é interrompida para impedir capturas incompletas.

Legendas normais são traduzidas por frase. Legendas divididas por palavra são
agrupadas em pequenos trechos para dar contexto à tradução, preservando o texto
e o instante individual de cada legenda na imagem final. Legendas sobrepostas
são interpretadas num só trecho e exibidas juntas durante a sobreposição.

Os gestos completos são ajustados ao tempo disponível. Frases muito longas em
intervalos muito curtos ficam aceleradas; nesse caso, aumente a duração do SRT.
Um SRT não contém áudio: o vídeo gerado é silencioso.

## Conferência

`exemplos/teste.srt` contém palavras/frases com sinais completos e lacunas.
Os testes de leitura de SRT e contratos das Functions rodam com Node:

```bash
npm test
```

Nesta entrega: 12 testes automatizados aprovados; geração testada no Chrome
com o player e o serviço real do VLibras. O SRT de exemplo produziu um MP4
H.264 de 14,000 s, 336 quadros, com movimento nos três trechos e sem quadros
brancos. O gravador alternativo de MP4 também foi conferido separadamente.

Os arquivos `.unityweb` originais estão comprimidos com Brotli. `_headers`
permite ao navegador descomprimi-los diretamente na Cloudflare Pages.
O maior arquivo tem menos de 25 MiB e dispensa Git LFS.

Créditos e origem dos componentes: `CREDITOS.txt`.
