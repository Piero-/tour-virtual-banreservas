import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createWrappedProject,createWrappedSlide,moveWrappedSlide,relativeScore,sanitizeWrappedSource,wrappedRankings,wrappedStats,wrappedTypography,WRAPPED_STORY_TYPES,WRAPPED_TYPES,wrappedStoryLines,wrappedHoles,WRAPPED_HOLE_TYPES} from './src/wrapped-model.js';
const source={id:'current',name:'Tour',category:'A',weeks:['S1','S2'],private:'secret',results:[
  {id:'a',name:'Las Estrellas Michelin',members:['private'],weeks:[{score:'-7',points:500,money:3000,place:1},{score:'E',points:200,money:0,place:4}]},
  {id:'b',name:'Brea',weeks:[{score:'-4',points:200,money:0,place:4},{score:'-7',points:500,money:3000,place:1}]},
  {id:'c',name:'Salva',weeks:[{score:'',points:0,money:0,place:null},{score:'-2',points:375,money:1800,place:2}]}]};
test('Scores distinguish unplayed from even par',()=>{assert.equal(relativeScore(''),null);assert.equal(relativeScore('E'),0);assert.equal(relativeScore('-7'),-7);assert.equal(relativeScore('oops'),null);});
test('Typography preserves old slides and bounds each independently editable size',()=>{assert.deepEqual(wrappedTypography({}),{title:100,body:100,kicker:100,data:100});assert.deepEqual(wrappedTypography({typography:{title:145,body:0,kicker:999,data:'huge'}}),{title:145,body:50,kicker:180,data:100});});
test('Three additional free story formats keep independent editable content',()=>{const clean=sanitizeWrappedSource(source);assert.equal(Object.keys(WRAPPED_STORY_TYPES).length,4);for(const type of ['story-impact','story-photo','story-sequence']){const slide=createWrappedSlide(type,clean);assert.ok(WRAPPED_TYPES[type]);assert.equal(slide.type,type);assert.ok(slide.enabled);assert.ok(slide.title.length<=120);assert.ok(slide.body.length<=360);assert.equal(slide.image,'');assert.deepEqual(wrappedTypography(slide),{title:100,body:100,kicker:100,data:100});}});
test('Story sequence preserves all written lines without fabricating or truncating text',()=>{assert.deepEqual(wrappedStoryLines(' Primero.\n\nSegundo.\r\n Tercero. '),['Primero.','Segundo.','Tercero.']);assert.deepEqual(wrappedStoryLines(''),[]);assert.equal(wrappedStoryLines('Sin saltos.').length,1);assert.equal(wrappedStoryLines(Array(12).fill('Historia').join('\n')).length,12);});
test('Six specific hole outcomes count each team hole once, not each scramble member',()=>{const data=structuredClone(source);data.results[0].weeks[0].holes=[{hole:1,delta:-2,strokes:1},{hole:2,delta:-1,strokes:3},{hole:3,delta:0,strokes:4},{hole:4,delta:2,strokes:6},{hole:5,delta:3,strokes:7}];const stats=wrappedStats(sanitizeWrappedSource(data));assert.equal(Object.keys(WRAPPED_HOLE_TYPES).length,6);for(const metric of Object.values(stats.holeMetrics)){assert.equal(metric.count,1);assert.equal(metric.knownHoles,5);assert.equal(metric.coveredRounds,1);assert.equal(metric.contributors[0].name,'Las Estrellas Michelin');}});
test('A missing card is unknown, and an old eagle is not necessarily a hole in one',()=>{const data=structuredClone(source);data.results[0].weeks[0].holes=[{hole:1,delta:-2}];const stats=wrappedStats(sanitizeWrappedSource(data));assert.equal(stats.holeMetrics.eagles.count,1);assert.equal(stats.holeMetrics.aces.knownHoles,0);assert.equal(stats.holeMetrics.aces.count,0);assert.equal(wrappedStats(sanitizeWrappedSource(source)).holeMetrics.pars.knownHoles,0);});
test('Hole snapshots remove duplicates and inconsistent stroke claims',()=>{assert.deepEqual(wrappedHoles([{hole:1,delta:0,strokes:1},{hole:1,delta:-2,strokes:1},{hole:19,delta:0}]),[{hole:1,delta:0,strokes:null}]);});
test('Money podium sorts earnings rather than points and preserves cents and tied ranks',()=>{const data=structuredClone(source);data.results[0].weeks.forEach(w=>w.money=0.1);data.results[1].weeks.forEach(w=>w.money=0.2);data.results[2].weeks.forEach(w=>w.money=0.2);const stats=wrappedStats(sanitizeWrappedSource(data));assert.equal(stats.money,1);assert.deepEqual(stats.moneyRanking.map(t=>t.moneyRank),[1,1,3]);assert.equal(stats.moneyRanking[2].id,'a');});
test('Snapshot excludes members, payments and private fields',()=>{const clean=sanitizeWrappedSource(source);assert.equal(clean.private,undefined);assert.equal(clean.teams[0].members,undefined);assert.equal(clean.teams[0].weeks[0].paid,undefined);});
test('Ranking preserves shared points and historical cutoff',()=>{const clean=sanitizeWrappedSource(source);assert.deepEqual(wrappedRankings(clean).map(t=>t.rank),[1,1,3]);assert.equal(wrappedRankings(clean,1)[0].id,'a');});
test('Real rounds, records, wins and consistency',()=>{const stats=wrappedStats(sanitizeWrappedSource(source));assert.equal(stats.rounds,5);assert.equal(stats.best,-7);assert.equal(stats.records.length,2);assert.equal(stats.winners.length,2);assert.equal(stats.consistent.length,2);assert.equal(stats.teams.find(t=>t.id==='c').played,1);});
test('Ten editable templates, distinct ids, no ambiguous quiz answer',()=>{const project=createWrappedProject(source);assert.equal(project.slides.length,10);assert.equal(new Set(project.slides.map(t=>t.id)).size,10);const quiz=project.slides.find(t=>t.type==='quiz');assert.ok(quiz.enabled);const leaders=wrappedRankings(project.source).filter(t=>t.rank===1);assert.equal(quiz.options.filter(name=>leaders.some(t=>t.name===name)).length,1);assert.equal(quiz.options[quiz.answer],leaders[0].name);});
test('No invented winners or quiz when empty',()=>{const clean=sanitizeWrappedSource({weeks:[],results:[]});assert.equal(wrappedStats(clean).best,null);assert.equal(wrappedStats(clean).winners.length,0);assert.equal(createWrappedSlide('quiz',clean).enabled,false);});
test('Slide reorder is immutable and bounded',()=>{const project=createWrappedProject(source),id=project.slides[1].id;const next=moveWrappedSlide(project,id,-1);assert.equal(next.slides[0].id,id);assert.notEqual(project.slides[0].id,id);assert.equal(moveWrappedSlide(project,project.slides[0].id,-1),project);});
test('Legacy bridge limits live history to completed weeks and excludes finance and members',()=>{
 const code=readFileSync(new URL('../app.js',import.meta.url),'utf8'),start=code.indexOf('window.getWrappedSources =');
 const archive={...structuredClone(source),id:'old',categoryId:'A',weeks:source.weeks.map(name=>({name})),snapshot:{secret:true}};
 const context=vm.createContext({window:{},requireAdmin:()=>true,overallCutoffWeek:()=>1,buildSeasonArchive:()=>structuredClone(archive),wrappedRecordedHoles:()=>[],appState:{activeCategory:'A',archives:[archive,{...archive,id:'other',categoryId:'C'}]}});
 vm.runInContext(code.slice(start,code.indexOf('\n};',start)+3),context);
 const summaries=JSON.parse(JSON.stringify(context.window.getWrappedSources()));
 assert.equal(summaries.length,2);assert.equal(summaries[0].weeks.length,1);assert.equal(summaries[1].weeks.length,2);assert.equal(summaries[0].results[0].weeks.length,1);assert.equal(summaries[0].snapshot,undefined);assert.equal(summaries[0].results[0].members,undefined);
});
test('Opening the creator cannot save or poll the underlying tour',async()=>{
 const code=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 const context=vm.createContext({IS_ROULETTE_PAGE:false,IS_WRAPPED_CREATOR:true});
 for(const name of ['saveState','pollForRemoteUpdates']){const start=code.indexOf(`${name==='pollForRemoteUpdates'?'async ':''}function ${name}(`);vm.runInContext(code.slice(start,code.indexOf('\n}',start)+2),context);}
 assert.equal(context.saveState(true),undefined);assert.equal(await context.pollForRemoteUpdates(),undefined);
});
test('Recorded hole bridge rejects stale scores and retains actual strokes when present',()=>{
 const code=readFileSync(new URL('../app.js',import.meta.url),'utf8'),context=vm.createContext({});
 for(const name of ['normalizeGolfScore','golfScoreSortValue','normalizeOcrCards','wrappedRecordedHoles']){const start=code.indexOf(`function ${name}(`);vm.runInContext(code.slice(start,code.indexOf('\n}',start)+2),context);}
 const week={scores:{a:'-2'},ocrCards:{a:{score:'-2',played:[[3,-2],[5,0],[18,0]],strokes:{3:1,5:4,18:4}}}};
 const holes=JSON.parse(JSON.stringify(context.wrappedRecordedHoles(week,'a')));assert.deepEqual(holes[0],{hole:3,delta:-2,strokes:1});
 week.scores.a='-3';assert.equal(context.wrappedRecordedHoles(week,'a').length,0);assert.equal(context.wrappedRecordedHoles(undefined,'a').length,0);
});
