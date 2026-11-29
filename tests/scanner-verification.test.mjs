import {test} from 'node:test';import assert from 'node:assert/strict';import {verifyMatch} from '../private-scanner/verify-match.mjs';
const rows=[{card:{id:'ven-107-166',name:'Decree of Discord'},similarity:.90},{card:{id:'ven-020-166',name:'Primordial Roar'},similarity:.85}];
test('rejects artwork-only false positive',()=>assert.equal(verifyMatch({title:'',footer:''},rows),null));
test('exact title overrides wrong higher art score',()=>assert.equal(verifyMatch({title:'Primordial Roar'},rows)?.card.name,'Primordial Roar'));
test('rejects contradictory title and footer',()=>assert.equal(verifyMatch({title:'Primordial Roar',footer:'VEN-107/166'},rows),null));
test('accepts corroborated exact printing',()=>assert.equal(verifyMatch({title:'Primordial Roar',footer:'VEN-020/166'},rows)?.card.id,'ven-020-166'));
test('rejects ambiguous variants without footer',()=>assert.equal(verifyMatch({title:'Primordial Roar'},[...rows,{card:{id:'ven-020a-166',name:'Primordial Roar'},similarity:.83}]),null));
