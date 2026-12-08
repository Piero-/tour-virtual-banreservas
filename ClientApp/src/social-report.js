import { wrapImageText } from "./payment-image.js";

const C = { bg: "#061a13", panel: "#0b2118", text: "#f3ebd4", green: "#006747", muted: "#97b09e", line: "#416955", gold: "#d3ac54", silver: "#b8c1bc", bronze: "#b7815d" };
const FONT = "Inter, Arial, sans-serif";
const money = value => "$" + Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const number = value => Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const setFont = (ctx, size, weight = 800) => { ctx.font = `${weight} ${size}px ${FONT}`; };

export function reportPalette(mode) {
  return mode === "overall"
    ? { ...C, panel: "#22272a", podiumLight: "#363e42", podiumShade: "#171c1f", muted: "#b3bcc2", line: "#58636b", background: ["#252b30", "#121619"], facet: "#323b42", watermark: "#a3b4bf", row: "rgba(205,216,224,.035)", listRank: "#c5d0d7" }
    : { ...C, podiumLight: "#1b3527", podiumShade: "#071910", background: ["#0c241a", "#061710"], facet: "#14291e", watermark: "#719c7b", row: "rgba(158,216,181,.035)", listRank: C.gold };
}

export function podiumGradientColors(rank, mode) {
  const tones = mode === "overall"
    ? { 1: ["#594b25", "#373122", "#202529"], 2: ["#4c555c", "#30373d", "#1b2328"], 3: ["#593e2e", "#392d27", "#202529"] }
    : { 1: ["#594b25", "#34321f", "#102219"], 2: ["#48534f", "#2b3633", "#102219"], 3: ["#593e2e", "#352a23", "#102219"] };
  if (tones[rank]) return tones[rank];
  const palette = reportPalette(mode);
  return [palette.podiumLight, palette.panel, palette.podiumShade];
}

export function reportNameLayout(ctx, value, width, maxSize, minSize, preferredLines = 2) {
  const text = String(value || "Equipo").toLocaleUpperCase("es");
  let lines, size = maxSize;
  for (; size >= minSize; size -= 2) {
    setFont(ctx, size);
    lines = wrapImageText(ctx, text, width);
    if (lines.length <= preferredLines) break;
  }
  size = Math.max(minSize, size);
  setFont(ctx, size);
  lines = wrapImageText(ctx, text, width);
  return { text, lines, size, lineHeight: Math.ceil(size * 1.08), height: lines.length * Math.ceil(size * 1.08), width };
}

export function reportColumns(mode) {
  return mode === "overall"
    ? [{ label: "PUNTOS", key: "total", x: 760, width: 150 }, { label: "ACUM.", key: "totalMoney", x: 972, width: 196, cash: true }]
    : [{ label: "SCORE", key: "weekGolfScore", x: 526, width: 92 }, { label: "PTS", key: "weekPoints", x: 645, width: 114 },
      { label: "SEMANA", key: "weekMoney", x: 802, width: 172, cash: true }, { label: "ACUM.", key: "totalMoney", x: 984, width: 172, cash: true }];
}

export function socialReportLayout(ctx, data) {
  const mode = data.mode === "overall" ? "overall" : "week";
  const columns = reportColumns(mode);
  const teams = (data.teams || []).slice(0, 20).map(team => ({ ...team, name: String(team.name || "Equipo") }));
  const podium = teams.slice(0, 3).map((team, index) => {
    const first = index === 0, width = first ? 1008 : 492;
    const nameWidth = first ? 708 : mode === "week" ? 322 : 408;
    const name = reportNameLayout(ctx, team.name, nameWidth, first ? 110 : 46, first ? 58 : 30);
    const header = first ? 88 : 92;
    return { team, name, first, width, header, height: Math.max(first ? 342 : 250, header + name.height + 100) };
  });
  const firstHeight = podium[0]?.height || 110;
  const lowerHeight = Math.max(0, ...podium.slice(1).map(item => item.height));
  const lowerTop = 176 + firstHeight + 24;
  const listTop = lowerTop + (lowerHeight ? lowerHeight + 42 : 10);
  const nameWidth = mode === "overall" ? 536 : 336;
  const rows = teams.slice(3).map(team => {
    const name = reportNameLayout(ctx, team.name, nameWidth, 28, 24, 2);
    return { team, name, height: Math.max(64, name.height + 24) };
  });
  const listBottom = listTop + 40 + rows.reduce((sum, row) => sum + row.height, 0);
  return { width: 1080, height: Math.max(1120, listBottom + 140), mode, columns, podium, rows, firstHeight, lowerHeight, lowerTop, listTop, listBottom };
}

