import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const source=readFileSync(new URL("../app.js",import.meta.url),"utf8");
function fixture() {
  const teams=["a","b","c","d"].map(id=>({id,name:id}));
  const context=vm.createContext({defaultTeams:teams,state:{teamCount:4,weekLimit:3},MAX_TEAMS:4,
    getActiveTeams:()=>teams,getActiveTeamIds:()=>new Set(teams.map(t=>t.id)),requireAdmin:()=>true,
    renderPool(){},renderPlacements(){},renderStandings(){},renderReport(){},saveState(){},prizePool:()=>6000});
  vm.runInContext(source.split("\n")[0],context);
  for(const name of ["normalizeGolfScore","normalizeScoreTiebreaks","golfScoreSortValue","tiedTeamIdsForScore",
    "normalizeOcrCards","ocrCountbackGroup","compareLastHoles","unresolvedTiedTeamIds","sharedTieTeamIds",
    "pruneScoreTiebreaks","syncPlacementsFromScores","updateScoreTiebreak","teamScoreForWeek","teamPlaceForWeek",
    "teamMoneyForWeek","isDoublePointsWeek","prizeForPlace"]) {
    const start=source.indexOf(`function ${name}(`);
    vm.runInContext(source.slice(start,source.indexOf("\n}",start)+2),context);
  }
  const week={week:1,scores:{a:"-6",b:"-6",c:"-4",d:"-2"},placements:["a","b","c","d"],holeScores:{},scoreTiebreaks:{}};
  return {context,week};
}

test("explicit total tie pools occupied prizes and points, preserving the next place",()=>{
  const {context:c,week:w}=fixture();c.updateScoreTiebreak(w,"a","shared");
  assert.equal(w.scoreTiebreaks.a,"shared");assert.equal(w.scoreTiebreaks.b,"shared");
  for(const id of ["a","b"]) {
    assert.equal(c.teamScoreForWeek(id,w),437.5);assert.equal(c.teamMoneyForWeek(id,w),2400);
    assert.equal(c.teamPlaceForWeek(id,w),0);
  }
  assert.equal(c.teamPlaceForWeek("c",w),2);assert.equal(c.teamScoreForWeek("c",w),265);
  assert.equal(c.teamMoneyForWeek("c",w),1200);
  w.week=2;assert.equal(c.teamScoreForWeek("a",w),875);
});

test("three-way ties and ties crossing the last prize slot split only their occupied places",()=>{
  const {context:c,week:w}=fixture();w.scores.c="-6";c.updateScoreTiebreak(w,"b","shared");
  for(const id of ["a","b","c"]){assert.equal(c.teamScoreForWeek(id,w),380);assert.equal(c.teamMoneyForWeek(id,w),2000);}
  w.scoreTiebreaks={};w.scores={a:"-8",b:"-7",c:"-6",d:"-6"};c.updateScoreTiebreak(w,"c","shared");
  for(const id of ["c","d"]){assert.equal(c.teamScoreForWeek(id,w),232.5);assert.equal(c.teamMoneyForWeek(id,w),600);assert.equal(c.teamPlaceForWeek(id,w),2);}
  assert.equal(c.teamMoneyForWeek("a",w),3000);assert.equal(c.teamMoneyForWeek("b",w),1800);
});

test("sharing survives saved-state normalization; clearing or correcting a tie restores ordinary awards",()=>{
  const {context:c,week:w}=fixture();c.updateScoreTiebreak(w,"a","shared");
  w.scoreTiebreaks=c.normalizeScoreTiebreaks(JSON.parse(JSON.stringify(w.scoreTiebreaks)));
  assert.equal(c.teamScoreForWeek("a",w),437.5);
  c.updateScoreTiebreak(w,"b","1");assert.equal(w.scoreTiebreaks.a,undefined);
  assert.equal(c.teamScoreForWeek("b",w),500);assert.equal(c.teamMoneyForWeek("b",w),3000);
  c.updateScoreTiebreak(w,"a","shared");w.holeScores.a={18:-1};c.pruneScoreTiebreaks(w);
  assert.deepEqual(Object.keys(w.scoreTiebreaks),[]);assert.equal(c.sharedTieTeamIds(w,"a").length,0);
});

test("ordinary unresolved ties keep their original separate awards; no sharing is implicit",()=>{
  const {context:c,week:w}=fixture();
  assert.equal(c.teamScoreForWeek("a",w),500);assert.equal(c.teamScoreForWeek("b",w),375);
  assert.equal(c.teamMoneyForWeek("a",w),3000);assert.equal(c.teamMoneyForWeek("b",w),1800);
  c.prizePool=()=>1;w.scores.c="-6";c.updateScoreTiebreak(w,"a","shared");
  const payouts=["a","b","c"].map(id=>c.teamMoneyForWeek(id,w));
  assert.ok(payouts.every(n=>n===payouts[0]));
  const pool=[0,1,2].reduce((sum,index)=>sum+c.prizeForPlace(index,w),0);
  assert.ok(payouts.reduce((a,b)=>a+b,0)<=pool);
  assert.ok(pool-payouts.reduce((a,b)=>a+b,0)<.03);
});

test("leaving a shared tie keeps the remaining tied teams contiguous",()=>{
  const {context:c,week:w}=fixture();w.scores.c="-6";c.updateScoreTiebreak(w,"a","shared");
  c.updateScoreTiebreak(w,"b","");
  assert.equal(w.placements.slice(0,3).join(","),"a,c,b");
  assert.equal(c.teamPlaceForWeek("a",w),0);assert.equal(c.teamPlaceForWeek("c",w),0);
  assert.equal(c.teamScoreForWeek("a",w),437.5);assert.equal(c.teamMoneyForWeek("c",w),2400);
  assert.equal(c.teamScoreForWeek("b",w),265);
});
