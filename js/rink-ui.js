const iconPaths={
  logo:'<path d="M3 17 10 5l4 7 3-4 4 9H3Z"/><path d="M3 20h18m-15-7 4 2 4-3m3-8v4m-2-2h4"/>',
  folder:'<path d="M3 7h7l2 2h9v10H3zM3 7V5h7l2 2h7v2"/>',
  save:'<path d="M5 3h12l4 4v14H3V3h2Zm2 0v7h10V3M7 21v-7h10v7"/>',
  upload:'<path d="M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5"/>',
  download:'<path d="M12 4v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5zm9 9-9 5-9-5m18 4-9 5-9-5"/>',
  settings:'<path d="M5 4v16m7-16v16m7-16v16M3 9h4m3 6h4m3-8h4"/>',
  more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15"/>',
  text:'<path d="M4 5h16M12 5v14m-4 0h8M4 5v4m16-4v4"/>',
  pencil:'<path d="m14 5 5 5M4 20l5-1 11-11a1.5 1.5 0 0 0 0-2l-2-2a1.5 1.5 0 0 0-2 0L5 15z"/>',
  fit:'<path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/><path d="M9 9h6v6H9z"/>',
  north:'<path d="m12 3 6 16-6-3-6 3 6-16Z" fill="currentColor" stroke="none"/>',
  target:'<circle cx="12" cy="12" r="6"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
  check:'<path d="M8 4h8v3H8zM8 5H5v16h14V5h-3m-8 9 3 3 5-6"/>',
  file:'<path d="M5 3h9l5 5v13H5zm9 0v6h5M8 13h8m-8 4h8"/>',
  profile:'<path d="M4 4v16h17M6 14l5-4 4 3 5-7"/>',
  chevron:'<path d="m7 10 5 5 5-5"/>',
  next:'<path d="m9 6 6 6-6 6"/>',
  undo:'<path d="M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-2"/>',
  redo:'<path d="m15 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10h2"/>',
  inspect:'<path d="M3 4h18v16H3zm11 0v16m3-11h1m-1 4h1"/>',
  line:'<path d="m6 18 12-12"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>'
};
const icon=n=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[n]||''}</svg>`;
document.querySelectorAll('[data-icon]').forEach(e=>{e.innerHTML=icon(e.dataset.icon);});
const $=id=>document.getElementById(id);
let project, analysis, selected='', labels=true, tab='checks', hiddenCodes=new Set(), hiddenLayers=new Set(), toastTimer, pending=[], issues=[], index=0, dirty=false;
let pointPick=null, pendingArchives=[];
const editHistory=[], redoHistory=[];
const historyLimit=5;
let editRevision=0, savedRevision=0, nextRevision=0;
const logoStorageKey='rink-isybau.public.brand-logo.v1';
const logoBackgroundKey='rink-isybau.public.brand-background.v1';
const logoLimit=1024*1024;
const validLogo=logo=>typeof logo==='string'&&logo.length<=Math.ceil(logoLimit/3)*4+40&&
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo);
let localLogo='', localLogoBackground='dark';
try {
  const saved=globalThis.localStorage.getItem(logoStorageKey);
  if(saved===''||validLogo(saved)) localLogo=saved;
  if(globalThis.localStorage.getItem(logoBackgroundKey)==='light') localLogoBackground='light';
} catch {}
let displayedLogo;
function renderLogo() {
  const logo=project.logo??localLogo;
  $('brandLogo').classList.toggle('logo-light',!!logo&&(project.logoBackground??localLogoBackground)==='light');
  if(logo===displayedLogo) return;
  $('brandLogo').innerHTML=logo?`<img src="${esc(logo)}" alt="Eigenes Logo">`:icon('logo');
  $('brandLogo').classList.toggle('has-logo',!!logo);
  displayedLogo=logo;
}
async function readLogo(file) {
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>logoLimit)
    throw new Error('Das Logo muss eine PNG-, JPG- oder WebP-Datei bis 1 MB sein.');
  const data=`data:${file.type};base64,${toBase64(new Uint8Array(await file.arrayBuffer()))}`;
  if(!validLogo(data)) throw new Error('Die Bilddatei ist leer oder ungültig.');
  const image=new Image();
  image.src=data;
  try {await image.decode();} catch {throw new Error('Das Logo konnte nicht als Bild gelesen werden.');}
  return data;
}
const codeNameStorageKey='rink-isybau.point-code-names.v1';
const validCodeNames=names=>!!names&&typeof names==='object'&&!Array.isArray(names)&&
  Object.entries(names).every(([code,name])=>code&&typeof name==='string'&&name.trim()&&name.length<=80);
const storedCodeNames=new Map();
try {
  const cached=JSON.parse(globalThis.localStorage.getItem(codeNameStorageKey)||'{}');
  if(validCodeNames(cached)) for(const [code,name] of Object.entries(cached)) storedCodeNames.set(code,name);
} catch {}
function customCodeName(code) {
  const names=project.pointCodeNames;
  return names&&Object.hasOwn(names,code)?names[code]:storedCodeNames.get(code);
}
function pointCodeName(code,fallback) {
  return customCodeName(code)||codes[code]?.[0]||fallback||(code?'Weiterer Punktcode':'Ohne Punktcode');
}
let viaOptions=[];
const dlg=$('dialog');
const map=createMap($('canvas'),$('overviewCanvas'),{
  select:id=>selectObject(id),
  pick:ids=>mapPointHit(ids),
  osm:setOsmStatus,
  cursor:xy=>{$('cursor').textContent=xy&&analysis?.byId.size?`R ${fmt(xy[0],3)}    H ${fmt(xy[1],3)}`:'';},
  scale:(meters,pixels)=>{
    $('scale').style.width=Math.max(26,pixels)+'px';
    $('scale').textContent=project?.confirmed?`${fmt(meters,meters<1?2:0)} m`:`${fmt(meters,meters<1?2:0)} E`;
    $('scale').title=project?.confirmed?'Maßstab in Metern':'Maßstab in Zeichnungseinheiten';
  }
});
const props=(rows)=>`<dl class="properties">${rows.map(([k,v,mono])=>`<div><dt>${esc(k)}</dt><dd class="${mono?'mono':''}">${esc(v??'–')}</dd></div>`).join('')}</dl>`;
const heading=text=>`<div class="section-title">${esc(text)}</div>`;
function toast(text) {
  $('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{$('toast').hidden=true;},3900);
}
function refreshData() {analysis=analyse(project);render();}
function snapshotEdit(label,capturePreferences) {
  // Shallow copies retain the imported source data and isolate the collections that edits mutate.
  const snapshot={...project,datasets:[...project.datasets],plans:[...project.plans],
    pointChoices:{...project.pointChoices},pointEdits:{...project.pointEdits},
    lineEdits:{...project.lineEdits},accepted:{...project.accepted}};
  return {snapshot,label,selected,revision:editRevision,capturePreferences,restorePreferences:capturePreferences?.()};
}
function recordEdit(label,capturePreferences) {
  editHistory.push(snapshotEdit(label,capturePreferences));
  if(editHistory.length>historyLimit) editHistory.shift();
  redoHistory.length=0;
  editRevision=++nextRevision;
  dirty=true;
}
function navigateEdits(from,to,message) {
  const entry=from.pop();
  if(!entry) return;
  to.push(snapshotEdit(entry.label,entry.capturePreferences));
  project=entry.snapshot;
  editRevision=entry.revision;
  dirty=editRevision!==savedRevision;
  entry.restorePreferences?.();
  exchangeOptions=null;
  pointPick=null;
  analysis=analyse(project);
  selected=analysis.byId.has(entry.selected)?entry.selected:'';
  render();
  toast(`${entry.label} ${message}.`);
}
function render() {
  $('projectName').textContent=project.title;
  $('editProjectName').setAttribute('aria-label',`Projektnamen ändern · ${project.title}`);
  const undo=$('undoEdit'), lastEdit=editHistory.at(-1);
  undo.disabled=!lastEdit;
  undo.title=lastEdit?`${lastEdit.label} rückgängig machen`:'Keine Bearbeitung zum Rückgängigmachen';
  const redo=$('redoEdit'), nextEdit=redoHistory.at(-1);
  redo.disabled=!nextEdit;
  redo.title=nextEdit?`${nextEdit.label} wiederholen`:'Keine zurückgenommene Bearbeitung zum Wiederholen';
  renderLogo();
  $('crsLabel').textContent=project.confirmed?`EPSG:${project.crs}${project.prefix?' · mit Präfix':''}`:project.crs?`UTM / GK · Bezug prüfen`:'Bezugssystem offen';
  $('crs').querySelector('.status-dot').classList.toggle('good',project.confirmed);
  const {activePoints,entities,checks,alerts,endpoint,flowByLine}=analysis;
  const picking=pointPick?{
    ids:new Set(eligibleMapPoints().map(p=>p.id)),
    vertex:mapPickVertex(),
    creating:!!pointPick.creating
  }:null;
  const shownPoints=activePoints.filter(p=>!hiddenCodes.has(p.code)||picking?.ids.has(p.id));
  const shownEntities=entities.filter(e=>!hiddenLayers.has(e.layer));
  $('mapEmpty').hidden=!!(activePoints.length||entities.length);
  $('overview').hidden=!activePoints.length&&!entities.length;
  $('checkCount').textContent=checks.filter(check=>isOpenCheck(check.group)).length;
  $('textToggle').classList.toggle('active',labels);
  $('textToggle').setAttribute('aria-pressed',String(labels));
  $('pointPickBar').hidden=!picking;
  $('newHolding').setAttribute('aria-pressed',String(!!pointPick?.creating));
  if(picking) {
    const start=analysis.byId.get(pointPick.startId);
    $('pointPickTitle').textContent=pointPick.creating?(start?'Endpunkt der neuen Haltung wählen':'Startpunkt der neuen Haltung wählen'):
      pointPick.end===0?'Sohlenpunkt für den Linienanfang wählen':'Sohlenpunkt für das Linienende wählen';
    $('pointPickSubtitle').textContent=start?`Startpunkt ${start.num||'ausgewählt'} · Jetzt den Endpunkt anklicken`:'Markierten Messpunkt anklicken';
  }
  $('canvas').classList.toggle('picking',!!picking);
  const osm=osmSettings();
  $('osmCredit').hidden=!osm;
  $('osm').setAttribute('aria-pressed',String(!!osm));
  $('osm').title=osm?.name||'Online-Karte einblenden. Kartenquelle in den Einstellungen wählen.';
  if(osm) {
    const credit=$('osmProvider');
    credit.textContent=osm.attribution;
    if(osm.creditUrl) credit.href=osm.creditUrl;
    else credit.removeAttribute('href');
  }
  map.setScene({points:shownPoints,entities:shownEntities,selected,alerts,labels,endpoint,picking,osm,
    links:[...analysis.associate.values()],labelLinks:analysis.associate,lineLinks:analysis.byLine,flowByLine});
  renderLayers();renderChecks();renderDetails();
}
function selectObject(id,focus=false,force=false) {
  if(!analysis.byId.has(id)) return;
  pointPick=null;
  selected=id;
  if(focus) {
    const item=analysis.byId.get(id);
    if(item.vertices) hiddenLayers.delete(item.layer);
    else hiddenCodes.delete(item.code);
    if(item.text) labels=true;
    map.focus(item,force);
  }
  render();
}
function renderLayers() {
  const points=analysis.activePoints;
  const standardCodes=['5200','5280','5281','5300','4020','4031','4100'];
  const values=[...new Set([...standardCodes,...points.map(p=>p.code)])];
  const countBy=(xs,key)=>xs.reduce((obj,x)=>obj.set(x[key],(obj.get(x[key])||0)+1),new Map());
  const counts=countBy(points,'code');
  const layerCounts=countBy(analysis.entities.filter(e=>!e.blockPart&&!e.xml&&!e.native),'layer');
  const xmlCounts=countBy(analysis.entities.filter(e=>e.xml),'layer');
  const planLayers=[...new Set([...layerCounts.keys(),...project.plans.flatMap(p=>p.layers)])];
  const order=x=>x==='Rohrdurchlass'?0:x==='Schachtsohle'?1:2;
  planLayers.sort((a,b)=>order(a)-order(b)||a.localeCompare(b,'de'));
  const row=(kind,value,name,count,color,line=false)=>{
    const label=`<label class="layer-row" title="${esc(name)}">
    <input type="checkbox" data-kind="${kind}" data-value="${esc(value)}" ${(kind==='code'?hiddenCodes:hiddenLayers).has(value)?'':'checked'}>
    <span class="marker ${line?'line-marker':''}" style="background:${color}"></span><span class="label">${esc(name)}</span>
    ${kind==='code'?'<span class="code">'+esc(value)+'</span>':''}<span class="count">${count}</span></label>`;
    if(kind!=='code'||!value) return label;
    return `<div class="code-layer">${label}<button type="button" class="icon-btn code-rename" data-rename-code="${esc(value)}"
      title="Punktcode ${esc(value)} umbenennen" aria-label="Punktcode ${esc(value)} umbenennen">${icon('pencil')}</button></div>`;
  };
  const group=(title,count,body)=>`<section class="layer-group"><div class="layer-heading">${icon(title==='Messpunkte'?'target':'layers')}${title}<span class="total">${count}</span></div>${body}</section>`;
  $('layers').innerHTML=group('Messpunkte',points.length,values.map(code=>row('code',code,pointCodeName(code),counts.get(code)||0,codes[code]?.[1]||'#607987')).join(''))+
    ((project.holdings||[]).length?group('Haltungen',project.holdings.length,row('layer','Haltungen','Manuell angelegt',project.holdings.length,'#087d69',true)):'')+
    group('DXF-Ebenen',planLayers.length,planLayers.length?planLayers.map(name=>row('layer',name,name,layerCounts.get(name)||0,order(name)<2?'#218a7b':'#7998a8',true)).join(''):'<small class="plain">Keine Zeichnung geladen</small>')+
    (xmlCounts.size?group('XML-Ebenen',xmlCounts.size,[...xmlCounts].map(([name,n])=>row('layer',name,name,n,'#7998a8',true)).join('')):'')+
    `<section class="layer-group"><button class="source-button" id="showSources">${icon('file')} Importquellen <small>${project.datasets.length+project.plans.length+(project.archives||[]).length}</small></button></section>`;
}
function renderChecks() {
  document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('current',e.dataset.tab===tab));
  if(tab==='profile') {
    $('checksBody').innerHTML=renderProfile(analysis,selected);
    return;
  }
  if(tab==='files') {
    const list=importSources();
    $('checksBody').innerHTML=list.length?list.map(f=>{
      const contents=f.members!==undefined?f.members+' lesbare Dateien':
        f.points?f.points.length+' Punktwerte'+(f.xmlGeometry?' · '+f.xmlGeometry.length+' Kanten':''):f.entities.filter(e=>!e.blockPart).length+' Zeichenobjekte';
      return `<div class="source-row"><button class="check-row" data-source="${esc(f.id)}" title="Originaldatei herunterladen"><span class="tag blue">${esc(f.name.split('.').at(-1).toUpperCase())}</span><span class="summary">${esc(f.name)}</span><span class="muted">${contents}${f.encoding?' · '+esc(f.encoding):''}</span>${icon('download')}</button><button type="button" class="source-remove" data-remove-source="${esc(f.id)}" title="${esc(f.name)} aus dem Projekt entfernen" aria-label="${esc(f.name)} aus dem Projekt entfernen">${icon('trash')}</button></div>`;
    }).join(''):'<div class="checks-empty">Der Import ergänzt die Originaldateien.</div>';
    return;
  }
  const weights={'Gefälle':0,'Geometrie':1,'Beschriftung':2,'Geprüft':4,'Hinweis':5};
  const weight=c=>weights[c.group]??3;
  const checks=[...analysis.checks].sort((a,b)=>weight(a)-weight(b));
  const checkTone={'Geprüft':' green','Hinweis':' blue'};
  const action=c=>{
    if(c.action?.type==='shaft-pairs') return `data-check-shaft="${esc(c.action.id)}"`;
    if(c.action?.type==='line-ends') return `data-check-line="${esc(c.id)}" data-check-end="${c.action.end}"`;
    return c.id?`data-${c.pointComparison?'compare-point':'select'}="${esc(c.id)}"`:'disabled';
  };
  $('checksBody').innerHTML=checks.length?checks.map(c=>`<button class="check-row" ${action(c)} title="${esc(c.info)}"><span class="tag${checkTone[c.group]||''}">${esc(c.group)}</span><span class="summary">${esc(c.title)}</span><span class="muted">${esc(c.info)}</span>${icon(c.action||c.pointComparison?'pencil':'next')}</button>`).join(''):'<div class="checks-empty">Keine Prüfhinweise vorhanden.</div>';
}
function importSources() {return [...project.datasets,...project.plans,...(project.archives||[])];}
function confirmSourceRemoval(id) {
  const file=importSources().find(f=>f.id===id);
  if(!file) return;
  const effects=file.members===undefined?
    'Die Daten dieser Quelle werden aus dem Projekt entfernt. Betroffene Punktzuordnungen können danach zur Prüfung offen sein.':
    'Die gespeicherte ZIP-Datei wird entfernt. Bereits einzeln importierte Inhalte bleiben im Projekt.';
  dialog('Importquelle entfernen',`<p><b>${esc(file.name)}</b></p><p>${effects} Die Datei auf deinem Gerät bleibt erhalten.</p>`,
    cancelButton+`<button class="primary" data-confirm-source-removal="${esc(id)}">Quelle entfernen</button>`,true);
}
function removeSource(id) {
  const file=importSources().find(f=>f.id===id);
  if(!file) return;
  recordEdit('Entfernen der Importquelle');
  const removedPoints=new Set((file.points||[]).map(p=>p.id));
  const removedGeometry=new Set([...(file.entities||[]),...(file.xmlGeometry||[])].map(e=>e.id));
  const lastVertices=new Map();
  for(const line of analysis.entities) if(line.native) {
    const edit=editForLine(project,line.id);
    const assigned=[line.holding.start,line.holding.end,edit.start,edit.end];
    if(assigned.some(key=>removedPoints.has(key)||removedPoints.has(analysis.projectPoint(analysis.byId.get(key))?.id)))
      lastVertices.set(line.id,line.vertices);
  }
  if(lastVertices.size) project.holdings=project.holdings.map(h=>
    lastVertices.has(h.id)?{...h,lastVertices:lastVertices.get(h.id)}:h);
  project.datasets=project.datasets.filter(d=>d.id!==id);
  project.plans=project.plans.filter(d=>d.id!==id);
  if(project.archives) project.archives=project.archives.filter(d=>d.id!==id);
  const removedNumbers=new Set((file.points||[]).map(p=>p.num));
  const remaining=project.datasets.flatMap(d=>d.points).filter(p=>removedNumbers.has(p.num));
  const excluded=new Set((project.excludedPoints||[]).filter(key=>!removedPoints.has(key)));
  const availableNumbers=new Set(remaining.filter(p=>!excluded.has(p.id)).map(p=>p.num));
  for(const p of remaining) if(!availableNumbers.has(p.num)) excluded.delete(p.id);
  project.excludedPoints=[...excluded];
  for(const num of Object.keys(project.pointChoices||{})) if(removedPoints.has(project.pointChoices[num])) delete project.pointChoices[num];
  for(const key of removedPoints) delete (project.pointEdits||{})[key];
  if(project.shaftPairEdits) project.shaftPairEdits=Object.fromEntries(
    Object.entries(project.shaftPairEdits).filter(([id])=>!removedPoints.has(id)));
  for(const key of removedGeometry) delete (project.lineEdits||{})[key];
  for(const [key,value] of Object.entries(project.accepted)) if(removedGeometry.has(key)||removedGeometry.has(value)) delete project.accepted[key];
  pointPick=null;dlg.close();refreshData();
  if(!analysis.byId.has(selected)) selected='';
  map.setHome(null);map.fit();render();
  toast('Importquelle aus dem Projekt entfernt.');
}
function renderDetails() {
  const p=analysis.byId.get(selected);
  if(!p) {
    $('details').innerHTML=`<div class="object"><div class="object-icon">${icon('map')}</div><div><strong>Objekt auswählen</strong><small>Auswahl im Plan oder in der Prüfliste</small></div></div>`+
      heading('PROJEKT')+props([['Messpunkte',analysis.activePoints.length],['DXF-Linien',analysis.lines.filter(l=>!l.native).length],
        ['Manuelle Haltungen',(project.holdings||[]).length],['Rohrbeschriftungen',analysis.labels.length],['Suchabstand',fmt(project.range)+' m']]);
    return;
  }
  const header=(name,sub,i)=>`<div class="object"><div class="object-icon">${icon(i)}</div><div><strong>${esc(name)}</strong><small>${esc(sub)}</small></div></div>`;
  const issue=analysis.alerts.has(p.id);
  if(p.removed) {
    $('details').innerHTML=header(p.object||p.layer,'Haltung entfernt','line')+
      `<button class="secondary" data-restore-holding="${esc(p.id)}">Haltung wiederherstellen</button>`;
    return;
  }
  if(!p.vertices) {
    const pair=analysis.pairs.get(p.id);
    const lines=analysis.linesByPoint.get(p.id)||[];
    const duplicate=analysis.duplicates.get(p.id);
    const editable=p.role!=='ISYBAU-Geometrie'&&analysis.projectPoint(p)===p&&(!duplicate?.conflict||duplicate.chosen);
    $('details').innerHTML=header(p.num||`Messpunkt · Zeile ${p.line}`,pointCodeName(p.code,p.role),'target')+
      (issue?'<div class="notice">Punktnummer oder Werte prüfen. Alle Eingaben bleiben erhalten.</div>':'')+
      (editable?`<button class="secondary" data-edit-point="${esc(p.id)}">Projektpunkt bearbeiten</button>`:'')+
      heading('KOORDINATEN')+props([['Punktcode',p.code||'–'],['Rechtswert',fmt(p.x,3),true],['Hochwert',fmt(p.y,3),true],['Höhe',p.z===null?'–':fmt(p.z,3)+' m',true]])+
      (p.originalPoint?heading('ORIGINALWERTE')+props([
        ['Punktnummer',p.originalPoint.num],['Punktcode',p.originalPoint.code],
        ['Rechtswert',fmt(p.originalPoint.x,3)],['Hochwert',fmt(p.originalPoint.y,3)],
        ['Höhe',p.originalPoint.z===null?'–':fmt(p.originalPoint.z,3)+' m']
      ]):'')+
      heading('IMPORTQUELLE')+props([['Datei',p.source],[/\.xml$/i.test(p.source)?'Datensatz':'Zeile',p.line],
        ...(p.role==='ISYBAU-Geometrie'?[['ISYBAU-Objekt',p.xmlObject],['Punktattribut',p.xmlAttribute]]:[['Originalcode',p.raw?.code||'–']])])+
      (duplicate?heading('DOPPELTE PUNKTNUMMER')+props([
        ['Vergleich',duplicate.summary],['Originaleinträge',duplicate.items.length],
        ...(duplicate.chosen?[['Projektpunkt',duplicate.chosen.id===p.id?'Dieser Datensatz':'Anderer Originaldatensatz']]:[])
      ])+`<button class="secondary" data-compare-point="${esc(p.id)}">Punktwerte vergleichen</button>`+duplicate.items.filter(q=>q.id!==p.id).map(q=>
        `<button class="link" data-select="${esc(q.id)}">${icon('next')} ${esc(q.source)} · ${/\.xml$/i.test(q.source)?'Datensatz':'Zeile'} ${q.line}</button>`
      ).join(''):'')+
      (pair?heading('DECKEL UND SOHLE')+props([['Deckel',pair.a.num],['Sohle',pair.b.num],['Horizontal',fmt(pair.dxy,3)+' m'],['Abstand laut CSV',pair.reported===null?'–':fmt(pair.reported,3)+' m']])+objectLink(p.id===pair.b.id?pair.a:pair.b):'')+
      (lines.length?heading('VERKNÜPFTE DXF-LINIEN')+lines.map(objectLink).join(''):'');
    return;
  }
  const link=analysis.associate.get(p.id);
  const allLinks=analysis.byLine.get(p.id)||[];
  const fromLine=allLinks[0];
  const linked=link||fromLine;
  const geometry=link?.aligned?link.choice.line:p;
  const ends=analysis.endpoint.get(geometry.id);
  const flow=analysis.flowByLine.get(geometry.id);
  const length=geometry.vertices.length>1?geometry.vertices.slice(1).reduce((s,q,i)=>s+distance(geometry.vertices[i],q),0):null;
  const handle=p.handle?` · #${p.handle}`:'';
  let relation='';
  if(link) {
    relation=heading('LINIENZUORDNUNG')+props([['Treffer',link.candidates.length],['Suchabstand',fmt(link.range)+' m'],['Textabstand',fmt(link.choice.d,3)+' m'],['Status',link.accepted?'Bestätigt':link.candidates.length>1?'Bitte bestätigen':'Vorschlag']])+
      objectLink(link.choice.line);
    if(link.candidates.length>1) relation+=`<form id="association"><label class="form-field">Linie auswählen<select name="line">${link.candidates.map(c=>`<option value="${esc(c.line.id)}" ${c===link.choice?'selected':''}>${esc(c.line.layer+' #'+(c.line.handle||'–'))} · ${fmt(c.d,3)} m</option>`).join('')}</select></label><button class="secondary" type="submit">Treffer bestätigen</button></form>`;
  } else if(fromLine) {
    relation=heading(allLinks.length>1?'BESCHRIFTUNGEN':'BESCHRIFTUNG')+props([['Textabstand',fmt(fromLine.choice.d,3)+' m'],['Suchabstand',fmt(project.range)+' m']])+allLinks.map(a=>objectLink(a.label)).join('');
  }
  const pipe=linked?.label||pipeLabel(p,project.pipeMaterials);
  const suggested=linePipeValues(analysis.byLine.get(geometry.id));
  const attributes=geometry.holding||geometry.attributes||{};
  const blockAttributes=p.blockAttributes?.length?heading('BLOCKATTRIBUTE')+props(p.blockAttributes.flatMap(a=>{
    const qualifier=[a.type==='ATTDEF'?(a.constant?'Konstante':'Vorgabe'):'',a.invisible?'unsichtbar':''].filter(Boolean).join(', ');
    const tag=a.tag||'Attribut';
    const rows=[[tag+(qualifier?` (${qualifier})`:''),dxfAttributeText(a)||'–']];
    if(typeof a.defaultValue==='string'&&a.defaultValue!==a.value&&a.defaultValue)
      rows.push([`${tag} (Vorgabe)`,dxfAttributeText({...a,value:a.defaultValue})]);
    return rows;
  })):'';
  const openEnds=ends?.some(end=>end.status!=='linked');
  const flowNotice=flow?.conflict?`<div class="notice"><strong>Prüfen</strong> · ${flow.manualDirection?'Gewählte Fließrichtung':'DXF-Pfeil'} zeigt bergauf.</div>`:
    openEnds?'<div class="notice">Ordne dem offenen Linienende die gemessene Rohrsohle am zugehörigen Bauwerk zu. Für 3D-Länge und Gefälle braucht die Haltung beide Sohlenhöhen.</div>':'';
  $('details').innerHTML=header(p.text||p.object||p.block||p.layer,p.native?'Haltung · im Plan angelegt':p.xml?'ISYBAU-XML · Kante':`DXF · ${p.type}${handle}`,p.text?'text':p.vertices.length>1?'line':'target')+
    blockAttributes+
    (flowNotice||(issue&&!flow?.deviation?`<div class="notice">${esc(analysis.checks.find(c=>c.id===p.id)?.info||'Zuordnung in der Prüfliste kontrollieren.')}</div>`:''))+
    (flow?.deviation?renderDeviation(geometry.id,flow.deviation):'')+
    (flow?`<div class="holding-actions"><button class="primary" data-edit-line="${esc(geometry.id)}">${icon('line')} Haltung bearbeiten</button>
      ${flow.activeDirection?`<button class="secondary" data-reverse-line="${esc(geometry.id)}">Richtung umkehren</button>`:''}</div>`:'')+
    (flow?`<strong>Sohlenpunkt im Plan wählen</strong><div class="endpoint-actions">
      <button class="secondary" data-pick-line="${esc(geometry.id)}" data-pick-end="0">Linienanfang</button>
      <button class="secondary" data-pick-line="${esc(geometry.id)}" data-pick-end="1">Linienende</button>
      </div>`:'')+
    (flow?renderFlow(flow,ends)+heading('ROHRANGABEN')+props([
      ['Kennung',geometry.object],
      ['Material',attributes.material||suggested.material||'Offen'],
      ['Durchmesser',Number.isFinite(attributes.diameter??suggested.diameter)?String(attributes.diameter??suggested.diameter).replace('.',',')+' mm':'Offen'],
      ['Art',(attributes.kind??(geometry.layer.toLowerCase()==='rohrdurchlass'?'1':'0'))==='1'?'Anschlussleitung':'Haltung']
    ])+`<button class="link" data-confirm-remove="${esc(geometry.id)}">Haltung entfernen</button>`:'')+
    (pipe?heading('ROHRANGABEN AUS DXF')+props([
      ['Material',pipe.material||(pipe.materialCode?`Offen · ${pipe.materialCode}`:'Offen')],
      ['Durchmesser',pipe.diameter===null?'Offen':pipe.diameter+' mm'],
      ...(pipe.combined?[['Status','Mehrere Rohrangaben · bitte zuordnen']]:[]),
      ['DXF-Länge horizontal',length===null?'–':fmt(length,3)+' m']]):'')+
    relation+
    (p.native?'':
      heading(p.xml?'XML-GEOMETRIE':'ZEICHNUNG')+props([['Ebene',p.layer],['Datei',p.source],
        ...(p.xml?[['Horizontale Länge',length===null?'–':fmt(length,3)+' m']]:[]),...(p.block?[['Block',p.block]]:[])]));
}
function renderDeviation(id,deviation) {
  const title=deviation.reviewed?'DXF-Abweichung geprüft':'DXF-Abweichung';
  const action=deviation.reviewed?'Prüfung zurücknehmen':'DXF-Abweichung als geprüft markieren';
  return `<div class="notice deviation${deviation.reviewed?' reviewed':''}"><strong>${title}</strong>
    <div>${esc(deviation.info)}</div>${deviation.reviewKey?
      `<button class="secondary" data-review-line="${esc(id)}">${action}</button>`:''}</div>`;
}
const directionText=d=>d===1?'Anfang → Ende':d===-1?'Ende → Anfang':'Offen';
function renderFlow(flow,ends) {
  const sections=ends.map((m,i)=>heading(i===0?'LINIENANFANG':'LINIENENDE')+
    props([
      ['Zuordnung',m.status==='linked'?(m.manual?'Manuell':'Automatisch'):soleEndpointIssue(m,flow.code,project.soleRange??defaultSoleRange)],
      ...(m.p?[
        ['Punktnummer',m.p.num||`Zeile ${m.p.line}`],
        ['Gemessene Höhe',Number.isFinite(m.p.z)?fmt(m.p.z,3)+' m':'–'],
        ...(flow.native?[]:[['Abstand zur DXF',fmt(m.d,3)+' m']])
      ]:[]),
      ...(m.other?[['Alternativer Punkt',m.other.p.num||`Zeile ${m.other.p.line}`],
        ['Alternative Höhe',Number.isFinite(m.other.p.z)?fmt(m.other.p.z,3)+' m':'–']]:[])
    ])+(m.p?objectLink(m.p):'')+(m.other?objectLink(m.other.p):''));
  const arrow=flow.ambiguousArrow?'Zuordnung prüfen':flow.arrow?directionText(flow.arrow):'Kein Pfeil';
  const mode=flow.manualDirection?'manuell':flow.arrow?'aus DXF':flow.activeDirection?'Vorschlag':'';
  const meters=value=>Number.isFinite(value)?fmt(value,3)+' m':'–';
  const gradient=flow.conflict?-flow.slope:flow.slope;
  const metrics=[
    ['Horizontale Länge',meters(flow.horizontal)],
    ['3D-Rohrlänge',meters(flow.length3d)],
    [flow.activeDirection?'Gefälle in Fließrichtung':'Gefälle talwärts',Number.isFinite(gradient)?fmt(gradient,2)+' ‰':'–'],
    ['Höhendifferenz',meters(Math.abs(flow.drop))]
  ];
  const grade=[
    ['Fließrichtung',directionText(flow.activeDirection)+(mode?' · '+mode:'')],
    ...(flow.native?[]:[['DXF-Pfeil (Original)',arrow]]),
    flow.reason?['Status',flow.reason]:['Nach Messhöhen',flow.downhill?directionText(flow.downhill):'Gleiche Höhen']
  ];
  const measurements=heading('LÄNGEN UND GEFÄLLE')+props(metrics)+heading('FLIESSRICHTUNG')+props(grade);
  if(ends.some(m=>m.status!=='linked')) {
    const ordered=ends.map((m,i)=>({open:m.status!=='linked',section:sections[i]})).sort((a,b)=>Number(b.open)-Number(a.open));
    return ordered.map(item=>item.section).join('')+measurements;
  }
  return measurements+sections.join('');
}
function objectLink(p) {return `<button class="link" data-select="${esc(p.id)}">${icon('next')} ${esc(p.text||p.num||p.layer+(p.handle?' #'+p.handle:''))}</button>`;}
function dialog(title,content,foot='',narrow=false) {
  dlg.classList.toggle('narrow',narrow);
  dlg.innerHTML=`<div class="modal-head"><h2 id="modalTitle">${esc(title)}</h2><button class="icon-btn" data-close aria-label="Schließen">${icon('close')}</button></div><div class="modal-main">${content}</div>${foot?`<div class="modal-foot">${foot}</div>`:''}`;
  if(!dlg.open) dlg.showModal();
}
const cancelButton='<button class="secondary" data-close>Schließen</button>';
function showCodeNameEditor(code) {
  const standard=codes[code]?.[0]||'Weiterer Punktcode';
  dialog(`Punktcode ${code} umbenennen`,`<form id="codeNameForm">
    <input type="hidden" name="pointCode" value="${esc(code)}">
    <label class="form-field">Bezeichnung<input name="codeName" type="text" maxlength="80"
      value="${esc(customCodeName(code)||'')}" placeholder="${esc(standard)}"></label>
    <p>Die Bezeichnung gilt im lokalen Browser und wird mit dem Projekt gespeichert. Ein leeres Feld stellt die Standardbezeichnung wieder her.</p>
    <div id="modalError" class="error" role="alert"></div></form>`,
    cancelButton+'<button type="submit" form="codeNameForm" class="primary">Übernehmen</button>',true);
}
function applyCodeName(form) {
  const code=String(form.get('pointCode')||''), name=String(form.get('codeName')||'').trim();
  if(!code||name.length>80) return modalError('Die Bezeichnung darf höchstens 80 Zeichen enthalten.');
  const previousName=storedCodeNames.get(code);
  if((project.pointCodeNames?.[code]||'')===name&&(previousName||'')===name) {
    dlg.close();
    return;
  }
  recordEdit('Änderung der Punktcode-Bezeichnung',()=>{
    const savedName=storedCodeNames.get(code);
    return ()=>{
      if(savedName===undefined) storedCodeNames.delete(code);
      else storedCodeNames.set(code,savedName);
      try {globalThis.localStorage.setItem(codeNameStorageKey,JSON.stringify(Object.fromEntries(storedCodeNames)));} catch {}
    };
  });
  project.pointCodeNames={...project.pointCodeNames};
  if(name) {
    project.pointCodeNames={...project.pointCodeNames,[code]:name};
    storedCodeNames.set(code,name);
  } else {
    delete project.pointCodeNames[code];
    storedCodeNames.delete(code);
  }
  let cached=false;
  try {
    globalThis.localStorage.setItem(codeNameStorageKey,JSON.stringify(Object.fromEntries(storedCodeNames)));
    cached=true;
  } catch {}
  dlg.close();
  render();
  toast(cached?'Punktcode-Bezeichnung lokal gespeichert.':'Punktcode-Bezeichnung geändert. Bitte die Projektdatei speichern.');
}
function showPointComparison(id) {
  const comparison=analysis.duplicates.get(id);
  if(!comparison) return;
  const {items,available,chosen,fieldsChanged,automatic,manual}=comparison;
  const active=new Set(available.map(p=>p.id));
  const columns=row=>items.map(row).join('');
  const location=p=>`${/\.xml$/i.test(p.source)?'Datensatz':'Zeile'} ${p.line}`;
  const value=(p,key)=>{
    if(key==='code') return p.code||'–';
    if(p.originalPoint&&p[key]!==p.originalPoint[key]) return p[key]??'–';
    const raw=p.raw?.[p.role==='Sohle'?'s'+key:key];
    return typeof raw==='string'&&raw!==''?raw:p[key]??'–';
  };
  dialog(`Punktwerte vergleichen · ${items[0].num}`,`
    <p>Gleicher Messpunkt: „Wert verwenden“. Verschiedene Messpunkte mit derselben Nummer: „Neue Nummer“. Die Originalzeilen bleiben erhalten.</p>
    ${automatic?'<p>Koordinaten und Höhe stammen aus der Originalmessung. Die CSV liefert die Zuordnung von Deckel und Sohle.</p>':''}
    <div class="table-box point-comparison"><table>
    <thead><tr><th scope="col">Punktwert</th>${columns(p=>`<th scope="col">${esc(p.source)}
      <small>${esc(location(p))} · ${esc(p.role)}</small></th>`)}</tr></thead>
    <tbody>${['x','y','z','code'].map(key=>`<tr${fieldsChanged.includes(key)?' class="point-difference"':''}>
      <th scope="row">${esc(fields[key])}</th>${columns(p=>`<td>${esc(value(p,key))}</td>`)}</tr>`).join('')}
    <tr><th scope="row">Projektpunkt</th>${columns(p=>`<td>${!active.has(p.id)?'<span class="tag blue">Entfernt</span>':p.id===chosen?.id?'<span class="tag green">Im Projekt</span>':
      `<button class="secondary" data-use-point="${esc(p.id)}">Wert verwenden</button>`}</td>`)}</tr>
    <tr><th scope="row">Eigene Punktnummer</th>${columns(p=>`<td>${active.has(p.id)&&p.role!=='ISYBAU-Geometrie'?
      `<button class="secondary" data-renumber-point="${esc(p.id)}">Neue Nummer</button>`:'–'}</td>`)}</tr>
    <tr><th scope="row">Dublette</th>${columns(p=>`<td>${!active.has(p.id)?
      `<button class="secondary" data-restore-point="${esc(p.id)}">Wiederherstellen</button>`:p.id!==chosen?.id&&available.length>1?
      `<button class="secondary" data-exclude-point="${esc(p.id)}">Entfernen</button>`:'–'}</td>`)}</tr>
    </tbody></table></div>`,
    (chosen&&available.length>1?`${manual?`<button class="secondary" data-reset-point="${esc(chosen.id)}">Auswahl zurücksetzen</button>`:''}
      <button class="primary" data-keep-point="${esc(chosen.id)}">Nur gewählten Wert behalten</button>`:'')+cancelButton);
}
function setProjectPoint(id,reset=false) {
  const comparison=analysis.duplicates.get(id);
  const p=comparison?.available.find(q=>q.id===id);
  if(!p) return;
  const savedChoice=project.pointChoices?.[p.num];
  if(reset?!savedChoice:savedChoice===id) return;
  recordEdit(reset?'Zurücksetzen der Punktwahl':'Punktwahl');
  project.pointChoices={...project.pointChoices,[p.num]:p.id};
  if(reset) delete project.pointChoices[p.num];
  selected=id;
  hiddenCodes.delete(p.code);
  map.focus(p);
  refreshData();
  showPointComparison(id);
  toast(reset?'Projektpunkt zurückgesetzt.':'Projektpunkt übernommen. Längen und Gefälle aktualisiert.');
}
function updateDuplicates(id,action) {
  const comparison=analysis.duplicates.get(id);
  if(!comparison) return;
  const {available,chosen}=comparison;
  const excluded=new Set(project.excludedPoints||[]);
  if(action==='restore') excluded.delete(id);
  if(action==='exclude'&&available.length>1&&chosen?.id!==id&&available.some(p=>p.id===id)) excluded.add(id);
  if(action==='keep'&&chosen?.id===id) for(const p of available) if(p.id!==id) excluded.add(p.id);
  const previous=project.excludedPoints||[];
  if(excluded.size===previous.length&&previous.every(point=>excluded.has(point))) return;
  recordEdit('Bearbeitung der Dubletten');
  project.excludedPoints=[...excluded];
  pointPick=null;refreshData();
  selected=analysis.projectPoint(analysis.byId.get(id))?.id||'';
  render();showPointComparison(id);
  toast(action==='restore'?'Originaleintrag wieder im Projekt verfügbar.':'Dubletten aus der Projektnutzung entfernt.');
}
function showPointRenumber(id) {
  const p=analysis.duplicates.get(id)?.available.find(item=>item.id===id);
  if(!p||p.role==='ISYBAU-Geometrie') return;
  dialog('Eigene Punktnummer vergeben',`<form id="renumberPointForm">
    <input type="hidden" name="pointId" value="${esc(id)}">
    <p>${esc(p.source)} · Zeile ${p.line} · Code ${esc(p.code)} · R ${fmt(p.x,3)} · H ${fmt(p.y,3)} · Höhe ${fmt(p.z,3)} m</p>
    <label class="form-field">Neue Punktnummer<input name="pointNumber" type="text" maxlength="30" required autofocus></label>
    <p>Der Messpunkt wird unter dieser Nummer eigenständig im Projekt geführt.</p>
    <div id="modalError" class="error" role="alert"></div></form>`,
    `<button class="secondary" data-compare-point="${esc(id)}">Zurück zum Vergleich</button>`+cancelButton+
    '<button type="submit" form="renumberPointForm" class="primary">Nummer übernehmen</button>',true);
}
function applyPointRenumber(form) {
  const id=String(form.get('pointId')||''), group=analysis.duplicates.get(id);
  const p=group?.available.find(item=>item.id===id);
  if(!p||p.role==='ISYBAU-Geometrie') return;
  const num=String(form.get('pointNumber')||'').trim();
  if(!num||num.length>30||/[\x00-\x1f]/.test(num)) return modalError('Gib eine Punktnummer mit 1 bis 30 Zeichen ein.');
  if([...analysis.byId.values()].some(q=>!q.vertices&&q.role!=='ISYBAU-Geometrie'&&
    q.num&&holdingKey(q.num)===holdingKey(num))) return modalError('Diese Punktnummer ist bereits vergeben.');
  recordEdit('Neue Punktnummer vergeben');
  const {code,x,y,z,isybauKind,isybauAttr}=p;
  project.pointEdits={...project.pointEdits,[id]:{num,code,x,y,z,isybauKind,isybauAttr}};
  if(project.pointChoices?.[p.num]===id) delete project.pointChoices[p.num];
  pointPick=null;dlg.close();refreshData();selectObject(id,true);
  const remaining=group.items.find(q=>q.id!==id&&analysis.duplicates.has(q.id));
  if(remaining) showPointComparison(remaining.id);
  toast(`Punkt ${num} übernommen.`);
}
const pairPointName=p=>p?.num||'Punkt fehlt';
function showShaftGroup(id) {
  const rows=analysis.shaftGroups.get(id);
  if(!rows) return;
  const table=rows.map(row=>{
    const before=`${pairPointName(row.lid)} → ${pairPointName(row.sole)}`;
    const after=`${pairPointName(row.a)} → ${pairPointName(row.b)}`;
    const distanceText=row.valid?`${fmt(distance(pointXY(row.a),pointXY(row.b)),3)} m`:'–';
    const status=row.omitted?'Ausgelassen':row.correction?'Korrigiert':'Aus CSV';
    return `<tr><td>${esc(row.source)}<small>Zeile ${row.line}</small></td>
      <td>${esc(before)}</td><td>${esc(after)}</td><td>${distanceText}</td><td>${status}</td>
      <td><button class="secondary" data-edit-shaft-row="${esc(row.id)}" data-shaft-group="${esc(id)}">Bearbeiten</button>
        <button class="secondary" data-toggle-shaft-row="${esc(row.id)}" data-shaft-group="${esc(id)}">${row.omitted?'Wieder verwenden':'Auslassen'}</button></td></tr>`;
  }).join('');
  dialog('Deckel-Sohlen-Zuordnungen korrigieren',
    `<p>Prüfe, welche Deckel und Sohlen zusammengehören. Du kannst einen Eintrag ändern oder aus der Projektnutzung nehmen. Die CSV bleibt erhalten.</p>
    <div class="table-box"><table><thead><tr><th>Quelle</th><th>CSV-Paar</th><th>Projektpaar</th><th>Abstand</th><th>Status</th><th>Aktion</th></tr></thead>
    <tbody>${table}</tbody></table></div>`,cancelButton);
}
function showShaftRowEdit(id,group) {
  const row=analysis.shaftRows.get(id);
  if(!row) return;
  const options=(name,label,code,current,position)=>{
    const sorted=analysis.activePoints.filter(p=>p.code===code&&p.role!=='ISYBAU-Geometrie'&&p.num&&
      (!analysis.duplicates.get(p.id)?.conflict||analysis.duplicates.get(p.id)?.chosen))
      .map(p=>({p,d:distance(pointXY(p),pointXY(position))})).sort((a,b)=>a.d-b.d);
    return `<label class="form-field">${label}<select name="${name}" required><option value="">Bitte auswählen</option>
      ${sorted.map(({p,d})=>`<option value="${esc(p.id)}" ${p.id===current?.id?'selected':''}>
        ${esc(p.num)} · H ${fmt(p.z,3)} m · ${fmt(d,3)} m · ${esc(p.source)} (Z. ${p.line})
      </option>`).join('')}</select></label>`;
  };
  dialog('Deckel und Sohle zuordnen',`<form id="shaftPairForm">
    <input type="hidden" name="rowId" value="${esc(id)}"><input type="hidden" name="groupId" value="${esc(group)}">
    <p>${esc(row.source)} · Zeile ${row.line}</p>
    ${options('deck','Deckel (5200)','5200',row.a,row.b||row.sole)}
    ${options('sole','Sohle (5280)','5280',row.b,row.a||row.lid)}
    <div id="modalError" class="error" role="alert"></div></form>`,
    (row.correction?`<button class="secondary" data-reset-shaft-row="${esc(id)}" data-shaft-group="${esc(group)}">CSV-Zuordnung wiederherstellen</button>`:'')+
    `<button class="secondary" data-check-shaft="${esc(group)}">Zurück</button>`+
    '<button type="submit" form="shaftPairForm" class="primary">Übernehmen</button>');
}
function updateShaftRow(id,group,correction) {
  if(!analysis.shaftRows.has(id)) return;
  recordEdit('Deckel-Sohlen-Zuordnung bearbeiten');
  project.shaftPairEdits={...project.shaftPairEdits};
  if(correction&&Object.keys(correction).length) project.shaftPairEdits[id]=correction;
  else delete project.shaftPairEdits[id];
  refreshData();
  const next=analysis.shaftGroups.has(group)?group:
    [...analysis.shaftGroups].find(([,rows])=>rows.some(row=>row.id===id))?.[0];
  if(next) showShaftGroup(next);
  else dlg.close();
}
function applyShaftRowEdit(form) {
  const row=String(form.get('rowId')||''),group=String(form.get('groupId')||'');
  const point=key=>analysis.projectPoint(analysis.byId.get(String(form.get(key)||'')));
  const deck=point('deck'),sole=point('sole');
  const valid=(p,code)=>p?.code===code&&p.num&&p.role!=='ISYBAU-Geometrie'&&
    (!analysis.duplicates.get(p.id)?.conflict||analysis.duplicates.get(p.id)?.chosen);
  if(!valid(deck,'5200')||!valid(sole,'5280')||deck.num===sole.num)
    return modalError('Wähle einen eindeutigen Deckel und eine eindeutige Sohle mit verschiedenen Punktnummern.');
  updateShaftRow(row,group,{deck:deck.id,sole:sole.id});
}
function showPointEditor(id) {
  const p=analysis.byId.get(id), duplicate=analysis.duplicates.get(id);
  if(p?.vertices||p?.role==='ISYBAU-Geometrie'||analysis.projectPoint(p)!==p||duplicate?.conflict&&!duplicate.chosen||!p) return;
  const field=(key,label,value,mode='')=>`<label class="form-field">${esc(label)}
    <input type="text" name="${key}" ${mode} value="${esc(value)}"></label>`;
  const coord=(key,label)=>field(key,label,p[key]===null?'':String(p[key]).replace('.',','),'inputmode="decimal"');
  const exportSelect=(key,label,choices,current)=>`<label class="form-field">${label}<select name="${key}">
    ${Object.entries(choices).map(([code,text])=>`<option value="${esc(code)}" ${code===current?'selected':''}>${esc(text)}</option>`).join('')}
    </select></label>`;
  dialog('Projektpunkt bearbeiten',`<form id="pointEditForm"><input type="hidden" name="pointId" value="${esc(id)}">
  <div class="fields-grid">${field('pointNumber','Punktnummer',p.num,'maxlength="120"')}
    ${field('pointCode','Punktcode',p.code,'maxlength="40"')}${coord('x','Rechtswert')}${coord('y','Hochwert')}${coord('z','Höhe (m)')}
    ${isInletCode(p.code)?exportSelect('isybauKind','ISYBAU-Punktkennung',{'':'Allgemeiner Anschlusspunkt (AP)',SE:'Straßenablauf (SE)'},p.isybauKind||''):''}
    ${Object.hasOwn(surveyedPointAttributes,p.code)?exportSelect('isybauAttr','Gemessener Punkt im ISYBAU-Export',
      {'':p.code==='5300'?'Unbekannt (PAU)':'Anschlusspunkt (AP)',...surveyedPointAttributes[p.code]},p.isybauAttr||''):''}</div>
  <p>Originaldatei und Originalwerte bleiben erhalten.</p><div id="modalError" class="error" role="alert"></div></form>`,
    (p.originalPoint?`<button class="secondary" data-reset-point-edit="${esc(id)}">Originalwerte wiederherstellen</button>`:'')+cancelButton+
    '<button type="submit" form="pointEditForm" class="primary">Übernehmen</button>');
}
function applyPointEdit(form) {
  const id=String(form.get('pointId')||''), p=analysis.byId.get(id);
  const duplicate=analysis.duplicates.get(id);
  if(!p||p.vertices||p.role==='ISYBAU-Geometrie'||analysis.projectPoint(p)!==p||duplicate?.conflict&&!duplicate.chosen) return;
  const raw=p.originalPoint||p,num=String(form.get('pointNumber')||'').trim();
  const enteredCode=String(form.get('pointCode')||'').trim(),code=enteredCode.match(/(?:^|\.\.)(\d{4})$/)?.[1]||enteredCode;
  const x=number(form.get('x')),y=number(form.get('y')),z=number(form.get('z'));
  if(x===null||y===null||(String(form.get('z')||'').trim()&&z===null)) return modalError('Gib Rechtswert, Hochwert und bei bekannter Höhe einen gültigen Höhenwert ein.');
  if(num.length>120||code.length>40) return modalError('Punktnummer oder Punktcode ist zu lang.');
  if(num!==p.num&&num&&analysis.activePoints.some(q=>q.id!==id&&q.num.toLowerCase()===num.toLowerCase()))
    return modalError('Diese Punktnummer gehört bereits zu einem anderen Projektpunkt.');
  const edit={num,code,x,y,z};
  if(code===p.code) {
    const attr=form.get('isybauAttr')??p.isybauAttr;
    const kind=form.get('isybauKind')??p.isybauKind;
    if(attr&&Object.hasOwn(surveyedPointAttributes[code]||{},attr)) edit.isybauAttr=attr;
    if(isInletCode(code)&&kind==='SE') edit.isybauKind=kind;
  }
  if(Object.keys(edit).every(key=>p[key]===edit[key])&&p.isybauKind===edit.isybauKind&&p.isybauAttr===edit.isybauAttr) {
    dlg.close();
    return;
  }
  recordEdit('Punktbearbeitung');
  project.pointEdits={...project.pointEdits};
  if(Object.keys(edit).every(k=>edit[k]===raw[k])) delete project.pointEdits[id];
  else {
    project.pointEdits[id]=edit;
    if(duplicate&&!duplicate.chosen&&raw.num) project.pointChoices={...project.pointChoices,[raw.num]:id};
  }
  dlg.close();
  refreshData();
  hiddenCodes.delete(code);
  selectObject(id,true);
}
function updateLineEdit(id,edit,label,nextHoldings=project.holdings) {
  const previous=editForLine(project,id);
  if(edit.start!==previous.start||edit.end!==previous.end) delete edit.deviationReview;
  if(nextHoldings===project.holdings&&JSON.stringify(edit)===JSON.stringify(previous)) return;
  recordEdit(label);
  project.holdings=nextHoldings;
  project.lineEdits={...project.lineEdits,[id]:edit};
  if(!Object.keys(edit).length) delete project.lineEdits[id];
  refreshData();
}
function toggleDeviationReview(id) {
  const deviation=analysis.flowByLine.get(id)?.deviation;
  if(!deviation?.reviewKey) return;
  const edit={...editForLine(project,id)};
  if(deviation.reviewed) delete edit.deviationReview;
  else edit.deviationReview=deviation.reviewKey;
  updateLineEdit(id,edit,'Prüfstatus der DXF-Abweichung');
  toast(deviation.reviewed?'Prüfung zurückgenommen.':'DXF-Abweichung als geprüft markiert.');
}
function eligibleMapPoints() {
  const candidates=analysis.activePoints.filter(isSolePoint);
  if(pointPick.creating) {
    const start=analysis.byId.get(pointPick.startId);
    return start?candidates.filter(p=>distinctEnds(start,p)):candidates;
  }
  const other=analysis.endpoint.get(pointPick.lineId)[1-pointPick.end];
  if(other.status!=='linked') return candidates;
  return analysis.flowByLine.get(pointPick.lineId).native?
    candidates.filter(p=>distinctEnds(other.p,p)):
    candidates.filter(p=>!samePoint(p,other.p));
}
function mapPickVertex() {
  if(!pointPick.creating) {
    const vertices=analysis.byId.get(pointPick.lineId).vertices;
    return pointPick.end===0?vertices[0]:vertices.at(-1);
  }
  const start=analysis.byId.get(pointPick.startId);
  return start?pointXY(start):null;
}
function beginHolding() {
  if(pointPick?.creating) {cancelMapPointPick();return;}
  const points=analysis.activePoints.filter(isSolePoint);
  if(!points.some(p=>distinctEnds(points[0],p))) {
    toast('Wähle für eine Haltung zwei verschiedene Sohlen-, Einlauf- oder Rohrdurchlasspunkte.');
    return;
  }
  pointPick={creating:true};
  render();
}
const holdingKey=value=>value.trim().normalize('NFC').toLowerCase();
function holdingNumbers(except) {
  return new Set(analysis.entities.filter(e=>e.id!==except&&typeof e.object==='string').map(e=>holdingKey(e.object)));
}
function addHolding(start,end) {
  if(!distinctEnds(start,end)) return;
  const used=holdingNumbers();
  let next=(project.holdings||[]).length+1, number;
  do {number='H-'+String(next++).padStart(3,'0');} while(used.has(holdingKey(number)));
  const holding={id:uid(),number,start:start.id,end:end.id};
  pointPick=null;
  selected=holding.id;
  hiddenLayers.delete('Haltungen');
  hiddenCodes.delete(start.code);
  hiddenCodes.delete(end.code);
  updateLineEdit(holding.id,{direction:1},'Anlegen der Haltung',[...(project.holdings||[]),holding]);
  showLineEditor(holding.id);
}
function startPointPick(lineId,end) {
  if(!analysis.endpoint.has(lineId)||(end!==0&&end!==1)) return;
  const line=analysis.byId.get(lineId);
  pointPick={lineId,end};
  if(!eligibleMapPoints().length) {
    pointPick=null;
    render();
    toast('Importiere einen passenden Sohlen-, Einlauf- oder Rohrdurchlasspunkt.');
    return;
  }
  selected=lineId;
  hiddenLayers.delete(line.layer);
  map.focusEndpoint(mapPickVertex());
  render();
}
function cancelMapPointPick() {
  pointPick=null;
  render();
}
function mapPointHit(ids) {
  if(!pointPick) return;
  if(ids.length===1) {assignMapPoint(ids[0]);return;}
  if(!ids.length) {toast('Klicke auf einen grün umrandeten Messpunkt.');return;}
  const vertex=mapPickVertex();
  const rows=ids.map(id=>{
    const p=analysis.byId.get(id);
    return `<tr><td>${esc(p.num||`Zeile ${p.line}`)}<small>${esc(p.source)} · ${p.line}</small></td>
      <td>${esc(p.code)} · ${esc(pointCodeName(p.code,p.role))}</td>
      <td>${Number.isFinite(p.z)?fmt(p.z,3)+' m':'–'}</td>
      ${vertex&&!pointPick.creating?`<td>${fmt(distance(vertex,pointXY(p)),3)} m</td>`:''}
      <td><button class="secondary" data-assign-map-point="${esc(p.id)}">${pointPick.creating?'Auswählen':'Zuordnen'}</button></td></tr>`;
  }).join('');
  dialog('Messpunkt auswählen',`<p>Am Klickort liegen mehrere Messpunkte.</p>
    <div class="table-box"><table><thead><tr><th>Punkt</th><th>Punktcode</th><th>Höhe</th>${vertex&&!pointPick.creating?'<th>Abstand zum Linienende</th>':''}<th>Auswahl</th></tr></thead><tbody>${rows}</tbody></table></div>`,
    '<button class="secondary" data-close>Weiter im Plan</button>');
}
function assignMapPoint(id) {
  if(!pointPick) return;
  const p=eligibleMapPoints().find(item=>item.id===id);
  if(!p) {toast('Dieser Punkt kann hier nicht zugeordnet werden.');return;}
  if(pointPick.creating) {
    if(dlg.open) dlg.close();
    const start=analysis.byId.get(pointPick.startId);
    if(start) addHolding(start,p);
    else {
      pointPick.startId=p.id;
      selected=p.id;
      render();
    }
    return;
  }
  const {lineId,end}=pointPick,key=end===0?'start':'end';
  pointPick=null;
  if(dlg.open) dlg.close();
  hiddenCodes.delete(p.code);
  updateLineEdit(lineId,{...editForLine(project,lineId),[key]:p.id},'Zuordnung des Sohlenpunkts');
  toast(`${p.num||'Messpunkt'} zugeordnet. Längen und Gefälle aktualisiert.`);
}
function viaField(value='') {
  return `<div class="via-field"><select name="via" aria-label="Zwischenpunkt">
    <option value="">Punkt wählen</option>
    ${viaOptions.map(p=>`<option value="${esc(p.id)}" ${p.id===value?'selected':''}>${esc(p.num||`Zeile ${p.line}`)} · ${esc(p.code)} · ${esc(p.source)} · ${p.line}</option>`).join('')}
    </select><button type="button" class="secondary" data-remove-via aria-label="Zwischenpunkt entfernen">${icon('close')}</button></div>`;
}
function showLineEditor(id,focusEnd) {
  const line=analysis.byId.get(id), flow=analysis.flowByLine.get(id);
  if(!flow) return;
  const edit=editForLine(project,id), ends=analysis.endpoint.get(id);
  const holding=line.holding;
  const attributes=holding||line.attributes||{};
  const label=linePipeValues(analysis.byLine.get(id));
  const options=analysis.activePoints.filter(isSolePoint);
  viaOptions=options;
  const option=(value,label,current)=>`<option value="${esc(value)}" ${value===current?'selected':''}>${esc(label)}</option>`;
  const pointName=p=>p.num||`Zeile ${p.line}`;
  const endpointField=(key,label,i)=>{
    const automatic=ends[i].automatic||ends[i];
    const autoLabel=automatic.status==='linked'?`${flow.native?'Ursprüngliche Auswahl':'Automatisch'} · ${pointName(automatic.p)}`:'Zuordnung offen';
    const current=analysis.projectPoint(analysis.byId.get(edit[key]))?.id||edit[key]||'';
    const vertex=i===0?line.vertices[0]:line.vertices.at(-1);
    const candidates=options.map(p=>({p,d:distance(vertex,pointXY(p))})).sort((a,b)=>a.d-b.d);
    return `<label class="form-field">${label}<select name="${key}" ${focusEnd===i?'autofocus':''}>
      ${option('',autoLabel,current)}
      ${current&&!options.some(p=>p.id===current)?option(current,'Manuelle Zuordnung prüfen',current):''}
      ${candidates.map(({p,d})=>option(p.id,`${pointName(p)} · ${p.code} · H ${fmt(p.z,3)} m · ${fmt(d,3)} m Abstand · ${p.source} (Z. ${p.line})`,current)).join('')}
      </select></label>`;
  };
  dialog('Haltung bearbeiten',`<form id="lineEditForm">
  <input type="hidden" name="lineId" value="${esc(id)}">
  <div class="editor-fields holding-metadata">
    <label class="form-field">Kennung<input type="text" name="holdingNumber" value="${esc(line.object)}" maxlength="120" required></label>
    <label class="form-field">Material<input type="text" name="holdingMaterial" value="${esc(attributes.material||label?.material||'')}" maxlength="120"></label>
    <label class="form-field">Durchmesser (mm)<input type="text" inputmode="decimal" name="holdingDiameter" value="${esc(attributes.diameter??label?.diameter??'')}"></label>
    <label class="form-field">Außendurchmesser (mm)<input type="number" min="1" max="99999" step="1" name="holdingOuterDiameter" value="${esc(attributes.outerDiameter??'')}"></label>
    <label class="form-field">Frühere Kennung (optional)<input type="text" maxlength="30" name="holdingFormerName" value="${esc(attributes.formerName??'')}"></label>
    <label class="form-field">Kantenart<select name="holdingKind">${option('0','Haltung',attributes.kind??(line.layer.toLowerCase()==='rohrdurchlass'?'1':'0'))}${option('1','Anschlussleitung',attributes.kind??(line.layer.toLowerCase()==='rohrdurchlass'?'1':'0'))}</select></label>
    <label class="form-field">Entwässerungsart<select name="holdingDrainage">${option('','Projektvorgabe verwenden',attributes.drainage||'')}${option('omit','Offen lassen',attributes.drainage)}${Object.entries(isybauCodes['2024'].EntwaesserungsartType).map(([v,n])=>option(v,v+' · '+n,attributes.drainage)).join('')}</select></label>
  </div>
  <div class="editor-fields">
    <label class="form-field">Fließrichtung<select name="direction">
    ${option('',holding?'Automatisch · Höhengefälle':'Automatisch · DXF-Pfeil oder Höhengefälle',String(edit.direction||''))}
    ${option('1',directionText(1),String(edit.direction||''))}
    ${option('-1',directionText(-1),String(edit.direction||''))}
    </select></label>
    ${endpointField('start','Sohlenpunkt am Linienanfang',0)}
    ${endpointField('end','Sohlenpunkt am Linienende',1)}
  </div>
  ${focusEnd===0||focusEnd===1?`<p>${esc(soleEndpointIssue(ends[focusEnd],flow.code,project.soleRange??defaultSoleRange)||flow.reason||'')}</p>
    <button class="secondary" type="button" data-pick-line="${esc(id)}" data-pick-end="${focusEnd}">Linienende im Plan zuordnen</button>`:''}
  <details${edit.via?.length?' open':''}><summary>Gemessene Zwischenpunkte</summary>
    <p>Reihenfolge vom Linienanfang zum Linienende.</p><div id="holdingVia">${(edit.via||[]).map(id=>viaField(analysis.projectPoint(analysis.byId.get(id))?.id||id)).join('')}</div>
    <button class="secondary" type="button" id="addHoldingVia">Zwischenpunkt hinzufügen</button>
  </details>
  ${options.length?'':'<p>Importiere Sohlen-, Einlauf- oder Rohrdurchlasspunkte, um sie hier zuzuordnen.</p>'}
  <div id="modalError" class="error" role="alert"></div></form>`,
    `<button type="button" class="secondary remove-connection" data-confirm-remove="${esc(id)}">Verbindung entfernen</button>`+
    cancelButton+'<button type="submit" form="lineEditForm" class="primary">Übernehmen</button>');
}
function applyLineEdit(form) {
  const id=String(form.get('lineId')||'');
  if(!analysis.flowByLine.has(id)) return modalError('Die Haltung wurde nicht gefunden.');
  const line=analysis.byId.get(id), holding=line.holding, before=holding||line.attributes||{};
  let attributes;
  if(form.get('holdingNumber')!=null) {
    const name=String(form.get('holdingNumber')).trim();
    const material=String(form.get('holdingMaterial')??before.material??'').trim();
    const enteredDiameter=String(form.get('holdingDiameter')??before.diameter??'').trim();
    const diameter=number(enteredDiameter);
    if(!name||name.length>120) return modalError('Gib eine Kennung mit 1 bis 120 Zeichen ein.');
    if(holdingNumbers(id).has(holdingKey(name))) return modalError('Diese Kennung ist im Projekt bereits vergeben.');
    if(material.length>120) return modalError('Das Materialfeld darf höchstens 120 Zeichen enthalten.');
    if(enteredDiameter&&(diameter===null||diameter<=0)) return modalError('Gib den Durchmesser in Millimetern als Zahl größer als null ein.');
    attributes={number:name,material,diameter};
    const kind=form.get('holdingKind')??before.kind,drainage=form.get('holdingDrainage')??before.drainage;
    if(kind!==undefined&&kind!==null&&kind!=='0'&&kind!=='1') return modalError('Wähle Haltung oder Anschlussleitung.');
    if(drainage&&drainage!=='omit'&&!Object.hasOwn(isybauCodes['2024'].EntwaesserungsartType,drainage)) return modalError('Wähle eine gültige Entwässerungsart.');
    const enteredOuter=String(form.get('holdingOuterDiameter')??before.outerDiameter??'').trim();
    const outer=Number(enteredOuter);
    if(enteredOuter&&(!Number.isInteger(outer)||outer<1||outer>99999))
      return modalError('Gib den Außendurchmesser als ganze Millimeter zwischen 1 und 99999 ein.');
    if(enteredOuter) attributes.outerDiameter=outer;
    const formerName=String(form.get('holdingFormerName')??before.formerName??'').trim();
    if(formerName.length>30) return modalError('Die frühere Kennung darf höchstens 30 Zeichen enthalten.');
    if(formerName) attributes.formerName=formerName;
    if(kind) attributes.kind=kind;
    if(drainage) attributes.drainage=drainage;
  }
  const start=String(form.get('start')||''),end=String(form.get('end')||'');
  const direction=Number(form.get('direction'));
  if([start,end].some(key=>{
    const p=analysis.byId.get(key);
    return key&&(!isSolePoint(p)||analysis.projectPoint(p)!==p);
  }))
    return modalError('Bitte für beide Linienenden einen vorhandenen Sohlenpunkt oder „Automatisch“ wählen.');
  const points=[start,end].map((key,i)=>{
    if(key) return analysis.byId.get(key);
    const item=analysis.endpoint.get(id)[i], auto=item.automatic||item;
    return auto.status==='linked'?auto.p:null;
  });
  if((start||end)&&(samePoint(...points)||(analysis.flowByLine.get(id).native&&points.every(Boolean)&&!distinctEnds(...points))))
    return modalError('Bitte unterschiedliche Sohlenpunkte für Linienanfang und Linienende wählen.');
  const edit={};
  const previous=editForLine(project,id);
  const via=(form.getAll?.('via')||previous.via||[]).filter(Boolean);
  if(via.length) {
    const ordered=[points[0],...via.map(key=>analysis.projectPoint(analysis.byId.get(key))),points[1]];
    if(ordered.some(p=>!isSolePoint(p))||new Set(ordered.map(p=>p.num||p.id)).size!==ordered.length||
      ordered.slice(1).some((p,i)=>distance(pointXY(p),pointXY(ordered[i]))===0))
      return modalError('Wähle gültige, verschiedene Zwischenpunkte zwischen den beiden Sohlenpunkten.');
    edit.via=via;
  }
  for(const [key,value] of [['start',start],['end',end]]) if(value) {
    const oldPoint=analysis.projectPoint(analysis.byId.get(previous[key]));
    edit[key]=oldPoint?.id===value?previous[key]:value;
  }
  if(direction===1||direction===-1) edit.direction=direction;
  if(previous.deviationReview) edit.deviationReview=previous.deviationReview;
  let nextHoldings=project.holdings;
  if(holding&&attributes) {
    const nextHolding={id:holding.id,start:holding.start,end:holding.end,lastVertices:holding.lastVertices,...attributes};
    if(JSON.stringify(holding)!==JSON.stringify(nextHolding))
      nextHoldings=project.holdings.map(h=>h.id===id?nextHolding:h);
  }
  if(!holding&&(attributes||previous.attributes)) edit.attributes=attributes||previous.attributes;
  updateLineEdit(id,edit,'Bearbeitung der Haltung',nextHoldings);
  dlg.close();
  toast('Haltung aktualisiert. Gefälle neu geprüft.');
}
function systemSelect(value) {
  return `<select name="crs"><option value="">Offen</option>${Object.entries(systems).map(([id,name])=>`<option value="${id}" ${value===id?'selected':''}>EPSG:${id} · ${name}</option>`).join('')}</select>`;
}
function projectSuggestion() {
  const coordinates=projectMapCoordinates();
  const guess=suggestion(coordinates);
  const declared=[...new Set(project.datasets.flatMap(d=>d.isybau?.systems||[]))];
  if(!declared.length) return guess;
  if(declared.length>1) return {...guess,reason:`ISYBAU-Dateien geben unterschiedliche Bezugssysteme an. ${guess.reason}`};
  const crs=Object.keys(systems).find(id=>isybauCrs({crs:id,confirmed:true})===declared[0]||`EPSG:${id}`===declared[0]);
  if(!crs) return guess;
  const prefix=/^(258|326)/.test(crs)&&guess.prefix;
  if(utmInputProblem(crs,prefix,coordinates)) return {...guess,reason:`Die ISYBAU-Angabe ${declared[0]} passt nicht zu den Koordinaten. ${guess.reason}`};
  return {crs,prefix,reason:`Die ISYBAU-Datei gibt ${declared[0]} an. Bitte für das Projekt bestätigen.`};
}
function projectMapCoordinates() {
  return analysis.activePoints.length?analysis.activePoints.map(pointXY):
    analysis.entities.filter(e=>!e.blockPart).flatMap(e=>e.vertices);
}
function showCrs(returnTo='') {
  const s=projectSuggestion();
  const crs=project.crs||s.crs,prefix=project.confirmed?project.prefix:s.prefix;
  const place=estimatedLocation(crs,prefix,projectMapCoordinates());
  const back=returnTo==='preview'?'isybau-preview':returnTo==='options'?'isybau':'';
  dialog('Projektbezugssystem',`<form id="crsForm"><input type="hidden" name="returnTo" value="${esc(returnTo)}">
  <p>${esc(s.reason)}</p><label class="form-field">Bezugssystem ${systemSelect(crs)}</label>
  <label class="checkbox"><input type="checkbox" name="prefix" ${prefix?'checked':''}> UTM-Zonenpräfix im Rechtswert enthalten</label>
  ${place?`<p>Abgeleitete Projektmitte bei dieser Einstellung: ${fmt(place[1],5)}° Breite, ${fmt(place[0],5)}° Länge.</p>`:''}
  <p>Die Auswahl beschriftet die Originalkoordinaten. Rechtswerte, Hochwerte und Höhen bleiben unverändert.</p><div id="modalError" class="error" role="alert"></div></form>`,
    (back?`<button class="secondary" data-exchange="${back}">Zurück zum Export</button>`:cancelButton)+
    '<button type="submit" form="crsForm" class="primary">Bezug bestätigen</button>',true);
}
function settings() {
  const input=(name,value)=>`<input name="${name}" type="text" inputmode="decimal" value="${fmt(value,Math.max(2,String(value).split('.')[1]?.length||0))}" required>`;
  const mapId=project.onlineMap||'topo';
  const custom=project.customMap||tileConfig;
  const logo=project.logo??localLogo;
  const logoBackground=project.logoBackground??localLogoBackground;
  const maps={auto:'Automatisch passend zur Projektlage',...Object.fromEntries(Object.entries(onlineMaps).map(([id,map])=>[id,map.name])),custom:'Eigene Kachelquelle'};
  const materialCodes=pipeLegendCodes();
  const materialOptions=Object.entries(isybauCodes['2024'].MaterialType);
  const legend=materialCodes.map(code=>`<label class="form-field">${esc(code)}<select name="pipeMaterial:${esc(code)}">
    <option value="">Offen lassen</option>
    ${materialOptions.map(([value,name])=>`<option value="${esc(value)}" ${project.pipeMaterials?.[code]===value?'selected':''}>${esc(value)} · ${esc(name)}</option>`).join('')}
    </select></label>`).join('');
  dialog('Einstellungen',`<form id="settingsForm"><label class="form-field">Suchabstand für Beschriftungen wie „BE 300“ (m)${input('range',project.range)}</label>
  <p style="margin-top:8px">Abstand vom Einfügepunkt des DXF-Texts zur Linienachse.</p>
  <label class="form-field">Suchabstand für DN-Beschriftungen (m)${input('dnRange',project.dnRange??defaultDnRange)}</label>
  <details><summary>DXF-Materiallegende</summary>
    <p>Die gewählten Materialcodes gelten für eindeutige Rohrangaben im aktuellen Projekt.</p>
    ${legend?`<div class="fields-grid">${legend}</div>`:'<p>Nach dem DXF-Import erscheinen hier die gefundenen Kürzel.</p>'}
  </details>
  <label class="form-field">Suchabstand Linienende zu Sohlenpunkt (m)${input('soleRange',project.soleRange??defaultSoleRange)}</label>
  <p style="margin-top:8px">Die Gefälleprüfung verwendet die gemessenen Höhen der zugeordneten Punkte.</p>
  <label class="form-field">Logo in der Kopfzeile<input type="file" name="logoFile" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"></label>
  <p>PNG, JPG oder WebP bis 1 MB. Das Logo kann in der Projektdatei gespeichert werden.</p>
  <label class="form-field">Hintergrund für eigene Logos<select name="logoBackground"><option value="dark" ${logoBackground==='dark'?'selected':''}>Dunkel für helle Logos</option><option value="light" ${logoBackground==='light'?'selected':''}>Hell für dunkle Logos</option></select></label>
  <label class="form-field">Vorhandenes Logo<select name="logoAction"><option value="keep">Beibehalten</option>

  ${logo?'<option value="remove">Ausblenden</option>':''}</select></label>
  <label class="form-field">Online-Karte<select id="onlineMapChoice" name="onlineMap">${Object.entries(maps).map(([id,name])=>`<option value="${id}" ${id===mapId?'selected':''}>${esc(name)}</option>`).join('')}</select></label>
  <div id="customMapFields" ${mapId==='custom'?'':'hidden'}>
  <label class="form-field">Online-Kachelquelle (HTTPS)<input name="tiles" type="text" value="${esc(custom.template)}"></label>
  <label class="form-field">Kartenanbieter und Lizenz<input name="tileCredit" type="text" value="${esc(custom.attribution)}"></label>
  <p>Die Kacheladresse enthält {z}, {x} und {y}.</p></div>
  <p>Die ausgewählte Karte wird nur mit aktivierter Online-Karte und bestätigtem Projektbezug geladen.</p><div id="modalError" class="error" role="alert"></div></form>`,
    cancelButton+'<button type="submit" form="settingsForm" class="primary">Anwenden</button>',true);
}
function pipeLegendCodes() {
  return [...new Set([...Object.keys(project.pipeMaterials||{}),...analysis.labels.map(label=>label.materialCode).filter(Boolean)])].sort();
}
function validPipeMaterials(value) {
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.entries(value)
    .every(([key,material])=>/^[\p{L}][\p{L}\d-]{0,19}$/u.test(key)&&Object.hasOwn(isybauCodes['2024'].MaterialType,material));
}
async function previewFiles(files) {
  if(!files.length) return;
  pending=[];issues=[];index=0;pendingArchives=[];
  function prepareFile(source) {
    try {
      const dxf=/\.dxf$/i.test(source.name),options={};
      const xml=/\.xml$/i.test(source.name)?openXml(source):null;
      if(xml) {
        const entry={source,dxf,xml,options:{format:xml.suggestedFormat}};
        refreshXmlPreview(entry);
        pending.push(entry);
        return;
      }
      const result=dxf?parseDxf(source):prepareTable(source,options);
      if(result.rows&&!result.rows.length&&!result.paths?.length) throw new Error('Die Datei enthält keine Datenzeilen.');
      const excluded=!!source.archive&&/\.txt$/i.test(source.name)&&(result.mapping.x<0||result.mapping.y<0||
        result.mapping.x==null||result.mapping.y==null);
      pending.push({source,dxf,xml,options,result,excluded});
    } catch(e) {issues.push(`${source.name} · ${e.message}`);}
  }
  for(const file of files) {
    try {
      const zip=/\.zip$/i.test(file.name);
      if(!zip&&!importPattern.test(file.name)) throw new Error('Unterstützt werden ASC, ASCII, TXT, CSV, DXF, XML und ZIP.');
      if(file.size>fileLimit) throw new Error('Die Datei überschreitet 35 MB.');
      const source={name:file.name,bytes:new Uint8Array(await file.arrayBuffer())};
      if(!zip) prepareFile(source);
      else {
        const entries=await readZip(source.bytes), id=uid();
        const previous=pending.length;
        for(const entry of entries) prepareFile({...entry,archive:id,archiveName:source.name});
        if(pending.length>previous) pendingArchives.push({id,name:source.name,originalBytes:toBase64(source.bytes),members:pending.length-previous});
      }
    } catch(e) {issues.push(`${file.name} · ${e.message}`);}
  }
  renderImport();
}
function refreshXmlPreview(entry) {
  try {
    entry.result=prepareXml(entry.xml,entry.options);
    entry.error='';
  } catch(e) {
    entry.result=null;
    entry.error=e.message;
  }
}
const chosen=(a,b)=>a===b?'selected':'';
function renderImport() {
  const entry=pending[index], issuesHtml=issues.length?`<p class="error">${issues.map(esc).join('<br>')}</p>`:'';
  if(!entry) {dialog('Dateiimport',issuesHtml||'<p>Keine Dateien ausgewählt.</p>',cancelButton);return;}
  const fileTabs=`<div class="file-tabs">${pending.map((f,i)=>`<button data-index="${i}" class="${i===index?'active':''}">${esc(f.source.name)}${f.excluded?' · Ausgelassen':f.error?' · Format prüfen':''}</button>`).join('')}</div>`;
  const includeToggle=pending.length>1||entry.source.archive?`<label class="checkbox"><input type="checkbox" id="includeImportFile" ${entry.excluded?'':'checked'}> Diese Datei übernehmen</label>`:'';
  const xmlFormat=entry.xml?`<label class="form-field xml-format">XML-Format<select id="xmlFormat">
    <option value="measurements" ${chosen('measurements',entry.options.format)}>Messdaten (Punkte)</option>
    <option value="isybau" ${chosen('isybau',entry.options.format)}>ISYBAU (Knoten und Kanten)</option>
    </select></label>`:'';
  const included=pending.filter(f=>!f.excluded);
  const errors=included.filter(f=>f.error);
  const importFooter=cancelButton+`<button id="submitImport" class="primary" ${errors.length||!included.length?'disabled':''}>${included.length===1?'Datei übernehmen':included.length+' Dateien übernehmen'}</button>`;
  if(entry.error) {
    dialog('Importvorschau',fileTabs+issuesHtml+includeToggle+xmlFormat+`<p class="error" role="alert">${esc(entry.error)}</p>
      <label class="checkbox"><input id="confirmImport" type="checkbox"> Zuordnungen der ausgewählten Dateien geprüft.</label><div id="modalError" class="error"></div>`,importFooter);
    return;
  }
  const v=entry.result;
  const resultRows=entry.dxf?v.layers.map(layer=>[layer,...['LINE','POINT','INSERT','TEXT','MTEXT'].map(type=>v.entities.filter(e=>!e.blockPart&&e.type===type&&e.layer===layer).length)]):v.rows.slice(0,8).map(r=>[r.line,...r.cells]);
  const headers=entry.dxf?['Ebene','LINE','POINT','INSERT','TEXT','MTEXT']:[entry.xml?'Datensatz':'Zeile',...v.names];
  const table=`<div class="table-box"><table><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${resultRows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const col=(key,label)=>`<label class="form-field">${esc(label)}<select name="${key}" data-map="${key}"><option value="-1">Ohne Zuordnung</option>${v.names.map((n,i)=>`<option value="${i}" ${chosen(i,v.mapping[key])}>${esc(n)}</option>`).join('')}</select></label>`;
  const decimal=`<label class="form-field">Dezimalzeichen<select id="decimal"><option value="." ${chosen('.',v.decimal)}>Punkt</option><option value="," ${chosen(',',v.decimal)}>Komma</option><option value="auto" ${chosen('auto',v.decimal)}>Punkt oder Komma</option></select></label>`;
  const controls=entry.xml?`<label class="form-field">XML-Element<select id="xmlElement">${(v.groups||[]).map(g=>`<option value="${esc(g.path)}" ${chosen(g.path,v.element)}>${esc(g.path)} · ${g.records.length}</option>`).join('')}</select></label>`:
    `<label class="form-field">Trennzeichen<select id="delimiter">${[['space','Leerzeichen'],[';','Semikolon'],[',','Komma'],['\t','Tabulator'],['|','Senkrechter Strich']].map(([d,label])=>`<option value="${d}" ${chosen(d,v.delimiter)}>${label}</option>`).join('')}</select></label><label class="checkbox"><input id="hasHeader" type="checkbox" ${v.header?'checked':''}> Erste Zeile ist Spaltenkopf</label>`;
  const mapping=entry.dxf||v.isIsybau?'':`<div class="fields-grid">${controls}${decimal}</div>
    <div class="fields-grid">${['number','code','x','y','z','sn','sx','sy','sz','distance','status'].map(key=>col(key,fields[key])).join('')}</div>`;
  const summary=entry.dxf?`${v.entities.filter(e=>!e.blockPart).length} Zeichenobjekte · ${v.blocks} Blockdefinitionen · ${esc(v.encoding)}`:
    v.isIsybau?`ISYBAU ${esc(v.version)} · ${v.mappable} von ${v.rows.length} Knotenpunkten kartierbar · ${v.paths.length} Kanten · ${esc(v.encoding)}${v.systems.length?' · Koordinatenbezug laut Datei: '+esc(v.systems.join(', ')):''}`:
    `${v.rows.length} ${entry.xml?'XML-Datensätze':'Datenzeilen'} · ${esc(v.encoding)}`;
  const skipped=entry.dxf&&(v.unsupported.length||v.blockIssues.length)?`<p class="notice">Ausgelassen: ${esc([...v.unsupported.map(([k,n])=>k+' ('+n+')'),...v.blockIssues.map(b=>'Block '+b)].join(', '))}</p>`:'';
  const readAttributes=v.attributesRead;
  const blockAttributeInfo=entry.dxf&&(readAttributes?.definitions||readAttributes?.values)?
    `<p>Blockattribute eingelesen: ${readAttributes.definitions} Definitionen (ATTDEF) · ${readAttributes.values} Werte (ATTRIB).</p>`:'';
  const coords=included.filter(f=>!f.error).flatMap(f=>f.dxf?f.result.entities.filter(e=>!e.blockPart).flatMap(e=>e.vertices):[
    ...f.result.rows.slice(0,24).map(r=>[number(r.cells[f.result.mapping.x],f.result.decimal),number(r.cells[f.result.mapping.y],f.result.decimal)]).filter(a=>a.every(Number.isFinite)),
    ...(f.result.paths||[]).slice(0,12).flatMap(path=>path.vertices)
  ]);
  const s=suggestion(coords);
  const xmlSkipped=v.skipped?`<p class="notice">${v.skipped} Kanten mit fehlenden oder ungültigen Koordinaten.</p>`:'';
  const xmlEdges=v.isIsybau&&v.paths.length?`<div class="table-box"><table><thead><tr><th>XML-Kante</th><th>Start R / H</th><th>Ende R / H</th></tr></thead><tbody>${v.paths.slice(0,5).map(e=>
    `<tr><td>${esc(e.object)}</td><td>${esc(e.vertices[0].join(' / '))}</td><td>${esc(e.vertices.at(-1).join(' / '))}</td></tr>`).join('')}</tbody></table></div>`:'';
  dialog('Importvorschau',fileTabs+issuesHtml+includeToggle+xmlFormat+`<p>${summary}</p>`+blockAttributeInfo+skipped+xmlSkipped+table+xmlEdges+mapping+
    `<hr class="modal-rule"><p><b>Koordinaten.</b> ${esc(s.reason)}${s.crs?' Vorschlag EPSG:'+s.crs+'.':''}</p>
    ${errors.length?'<p class="error">Bitte zuerst das XML-Format der markierten Dateien prüfen.</p>':''}
    <label class="checkbox"><input id="confirmImport" type="checkbox"> Zuordnungen geprüft. Dateien im gemeinsamen Plan mit Originalkoordinaten darstellen.</label><div id="modalError" class="error" role="alert"></div>`,
    importFooter);
}
function importNow() {
  const included=pending.filter(f=>!f.excluded);
  if(!included.length||included.some(f=>f.error)) return;
  if(!$('confirmImport').checked) return modalError('Bitte die Zuordnungen und gemeinsamen Originalkoordinaten bestätigen.');
  const ds=[],plans=[];
  for(const [i,f] of pending.entries()) {
    if(f.excluded) continue;
    try {
      if(f.dxf) plans.push(f.result);
      else ds.push((f.xml?buildXmlDataset:buildTable)(f.source,f.result,'',project.datasets.length+ds.length));
    }
    catch(e){index=i;renderImport();modalError(e.message);return;}
  }
  recordEdit('Dateiimport');
  project.datasets.push(...ds);project.plans.push(...plans);
  if(pendingArchives.length) project.archives=[...(project.archives||[]),...pendingArchives.filter(a=>included.some(f=>f.source.archive===a.id))];
  dlg.close();refreshData();
  const s=projectSuggestion();
  if(!project.confirmed&&s.crs) {project.crs=s.crs;project.prefix=s.prefix;render();}
  selected=plans.flatMap(p=>p.entities).find(e=>e.type==='LINE'&&!e.blockPart)?.id||ds[0]?.points[0]?.id||ds[0]?.xmlGeometry?.[0]?.id||selected;
  map.setHome(null);map.fit();render();
  toast(`${included.length} ${included.length===1?'Datei übernommen':'Dateien übernommen'}`);
  pending=[];pendingArchives=[];
}
function modalError(text) {const target=$('modalError');if(target) target.textContent=text;else toast(text);}
function saveFile(name,blob) {
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function exportProject() {
  const name=project.title.replace(/[^\p{L}\p{N} _.-]+/gu,'-').trim()||'Rink-Projekt';
  saveFile(name+'.rink',new Blob([JSON.stringify(project)],{type:'application/json'}));
  savedRevision=editRevision;dirty=false;toast('Projektdatei zum Speichern bereitgestellt.');
}
function openProjectFile(file) {
  return file.text().then(text=>{
    const p=JSON.parse(text);
    const xyz=q=>q&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&typeof q.code==='string'&&typeof q.id==='string';
    const array=Array.isArray;
    const source=d=>d&&typeof d.id==='string'&&typeof d.name==='string'&&typeof d.originalBytes==='string';
    const geometry=e=>e&&typeof e.id==='string'&&typeof e.layer==='string'&&array(e.vertices)&&e.vertices.length&&
      e.vertices.every(v=>array(v)&&v.length===2&&v.every(Number.isFinite))&&
      (e.blockAttributes===undefined||array(e.blockAttributes)&&e.blockAttributes.every(a=>a&&typeof a.tag==='string'&&typeof a.value==='string'));
    const edits=p?.lineEdits;
    const choices=p?.pointChoices;
    const pointEdits=p?.pointEdits;
    const shaftPairEdits=p?.shaftPairEdits;
    const holdings=p?.holdings;
    const validHoldings=holdings===undefined||(array(holdings)&&holdings.every(h=>h&&
      ['id','number','start','end'].every(key=>typeof h[key]==='string'&&h[key])&&
      (h.lastVertices===undefined||array(h.lastVertices)&&h.lastVertices.length===2&&h.lastVertices.every(v=>array(v)&&v.length===2&&v.every(Number.isFinite)))&&
      (h.material===undefined||typeof h.material==='string')&&
      (h.diameter==null||(Number.isFinite(h.diameter)&&h.diameter>0))));
    const validChoices=choices===undefined||(choices&&typeof choices==='object'&&!array(choices)&&
      Object.values(choices).every(id=>typeof id==='string'));
    const validPointEdits=pointEdits===undefined||(pointEdits&&typeof pointEdits==='object'&&!array(pointEdits)&&
      Object.values(pointEdits).every(e=>e&&typeof e.num==='string'&&typeof e.code==='string'&&
        Number.isFinite(e.x)&&Number.isFinite(e.y)&&(e.z===null||Number.isFinite(e.z))));
    const validShaftPairEdits=shaftPairEdits===undefined||(shaftPairEdits&&typeof shaftPairEdits==='object'&&!array(shaftPairEdits)&&
      Object.values(shaftPairEdits).every(e=>e&&typeof e==='object'&&!array(e)&&
        (e.omit===undefined||e.omit===true)&&
        ((e.deck===undefined&&e.sole===undefined)||(typeof e.deck==='string'&&e.deck&&typeof e.sole==='string'&&e.sole))));
    const validEdits=edits===undefined||(edits&&typeof edits==='object'&&!array(edits)&&Object.values(edits).every(edit=>
      edit&&typeof edit==='object'&&!array(edit)&&
      (edit.start===undefined||typeof edit.start==='string')&&(edit.end===undefined||typeof edit.end==='string')&&
      (edit.deviationReview===undefined||typeof edit.deviationReview==='string')&&
      (edit.direction===undefined||edit.direction===1||edit.direction===-1)));
    if(p?.format!=='rink-isybau'||p.version!==1||typeof p.title!=='string'||!Number.isFinite(p.range)||p.range<0||
      !validPointEdits||!validShaftPairEdits||!validHoldings||!validChoices||!validEdits||(p.pointCodeNames!==undefined&&!validCodeNames(p.pointCodeNames))||
      (p.pipeMaterials!==undefined&&!validPipeMaterials(p.pipeMaterials))||
      (p.dnRange!==undefined&&(!Number.isFinite(p.dnRange)||p.dnRange<0))||
      (p.excludedPoints!==undefined&&(!array(p.excludedPoints)||!p.excludedPoints.every(id=>typeof id==='string')))||
      (p.logo!==undefined&&p.logo!==''&&!validLogo(p.logo))||
      (p.logoBackground!==undefined&&!['light','dark'].includes(p.logoBackground))||
      (p.onlineMap!==undefined&&!['auto','custom',...Object.keys(onlineMaps)].includes(p.onlineMap))||
      (p.customMap!==undefined&&(!p.customMap||typeof p.customMap.template!=='string'||!validTileTemplate(p.customMap.template)||typeof p.customMap.attribution!=='string'))||
      (p.soleRange!==undefined&&(!Number.isFinite(p.soleRange)||p.soleRange<0))||
      !p.accepted||typeof p.accepted!=='object'||!array(p.datasets)||!array(p.plans)||
      (p.archives!==undefined&&(!array(p.archives)||!p.archives.every(d=>source(d)&&Number.isSafeInteger(d.members)&&d.members>0)))||
      !p.datasets.every(d=>source(d)&&array(d.rows)&&array(d.problems)&&d.rows.every(r=>r&&typeof r==='object')&&d.problems.every(r=>r&&typeof r==='object')&&array(d.points)&&d.points.every(xyz)&&
        (d.xmlGeometry===undefined||array(d.xmlGeometry)&&d.xmlGeometry.every(e=>geometry(e)&&e.xml===true)))||
      !p.plans.every(d=>source(d)&&array(d.layers)&&d.layers.every(l=>typeof l==='string')&&array(d.entities)&&d.entities.every(geometry)))
      throw new Error('Die Datei ist kein unterstütztes Rink-ISYBAU-Projekt.');
    p.plans=p.plans.map(enrichDxfAttributes);
    startProject(p);
    toast('Projekt geöffnet.');
  }).catch(e=>toast(e.message));
}
function startProject(p,demo=false) {
  editHistory.length=0;
  redoHistory.length=0;
  savedRevision=editRevision=0;
  project=p;selected='';pointPick=null;dirty=false;exchangeOptions=null;osmEnabled=false;hiddenCodes.clear();hiddenLayers.clear();
  refreshData();
  const line=demo?analysis.lines.find(l=>l.layer==='Schachtsohle'):null;
  if(line) {
    selected=line.id;
    const [x,y]=center(...line.vertices);
    map.setHome([x-104,y-29,x+42,y+75]);
  } else map.setHome(null);
  map.home();render();
}
function loadDemo() {
  const p=emptyProject();
  p.title='Beispielprojekt · Synthetische Messdaten';
  p.crs='25832';p.prefix=true;
  for(const {name,bytes} of demoSources) {
    const source={name,bytes:Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))};
    if(/\.dxf$/i.test(name)) p.plans.push(parseDxf(source));
    else p.datasets.push(buildTable(source,prepareTable(source),'',p.datasets.length));
  }
  startProject(p,true);
}
function projectMenu() {
  dialog('Projektaktionen',`<div class="dialog-actions">
  <button class="secondary" id="newProject">${icon('file')} Leeres Projekt beginnen</button>
  <button class="secondary" id="demoProject">${icon('map')} Beispieldaten anzeigen</button>
  <button class="secondary" id="renameProject">${icon('text')} Projektnamen ändern</button>
  </div>`,cancelButton,true);
}
function showProjectNameEditor() {
  dialog('Projektnamen ändern',`<form id="renameForm"><label class="form-field">Projektname
    <input id="projectTitleInput" name="title" type="text" maxlength="120" value="${esc(project.title)}" required></label></form>`,
    cancelButton+'<button type="submit" form="renameForm" class="primary">Übernehmen</button>',true);
  $('projectTitleInput').select();
}
function replacement(action) {
  if(!dirty) {action();return;}
  dialog('Aktuelles Projekt wechseln',`<p>Das Projekt wurde seit der letzten Speicherung geändert.</p>`,cancelButton+
    '<button id="leaveProject" class="secondary">Ohne Speichern wechseln</button><button id="saveThenLeave" class="primary">Speichern und wechseln</button>',true);
  $('leaveProject').onclick=action;$('saveThenLeave').onclick=()=>{exportProject();action();};
}
for(const name of ['import','emptyImport']) $(name).onclick=()=>$('files').click();
$('files').onchange=e=>{previewFiles([...e.target.files]);e.target.value='';};
$('open').onclick=()=>replacement(()=>{if(dlg.open)dlg.close();$('projectFile').click();});
$('emptyOpen').onclick=$('open').onclick;
$('emptyDemo').onclick=()=>replacement(()=>{if(dlg.open)dlg.close();loadDemo();});
$('projectFile').onchange=e=>{const file=e.target.files[0];if(file)openProjectFile(file);e.target.value='';};
$('save').onclick=exportProject;
$('export').onclick=showExport;
$('osm').onclick=toggleOsm;
globalThis.addEventListener?.('online',()=>render());
globalThis.addEventListener?.('offline',()=>render());
globalThis.addEventListener?.('beforeunload',event=>{
  if(!dirty) return;
  event.preventDefault();
  event.returnValue='';
});
$('projectMenu').onclick=projectMenu;
$('editProjectName').onclick=showProjectNameEditor;
$('undoEdit').onclick=()=>navigateEdits(editHistory,redoHistory,'rückgängig gemacht');
$('redoEdit').onclick=()=>navigateEdits(redoHistory,editHistory,'wiederholt');
$('crs').onclick=()=>showCrs();
$('settings').onclick=settings;
$('newHolding').onclick=beginHolding;
$('cancelPointPick').onclick=cancelMapPointPick;
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&pointPick&&!dlg.open) cancelMapPointPick();
});
$('textToggle').onclick=()=>{labels=!labels;render();};
$('fit').onclick=$('overview').onclick=()=>map.fit();
$('homeView').onclick=()=>map.home();
$('in').onclick=()=>map.zoom(1.37);
$('out').onclick=()=>map.zoom(1/1.37);
$('collapse').onclick=e=>{const wrap=e.currentTarget.closest('.checks');e.currentTarget.setAttribute('aria-expanded',String(!wrap.classList.toggle('collapsed')));};
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b) return;
  const d=b.dataset;
  if('close' in d) dlg.close();
  if(d.tab||b.id==='showSources') {tab=d.tab||'files';document.querySelector('.checks').classList.remove('collapsed');renderChecks();}
  if(d.select) selectObject(d.select,true,true);
  if(d.renameCode) showCodeNameEditor(d.renameCode);
  if(d.editPoint) showPointEditor(d.editPoint);
  if(d.resetPointEdit&&Object.hasOwn(project.pointEdits||{},d.resetPointEdit)) {
    recordEdit('Wiederherstellen der Originalwerte');
    delete project.pointEdits[d.resetPointEdit];
    dlg.close();refreshData();
  }
  if(b.id==='addHoldingVia') $('holdingVia').insertAdjacentHTML('beforeend',viaField());
  if('removeVia' in d) b.closest('.via-field').remove();
  if(d.confirmRemove) {
    const line=analysis.byId.get(d.confirmRemove);
    if(line) dialog('Verbindung entfernen',`<p>Verbindung ${esc(line.object)} aus dem Projekt entfernen?</p>
      <p>${line.native?'Die Messpunkte bleiben erhalten.':'Die Messpunkte und die ursprüngliche DXF-Linie bleiben erhalten.'} Du kannst die Verbindung über die Prüfliste wiederherstellen.</p>`,cancelButton+
      `<button class="primary" data-remove-holding="${esc(line.id)}">Entfernen</button>`,true);
  }
  if(d.removeHolding||d.restoreHolding) {
    const id=d.removeHolding||d.restoreHolding, edit={...editForLine(project,id)};
    if(d.removeHolding) edit.removed=true;
    else delete edit.removed;
    if(pointPick?.lineId===id) pointPick=null;
    if(dlg.open) dlg.close();
    updateLineEdit(id,edit,d.removeHolding?'Entfernen der Verbindung':'Wiederherstellen der Verbindung');
  }
  if(d.pickLine) {
    if(dlg.open) dlg.close();
    startPointPick(d.pickLine,Number(d.pickEnd));
  }
  if(d.assignMapPoint) assignMapPoint(d.assignMapPoint);
  if(d.reviewLine) toggleDeviationReview(d.reviewLine);
  if(d.comparePoint) {
    selectObject(d.comparePoint,true,true);
    showPointComparison(d.comparePoint);
  }
  if(d.renumberPoint) showPointRenumber(d.renumberPoint);
  if(d.checkShaft) showShaftGroup(d.checkShaft);
  if(d.editShaftRow) showShaftRowEdit(d.editShaftRow,d.shaftGroup);
  if(d.resetShaftRow) updateShaftRow(d.resetShaftRow,d.shaftGroup,null);
  if(d.toggleShaftRow) {
    const row=analysis.shaftRows.get(d.toggleShaftRow);
    if(row) {
      const correction={...row.correction};
      if(row.omitted) delete correction.omit;
      else correction.omit=true;
      updateShaftRow(row.id,d.shaftGroup,correction);
    }
  }
  if(d.checkLine) {
    selectObject(d.checkLine,true,true);
    showLineEditor(d.checkLine,Number(d.checkEnd));
  }
  if(d.usePoint) setProjectPoint(d.usePoint);
  if(d.resetPoint) setProjectPoint(d.resetPoint,true);
  if(d.excludePoint) updateDuplicates(d.excludePoint,'exclude');
  if(d.restorePoint) updateDuplicates(d.restorePoint,'restore');
  if(d.keepPoint) updateDuplicates(d.keepPoint,'keep');
  if(d.editLine) showLineEditor(d.editLine);
  if(d.reverseLine) {
    const flow=analysis.flowByLine.get(d.reverseLine);
    if(flow?.activeDirection) {
      updateLineEdit(d.reverseLine,{...editForLine(project,d.reverseLine),direction:-flow.activeDirection},'Änderung der Fließrichtung');
      toast('Fließrichtung umgekehrt. Gefälle neu geprüft.');
    }
  }
  if(d.index!=null) {index=Number(d.index);renderImport();}
  if(b.id==='submitImport') importNow();
  if(b.id==='newProject') replacement(()=>{dlg.close();startProject(emptyProject());});
  if(b.id==='demoProject') replacement(()=>{dlg.close();loadDemo();});
  if(b.id==='renameProject') showProjectNameEditor();
  if(d.source) {
    const file=importSources().find(f=>f.id===d.source);
    if(file) saveFile(file.name,new Blob([Uint8Array.from(atob(file.originalBytes),c=>c.charCodeAt(0))]));
  }
  if(d.removeSource) confirmSourceRemoval(d.removeSource);
  if(d.confirmSourceRemoval) removeSource(d.confirmSourceRemoval);
  exchangeClick(b);
});
document.addEventListener('change',e=>{
  const t=e.target,d=t.dataset;
  if(t.id==='includeImportFile'&&pending[index]) {pending[index].excluded=!t.checked;renderImport();}
  if(t.id==='profileHolding'&&t.value) selectObject(t.value,true,true);
  if(t.id==='onlineMapChoice') $('customMapFields').hidden=t.value!=='custom';
  if(d.kind) {(d.kind==='code'?hiddenCodes:hiddenLayers)[t.checked?'delete':'add'](d.value);render();}
  if(d.map||['delimiter','decimal','hasHeader','xmlElement','xmlFormat'].includes(t.id)) {
    const f=pending[index];
    if(d.map) (f.options.mapping||={})[d.map]=Number(t.value);
    if(t.id==='delimiter') {f.options.delimiter=t.value;delete f.options.mapping;}
    if(t.id==='decimal') f.options.decimal=t.value;
    if(t.id==='hasHeader') {f.options.header=t.checked;delete f.options.mapping;}
    if(t.id==='xmlElement') {f.options.element=t.value;delete f.options.mapping;}
    if(t.id==='xmlFormat') f.options={format:t.value};
    if(f.xml) refreshXmlPreview(f);
    else f.result=prepareTable(f.source,f.options);
    renderImport();
  }
});
document.addEventListener('submit',async e=>{
  e.preventDefault();
  const form=new FormData(e.target);
  exchangeSubmit(e.target.id,form);
  switch(e.target.id) {
    case 'codeNameForm': applyCodeName(form);break;
    case 'pointEditForm': applyPointEdit(form);break;
    case 'renumberPointForm': applyPointRenumber(form);break;
    case 'shaftPairForm': applyShaftRowEdit(form);break;
    case 'lineEditForm': applyLineEdit(form);break;
    case 'association': {
      const line=String(form.get('line'));
      if(project.accepted[selected]!==line) {
        recordEdit('Linienzuordnung');
        project.accepted[selected]=line;
        refreshData();
      }
      toast('Linienzuordnung bestätigt.');break;
    }
    case 'settingsForm': {
      const range=number(form.get('range')),soleRange=number(form.get('soleRange')),dnRange=number(form.get('dnRange'));
      if([range,soleRange,dnRange].some(v=>v===null||v<0)) return modalError('Bitte für die Suchabstände Werte ab 0 m eingeben.');
      const pipeMaterials=Object.fromEntries(pipeLegendCodes().map(code=>[code,String(form.get('pipeMaterial:'+code)||'')]).filter(([,material])=>material));
      if(!validPipeMaterials(pipeMaterials)) return modalError('Bitte gültige Materialcodes in der DXF-Materiallegende wählen.');
      const onlineMap=String(form.get('onlineMap')||project.onlineMap||'topo');
      if(!['auto','custom',...Object.keys(onlineMaps)].includes(onlineMap)) return;
      const template=String(form.get('tiles')||'').trim(),attribution=String(form.get('tileCredit')||'').trim();
      if(onlineMap==='custom'&&(!validTileTemplate(template)||!attribution))
        return modalError('Gib eine zulässige HTTPS-Kachelquelle mit {z}, {x}, {y} und Quellenangabe ein.');
      const targetProject=project,file=form.get('logoFile');
      const logoAction=form.get('logoAction');
      let logo=logoAction==='remove'?'':undefined;
      if(file?.size) {
        try {logo=await readLogo(file);} catch(err) {if(project===targetProject&&dlg.open) modalError(err.message);return;}
        if(project!==targetProject||!dlg.open||$('settingsForm')!==e.target) return;
      }
      const logoBackground=form.get('logoBackground');
      const preferencesChanged=(logo!==undefined&&logo!==localLogo)||
        (['light','dark'].includes(logoBackground)&&logoBackground!==localLogoBackground);
      const settingsChanged=range!==project.range||soleRange!==(project.soleRange??defaultSoleRange)||dnRange!==(project.dnRange??defaultDnRange)||
        JSON.stringify(pipeMaterials)!==JSON.stringify(project.pipeMaterials||{})||
        onlineMap!==(project.onlineMap||'topo')||
        (onlineMap==='custom'&&(template!==project.customMap?.template||attribution!==project.customMap?.attribution))||
        (logo!==undefined&&logo!==(project.logo??localLogo))||
        (['light','dark'].includes(logoBackground)&&logoBackground!==(project.logoBackground??localLogoBackground));
      if(!settingsChanged&&!preferencesChanged) {dlg.close();return;}
      recordEdit('Änderung der Projekteinstellungen',preferencesChanged?()=>{
        const previousLogo=localLogo, previousBackground=localLogoBackground;
        return ()=>{
          localLogo=previousLogo;localLogoBackground=previousBackground;
          try {
            globalThis.localStorage.setItem(logoStorageKey,localLogo);
            globalThis.localStorage.setItem(logoBackgroundKey,localLogoBackground);
          } catch {}
        };
      }:undefined);
      if(logo!==undefined) {
        project.logo=localLogo=logo;
        try {globalThis.localStorage.setItem(logoStorageKey,logo);} catch {}
      }
      if(['light','dark'].includes(logoBackground)) {
        project.logoBackground=localLogoBackground=logoBackground;
        try {globalThis.localStorage.setItem(logoBackgroundKey,logoBackground);} catch {}
      }
      if(onlineMap==='custom') project.customMap={template,attribution};
      Object.assign(project,{range,soleRange,dnRange,pipeMaterials,onlineMap});dlg.close();refreshData();toast('Einstellungen angewendet.');break;
    }
    case 'crsForm': {
      const crs=String(form.get('crs')),prefix=form.has('prefix');
      if(!crs) return modalError('Bitte ein Bezugssystem auswählen.');
      if(prefix&&crs.startsWith('314')) return modalError('Die UTM-Zonenpräfix-Option ist nur für UTM gültig.');
      const problem=utmInputProblem(crs,prefix,projectMapCoordinates());
      if(problem) return modalError(problem);
      const returnTo=form.get('returnTo');
      if(!project.confirmed||project.crs!==crs||project.prefix!==prefix) recordEdit('Änderung des Bezugssystems');
      Object.assign(project,{crs,prefix,confirmed:true});
      if(returnTo==='preview') {render();showIsybauPreview();}
      else if(returnTo==='options') {render();showIsybauOptions();}
      else if(returnTo==='map') {dlg.close();toggleOsm();}
      else {dlg.close();render();}
      break;
    }
    case 'renameForm': {
      const title=String(form.get('title')).trim();
      if(!title) return;
      if(title!==project.title) {
        recordEdit('Änderung des Projektnamens');
        project.title=title;
      }
      dlg.close();render();break;
    }
  }
});
startProject(emptyProject());
