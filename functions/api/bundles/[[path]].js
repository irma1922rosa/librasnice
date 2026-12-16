export async function onRequestGet(context) {
  const pathParts = context.params.path || [];
  const relPath = Array.isArray(pathParts) ? pathParts.join("/") : String(pathParts);
  const targetUrl = `https://dicionario2.vlibras.gov.br/2018.3.1/WEBGL/${encodeURIComponent(relPath).replace(/%2F/g, "/")}`;

  const resp = await fetch(targetUrl, {
    cf: { cacheTtl: 86400, cacheEverything: true }
  });

  const headers = new Headers(resp.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Cache-Control", "public, max-age=86400");

  return new Response(resp.body, {
    status: resp.status,
    headers
  });
}
