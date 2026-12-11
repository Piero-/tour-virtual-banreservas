export function finalCardPart(entry) {
  if(entry.part)return entry.part;
  const played=entry.result?.played||entry.played||entry.result?.holeReadings?.filter(row=>row.played===true).map(row=>[row.hole,row.delta])||[];
  if(played.length<3)return 'full';
  if(played.every(([hole])=>hole<=9))return 'front';
  if(played.every(([hole])=>hole>=10))return 'back';
  return 'full';
}
export function scorecardDuplicateTeams(entries,isFinal) {
  return new Set(entries.filter((entry,i)=>entry.teamId&&entries.some((other,j)=>i!==j&&entry.teamId===other.teamId&&(!isFinal||finalCardPart(entry)==='full'||finalCardPart(other)==='full'||finalCardPart(entry)===finalCardPart(other)))).map(entry=>entry.teamId));
}
