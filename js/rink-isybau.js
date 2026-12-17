const isybauVersion={'2006':'2006-10','2013':'2013-02','2017':'2017-07','2024':'2024-06'};
const nodeCodes={
  5200:{type:0,attr:'DMP'},5280:{type:0,attr:'SMP'},5300:{type:0,attr:'PAU',shape:2},
  5281:{type:1,attr:'RAP',kind:'AP'},4020:{type:1,attr:'AP',kind:'AP'},
  4031:{type:1,attr:'AP',kind:'AP'},4100:{type:1,attr:'RAP',kind:'AP'}
};
const inletPointAttributes={DMP:'Deckelmittelpunkt',SE:'Straßenablauf',AP:'Anschlusspunkt'};
const surveyedPointAttributes={
  5300:{DMP:'Deckelmittelpunkt'},
  4020:inletPointAttributes,
  4031:inletPointAttributes
};
const xmlString=value=>esc(String(value??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,''));
const xmlTag=(name,text)=>`<${name}>${xmlString(text)}</${name}>`;
const xmlIf=(name,text)=>text===null||text===undefined||text===''?'':xmlTag(name,text);
const xmlBlock=(name,body)=>`<${name}>${body}</${name}>`;
const isybauDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function isybauCrs(project) {
  const crs=project.crs;
  if(!project.confirmed) return '';
  if(/^2583[123]$/.test(crs)) return 'ETRS89_UTM'+crs.slice(-2);
  if(/^3146[6-9]$/.test(crs)) return 'DE_DHDN_3GK'+(Number(crs.slice(-1))-4);
  return /^\d+$/.test(crs)?'EPSG:'+crs:'';
}
function isybauMaterial(value,codes) {
  const input=String(value||'').trim();
  if(!input) return '';
  if(/^(be|beton)$/i.test(input)&&Object.hasOwn(codes,'B')) return 'B';
  return Object.hasOwn(codes,input.toUpperCase())?input.toUpperCase():
    Object.keys(codes).find(code=>norm(codes[code])===norm(input))||'';
}
function isybauNumber(value,integerDigits,decimals) {
  if(!Number.isFinite(value)) return null;
  const written=value.toFixed(decimals);
  return Math.abs(Number(written))<10**integerDigits?written:null;
}
function makeIsybau(project,model,options) {
  const error=[],warnings=[], nodes=new Map(), nodesByPoint=new Map(), edges=[];
  const year=String(options.year||'');
  const codes=isybauCodes[year];
  if(!codes) return {error:['Bitte eine ISYBAU-Version wählen.'],warnings,nodes,edges};
  const require=(ok,message)=>{if(!ok)error.push(message);};
  const crs=isybauCrs(project);
  require(crs,'Projektbezugssystem bestätigen.');
  require(Object.hasOwn(codes.DatenstatusType,options.status),'Datenstatus auswählen.');
  require(isybauDate(options.date),'Ein gültiges Erstellungsdatum eingeben.');
  require(isybauDate(options.revision),'Einen gültigen Bearbeitungsstand eingeben.');
  require(/^.{5}$/u.test(options.collective||''),'Kollektivkennung mit genau 5 Zeichen eingeben.');
  if(year==='2006'||year==='2013') {
    const maxName=year==='2006'?40:255;
    require(!!options.property&&Array.from(options.property).length<=20,'Liegenschaftsnummer mit höchstens 20 Zeichen eingeben.');
    require(!!options.propertyName&&Array.from(options.propertyName).length<=maxName,`Liegenschaftsbezeichnung für XML ${year} mit höchstens ${maxName} Zeichen eingeben.`);
  }
  if(options.requireHydraulics==='yes')
    error.push('Hydraulikdaten sind für diese Lieferung erforderlich. Rink erzeugt aus Messung und DXF nur Stammdaten. Verwende für die Hydraulik die geprüften Berechnungsdaten des Projekts.');
  const hydraulicsSources=project.datasets.filter(ds=>ds.isybau?.hydraulicsCount>0);
  for(const ds of hydraulicsSources)
    warnings.push(`${ds.name} · ${ds.isybau.hydraulicsCount} Hydraulikdatenkollektiv(e) in der Importdatei. Prüfe, ob der Auftrag sie verlangt. Dieser Export enthält Stammdaten.`);
  require((options.heightCrs||'').length<=30,'Höhenbezug darf höchstens 30 Zeichen enthalten.');
  if(year==='2006') warnings.push('XML 2006-10 hat keine Felder für Lage- und Höhenbezug. Gib die Bezugssysteme bei der Übergabe separat an. Die Messwerte bleiben unverändert.');
  else if(!options.heightCrs) warnings.push('Höhenbezug ist offen. Die Höhen werden unverändert übernommen.');
  const exportPoints=model.activePoints.filter(p=>p.role!=='ISYBAU-Geometrie'&&Object.hasOwn(nodeCodes,p.code));
  const pointKey=p=>JSON.stringify([p.num,p.code,p.x,p.y,p.z]);
  const canonicalByValue=new Map();
  const canonicalById=new Map();
  for(const p of exportPoints) {
    const key=p.num?pointKey(p):p.id;
    if(!canonicalByValue.has(key)) canonicalByValue.set(key,p);
    canonicalById.set(p.id,canonicalByValue.get(key));
  }
  const partners=new Map();
  const link=(a,b)=>{
    if(!partners.has(a.id)) partners.set(a.id,new Set());
    partners.get(a.id).add(b);
  };
  for(const row of model.shaftRows.values()) {
    if(row.omitted) continue;
    const deck=canonicalById.get(row.a?.id), sole=canonicalById.get(row.b?.id);
    if(row.valid&&deck&&sole) {
      link(deck,sole);
      link(sole,deck);
    }
  }
  for(const check of model.checks) if(check.group==='Konflikt'&&check.action?.type==='shaft-pairs')
    error.push(`${check.title} · Korrektur in der Prüfliste erforderlich.`);
  const nodeScope=options.nodeScope||'all';
  require(['all','omit-free-rap','network'].includes(nodeScope),'Exportumfang auswählen.');
  const drainageDefault=options.drainageDefault||'';
  if(drainageDefault) require(Object.hasOwn(codes.EntwaesserungsartType,drainageDefault),'Entwässerungsart des Projekts prüfen.');
  const numbers=new Set();
  const lengthOk=s=>typeof s==='string'&&s.trim()&&Array.from(s).length<=30&&!/[\x00-\x1f]/.test(s);
  for(const p of exportPoints) {
    if(isZeroPointNumber(p.num)) {
      error.push(`${p.source} · Datensatz ${p.line}: Punktnummer 0 durch eine eindeutige Nummer ersetzen.`);
      continue;
    }
    const duplicate=model.duplicates.get(p.id);
    if(duplicate?.conflict&&!duplicate.chosen&&!numbers.has(p.num)) {
      error.push(`${p.num} · Projektpunkt in der Prüfliste auswählen.`);
      numbers.add(p.num);
    }
    const canonical=canonicalById.get(p.id);
    const linked=partners.get(canonical.id);
    const other=linked?.values().next().value;
    if(linked?.size>1) error.push(`${p.num} · Widersprüchliche Deckel-Sohlen-Zuordnung in den Importquellen.`);
    const paired=linked?.size===1&&partners.get(other.id)?.size===1;
    const origin=paired&&canonical.code==='5200'?other:canonical, name=origin.num;
    if(!lengthOk(name)) {
      error.push(`${origin.source} · Datensatz ${origin.line} braucht eine Objektbezeichnung mit höchstens 30 Zeichen.`);
      continue;
    }
    const spec=nodeCodes[origin.code];
    const kind=origin.isybauKind||spec.kind;
    if(spec.type===1&&!Object.hasOwn(codes.PunktkennungType,kind))
      error.push(`${name} · Punktkennung für XML-${year} prüfen.`);
    if(!nodes.has(name)) nodes.set(name,{...spec,kind,name,points:new Map()});
    const node=nodes.get(name);
    nodesByPoint.set(p.id,node);
    if(p===canonical) {
      const point=p;
      const attr=point.isybauAttr||nodeCodes[point.code].attr;
      if(point.isybauAttr&&!Object.hasOwn(surveyedPointAttributes[point.code]||{},attr))
        error.push(`${name} · Geometrieattribut prüfen.`);
      if(!isybauNumber(point.x,8,3)||!isybauNumber(point.y,7,3)||
        (Number.isFinite(point.z)&&!isybauNumber(point.z,4,3))) {
        error.push(`${name} · Koordinate oder Höhe liegt außerhalb des ISYBAU-Wertebereichs.`);
      }
      node.points.set(point.id,{...point,attr});
    }
  }
  const visibleNetwork=new Set([...nodes.keys()].map(n=>n.toLowerCase()));
  require(visibleNetwork.size===nodes.size,'Knotenkennungen unterscheiden sich nur durch Groß- und Kleinschreibung.');
  const routes=new Map(exchangeLines(model).map(item=>[item.line.id,item]));
  for(const line of model.lines) {
    const item=routes.get(line.id);
    const name=item?.number||line.object||line.layer;
    if(!item) {error.push(`${name} · Zwei gültige Sohlenpunkte zuordnen.`);continue;}
    const {flow,meta}=item;
    const route=flow.activeDirection===-1?[...item.points].reverse():item.points;
    const inlet=nodesByPoint.get(route[0].id), outlet=nodesByPoint.get(route.at(-1).id);
    require(lengthOk(name),`${name} · Haltungskennung auf höchstens 30 Zeichen kürzen.`);
    const key=name.toLowerCase();
    require(!visibleNetwork.has(key),`${name} · Objektkennung bereits vergeben.`);
    visibleNetwork.add(key);
    require(!!inlet&&!!outlet&&inlet!==outlet,`${name} · Zwei verschiedene exportierbare Knoten sind erforderlich.`);
    require(!!flow.activeDirection&&!flow.ambiguousArrow||flow.manualDirection,`${name} · Fließrichtung bestätigen.`);
    require(route.every(p=>isybauNumber(p.z,4,3)!==null),`${name} · Gemessene Sohlenhöhen fehlen oder liegen außerhalb des Wertebereichs.`);
    require(isybauNumber(flow.horizontal,4,2)!==null&&isybauNumber(flow.length3d,4,2)!==null,`${name} · Längen müssen unter 10000 m liegen.`);
    const material=isybauMaterial(item.material,codes.MaterialType);
    if(item.material&&!material) error.push(`${name} · Das Material „${item.material}“ hat keinen gültigen Code für XML-${year}.`);
    if(!material&&!item.material) warnings.push(`${name} · Material offen.`);
    const diameter=item.diameter;
    if(diameter!==null&&(!Number.isInteger(diameter)||diameter<=0||diameter>99999))
      error.push(`${name} · Durchmesser als ganze Millimeter zwischen 1 und 99999 eingeben.`);
    if(diameter===null) warnings.push(`${name} · Durchmesser offen.`);
    if(flow.conflict) warnings.push(`${name} · Fließrichtung entgegen dem Gefälle.`);
    if(flow.deviation&&!flow.deviation.reviewed) warnings.push(`${name} · ${flow.deviation.info}.`);
    const drainage=meta.drainage==='omit'?'':meta.drainage||drainageDefault;
    if(drainage&&!Object.hasOwn(codes.EntwaesserungsartType,drainage)) error.push(`${name} · Entwässerungsart prüfen.`);
    const kind=meta.kind??(line.layer.toLowerCase()==='rohrdurchlass'?'1':'0');
    require(kind==='0'||kind==='1',`${name} · Kantenart auswählen.`);
    const supportsOuter=year==='2017'||year==='2024';
    const outer=supportsOuter?meta.outerDiameter??null:null;
    const maxOuter=year==='2017'?9999:99999;
    if(meta.outerDiameter!=null&&!supportsOuter)
      warnings.push(`${name} · XML ${year} hat kein Feld für den Außendurchmesser.`);
    if(outer!==null&&(!Number.isInteger(outer)||outer<=0||outer>maxOuter))
      error.push(`${name} · Außendurchmesser für XML ${year} als ganze Millimeter zwischen 1 und ${maxOuter} eingeben.`);
    const formerName=meta.formerName||'';
    if(formerName&&!lengthOk(formerName)) error.push(`${name} · Frühere Kennung auf höchstens 30 Zeichen kürzen.`);
    const deckOf=node=>{
      const decks=[...(node?.points.values()||[])].filter(p=>p.attr==='DMP');
      return decks.length===1?decks[0]:null;
    };
    const a=deckOf(inlet), b=deckOf(outlet);
    const dmpLength=kind==='0'&&a&&b?isybauNumber(distance(pointXY(a),pointXY(b)),4,2):null;
    if(kind==='0'&&a&&b&&dmpLength===null) warnings.push(`${name} · Abstand der Deckelmittelpunkte liegt außerhalb des ISYBAU-Wertebereichs.`);
    edges.push({name,kind,inlet,outlet,route,flow,material,diameter,drainage,outer,formerName,dmpLength});
  }
  const linkedNodes=new Set(edges.flatMap(e=>[e.inlet,e.outlet]));
  const unlinked=[...nodes.values()].filter(n=>!linkedNodes.has(n));
  const omitted=unlinked.filter(n=>nodeScope==='network'||(nodeScope==='omit-free-rap'&&
    [...n.points.values()].every(p=>p.code==='4100')));
  for(const n of omitted) nodes.delete(n.name);
  const retained=unlinked.filter(n=>nodes.has(n.name));
  if(omitted.length) {
    warnings.push(`${omitted.length} Knoten ohne Kantenreferenz bleiben im Projekt. ${omitted.map(n=>n.name).join(', ')}`);
  }
  if(retained.length) {
    warnings.push(`${retained.length} Knoten ohne Kantenreferenz werden mit exportiert. ${retained.map(n=>n.name).join(', ')}`);
  }
  require(nodes.size>0,'Keine exportierbaren Entwässerungspunkte vorhanden.');
  const dropped=model.activePoints.length-exportPoints.length;
  if(dropped>0) warnings.push(`${dropped} Punkte aus anderen Ebenen oder ohne passende Entwässerungscodes bleiben im Projekt.`);
  for(const ds of project.datasets) if(!ds.isybau&&ds.problems.length) {
    const records=new Set(ds.problems.map(p=>p.line)).size;
    warnings.push(`${ds.name} · ${records} Datensätze mit Importhinweisen. Details stehen in der Prüfliste.`);
  }
  const metadata={year,codes,crs,...options};
  return {error:[...new Set(error)],warnings:[...new Set(warnings)],nodes,edges,metadata};
}

