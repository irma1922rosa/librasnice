import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestPost} from '../functions/api/translate.js';
import {onRequestGet} from '../functions/api/bundles/[[path]].js';
const request = text => new Request('https://example.com/api/translate', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({text})});

test('tradução aceita texto puro retornado pela API e preserva o significado da glosa', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url,'https://traducao2.vlibras.gov.br/translate');
    assert.deepEqual(JSON.parse(options.body),{text:'Eu ajudo você.'});
    assert.equal(options.headers.Origin,'https://vlibras.gov.br');
    assert.equal(options.headers.Referer,'https://vlibras.gov.br/');
    assert.match(options.headers['User-Agent'],/LibrasNice/);
    return new Response('EU 1S_AJUDAR_2S [PONTO]',{headers:{'Content-Type':'text/html'}});
  });
  const response = await onRequestPost({request:request('Eu ajudo você.')});
  assert.equal(response.status,200); assert.deepEqual(await response.json(),{gloss:'EU 1S_AJUDAR_2S [PONTO]'});
});

test('JSON estruturado também é aceito, falhas não viram português em caixa alta', async t => {
  t.mock.method(globalThis,'fetch',async()=>Response.json({traducao:'GOSTAR ESTUDAR'}));
  assert.deepEqual(await (await onRequestPost({request:request('Gosto de estudar.')})).json(),{gloss:'GOSTAR ESTUDAR'});
  globalThis.fetch = async()=>new Response('erro',{status:503});
  const response=await onRequestPost({request:request('Casa')});
  assert.equal(response.status,502); assert.match((await response.json()).error,/503/);
});

test('texto inválido não é encaminhado ao serviço externo', async t => {
  const stub=t.mock.method(globalThis,'fetch',async()=>{throw new Error('não deveria chamar');});
  assert.equal((await onRequestPost({request:request('')})).status,400);
  assert.equal(stub.mock.callCount(),0);
});

test('proxy codifica acentos e &, preserva os bytes e limpa cabeçalhos de compressão', async t => {
  const data=new TextEncoder().encode('UnityFS\0teste');
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'https://dicionario2.vlibras.gov.br/2018.3.1/WEBGL/A%C3%87A%C3%8D%26FRUTA');
    return new Response(data,{headers:{'Content-Encoding':'gzip','Content-Length':'999'}});
  });
  const response=await onRequestGet({params:{path:['AÇAÍ&FRUTA']}});
  assert.equal(response.status,200); assert.deepEqual(new Uint8Array(await response.arrayBuffer()),data);
  assert.equal(response.headers.get('Content-Encoding'),null); assert.equal(response.headers.get('Content-Length'),null);
});

test('um sinal ausente continua sendo 404 e um caminho externo é recusado', async t => {
  t.mock.method(globalThis,'fetch',async(_url,options)=>{
    assert.equal(options.headers.Origin,'https://vlibras.gov.br');
    assert.equal(options.headers.Referer,'https://vlibras.gov.br/');
    assert.match(options.headers['User-Agent'],/LibrasNice/);
    return new Response('não existe',{status:404});
  });
  assert.equal((await onRequestGet({params:{path:['NOME_DESCONHECIDO']}})).status,404);
  assert.equal((await onRequestGet({params:{path:['..','fora']}})).status,400);
});