function text(ctx, value, x, y, size, color = C.text, align = "left", weight = 800) {
  setFont(ctx, size, weight); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "top";
  ctx.fillText(String(value), x, y);
}

function fit(ctx, value, x, y, width, size, color = C.text, align = "left", weight = 800) {
  const label = String(value);
  setFont(ctx, size, weight);
  while (ctx.measureText(label).width > width && size > 10) { size -= 1; setFont(ctx, size, weight); }
  text(ctx, label, x, y, size, color, align, weight);
}

function line(ctx, x, y, x2, y2, color = C.line, width = 1) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();ctx.moveTo(x, y);ctx.lineTo(x2, y2);ctx.stroke();
}

function frame(ctx, x, y, width, height, color, cut = 28, fill = C.panel) {
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+width,y);ctx.lineTo(x+width,y+height-cut);
  ctx.lineTo(x+width-cut,y+height);ctx.lineTo(x,y+height);ctx.closePath();
  ctx.fillStyle = fill;ctx.fill();ctx.strokeStyle = color;ctx.lineWidth = 2;ctx.stroke();
}

function names(ctx, name, x, y) {
  name.lines.forEach((value, i) => text(ctx, value, x, y + i * name.lineHeight, name.size));
}

function podiumMetrics(ctx, team, mode, x, y, width, first, palette) {
  const entries = mode === "overall" ? [["PUNTOS", number(team.total)], ["ACUMULADO", money(team.totalMoney)]]
    : [["PTS", number(team.weekPoints)], ["SEMANA", money(team.weekMoney)], ["ACUM.", money(team.totalMoney)]];
  const cell = width / entries.length;
  entries.forEach(([label, value], i) => {
    if (i) line(ctx, x + i * cell - 10, y, x + i * cell - 10, y + 46, first ? C.gold : palette.line);
    text(ctx, label, x + i * cell, y, first ? 13 : 11, palette.muted, "left", 650);
    fit(ctx, value, x + i * cell, y + 19, cell - 20, first ? 29 : 23);
  });
}

function podiumCard(ctx, item, x, y, height, mode, index, palette) {
  const { team, first, width, name } = item;
  const rank = mode === "week" ? team.weekPlace === null ? null : Number(team.weekPlace) + 1 : index + 1;
  const color = rank === 1 ? C.gold : rank === 2 ? C.silver : C.bronze;
  const background = ctx.createLinearGradient(x, y, x + width, y + height);
  const shades = podiumGradientColors(rank, mode);
  background.addColorStop(0, shades[0]);
  background.addColorStop(.55, shades[1]);
  background.addColorStop(1, shades[2]);
  frame(ctx, x, y, width, height, color, 28, background);
  ctx.save();
  ctx.beginPath();ctx.rect(x+3,y+3,width-6,height-6);ctx.clip();
  ctx.globalAlpha = .18;ctx.strokeStyle = color;ctx.lineWidth = 1.5;
  setFont(ctx, first ? 244 : 104);ctx.textAlign = first ? "right" : "left";ctx.textBaseline = "top";
  ctx.strokeText(rank === null ? "" : String(rank).padStart(2,"0"), first ? x + width - 30 : x + 22, y + 6);
  ctx.restore();
  if (first) {
    const label = rank === null ? "POR DEFINIR" : `${rank === 1 ? "PRIMER LUGAR" : `LUGAR ${rank}`}${team.shared ? " \u00b7 EMPATE" : ""}`;
    text(ctx, label, x+38,y+30,23,color);
    setFont(ctx,23);const afterLabel=x+38+ctx.measureText(label).width+26;
    if (afterLabel < x+width-300) line(ctx,afterLabel,y+44,x+width-300,y+44,color,2);
  } else {
    ctx.fillStyle = color;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+136,y);ctx.lineTo(x+110,y+58);ctx.lineTo(x,y+58);ctx.closePath();ctx.fill();
    text(ctx,rank === null ? "\u2014" : String(rank).padStart(2,"0"),x+22,y+4,44,mode === "overall" ? "#182024" : "#082219");
    if (team.shared) text(ctx,"EMPATE",x+154,y+22,13,color);
  }
  const nameY = y + item.header;
  names(ctx,name,x+(first?38:26),nameY);
  if (mode === "week") {
    const score = team.weekGolfScore || "TBD";
    fit(ctx,score,x+width-(first?34:22),nameY+Math.max(0,(name.height-(first?112:64))/2),first?188:94,first?112:64,color,"right");
  }
  const metricY = y + height - 70;
  line(ctx,x+26,metricY-18,x+width-26,metricY-18,color,1.5);
  podiumMetrics(ctx,team,mode,x+28,metricY,width-56,first,palette);
}

