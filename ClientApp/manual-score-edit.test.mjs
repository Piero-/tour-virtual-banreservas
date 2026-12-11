import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
class Element {
  constructor(tag) { this.tagName = tag; this.children = []; this.listeners = {}; this.attributes = {}; this.scrollTop = 0; this.scrollLeft = 0; this.classList = { add() {}, remove() {} }; }
  append(...children) { this.children.push(...children); }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  fire(type, extra = {}) { for (const listener of this.listeners[type] || []) listener({ preventDefault() {}, ...extra }); }
  scrollTo(options) { if (options.top !== undefined) this.scrollTop = options.top; if (options.left !== undefined) this.scrollLeft = options.left; this.lastScroll = options; this.fire("scroll"); }
  showModal() {}
  close() { this.closed = true; }
}
function editor() {
  const body = new Element("body");
  let saves = 0;
  const context = vm.createContext({
    document: { body, createElement: tag => new Element(tag) }, requireAdmin: () => true,
    getTeam: () => ({ name: "OCR team" }), getFinalFrontCut:()=>null, pruneScoreTiebreaks() {}, syncPlacementsFromScores() {},
    renderPool() {}, renderPlacements() {}, renderStandings() {}, renderReport() {}, saveState: () => saves++,
  });
  const options = source.indexOf("const HOLE_OPTIONS =");
  vm.runInContext(source.slice(options, source.indexOf("\n];", options) + 3), context);
  for (const name of ["normalizeGolfScore","golfScoreSortValue","normalizeOcrCards","normalizeRecordedHoleRows","recordedRowsFromOcr","normalizeHoleRecordMap","teamRecordedHoles","preserveRecordedHoles","recordManualTiebreakHoles", "updateTeamGolfScore", "openHoleScores"]) {
    const start = source.indexOf(`function ${name}(`);
    vm.runInContext(source.slice(start, source.indexOf("\n}", start) + 2), context);
  }
  const week = { scores: { a: "-6", b: "-6" }, holeScores: { a: {16:0,17:-1,18:0} }, ocrCards: { a: {score:"-6",played:[[16,-2],[17,-2],[18,-2]]}, b: {score:"-6"} } };
  context.openHoleScores(week, "a", {});
  const modal = body.children[0], wheels = modal.children.filter(el => el.className === "hole-score-wheel");
  return { week, modal, wheels, save: () => modal.children.at(-1).children[1].fire("click"), saves: () => saves };
}

test("saving manual hole corrections retains par/birdie/eagle and discards conflicting OCR history", () => {
  const {week, wheels, save, saves} = editor();
  wheels[0].children[11].fire("click"); // 18: eagle
  wheels[1].children[9].fire("click"); // 17: par
  wheels[2].children[10].fire("click"); // 16: birdie
  save();
  assert.deepEqual({...week.holeScores.a}, {16:-1,17:0,18:-2});
  assert.equal(week.scores.a,"-6");assert.equal(week.ocrCards.a,undefined);
  assert.ok(week.ocrCards.b);assert.equal(saves(),1);
  assert.ok(wheels.every(wheel=>wheel.lastScroll.behavior === "instant"));
});

test("every hole option saves exactly, including initial OCR values and keyboard endpoints", () => {
  const values=[9,8,7,6,5,4,3,2,1,0,-1,-2,-3];
  for (const [index,value] of values.entries()) {
    const {week,wheels,save}=editor();
    for(const wheel of wheels)wheel.children[index].fire("click");
    save();assert.deepEqual({...week.holeScores.a},{16:value,17:value,18:value});
  }
  const {week,wheels,save}=editor();
  wheels[0].fire("keydown",{key:"End"});wheels[1].fire("keydown",{key:"Home"});
  save();assert.deepEqual({...week.holeScores.a},{16:0,17:9,18:-3});
});

test("manual total score replaces the OCR score without changing the other team", () => {
  const {week,modal,save}=editor();
  const carousel=modal.children.find(el=>el.className === "modal-team-score").children[0];
  carousel.children.find(el=>el.textContent === "-4").fire("click");
  save();assert.equal(week.scores.a,"-4");assert.equal(week.scores.b,"-6");
  assert.equal(week.ocrCards.a,undefined);
});
