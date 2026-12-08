import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { reportNameLayout, socialReportLayout, reportColumns, reportPalette, podiumGradientColors } from "./src/social-report.js";
import { copySocialReportImage } from "./src/report-clipboard.js";

const ctx = { font: "", measureText(value) { const size = Number(this.font.match(/(\d+)px/)?.[1] || 20); return { width: Array.from(value).length * size * .62 }; } };
const team = (name, index = 0) => ({ name, id: `t${index}`, weekPlace:index, weekGolfScore:"-6", weekPoints:500-index*20, total:1900-index*50, weekMoney:3000, totalMoney:15000 });

test("podium backgrounds are tinted gold, silver and bronze, with readable light text", () => {
  const rgb = hex => hex.match(/[\da-f]{2}/gi).map(n=>parseInt(n,16));
  const luminance = hex => rgb(hex).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
    .reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
  for(const mode of ["week","overall"]) {
    const gold=podiumGradientColors(1,mode),silver=podiumGradientColors(2,mode),bronze=podiumGradientColors(3,mode);
    assert.notDeepEqual(gold,silver);assert.notDeepEqual(silver,bronze);
    for(const shades of [gold,silver,bronze]) {
      assert.equal(shades.length,3);assert.notEqual(shades[0],shades[2]);
      for(const color of shades)assert.ok((luminance("#f3ebd4")+.05)/(luminance(color)+.05)>=4.5);
    }
    assert.ok(rgb(gold[0])[0]>rgb(gold[0])[1]&&rgb(gold[0])[1]>rgb(gold[0])[2]);
    assert.ok(rgb(bronze[0])[0]>rgb(bronze[0])[1]);
    const neutral=reportPalette(mode);
    assert.deepEqual(podiumGradientColors(null,mode),[neutral.podiumLight,neutral.panel,neutral.podiumShade]);
  }
});

test("overall uses graphite and silver while weekly stays green and the winner stays gold", () => {
  const weekly=reportPalette("week"),overall=reportPalette("overall");
  assert.equal(weekly.panel,"#0b2118");assert.equal(overall.panel,"#22272a");
  assert.notDeepEqual(weekly.background,overall.background);assert.notEqual(weekly.line,overall.line);
  assert.equal(overall.gold,weekly.gold);assert.equal(overall.text,weekly.text);
  for (const palette of [weekly,overall]) {
    assert.notEqual(palette.podiumLight,palette.panel);
    assert.notEqual(palette.podiumShade,palette.panel);
  }
  assert.equal(reportPalette("week").panel,weekly.panel);
});

test("long names wrap completely without ellipses or crossing their reserved score space", () => {
  for (const name of ["Las Estrellas Michelin", "Las Estrellas Michelin del Caribe y sus invitados", "UnNombreMuyLargoSinNingunEspacioParaSepararlo".repeat(3)]) {
    const data = {mode:"week",teams:Array.from({length:20},(_,i)=>team(name,i))};
    const layout = socialReportLayout(ctx,data);
    for (const item of [...layout.podium,...layout.rows]) {
      assert.equal(item.name.lines.join("").replace(/\s/g,""),name.toUpperCase().replace(/\s/g,""));
      ctx.font=`800 ${item.name.size}px Arial`;
      assert.ok(item.name.lines.every(line=>ctx.measureText(line).width<=item.name.width));
      assert.ok(item.height >= item.name.height + (item.header || 0) + (item.header ? 100 : 24));
    }
    assert.ok(layout.height > layout.listBottom);
  }
});

test("weekly and overall reports have independent metric columns and full roster layouts", () => {
  assert.deepEqual(reportColumns("week").map(c=>c.key),["weekGolfScore","weekPoints","weekMoney","totalMoney"]);
  assert.deepEqual(reportColumns("overall").map(c=>c.key),["total","totalMoney"]);
  for(const mode of ["week","overall"])for(const count of [0,1,2,3,14,20]) {
    const data={mode,teams:Array.from({length:count},(_,i)=>team("Equipo "+i,i))};
    const layout=socialReportLayout(ctx,data);
    assert.equal(layout.podium.length+layout.rows.length,count);
    assert.ok(Number.isFinite(layout.height));assert.equal(layout.width,1080);
  }
  const name=reportNameLayout(ctx,"Las Estrellas Michelin",300,46,30);
  assert.ok(name.lines.length>1);
});

test("clipboard write is registered before asynchronous image generation, one image per action", async () => {
  const calls=[];let image;
  class Item {constructor(types){this.types=types;}}
  const data={mode:"week"};
  const result=copySocialReportImage(data,{Item,render:async snapshot=>{calls.push("render");assert.equal(snapshot,data);return new Blob(["PNG"],{type:"image/png"});},
    clipboard:{write:items=>{calls.push("write");assert.equal(items.length,1);image=items[0].types["image/png"];return image;}}});
  assert.deepEqual(calls,["write"]);await result;
  assert.deepEqual(calls,["write","render"]);assert.equal((await image).type,"image/png");
  assert.throws(()=>copySocialReportImage(data,{clipboard:null,Item}),/HTTPS/);
  await assert.rejects(copySocialReportImage(data,{Item,render:async()=>{throw Error("logo failed");},clipboard:{write:items=>items[0].types["image/png"]}}),/logo failed/);
});

test("snapshot preserves computed shared awards and cannot change when the live state changes", () => {
  const source=readFileSync(new URL("../app.js",import.meta.url),"utf8");
  const teams=[{...team("Las Estrellas Michelin"),weekPoints:437.5,weekMoney:2400,shared:true}];
  const context=vm.createContext({window:{},state:{weekLimit:4},requireAdmin:()=>true,getWeek:()=>({week:4}),categoryLabel:()=>"A, B y C",weekDisplayName:()=>"Semana 4",prizePool:()=>6000,
    getReportTeams:()=>teams,sharedTieTeamIds:()=>["a","b"],structuredClone});
  const start=source.indexOf("window.getSocialReportData =");
  vm.runInContext(source.slice(start,source.indexOf("\n};",start)+3),context);
  const snapshot=context.window.getSocialReportData("week");
  teams[0].name="Changed after click";
  assert.equal(snapshot.teams[0].name,"Las Estrellas Michelin");assert.equal(snapshot.teams[0].shared,true);
  assert.equal(snapshot.teams[0].weekPoints,437.5);assert.equal(snapshot.teams[0].weekMoney,2400);
  assert.equal(context.window.getSocialReportData("wrong"),null);
  const app=readFileSync(new URL("./src/App.jsx",import.meta.url),"utf8");
  assert.doesNotMatch(app,/id="reportPreview"|id="reportExport"/);
  assert.match(app,/copyReport\("week"\)/);assert.match(app,/copyReport\("overall"\)/);
});
