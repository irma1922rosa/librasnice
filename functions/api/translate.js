function json(body, status = 200) {
  return Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
}

export async function onRequestPost({request}) {
  let text;
  try { ({text} = await request.json()); } catch { return json({error: 'Envie um texto válido.'}, 400); }
  if (typeof text !== 'string' || !text.trim() || text.length > 5000) return json({error: 'Texto vazio ou muito longo.'}, 400);
  try {
    // A tradução simples evita depender da API extra de análise de sentimentos.
    // O serviço upstream pode rejeitar (403) chamadas sem origem/referer de navegador.
    const response = await fetch('https://traducao2.vlibras.gov.br/translate', {
      method: 'POST', headers: {
        'Content-Type': 'application/json', 'Accept': 'application/json, text/plain',
        'Origin': 'https://vlibras.gov.br', 'Referer': 'https://vlibras.gov.br/',
        'User-Agent': 'Mozilla/5.0 (compatible; LibrasNice/2.0; +https://vlibras.gov.br/)'
      },
      body: JSON.stringify({text: text.trim()}), signal: AbortSignal.timeout(45000)
    });
    if (!response.ok) return json({error: `O tradutor do VLibras respondeu HTTP ${response.status}. Tente novamente.`}, response.status === 429 ? 429 : 502);
    const raw = await response.text();
    let payload = raw;
    try { payload = JSON.parse(raw); } catch { /* /translate também retorna texto puro */ }
    const gloss = typeof payload === 'string' ? payload : payload?.traducao ?? payload?.gloss ?? payload?.translation;
    if (typeof gloss !== 'string' || !gloss.trim() || /<\/?(?:html|body|!doctype)/i.test(gloss)) return json({error: 'Resposta inválida do tradutor do VLibras.'}, 502);
    return json({gloss: gloss.normalize('NFC').replace(/\s+/g, ' ').trim()});
  } catch { return json({error: 'Não foi possível alcançar o tradutor do VLibras. Tente novamente.'}, 502); }
}