function isybauXml(preview) {
  if(preview.error.length) throw new Error('ISYBAU-Pflichtangaben sind noch offen.');
  const {metadata:m,nodes,edges}=preview;
  const t=xmlTag, b=xmlBlock, o=xmlIf;
  const point=(tag,p,attr)=>b(tag,t('Rechtswert',isybauNumber(p.x,8,3))+t('Hochwert',isybauNumber(p.y,7,3))+
    o('Punkthoehe',isybauNumber(p.z,4,3))+t('PunktattributAbwasser',attr));
  const geometry=(art,type,body)=>b('Geometrie',o('GeoObjektart',art)+t('GeoObjekttyp',type)+
    b('Geometriedaten',body)+(m.year==='2006'?'':t('CRSLage',m.crs)));
  const nodeXml=Array.from(nodes.values(),n=>{
    const details=b('Knoten',t('KnotenTyp',n.type)+(n.type===0?b('Schacht',''):b('Anschlusspunkt',t('Punktkennung',n.kind))));
    const points=Array.from(n.points.values(),p=>point('Punkt',p,p.attr)).join('');
    return b('AbwassertechnischeAnlage',t('Objektbezeichnung',n.name)+t('Objektart',2)+details+
      geometry(n.shape,'P',b('Knoten',points)));
  }).join('');
  const edgeXml=edges.map(e=>{
    const start=e.route[0],end=e.route.at(-1);
    const profile=e.diameter===null&&e.outer===null?'':b('Profil',t('SonderprofilVorhanden',0)+
      (e.diameter===null?'':t('Profilart',0)+t('Profilbreite',e.diameter)+t('Profilhoehe',e.diameter))+
      o('Aussendurchmesser',e.outer));
    const data=b('Kante',t('KantenTyp',e.kind)+t('KnotenZulauf',e.inlet.name)+t('KnotenZulaufTyp',e.inlet.type)+
      t('KnotenAblauf',e.outlet.name)+t('KnotenAblaufTyp',e.outlet.type)+
      t('SohlhoeheZulauf',isybauNumber(start.z,4,3))+t('SohlhoeheAblauf',isybauNumber(end.z,4,3))+
      t('Laenge',isybauNumber(e.flow.horizontal,4,2))+o('Material',e.material)+profile+
      (e.kind==='0'?b('Haltung',o('DMPLaenge',e.dmpLength)+t('Rohrlaenge',isybauNumber(e.flow.length3d,4,2))):b('Leitung','')));
    const endAttr=(p,i)=>i===0||i===e.route.length-1?(nodeCodes[p.code]?.attr||'LHP'):'LHP';
    const path=e.route.slice(1).map((p,i)=>b('Kante',point('Start',e.route[i],endAttr(e.route[i],i))+point('Ende',p,endAttr(p,i+1)))).join('');
    return b('AbwassertechnischeAnlage',t('Objektbezeichnung',e.name)+t('Objektart',1)+o('AlteObjektbezeichnung',e.formerName)+o('Entwaesserungsart',e.drainage)+data+
      geometry(e.kind==='0'?4:5,'L',b('Kanten',path)));
  }).join('');
  const admin=b('Admindaten',(['2006','2013'].includes(m.year)?b('Liegenschaft',t('Liegenschaftsnummer',m.property)+
    t('Liegenschaftsbezeichnung',m.propertyName)):'')+(m.year!=='2006'&&m.heightCrs?b('Geometrie',t('CRSHoehe',m.heightCrs)):''));
  const kind=b('Stammdaten',t('Stammdatentyp',1)+t('Bautechnik',1)+t('Geometrie',1)+t('Sanierung',0)+t('Umfeld',0)+
    (m.year==='2024'?t('Einleitung',0)+t('GeoPunktObjekt',0):''));
  const collective=b('Kennungen',b('Kollektiv',t('Kennung',m.collective)+t('Kollektivart',1)+
    b('Kollektiveigenschaft',kind)+t('Regelwerk',{'2006':2,'2013':5,'2017':6,'2024':7}[m.year])+t('Bearbeitungsstand',m.revision)));
  const data=b('Datenkollektive',t('Datenstatus',m.status)+t('Erstellungsdatum',m.date)+collective+
    b('Stammdatenkollektiv',t('Kennung',m.collective)+nodeXml+edgeXml));
  return '<?xml version="1.0" encoding="UTF-8"?>\n'+
    `<Identifikation xmlns="${m.codes.namespace}">${t('Version',isybauVersion[m.year])}${admin}${data}</Identifikation>\n`
      .replace(/><\/?(?:AbwassertechnischeAnlage|Datenkollektive|Stammdatenkollektiv)\b/g,s=>s.replace('><','>\n<'));
}
