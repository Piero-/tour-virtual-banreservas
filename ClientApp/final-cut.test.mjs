import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function domain(){const c=vm.createContext({});for(const name of ['normalizeGolfScore','golfScoreSortValue','normalizeOcrCards','normalizeRecordedHoleRows','normalizeFinalCards','finalFrontCut','planFinalScorecardImport']){const start=code.indexOf(`function ${name}(`);vm.runInContext(code.slice(start,code.indexOf('\n}',start)+2),c);}return c;}
const teams=Array.from({length:14},(_,i)=>({id:'t'+i,name:'Equipo '+i}));
function card(score){return {score:score===0?'E':String(score),holes:{16:0,17:0,18:0}};}
function week(){return {finalCards:Object.fromEntries(teams.map((team,i)=>[team.id,{front:card(i-9)}]))};}

function qualificationDomain(){
 const c=domain(),regular={week:1,scores:Object.fromEntries(teams.map(team=>[team.id,'E']))},final={week:2,finalCards:{}};
 Object.assign(c,{state:{weekLimit:2,weeks:[regular,final]},isFinalsWeek:w=>w.week===2,getActiveTeams:()=>teams,overallCutoffWeek:()=>1,teamTotal:(id,through)=>{assert.equal(through,1);return 1000-Number(id.slice(1))*50;}});
 const start=code.indexOf('function getFinalFrontCut(');vm.runInContext(code.slice(start,code.indexOf('\n}',start)+2),c);
 return {c,regular,final};
}
test('Qualification is the top ten overall through double-points week, before any final cards exist',()=>{
 const {c,regular,final}=qualificationDomain(),cut=c.getFinalFrontCut(final);
 assert.equal(cut.cutoffWeek,1);assert.deepEqual(JSON.parse(JSON.stringify(cut.qualified)),teams.slice(0,10).map(t=>t.id));
 final.finalCards.t13={front:card(-99),back:card(-99)};final.scores={t13:'-99'};
 assert.equal(c.getFinalFrontCut(final).signature,cut.signature,'Final scores cannot alter qualification');
 c.overallCutoffWeek=()=>0;delete regular.scores.t13;assert.equal(c.getFinalFrontCut(final),null);
 regular.scores.t13='E';assert.ok(c.getFinalFrontCut(final),'All scores close the double-points week early');
});
test('Pairings wait only for the ten qualified Front 9 cards, not the four eliminated teams',()=>{
 const {c,final}=qualificationDomain();Object.assign(c,{window:{},isAdminMode:()=>true,getWeek:()=>final,categoryLabel:()=> 'A',scorecardSeason:()=>':',appState:{activeCategory:'A'}});
 const start=code.indexOf('window.getFinalPairingsContext =');vm.runInContext(code.slice(start,code.indexOf('\n};',start)+3),c);
 for(let i=0;i<9;i++)final.finalCards['t'+i]={front:card(i-9)};
 assert.equal(c.window.getFinalPairingsContext(),null);
 final.finalCards.t9={front:card(0)};const pairs=c.window.getFinalPairingsContext();assert.equal(pairs.pairs.length,5);assert.equal(pairs.eliminatedCount,4);
 assert.equal(pairs.qualified.includes('t13'),false);assert.equal(pairs.qualified.length,10);
});
test('Cut waits for every active Front 9, then selects ten and pairs consecutive places',()=>{
 const c=domain(),w=week(),overall=teams.map(t=>t.id);delete w.finalCards.t13;assert.equal(c.finalFrontCut(w,teams,overall),null);
 w.finalCards.t13={front:card(4)};const cut=c.finalFrontCut(w,teams,overall);
 assert.equal(cut.qualified.length,10);assert.equal(cut.pairs.length,5);
 assert.deepEqual(JSON.parse(JSON.stringify(cut.pairs.map(pair=>pair.map(t=>t.place)))),[[1,2],[3,4],[5,6],[7,8],[9,10]]);
 assert.equal(cut.rows[10].qualified,false);
});
test('Front score, last three played holes, then overall prior to final decide the cut',()=>{
 const c=domain(),w=week();w.finalCards.t9.front=card(0);w.finalCards.t10.front=card(0);
 const overall=['t10','t9',...teams.map(t=>t.id).filter(id=>!['t10','t9'].includes(id))];
 let cut=c.finalFrontCut(w,teams,overall);assert.ok(cut.qualified.includes('t10'));assert.ok(!cut.qualified.includes('t9'));
 w.finalCards.t9.front.holes[18]=-1;cut=c.finalFrontCut(w,teams,overall);assert.ok(cut.qualified.includes('t9'));assert.ok(!cut.qualified.includes('t10'));
});
test('Corrections recompute the cut and signature; small fields still form valid pairs',()=>{
 const c=domain(),w=week(),overall=teams.map(t=>t.id),before=c.finalFrontCut(w,teams,overall);
 w.finalCards.t13.front=card(-20);const after=c.finalFrontCut(w,teams,overall);assert.notEqual(after.signature,before.signature);assert.equal(after.qualified[0],'t13');
 const small=c.finalFrontCut(w,teams.slice(0,5),overall);assert.equal(small.qualified.length,5);assert.equal(small.pairs[2].length,1);
});
test('Final import combines qualified teams without waiting for every Front 9 and rejects eliminated teams',()=>{
 const c=domain(),w={week:2,finalCards:{},scores:{},holeScores:{},ocrCards:{},paidTeamIds:['t13'],placements:Array(20).fill(null)};
 Object.assign(c,{window:{},HOLE_OPTIONS:Array.from({length:13},(_,i)=>({value:i-3})),requireAdmin:()=>true,appState:{activeCategory:'A'},activeWeek:2,scorecardSeason:()=>':',getWeek:()=>w,getActiveTeams:()=>teams,isFinalsWeek:()=>true,getFinalFrontCut:()=>({qualified:teams.slice(0,10).map(team=>team.id)}),renderPayments:()=>{},pruneScoreTiebreaks:()=>{},syncPlacementsFromScores:()=>{},renderPool:()=>{},renderPlacements:()=>{},renderStandings:()=>{},renderReport:()=>{},saveState:()=>null,adminToken:'test',showToast:()=>{}});
 const startHelper=code.indexOf('function importedRecordedHoles(');vm.runInContext(code.slice(startHelper,code.indexOf('\n}',startHelper)+2),c);
 const start=code.indexOf('window.applyScorecardImport =');vm.runInContext(code.slice(start,code.indexOf('\n};',start)+3),c);
 const context={category:'A',week:2,season:':'},entry=(id,part,score)=>({teamId:id,part,...card(score)});
 c.window.applyScorecardImport(context,[entry('t0','front',-9),entry('t0','back',-3)]);assert.equal(w.scores.t0,'-12');
 c.window.applyScorecardImport(context,teams.slice(1,10).map((team,i)=>entry(team.id,'front',i-8)));assert.equal(w.scores.t0,'-12');
 assert.throws(()=>c.window.applyScorecardImport(context,[entry('t13','back',4)]),/Top 10/);assert.equal(w.scores.t13,undefined);
 assert.throws(()=>c.window.applyScorecardImport(context,[entry('t13','front',-20)]),/Top 10/);assert.equal(w.scores.t13,undefined);
 assert.deepEqual(w.paidTeamIds,['t13']);
});
