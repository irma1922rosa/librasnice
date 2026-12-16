# LibrasNice

Conversor de legendas `.srt` para vídeo `.mp4` em Libras sincronizado (baseado no player WebGL do VLibras + catálogo completo de sinais).

## Publicar no GitHub pelo Termux

```bash
unzip librasnice.zip -d librasnice
cd librasnice
git init
git add .
git commit -m "Initial commit librasnice"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/librasnice.git
git push -u origin main
```

## Publicar na Cloudflare Pages (`librasnice.pages.dev`)

1. No painel da Cloudflare Pages, conecte o repositório `librasnice`.
2. **Framework preset:** `None`
3. **Build command:** *(deixe vazio)*
4. **Build output directory:** `/` (ou `.`)
5. Faça o deploy. As Cloudflare Pages Functions em `functions/api/` fazem o proxy automático para tradução e download de todos os sinais do VLibras sem bloqueio de CORS.
