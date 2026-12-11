import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {finalCardPart,scorecardDuplicateTeams} from './src/scorecard-final.js';
import {validateVisionCard} from './src/scorecard-vision.js';
const code=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function domain(){const context=vm.createContext({});for(const name of ['normalizeGolfScore','golfScoreSortValue','normalizeOcrCards','normalizeRecordedHoleRows','normalizeFinalCards','planFinalScorecardImport']){const start=code.indexOf(`function ${name}(`);vm.runInContext(code.slice(start,code.indexOf('\n}',start)+2),context);}return context;}
function half(part,score=-3){const start=part==='front'?1:10;const played=Array.from({length:9},(_,i)=>[start+i,i<Math.abs(score)?Math.sign(score):0]);return {teamId:'a',part,score:score===0?'E':String(score),holes:{16:0,17:0,18:0},played,readings:played.map(([hole,delta])=>({hole,delta,par:4,strokes:4+delta,played:true,source:'ocr',verified:true}))};}
test('Front and back are inferred from real numbered holes; complementary halves are not duplicates',()=>{
 const front=half('front'),back=half('back');delete front.part;delete back.part;
 assert.equal(finalCardPart(front),'front');assert.equal(finalCardPart(back),'back');
 assert.equal(scorecardDuplicateTeams([front,back],true).size,0);
 assert.ok(scorecardDuplicateTeams([front,back],false).has('a'));
 assert.ok(scorecardDuplicateTeams([front,front],true).has('a'));
 assert.ok(scorecardDuplicateTeams([front,{teamId:'a',part:'full'}],true).has('a'));
});
test('A single half persists without ranking; both orders and one batch produce the same full score',()=>{
 const c=domain();
 for(const order of [['front','back'],['back','front']]){
  const first=c.planFinalScorecardImport({},[half(order[0])]);assert.equal(first.entries.length,0);assert.equal(first.pending,1);
  const persisted=JSON.parse(JSON.stringify(first.parts));const second=c.planFinalScorecardImport({finalCards:persisted},[half(order[1])]);
  assert.equal(second.entries[0].score,'-6');assert.equal(second.entries[0].played.length,18);assert.equal(second.entries[0].readings.length,18);
 }
 const both=c.planFinalScorecardImport({},[half('front'),half('back')]);assert.equal(both.entries.length,1);assert.equal(both.entries[0].score,'-6');assert.equal(both.pending,0);
});
test('Replacing a half recomputes rather than double-counts; full cards clear partial history',()=>{
 const c=domain(),saved=c.planFinalScorecardImport({},[half('front'),half('back')]);
 const next=c.planFinalScorecardImport({finalCards:saved.parts},[half('front',-2)]);assert.equal(next.entries[0].score,'-5');
 const full=c.planFinalScorecardImport({finalCards:saved.parts},[{teamId:'a',part:'full',score:'-8'}]);assert.equal(full.entries[0].score,'-8');assert.equal(full.parts.a,undefined);
 assert.throws(()=>c.planFinalScorecardImport({},[half('front'),half('front')]),/mismo tramo/);
 assert.throws(()=>c.planFinalScorecardImport({},[{...half('back'),part:'front'}]),/no corresponden/);
});
test('Manual half totals remain editable and final tiebreak uses the back-nine card',()=>{
 const c=domain(),front=half('front'),back=half('back');front.score='-7';back.holes={16:-1,17:0,18:1};
 const result=c.planFinalScorecardImport({},[front,back]).entries[0];assert.equal(result.score,'-10');assert.equal(result.holes[16],-1);assert.equal(result.holes[18],1);
});
test('Vision supports front-only and back-only tables without shifting actual hole numbers',()=>{
 for(const part of ['front','back']){
  const entry=half(part),map=new Map(entry.played),strokes=Array.from({length:18},(_,i)=>map.has(i+1)?4+map.get(i+1):null);
  const card=validateVisionCard({par:Array(18).fill(4),groups:[{names:['A','B','C'],strokes,gross:33,out:part==='front'?33:null,in:part==='back'?33:null,relative:-3,uncertain:false}]})[0];
  assert.equal(card.score,'-3');assert.equal(card.issue,'');assert.equal(card.played[0][0],part==='front'?1:10);
 }
});
test('Import bridge saves a pending half, survives reload, then assigns the combined result and all holes',()=>{
 const c=domain(),week={scores:{},holeScores:{},ocrCards:{},holeRecords:{}};
 Object.assign(c,{window:{},HOLE_OPTIONS:Array.from({length:13},(_,i)=>({value:i-3})),requireAdmin:()=>true,appState:{activeCategory:'A'},activeWeek:6,scorecardSeason:()=>':',getWeek:()=>week,getActiveTeams:()=>[{id:'a'}],isFinalsWeek:()=>true,getFinalFrontCut:()=>({qualified:['a']}),renderPayments:()=>{},pruneScoreTiebreaks:()=>{},syncPlacementsFromScores:()=>{},renderPool:()=>{},renderPlacements:()=>{},renderStandings:()=>{},renderReport:()=>{},saveState:()=>null,adminToken:'test',showToast:()=>{}});
 for(const name of ['recordedRowsFromOcr','normalizeHoleRecordMap','teamRecordedHoles','importedRecordedHoles','syncRecordedTiebreakHoles']){const start=code.indexOf(`function ${name}(`);vm.runInContext(code.slice(start,code.indexOf('\n}',start)+2),c);}
 const start=code.indexOf('window.applyScorecardImport =');vm.runInContext(code.slice(start,code.indexOf('\n};',start)+3),c);
 const context={category:'A',week:6,season:':'};
 c.window.applyScorecardImport(context,[half('front')]);assert.equal(week.scores.a,undefined);assert.equal(week.finalCards.a.front.score,'-3');
 week.finalCards=JSON.parse(JSON.stringify(week.finalCards));
 c.window.applyScorecardImport(context,[half('back')]);assert.equal(week.scores.a,'-6');assert.equal(week.ocrCards.a.played.length,18);assert.equal(week.holeRecords.a.filter(row=>row.played&&row.verified).length,18);
});