async function reportLogo() {
  const image = new Image();image.decoding = "async";
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error("No se pudo cargar el logo del tour."));image.src="/assets/pnglogo.png";});
  return image;
}

export async function createSocialReport(data) {
  await document.fonts?.ready;
  const logo = await reportLogo();
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo crear el reporte.");
  const layout = socialReportLayout(ctx,data);
  canvas.width=layout.width*2;canvas.height=layout.height*2;ctx.scale(2,2);
  const {width,height,mode} = layout;
  const palette = reportPalette(mode);
  ctx.fillStyle=C.bg;ctx.fillRect(0,0,width,height);
  const background=ctx.createLinearGradient(0,0,width,height);background.addColorStop(0,palette.background[0]);background.addColorStop(1,palette.background[1]);
  ctx.fillStyle=background;ctx.fillRect(0,0,width,height);
  ctx.fillStyle=palette.facet;ctx.beginPath();ctx.moveTo(760,0);ctx.lineTo(width,0);ctx.lineTo(width,152);ctx.closePath();ctx.fill();
  ctx.fillStyle=C.text;ctx.beginPath();ctx.roundRect(36,32,104,104,8);ctx.fill();
  const ratio=Math.min(90/logo.naturalWidth,90/logo.naturalHeight);
  ctx.drawImage(logo,88-logo.naturalWidth*ratio/2,84-logo.naturalHeight*ratio/2,logo.naturalWidth*ratio,logo.naturalHeight*ratio);
  line(ctx,160,40,160,128,C.text);
  text(ctx,"TOUR VIRTUAL",184,43,42);
  fit(ctx,`CATEGOR\u00cdA ${data.category || "A, B Y C"}`.toUpperCase(),184,99,500,20,C.text,"left",700);
  line(ctx,786,40,786,128,C.text);
  fit(ctx,String(data.weekLabel || "").toUpperCase(),width-36,49,232,34,C.text,"right");
  text(ctx,mode === "overall" ? "GENERAL" : "RESULTADOS",width-36,99,21,C.text,"right",700);
  if (layout.podium[0]) podiumCard(ctx,layout.podium[0],36,176,layout.firstHeight,mode,0,palette);
  else text(ctx,"Sin resultados registrados",36,210,30,palette.muted);
  layout.podium.slice(1).forEach((item,i)=>podiumCard(ctx,item,36+i*516,layout.lowerTop,layout.lowerHeight,mode,i+1,palette));
  if (layout.rows.length) {
    text(ctx,"EQUIPO",112,layout.listTop,17,C.text,"left",800);
    layout.columns.forEach(col=>text(ctx,col.label,col.x,layout.listTop,16,C.text,"center",800));
    let y=layout.listTop+40;
    layout.rows.forEach((row,i)=>{
      line(ctx,36,y,width-36,y,palette.line,1);
      if (i%2===0) {ctx.fillStyle=palette.row;ctx.fillRect(36,y,width-72,row.height);}
      const rank=mode === "week" ? row.team.weekPlace === null ? null : Number(row.team.weekPlace)+1 : i+4;
      text(ctx,rank === null ? "\u2014" : String(rank).padStart(2,"0"),50,y+(row.height-27)/2,27,palette.listRank);
      names(ctx,row.name,112,y+(row.height-row.name.height)/2);
      layout.columns.forEach(col=>{
        const value=col.cash?money(row.team[col.key]):col.key === "weekGolfScore" ? row.team[col.key] || "TBD" : number(row.team[col.key]);
        fit(ctx,value,col.x,y+(row.height-26)/2,col.width,26,C.text,"center");
      });
      y+=row.height;
    });
    line(ctx,36,y,width-36,y,palette.line,1);
  }
  const footerY=Math.max(layout.listBottom+46,height-85);
  line(ctx,36,footerY-14,width-36,footerY-14,mode === "overall" ? palette.listRank : C.gold,2);
  if (mode === "week") fit(ctx,`BOLSA DE LA SEMANA ${money(data.pool)}`,36,footerY+4,770,25,C.gold);
  else text(ctx,"CLASIFICACI\u00d3N GENERAL",36,footerY+4,24,palette.listRank);
  text(ctx,"HOYO 20",width-36,footerY+10,16,palette.muted,"right",650);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error("No se pudo generar el PNG.")),"image/png"));
}
