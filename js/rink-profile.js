function renderProfile(model,selected) {
  const links=model.associate.get(selected);
  const id=model.flowByLine.has(selected)?selected:links?.choice.line.id;
  const line=model.byId.get(id);
  const flow=model.flowByLine.get(id);
  const choice=`<label class="profile-select">Haltung <select id="profileHolding"><option value="">Auswählen</option>${model.lines.map(l=>
    `<option value="${esc(l.id)}" ${l.id===id?'selected':''}>${esc(l.object||l.layer)}</option>`).join('')}</select></label>`;
  if(!flow?.routePoints||!flow.horizontal||flow.routePoints.some(p=>!Number.isFinite(p.z))) {
    const text=flow?'Für den Längsschnitt werden zugeordnete Messpunkte mit Höhen benötigt.':'Wähle im Plan oder hier eine Haltung aus.';
    return `<div class="profile-panel">${choice}<p>${text}</p></div>`;
  }
  const points=flow.activeDirection<0?[...flow.routePoints].reverse():flow.routePoints;
  const stations=[0];
  for(let i=1;i<points.length;i++) stations.push(stations[i-1]+distance(pointXY(points[i-1]),pointXY(points[i])));
  const heights=points.map(p=>p.z);
  const bottom=Math.min(...heights), top=Math.max(...heights), span=Math.max(.08,top-bottom);
  const lo=bottom-span*.17, hi=top+span*.17;
  const x=s=>76+s/flow.horizontal*550, y=z=>84-(z-lo)/(hi-lo)*62;
  const grid=Array.from({length:4},(_,i)=>{
    const z=lo+(hi-lo)*i/3;
    return `<line x1="76" y1="${y(z)}" x2="626" y2="${y(z)}" stroke="#dbe7eb"/><text x="69" y="${y(z)+4}" text-anchor="end">${fmt(z,2)}</text>`;
  }).join('');
  const labels=points.map((p,i)=>{
    const px=x(stations[i]),py=y(p.z);
    const marker=`<circle cx="${px}" cy="${py}" r="3.5" fill="#087d69"><title>${esc(p.num)} · H ${fmt(p.z,3)} m · Station ${fmt(stations[i],2)} m</title></circle>`;
    if(i!==0&&i!==points.length-1) return marker;
    const anchor=i===0?'start':'end';
    return marker+`<text x="${px}" y="15" text-anchor="${anchor}">${esc(p.num||`Messpunkt ${p.line}`)}</text><text x="${px}" y="105" text-anchor="${anchor}">${fmt(stations[i],2)} m</text>`;
  }).join('');
  return `<div class="profile-panel">${choice}
    <span class="profile-caption">${esc(line.object)} · Höhe in m · vertikal überhöht</span>
    <svg class="profile-plot" viewBox="0 0 640 116" role="img" aria-label="Längsschnitt der Haltung ${esc(line.object)}">
      ${grid}<polyline points="${points.map((p,i)=>x(stations[i])+','+y(p.z)).join(' ')}" fill="none" stroke="#087d69" stroke-width="2.5"/>${labels}
    </svg></div>`;
}
