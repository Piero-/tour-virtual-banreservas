import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source=readFileSync(new URL("../app.js",import.meta.url),"utf8");
function fixture() {
  let instant="2026-12-08T20:00:00Z";
  class Clock extends Date { constructor(...args){super(...(args.length?args:[instant]));} }
  const teams=[{id:"a",name:"Alpha"},{id:"b",name:"Beta"}];
  const state={startDate:"2026-11-30",activeWeek:2,weekLimit:4,weeks:[
    {week:1,scores:{a:"-3",b:"-4"},points:{a:375,b:500},money:{a:1800,b:3000}},
    {week:2,scores:{a:"-5"},points:{a:500,b:0},money:{a:3000,b:0}},
    {week:3,scores:{a:"-2",b:"-3"},points:{a:375,b:500},money:{a:1800,b:3000}},
    {week:4,scores:{},points:{},money:{}},
  ]};
  const label={textContent:""},list={dataset:{},innerHTML:"",append(){}};
  const notices=[];
  const context=vm.createContext({Date:Clock,Intl,state,activeWeek:2,window:{},structuredClone,
    getActiveTeams:()=>teams,teamScoreForWeek:(id,week)=>week.points[id]||0,teamMoneyForWeek:(id,week)=>week.money[id]||0,
    teamPlaceForWeek:(id,week)=>Object.keys(week.scores).indexOf(id),teamGolfScoreForWeek:(id,week)=>week.scores[id]||"",
    requireAdmin:()=>true,categoryLabel:()=>"A, B y C",getWeek:()=>state.weeks[context.activeWeek-1],
    weekDisplayName:week=>`Semana ${typeof week==='number'?week:week.week}`,prizePool:()=>6000,sharedTieTeamIds:()=>[],
    showToast:message=>notices.push(message),MEDAL_TONES:["gold","silver","bronze"],
    document:{querySelector:()=>label,createElement:()=>({innerHTML:""})},els:{standingsList:list},normalizeTeamMembers:()=>({}),escapeHtml:value=>value,
    applyAutoWeekFromStartDate:()=>false,render:()=>{throw Error("Must not reset the selected week at the Wednesday rollover");},
  });
  for(const name of ["normalizeGolfScore","overallCutoffWeek","teamTotal","teamMoneyTotal","getReportTeams","renderStandings","checkAutoWeekSchedule"]) {
    const start=source.indexOf(`function ${name}(`);vm.runInContext(source.slice(start,source.indexOf("\n}",start)+2),context);
  }
  const start=source.indexOf("window.getSocialReportData =");vm.runInContext(source.slice(start,source.indexOf("\n};",start)+3),context);
  return {c:context,state,teams,label,list,notices,setClock:value=>{instant=value;}};
}

test("Tuesday partial scores keep overall on the last completed week; weekly scores stay live",()=>{
  const {c,state}=fixture();assert.equal(c.overallCutoffWeek(),1);
  const overall=c.window.getSocialReportData("overall");
  assert.equal(overall.weekLabel,"Semana 1");assert.equal(overall.teams[0].id,"b");
  assert.equal(overall.teams.find(t=>t.id==='a').total,375);assert.equal(overall.teams.find(t=>t.id==='a').totalMoney,1800);
  const weekly=c.window.getSocialReportData("week");assert.equal(weekly.weekLabel,"Semana 2");
  assert.equal(weekly.teams.find(t=>t.id==='a').weekPoints,500);
  assert.equal(c.teamTotal('a'),1250); // Full history used by archives is unchanged.
  c.activeWeek=1;state.activeWeek=1;assert.equal(c.window.getSocialReportData("overall").weekLabel,"Semana 1");
});

test("all active teams having a valid score completes the current week early, including E and zero",()=>{
  const {c,state}=fixture();
  for(const score of ['E','0','+1','-5']){state.weeks[1].scores.b=score;assert.equal(c.overallCutoffWeek(),2);}
  for(const score of ['',null,'TBD','abc']){state.weeks[1].scores.b=score;assert.equal(c.overallCutoffWeek(),1);}
  state.weeks[1].scores.b='E';state.weeks[1].scores.inactive=undefined;assert.equal(c.overallCutoffWeek(),2);
});

test("Wednesday closes automatically at midnight Dominican time, not UTC midnight",()=>{
  const {c,setClock}=fixture();
  setClock('2026-12-09T03:59:59Z');assert.equal(c.overallCutoffWeek(),1);
  setClock('2026-12-09T04:00:00Z');assert.equal(c.overallCutoffWeek(),2);
  const data=c.window.getSocialReportData('overall');assert.equal(data.weekLabel,'Semana 2');
  assert.equal(data.teams.find(t=>t.id==='a').total,875);assert.equal(data.teams.find(t=>t.id==='a').totalMoney,4800);
  setClock('2026-12-13T20:00:00Z');assert.equal(c.overallCutoffWeek(),2);
});

test("future completed rows do not count before their scheduled week; past and final weeks close normally",()=>{
  const {c,setClock,state}=fixture();assert.equal(c.overallCutoffWeek(),1);
  setClock('2026-12-14T20:00:00Z');assert.equal(c.overallCutoffWeek(),3);
  setClock('2026-12-23T04:00:00Z');assert.equal(c.overallCutoffWeek(),4);
  setClock('2027-01-01T20:00:00Z');assert.equal(c.overallCutoffWeek(),4);
  state.startDate='2027-02-01';assert.equal(c.overallCutoffWeek(),0);
});

test("no configured start date uses the selected current week and calendar Wednesday",()=>{
  const {c,state,setClock}=fixture();state.startDate='';
  assert.equal(c.overallCutoffWeek(),1);
  setClock('2026-12-09T04:00:00Z');assert.equal(c.overallCutoffWeek(),2);
});

test("without any completed week there is no mislabeled overall image; zero active teams never completes",()=>{
  const {c,state,setClock,teams,notices}=fixture();setClock('2026-12-01T20:00:00Z');state.weeks[0].scores={a:'-3'};
  assert.equal(c.overallCutoffWeek(),0);assert.equal(c.window.getSocialReportData('overall'),null);
  assert.match(notices[0],/semana completada/);
  teams.length=0;setClock('2026-12-09T04:00:00Z');assert.equal(c.overallCutoffWeek(),0);
});

test("an open page refreshes the official standings after the Wednesday boundary without changing selection",()=>{
  const {c,list,label,setClock}=fixture();c.renderStandings();
  assert.equal(list.dataset.completedWeek,'1');assert.match(label.textContent,/Semana 1/);
  setClock('2026-12-09T04:00:00Z');c.checkAutoWeekSchedule();
  assert.equal(list.dataset.completedWeek,'2');assert.match(label.textContent,/Semana 2/);assert.equal(c.activeWeek,2);
});
