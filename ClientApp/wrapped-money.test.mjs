import test from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeWrappedSource,wrappedPrizeTotal,wrappedMoneyAmount} from './src/wrapped-model.js';

test('Prize total uses transfers instead of the sum of assigned prizes',()=>{
  const source=sanitizeWrappedSource({transferredTotal:25000.25,weeks:['S1'],teams:[{id:'a',name:'A',weeks:[{money:9000}]}]});
  assert.equal(wrappedPrizeTotal({},source),25000.25);
  assert.equal(wrappedPrizeTotal({prizeTotal:12345.67},source),12345.67);
  assert.equal(wrappedPrizeTotal({prizeTotal:0},source),0);
  assert.equal(wrappedPrizeTotal({prizeTotal:null},source),25000.25);
  assert.equal(source.transferredTotal,25000.25);
});
test('Missing transfer history never falls back to untransferred prizes',()=>{
  assert.equal(wrappedPrizeTotal({},sanitizeWrappedSource({weeks:[],teams:[]})),0);
  for(const value of [-1,NaN,Infinity,'2500',1e11])assert.equal(wrappedMoneyAmount(value),null);
  assert.equal(wrappedMoneyAmount(10.129),10.13);
});
