import { lastPlayedScores } from "./simulator-ocr.js";
import { normalizeMobilePhoto } from "./mobile-photo.js";

export function validateVisionCard(payload) {
  if (!Array.isArray(payload?.par) || payload.par.length !== 18 || !Array.isArray(payload.groups)) return [];
  return payload.groups.slice(0, 6).map(group => {
    const names = Array.isArray(group?.names) ? group.names.filter(n => typeof n === "string")
      .map(n => n.trim().slice(0, 80)).filter(Boolean).slice(0, 3) : [];
    const invalid = issue => ({ names, score: "", holes: {}, issue });
    if (!names.length) return invalid("No se leyeron los nombres de la tabla.");
    if (!Array.isArray(group.strokes) || group.strokes.length !== 18) return invalid("La lectura no contiene las 18 columnas de golpes.");
    const played = [];
    let gross = 0, par = 0, out = 0, back = 0;
    for (let i = 0; i < 18; i++) {
      const strokes = group.strokes[i];
      if (strokes === null) continue;
      const holePar = payload.par[i];
      if (!Number.isInteger(strokes) || strokes < 1 || strokes > 12) return invalid(`No se pudo verificar el golpe del hoyo ${i + 1}.`);
      if (!Number.isInteger(holePar) || holePar < 3 || holePar > 6) return invalid(`No se pudo verificar el par del hoyo ${i + 1}.`);
      gross += strokes;
      par += holePar;
      if (i < 9) out += strokes;
      else back += strokes;
      played.push([i + 1, strokes - holePar]);
    }
    if (!played.length) return invalid("No se identificaron hoyos jugados.");
    if (!Number.isInteger(group.gross)) return invalid("No se leyó el total de golpes impreso.");
    if (gross !== group.gross) return invalid(`Los golpes leídos suman ${gross}, pero el total impreso leído es ${group.gross}.`);
    if (group.out !== null && group.out !== out) return invalid(`Los primeros nueve suman ${out}; OUT fue leído como ${group.out}.`);
    if (group.in !== null && group.in !== back) return invalid(`Los últimos nueve suman ${back}; IN fue leído como ${group.in}.`);
    if (group.relative !== null && group.relative !== gross - par) return invalid(`El score calculado es ${gross - par}, pero el score impreso fue leído como ${group.relative}.`);
    const score = gross - par;
    const holes = lastPlayedScores(played);
    return { names, score: score === 0 ? "E" : score > 0 ? `+${score}` : String(score), holes,
      played: group.uncertain === false ? played : undefined,
      strokes: group.uncertain === false ? Object.fromEntries(group.strokes.flatMap((value,i)=>value===null?[]:[[i+1,value]])) : undefined,
      holeReadings: group.strokes.map((value,i)=>({hole:i+1,played:value!==null,par:Number.isInteger(payload.par[i])?payload.par[i]:null,
        strokes:value,delta:value===null?null:value-payload.par[i],source:"ocr",verified:group.uncertain===false})),
      issue: group.uncertain !== false ? "Revisa la lectura de esta tarjeta." :
        played.length < 3 ? "Revisa los \u00faltimos tres hoyos jugados." : "" };
  });
}

export function visionValidationMessage(payload, cards) {
  if (!Array.isArray(payload?.groups) || !Array.isArray(payload?.par)) return "Visión devolvió una tabla con formato inválido.";
  if (!payload.groups.length) return "Visión respondió, pero no identificó la tabla de score.";
  return "Visión respondió, pero " + [...new Set(cards.map(card => card.issue).filter(Boolean))].slice(0, 2).join(" ");
}

export async function visionPhoto(file) {
  return normalizeMobilePhoto(file);
}

export async function readVisionPhoto(file, { request, focus, onFocus = () => {}, prepare = visionPhoto }) {
  const read = async photo => {
    const response = await request(await prepare(photo), AbortSignal.timeout(100_000));
    const payload = await response.json().catch(() => null);
    return { response, payload, cards: response.ok ? validateVisionCard(payload) : [] };
  };
  const first = await read(file);
  if (!first.response.ok || first.cards.some(card => card.score) || !Array.isArray(first.payload?.groups)) return first;
  let focused;
  try { focused = await focus(file); } catch { return first; }
  if (focused === file) return first;
  onFocus();
  // One new visual reading, never an arithmetic repair or a retry of an API failure.
  return read(focused);
}
