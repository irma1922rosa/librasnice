import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSrt, parseTime, translationUnits, subtitleAt, createSubtitleReader, glossFromPayload} from '../src/srt.js';

test('mantém o tempo inicial, a lacuna e os acentos de um SRT com BOM/CRLF', () => {
  const cues = parseSrt('\uFEFF1\r\n00:00:01,250 --> 00:00:03,500\r\n<i>Olá, João!</i>\r\n\r\n2\r\n00:00:05,000 --> 00:00:06,000\r\nTudo bem?\r\n');
  assert.deepEqual(cues, [{startMs:1250,endMs:3500,text:'Olá, João!'}, {startMs:5000,endMs:6000,text:'Tudo bem?'}]);
  assert.equal(subtitleAt(cues, 1000), '');
  assert.equal(subtitleAt(cues, 3499), 'Olá, João!');
  assert.equal(subtitleAt(cues, 3500), '');
  assert.equal(subtitleAt(cues, 5500), 'Tudo bem?');
});

test('não perde legendas consecutivas sem linha vazia', () => {
  const cues = parseSrt('1\n00:00:01.000 --> 00:00:02.000\nCasa\n2\n00:00:03.000 --> 00:00:04.000\nEscola');
  assert.equal(cues.length, 2); assert.equal(cues[0].text, 'Casa'); assert.equal(cues[1].text, 'Escola');
});

test('rejeita tempos quebrados e arquivos vazios', () => {
  assert.throws(() => parseSrt('nenhuma legenda'));
  assert.throws(() => parseTime('00:99:05,000'));
  assert.throws(() => parseSrt('1\n00:00:05,000 --> 00:00:02,000\nCasa'));
  assert.equal(parseTime('27:00:01,5'), 97201500);
});

test('agrupa palavras para tradução e mantém o texto individual por tempo', () => {
  const cues = [{startMs:1000,endMs:1500,text:'Eu'}, {startMs:1500,endMs:2000,text:'estudo'}, {startMs:2000,endMs:2500,text:'Libras.'}, {startMs:5000,endMs:6000,text:'Olá!'}];
  const units = translationUnits(cues);
  assert.equal(units.length, 2); assert.equal(units[0].text, 'Eu estudo Libras.');
  assert.equal(units[0].endMs, 2500); assert.equal(subtitleAt(cues, 1700), 'estudo');
});

test('legendas sobrepostas não truncam a duração nem repetem o trecho de vídeo', () => {
  const cues = [{startMs:0,endMs:4000,text:'Uma frase inteira.'}, {startMs:2000,endMs:6000,text:'Outra frase.'}];
  const units = translationUnits(cues);
  assert.equal(units.length, 1); assert.equal(units[0].endMs,6000);
  assert.equal(subtitleAt(cues,2500),'Uma frase inteira.\nOutra frase.');
});

test('leitura sequencial e retorno ao início respeitam lacunas e sobreposições', () => {
  const cues = [{startMs:1000,endMs:3000,text:'Um'}, {startMs:2000,endMs:4000,text:'Dois'}, {startMs:5000,endMs:6000,text:'Três'}];
  const read=createSubtitleReader(cues);
  for (const time of [0,1000,2000,2500,3000,4000,5000,6000,1500]) assert.equal(read(time),subtitleAt(cues,time));
});

test('preserva glosas reais e recusa objetos/HTML no lugar da tradução', () => {
  assert.equal(glossFromPayload({traducao:'EU  1S_AJUDAR_2S AÇAÍ&FRUTA [PONTO]'}),'EU 1S_AJUDAR_2S AÇAÍ&FRUTA [PONTO]');
  assert.equal(glossFromPayload('CASA'),'CASA');
  assert.throws(() => glossFromPayload({error:'indisponível'}));
  assert.throws(() => glossFromPayload('<html>erro</html>'));
});
