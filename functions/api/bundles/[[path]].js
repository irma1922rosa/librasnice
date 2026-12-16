export async function onRequestGet({params}) {
  let sign = Array.isArray(params.path) ? params.path.join('/') : String(params.path || '');
  // Pages já fornece os parâmetros decodificados. Não decodificar duas vezes (% é um sinal).
  sign = sign.normalize('NFC');
  if (!sign || sign.length > 180 || /[\/\\\x00-\x1f]/.test(sign) || sign === '..') return new Response('Sinal inválido', {status: 400});
  const target = `https://dicionario2.vlibras.gov.br/2018.3.1/WEBGL/${encodeURIComponent(sign)}`;
  try {
    const response = await fetch(target, {cf: {cacheTtl: 86400, cacheEverything: true}, signal: AbortSignal.timeout(45000)});
    if (!response.ok) return new Response('Sinal não disponível', {status: response.status === 404 ? 404 : 502});
    // Não encaminhar Content-Encoding/Length do upstream: fetch já descomprime a resposta.
    return new Response(response.body, {headers: {
      'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff'
    }});
  } catch { return new Response('Dicionário do VLibras indisponível', {status: 502}); }
}
