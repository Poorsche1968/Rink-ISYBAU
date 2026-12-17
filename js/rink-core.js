const codes = {
  5200: ['Schachtdeckel','#256db0'], 5280: ['Schachtsohle','#7654bb'],
  5281: ['Schachteinlauf','#14a39b'], 5300: ['Eckiger Schacht','#4f83c2'],
  4020: ['Ablauf (50x35)','#d2813d'], 4031: ['Ablauf (50x50)','#a76530'],
  4100: ['Rohrdurchlass','#187866']
};
const isInletCode = code => code === '4020' || code === '4031';
const systems = {
  25832:'ETRS89 / UTM 32N', 25831:'ETRS89 / UTM 31N', 25833:'ETRS89 / UTM 33N',
  32632:'WGS 84 / UTM 32N', 32631:'WGS 84 / UTM 31N', 32633:'WGS 84 / UTM 33N',
  31466:'DHDN / Gauß-Krüger 2', 31467:'DHDN / Gauß-Krüger 3',
  31468:'DHDN / Gauß-Krüger 4', 31469:'DHDN / Gauß-Krüger 5'
};
const defaultSoleRange=.6, geometryWarningDistance=.2;
const defaultDnRange=1;
const isOpenCheck=group=>group!=='Hinweis'&&group!=='Geprüft';
const isZeroPointNumber=value=>String(value??'').trim()==='0';
const isDrawingText=e=>!!e&&!!(e.plan||e.projectText)&&!!e.text&&!e.blockPart&&['TEXT','MTEXT'].includes(e.type);
const isLooseRoundManholeLine=(type,layer)=>type==='LINE'&&String(layer||'').trim().toLowerCase()==='schacht_rund';
const emptyProject = () => ({format:'rink-isybau',version:1,title:'Unbenanntes Projekt',crs:'',prefix:false,confirmed:false,range:.2,soleRange:defaultSoleRange,datasets:[],plans:[],accepted:{},lineEdits:{},pointChoices:{},pointEdits:{},pointCodeNames:{},holdings:[]});
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
// A 0.20 m CAD offset can differ by a few micrometres after DXF serialization.
const dxfDistanceTolerance = 0.00001;
const pointXY = p => [p.x,p.y];
const isSolePoint = p => !!p && p.role!=='ISYBAU-Geometrie' && !isZeroPointNumber(p.num) &&
  ['5280','5281','4100'].includes(p.code) && pointXY(p).every(Number.isFinite);
const samePoint = (a,b) => a&&b&&(a.id===b.id||(a.num&&!isZeroPointNumber(a.num)&&a.num===b.num));
const distinctEnds = (a,b) => a&&b&&!samePoint(a,b)&&distance(pointXY(a),pointXY(b))>0;
const editForLine = (project,id) => project.lineEdits&&Object.hasOwn(project.lineEdits,id)?project.lineEdits[id]:{};
const center = (a,b) => [(a[0]+b[0])/2,(a[1]+b[1])/2];
const fmt = (n, digits=2) => Number.isFinite(n) ? n.toLocaleString('de-DE',{minimumFractionDigits:digits,maximumFractionDigits:digits,useGrouping:false}) : '–';
function suggestion(coordinates) {
  const sample=coordinates.slice(0,100);
  if(!sample.length) return {crs:'',prefix:false,reason:'Keine lesbaren Koordinaten.'};
  for(const zone of [31,32,33]) {
    if(sample.every(([x,y])=>Math.floor(x/1e6)===zone && x%1e6>=100000 && x%1e6<=900000 && y>=0 && y<=1e7))
      return {crs:String(25800+zone),prefix:true,reason:`Der Rechtswert enthält die UTM-Zonenkennung ${zone}. ETRS89 ist ein Vorschlag.`};
  }
  for(const zone of [2,3,4,5]) {
    if(sample.every(([x,y])=>Math.floor(x/1e6)===zone && Math.abs(x%1e6-500000)<200000 && y>=4e6 && y<=7e6))
      return {crs:String(31464+zone),prefix:false,reason:`Die Millionenziffer deutet auf Gauß-Krüger-Zone ${zone} hin.`};
  }
  if(sample.every(([x,y])=>x>=100000&&x<=900000&&y>=0&&y<=1e7))
    return {crs:'',prefix:false,reason:'UTM ohne Zonenpräfix ist plausibel. Zone und Datum bitte auswählen.'};
  return {crs:'',prefix:false,reason:'Das Bezugssystem ist aus den Koordinaten nicht eindeutig ableitbar.'};
}
function prepareTable(source, options={}) {
  const view=readSource(source,options);
  if(!view.header && options.delimiter===undefined && !('x' in view.mapping) && view.names.length===5 && view.rows.slice(0,12).every(r=>/^(?:\d+\.\.)?\d{4}$/.test(r.cells[1])&&r.cells.slice(2).every(c=>number(c)!==null))) {
    view.mapping={number:0,code:1,x:2,y:3,z:4,...options.mapping};
  }
  return view;
}
function buildTable(source, view, crs, index) {
  if(view.mapping.x==null || view.mapping.x<0 || view.mapping.y==null || view.mapping.y<0 || view.mapping.x===view.mapping.y)
    throw new Error('Zwei unterschiedliche Spalten für Rechts- und Hochwert zuordnen.');
  const ds=makeDataset(source,view,crs,index);
  if(!ds.points.length&&!view.paths?.length) throw new Error('Keine gültigen Punktkoordinaten gefunden.');
  const sourceCode=source.name.match(/(?:^|[-_])([1-9]\d{3})\.[^.]+$/)?.[1];
  for(const p of ds.points) {
    const rawCode=p.code.match(/(?:^|\.\.)(\d{4})$/)?.[1] || p.code;
    p.code=rawCode || ({Deckel:'5200',Sohle:'5280'}[p.role]) || (codes[sourceCode]?sourceCode:'');
  }
  return ds;
}
function numberImportedZeroPoints(datasets,usedNumbers,prefix,start) {
  const normal=value=>String(value??'').trim().normalize('NFC').toLowerCase();
  const used=new Set([...usedNumbers,...datasets.flatMap(ds=>ds.points.map(p=>p.num))].filter(Boolean).map(normal));
  const points=datasets.filter(ds=>!ds.isybau).flatMap(ds=>ds.points.filter(p=>isZeroPointNumber(p.num)).map(p=>({p,ds})));
  if(!points.length) return {};
  if(!/^[\p{L}\p{N}_-]{1,24}$/u.test(prefix)||!Number.isSafeInteger(start)||start<1)
    throw new Error('Punktnummer 0: Bitte ein Präfix (1–24 Zeichen) und eine positive ganze Startnummer eingeben.');
  const key=p=>JSON.stringify([p.code,p.x,p.y,p.z]);
  const sourceByValue=new Map();
  for(const {p,ds} of points) if(p.role==='Messpunkt'&&/\.(asc|ascii|xml)$/i.test(ds.name)&&Number.isFinite(p.z)) {
    const measurement=key(p);
    if(!sourceByValue.has(measurement)) sourceByValue.set(measurement,[]);
    sourceByValue.get(measurement).push(p.id);
  }
  const pairedCsvIds=new Set(datasets.filter(ds=>/\.csv$/i.test(ds.name))
    .flatMap(ds=>ds.rows.filter(row=>row.main&&row.sole).flatMap(row=>[row.main,row.sole])));
  const assigned=new Map();
  const edits=Object.create(null);
  let next=start;
  for(const {p} of points) {
    const matches=pairedCsvIds.has(p.id)?sourceByValue.get(key(p)):null;
    const identity=matches?.length===1?matches[0]:p.id;
    if(!assigned.has(identity)) {
      let candidate;
      do {
        if(!Number.isSafeInteger(next)) throw new Error('Der Vorrat an Punktnummern für dieses Schema ist erschöpft.');
        candidate=prefix+String(next++).padStart(4,'0');
        if(Array.from(candidate).length>30) throw new Error('Die erzeugte Punktnummer ist länger als 30 Zeichen. Wähle ein kürzeres Präfix oder eine kleinere Startnummer.');
      } while(used.has(normal(candidate)));
      assigned.set(identity,candidate);
      used.add(normal(candidate));
    }
    edits[p.id]={num:assigned.get(identity),code:p.code,x:p.x,y:p.y,z:p.z};
  }
  return edits;
}
function parseDxf(source, id=uid()) {
  const {text,encoding}=decode(source.bytes);
  if(/^AutoCAD Binary DXF/i.test(text)) throw new Error('Bitte die Zeichnung als textbasierte DXF speichern.');
  const rows=text.replace(/^\uFEFF/,'').trimEnd().split(/\r\n|\n|\r/);
  const tags=[];
  for(let i=0;i<rows.length-1;i+=2) {
    const code=rows[i].trim();
    if(!/^\d+$/.test(code)) throw new Error(`Ungültiger DXF-Gruppencode in Zeile ${i+1}.`);
    tags.push([Number(code),rows[i+1].trim()]);
  }
  const blocks=new Map(), layers=new Set(), model=[], unsupported=new Map();
  const attributesRead={definitions:0,values:0};
  let section='', block=null, seenEntities=false, active=null, insert=null, roundManholeLines=0;
  for(let i=0;i<tags.length;) {
    const [code,type]=tags[i++];
    if(code!==0) continue;
    const attrs=[];
    while(i<tags.length && tags[i][0]!==0) attrs.push(tags[i++]);
    const get=(code,fallback='')=>attrs.find(a=>a[0]===code)?.[1]??fallback;
    const n=(code,fallback=0)=>number(get(code))??fallback;
    const xy=(code=10)=>[n(code,NaN),n(code+10,NaN)];
    if(type==='ATTDEF'||type==='ATTRIB') {
      const currentBlock=section==='BLOCKS'?block:null;
      if(section!=='ENTITIES'&&!currentBlock) continue;
      const definition=type==='ATTDEF';
      if(definition) insert=null;
      const xrecord=attrs.findIndex(([key,value])=>key===100&&value==='AcDbXrecord');
      const mtextFlag=xrecord<0?0:Number(attrs.slice(xrecord+1).find(([key])=>key===70)?.[1]);
      const embeddedAt=attrs.findIndex(([key,value])=>key===101&&value==='Embedded Object');
      let embedded=embeddedAt<0?[]:attrs.slice(embeddedAt+1);
      if((mtextFlag===2||mtextFlag===4)&&tags[i]?.[1]==='MTEXT') {
        embedded=[];
        i++;
        while(i<tags.length&&tags[i][0]!==0) embedded.push(tags[i++]);
      }
      const embeddedNumber=key=>number(embedded.find(([code])=>code===key)?.[1]);
      const horizontal=n(72),vertical=n(74),align=xy(11),position=xy();
      const embeddedPoint=[embeddedNumber(10),embeddedNumber(20)];
      const direction=[embeddedNumber(11),embeddedNumber(21)];
      const content=embedded.filter(([key])=>key===1||key===3).map(([,value])=>value).join('')||get(1);
      const attach=embeddedNumber(71);
      const attribute={type,tag:get(2),value:content,layer:get(8,'0'),handle:get(5),
        invisible:!!(n(70)&1)||n(60)===1,constant:!!(n(70)&2)||mtextFlag===4,
        horizontal:attach?(attach-1)%3:horizontal,vertical:attach?3-Math.floor((attach-1)/3):vertical,
        multiline:embedded.length>0,angle:direction.every(Number.isFinite)&&Math.hypot(...direction)>0?
          Math.atan2(direction[1],direction[0]):embeddedNumber(50)??n(50)*Math.PI/180,
        vertices:[embeddedPoint.every(Number.isFinite)?embeddedPoint:(horizontal||vertical)&&align.every(Number.isFinite)?align:position]};
      attributesRead[definition?'definitions':'values']++;
      if(definition&&currentBlock) currentBlock.attributeDefinitions.push(attribute);
      else if(!definition&&insert) insert.attributeValues.push(attribute);
      else if(definition&&attribute.vertices[0].every(Number.isFinite)) model.push(attribute);
      else unsupported.set(type+' (ohne Block)',(unsupported.get(type+' (ohne Block)')||0)+1);
      continue;
    }
    // ATTRIB records follow their INSERT up to SEQEND.
    insert=null;
    if(type==='SECTION') {section=get(2);seenEntities ||= section==='ENTITIES';continue;}
    if(type==='ENDSEC') {section='';active=null;continue;}
    if(section==='TABLES' && type==='LAYER') layers.add(get(2));
    if(section==='BLOCKS' && type==='BLOCK') {
      block={name:get(2),origin:[n(10),n(20)],entities:[],attributeDefinitions:[]};blocks.set(block.name,block);continue;
    }
    if(type==='ENDBLK') {block=null;active=null;continue;}
    const target=section==='ENTITIES'?model:section==='BLOCKS'?block?.entities:null;
    if(!target) continue;
    if(type==='VERTEX' && active) {if(xy().every(Number.isFinite)) active.vertices.push(xy());continue;}
    if(type==='SEQEND') {active=null;continue;}
    active=null;
    const o={type,layer:get(8,'0'),handle:get(5),vertices:[],z:n(30,NaN)};
    if(section==='ENTITIES'&&isLooseRoundManholeLine(type,o.layer)) roundManholeLines++;
    if(type==='LINE') o.vertices=[xy(),xy(11)];
    else if(type==='POLYLINE') active=o;
    else if(type==='LWPOLYLINE') {
      for(const [key,value] of attrs) {
        if(key===10) o.vertices.push([number(value)??NaN,NaN]);
        if(key===20 && o.vertices.length) o.vertices.at(-1)[1]=number(value)??NaN;
      }
    } else if(type==='POINT' || type==='INSERT' || type==='TEXT' || type==='MTEXT') o.vertices=[xy()];
    else if(type==='CIRCLE' || type==='ARC') {
      const start=n(50)*Math.PI/180, end=type==='CIRCLE'?2*Math.PI:n(51)*Math.PI/180;
      const sweep=end>=start?end-start:end-start+2*Math.PI;
      const [x,y]=xy();
      o.vertices=Array.from({length:37},(_,j)=>{
        const angle=start+sweep*j/36;
        return [x+n(40)*Math.cos(angle),y+n(40)*Math.sin(angle)];
      });
    } else {
      unsupported.set(type,(unsupported.get(type)||0)+1);continue;
    }
    o.closed=['POLYLINE','LWPOLYLINE'].includes(type) && !!(n(70)&1);
    if(type==='INSERT') {
      Object.assign(o,{block:get(2),sx:n(41,1),sy:n(42,1),angle:n(50)*Math.PI/180,invisible:n(60)===1,attributeValues:[]});
      if(o.vertices[0].every(Number.isFinite)) insert=o;
    }
    if(type==='TEXT'||type==='MTEXT') {
      const direction=xy(11);
      const angle=type==='MTEXT'&&direction.every(Number.isFinite)&&Math.hypot(...direction)>0?Math.atan2(direction[1],direction[0]):n(50)*Math.PI/180;
      const content=attrs.filter(([k])=>k===1||k===3).map(([,s])=>s).join('');
      Object.assign(o,{angle,text:content.replace(/\\P/g,' ').replace(/\\[a-z][^;{}]*;/gi,'').replace(/[{}]/g,'').trim()});
    }
    if(o.vertices.every(v=>v.every(Number.isFinite))) target.push(o);
    else unsupported.set(type+' (Koordinaten)',(unsupported.get(type+' (Koordinaten)')||0)+1);
  }
  if(!seenEntities) throw new Error('Kein DXF-Abschnitt ENTITIES gefunden.');
  const entities=[], blockIssues=new Set();
  const maxEntities=150000;
  let geometryIndex=0, attributeIndex=0;
  function drawAttribute(attribute, transform, owner, fallbackLayer) {
    if(attribute.invisible||owner?.invisible) return;
    const text=dxfAttributeText(attribute);
    if(!text||!attribute.vertices[0].every(Number.isFinite)) return;
    if(entities.length>=maxEntities) throw new Error('Die aufgelöste DXF enthält zu viele Zeichenobjekte.');
    const [x,y]=attribute.vertices[0];
    const vertex=transform([x,y]);
    const direction=transform([x+Math.cos(attribute.angle),y+Math.sin(attribute.angle)]);
    const layer=attribute.layer==='0'&&fallbackLayer?fallbackLayer:attribute.layer;
    layers.add(layer);
    entities.push({...attribute,id:`${id}:attribute:${attributeIndex++}`,layer,text,vertices:[vertex],blockPart:!!owner,
      attributeOwner:owner?.id,angle:Math.atan2(direction[1]-vertex[1],direction[0]-vertex[0])});
  }
  function draw(o, transform, inheritedLayer, trail, rotation=0, reflected=false, owner) {
    if(entities.length>=maxEntities) throw new Error('Die aufgelöste DXF enthält zu viele Zeichenobjekte.');
    if(o.type==='ATTDEF') {drawAttribute(o,transform,null,inheritedLayer);return;}
    const layer=o.layer==='0'&&inheritedLayer?inheritedLayer:o.layer;
    const vertices=o.vertices.map(transform);
    if(!vertices.length) return;
    const {attributeValues,...geometry}=o;
    const e={...geometry,id:`${id}:${geometryIndex++}`,layer,vertices,blockPart:trail.length>0,blockOwner:owner?.id,
      angle:rotation+(reflected?-1:1)*(o.angle||0)};
    layers.add(layer);
    entities.push(e);
    if(o.type!=='INSERT') return;
    e.invisible||=!!owner?.invisible;
    const def=blocks.get(o.block);
    const definitions=def?.attributeDefinitions||[];
    const byTag=new Map(definitions.map(a=>[a.tag.toUpperCase(),a]));
    const suppliedTags=new Set(attributeValues.map(a=>a.tag.toUpperCase()));
    const defaults=definitions.filter(a=>!suppliedTags.has(a.tag.toUpperCase()));
    e.blockAttributes=[...attributeValues,...defaults].map(a=>{
      const definition=byTag.get(a.tag.toUpperCase());
      return {type:a.type,tag:a.tag,value:a.value,multiline:a.multiline,invisible:a.invisible||e.invisible,constant:a.constant,
        defaultValue:a.type==='ATTRIB'?definition?.value:undefined};
    });
    for(const a of attributeValues) drawAttribute(a,transform,e,layer);
    if(!def || trail.includes(o.block) || trail.length>=12) {blockIssues.add(o.block||'Ohne Name');return;}
    const [x,y]=o.vertices[0], [bx,by]=def.origin, cos=Math.cos(o.angle),sin=Math.sin(o.angle);
    const place=([u,v])=>{
      const dx=(u-bx)*o.sx,dy=(v-by)*o.sy;
      return transform([x+dx*cos-dy*sin,y+dx*sin+dy*cos]);
    };
    for(const a of defaults) if(a.constant) drawAttribute(a,place,e,layer);
    for(const child of def.entities) draw(child,place,layer,[...trail,o.block],e.angle,reflected!==(o.sx*o.sy<0),e);
  }
  for(const o of model) draw(o,p=>p,null,[]);
  if(!entities.length) throw new Error('Keine darstellbaren DXF-Objekte gefunden.');
  return cleanDxfPlan({id,name:source.name,encoding,originalBytes:toBase64(source.bytes),layers:[...layers].filter(Boolean).sort(),
    blocks:blocks.size,entities,attributesRead,unsupported:[...unsupported],blockIssues:[...blockIssues]},roundManholeLines);
}
function cleanDxfPlan(plan,rawCount=0) {
  // Keep the imported IDs stable for project edits and references.
  const entities=plan.entities.filter(e=>e.blockPart||!isLooseRoundManholeLine(e.type,e.layer));
  const removed=Math.max(rawCount,plan.entities.length-entities.length,plan.roundManholeLinesRemoved||0);
  return removed?{...plan,entities,roundManholeLinesRemoved:removed}:plan;
}
function dxfAttributeText(attribute) {
  const text=attribute.value.replace(/\\U\+([0-9A-F]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
    .replace(/%%[cdp]/gi,code=>({'%%c':'⌀','%%d':'°','%%p':'±'})[code.toLowerCase()]);
  return (attribute.multiline?text.replace(/\\P/g,' ').replace(/\\[a-z][^;{}]*;/gi,'').replace(/[{}]/g,''):text).trim();
}
function enrichDxfAttributes(plan) {
  if(plan.attributesRead||!Array.isArray(plan.unsupported)||!plan.unsupported.some(item=>item?.[0]==='ATTRIB'||item?.[0]==='ATTDEF')) return plan;
  try {
    const bytes=Uint8Array.from(atob(plan.originalBytes),c=>c.charCodeAt(0));
    const updated=parseDxf({name:plan.name,bytes},plan.id);
    const byId=new Map(updated.entities.map(e=>[e.id,e]));
    if(!plan.entities.every(e=>byId.get(e.id)?.type===e.type&&byId.get(e.id)?.handle===e.handle)) return plan;
    return {...plan,...updated};
  } catch {return plan;}
}
function segmentDistance(p,a,b) {
  return distance(p,projectOnSegment(p,a,b));
}
function drawingTextDistance(text,line) {
  return Math.min(...line.vertices.slice(1).map((b,i)=>segmentDistance(text.vertices[0],line.vertices[i],b)));
}
function projectOnSegment(p,a,b) {
  const x=b[0]-a[0],y=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
  return [a[0]+t*x,a[1]+t*y];
}
function pipeLabel(e,materialCodes={}) {
  if(e.type==='ATTRIB'||e.type==='ATTDEF') return null;
  const text=e.text?.replace(/\\U\+([0-9A-F]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
  if(!text) return null;
  const dn=text.match(/\bDN\s*(\d{2,5})\b/i);
  const m=dn||text.match(/\b(BE|B)\s*(\d{2,5})\b\s*([<>\-–→← ]*)/i);
  if(!m) return null;
  const before=dn?text.slice(0,dn.index).trim():'';
  const after=dn?text.slice(dn.index+dn[0].length).trim():m[3];
  const combined=!!dn&&(/\+|\b\d+\s*[x×]/i.test(text)||text.match(/\bDN\s*\d+/gi)?.length>1||/^[x×/]\s*\d/i.test(after));
  const suffix=dn&&!before?after.match(/^([\p{L}][\p{L}\d-]{0,19})\s*([<>\-–→← ]*)$/u):null;
  const materialName=before||suffix?.[1]||'';
  const materialToken=dn&&/^[\p{L}][\p{L}\d-]{0,19}$/u.test(materialName)?materialName.toUpperCase():'';
  const knownConcrete=!dn||/^(B|BE|BETON|BETONROHR)$/i.test(materialToken);
  const materialCode=dn&&!knownConcrete?materialToken:'';
  const mapped=materialCode&&Object.hasOwn(materialCodes,materialCode)?materialCodes[materialCode]:'';
  const size=Number(dn?dn[1]:m[2]);
  const arrowText=suffix?suffix[2]:after;
  const arrow=(dn&&!/^[<>\-–→← ]*$/.test(arrowText)?'':arrowText).replace(/\s/g,'');
  const left=/[<←]/.test(arrow),right=/[>→]/.test(arrow);
  return {...e,caption:dn?[before,'DN '+size,suffix?.[1]].filter(Boolean).join(' '):`${m[1]} ${m[2]}`,
    dn:!!dn,combined,materialCode,diameter:combined||size===0?null:size,
    material:combined?'':knownConcrete?'Beton':mapped,direction:combined||left===right?'':left?'links':'rechts'};
}
function linePipeValues(links=[]) {
  const single=field=>{
    const known=links.filter(link=>link.aligned&&link.label[field]!=null&&link.label[field]!=='');
    const preferred=known.find(link=>link.preferred);
    const confirmed=known.filter(link=>link.accepted);
    const values=new Set((confirmed.length?confirmed:known).map(link=>link.label[field]));
    return {value:preferred?preferred.label[field]:values.size===1?[...values][0]:null,
      conflict:new Set(known.map(link=>link.label[field])).size>1};
  };
  const material=single('material'), diameter=single('diameter');
  return {material:material.value||'',diameter:diameter.value,conflict:material.conflict||diameter.conflict};
}
function directionAlongLine(label,line) {
  if(!label.direction||!Number.isFinite(label.angle)) return 0;
  const [a,b]=line.vertices, length=distance(a,b);
  if(!length) return 0;
  const alignment=((b[0]-a[0])*Math.cos(label.angle)+(b[1]-a[1])*Math.sin(label.angle))/length;
  if(Math.abs(alignment)<1e-6) return 0;
  return Math.sign(alignment)*(label.direction==='rechts'?1:-1);
}
function endCandidate(vertex,candidates,range,conflictingNumbers) {
  let first=null,second=null;
  for(const p of candidates) {
    const d=distance(vertex,pointXY(p));
    if(!first||d<first.d) {second=first;first={p,d};}
    else if(!second||d<second.d) second={p,d};
  }
  if(!first) return {status:'missing'};
  if(first.d>range) return {...first,status:'far'};
  if(conflictingNumbers.has(first.p.num)) return {...first,status:'conflict'};
  if(second&&second.d<=range&&second.d-first.d<=.01) return {...first,status:'ambiguous',other:second};
  return {...first,status:'linked'};
}
function soleEndpointIssue(match,code,range) {
  switch(match.status) {
    case 'missing': return `Kein passender Messpunkt vorhanden (Punktcode ${code}).`;
    case 'far': return `Nächster Messpunkt ${fmt(match.d,3)} m entfernt (Suchabstand ${fmt(range)} m).`;
    case 'ambiguous': return `Zwei ähnlich nahe Messpunkte (${fmt(match.d,3)} m und ${fmt(match.other.d,3)} m).`;
    case 'conflict': return `Widersprüchliche Messwerte für ${match.p.num}.`;
    case 'invalid': return 'Der manuell zugeordnete Messpunkt fehlt.';
    case 'removed': return 'Der bisherige Messpunkt wurde entfernt. Bitte neu zuordnen.';
    case 'wrongCode': return 'Der zugeordnete Messpunkt hat keinen passenden Sohlenpunktcode.';
    default: return '';
  }
}
function downhillFromEnds(ends,via=[]) {
  if(ends.some(m=>m.status!=='linked')) return {reason:'Sohlenzuordnung offen'};
  const [a,b]=ends.map(m=>m.p);
  if(samePoint(a,b)) return {reason:'Beide Linienenden treffen denselben Messpunkt'};
  if(via.some(p=>!isSolePoint(p))) return {reason:'Mindestens ein zugeordneter Zwischenpunkt fehlt'};
  const routePoints=[a,...via,b];
  const steps=routePoints.slice(1).map((p,i)=>distance(pointXY(routePoints[i]),pointXY(p)));
  const horizontal=steps.reduce((sum,d)=>sum+d,0);
  if(routePoints.some(p=>!Number.isFinite(p.z))) return {horizontal,routePoints,reason:'Gemessene Höhe fehlt'};
  const drop=a.z-b.z;
  const length3d=steps.reduce((sum,d,i)=>sum+Math.hypot(d,routePoints[i].z-routePoints[i+1].z),0);
  if(!horizontal) return {horizontal,drop,length3d,routePoints,reason:'Keine horizontale Strecke für die Gefälleberechnung'};
  return {horizontal,drop,length3d,routePoints,downhill:Math.sign(drop),slope:Math.abs(drop)/horizontal*1000};
}
function analyse(project) {
  const points=project.datasets.flatMap(ds=>{
    const raw=new Map(ds.rows.map(r=>[r.line,r.raw]));
    return ds.points.map(p=>({...p,ds:ds.id,source:ds.name,raw:raw.get(p.line)}));
  });
  const sourceEntities=[
    ...project.plans.flatMap(p=>p.entities.map(e=>({...e,plan:p.id,source:p.name}))),
    ...project.datasets.flatMap(ds=>(ds.xmlGeometry||[]).map(e=>({...e,source:ds.name}))),
    ...(project.drawingTexts||[]).map(({id,text,position})=>({id,text,vertices:[position],type:'TEXT',
      layer:'Projekttexte',projectText:true,textPositionEdited:true}))
  ].map(e=>{
    if(!isDrawingText(e)) return e;
    const edits=project.drawingTextEdits||{};
    const position=project.drawingTextPositions?.[e.id];
    if(Object.hasOwn(edits,e.id)) e={...e,originalText:e.text,text:edits[e.id]};
    return position?{...e,vertices:[position,...e.vertices.slice(1)],textPositionEdited:true}:e;
  });
  const removedDrawingTextIds=new Set(project.removedDrawingTexts||[]);
  const isRemovedDrawingText=e=>isDrawingText(e)&&removedDrawingTextIds.has(e.id);
  const entities=sourceEntities.filter(e=>!isRemovedDrawingText(e));
  const lines=entities.filter(e=>['LINE','LWPOLYLINE','POLYLINE'].includes(e.type)&&e.vertices.length>1&&!e.closed&&!e.blockPart&&/^(rohrdurchlass|schachtsohle)$/i.test(e.layer));
  const labels=entities.filter(e=>!e.projectText||Object.hasOwn(project.accepted,e.id)).map(e=>pipeLabel(e,project.pipeMaterials)||
    (isDrawingText(e)&&Object.hasOwn(project.accepted,e.id)?
      {...e,caption:e.text,material:'',diameter:null,direction:''}:null)).filter(Boolean);
  const byId=new Map([...points,...sourceEntities].map(p=>[p.id,p]));
  const checks=[], alerts=new Set(), pairs=new Map(), associate=new Map(), duplicates=new Map(), chosenPoints=new Map();
  function warn(id,title,info,group='Konflikt',pointComparison=false,action) {
    checks.push({id,title,info,group,pointComparison,action});
    if(id&&isOpenCheck(group)) alerts.add(id);
  }
  for(const id of removedDrawingTextIds) {
    const text=byId.get(id);
    if(isRemovedDrawingText(text)) warn(id,`Text entfernt · ${text.text}`,
      text.projectText?'Zum Wiederherstellen anklicken.':'Original-DXF erhalten. Zum Wiederherstellen anklicken.','Hinweis');
  }
  const byNumber=new Map();
  const excluded=new Set(project.excludedPoints||[]);
  const removedPointIds=new Set(), removedEndpointIds=new Set();
  for(const [id,removal] of Object.entries(project.pointRemovals||{})) {
    for(const pointId of removal.ids) removedPointIds.add(pointId);
    for(const endpoint of removal.ends) removedEndpointIds.add(JSON.stringify([endpoint.line,endpoint.index]));
    const point=byId.get(id)||removal.ids.map(key=>byId.get(key)).find(Boolean);
    if(point) warn(point.id,`Punkt entfernt · ${project.pointEdits?.[point.id]?.num||point.num||'Ohne Nummer'}`,
      'Originalmessung erhalten. Zum Wiederherstellen anklicken.','Hinweis',false,{type:'removed-point',id});
  }
  const csvPairPoints=new Set();
  for(const dataset of project.datasets) {
    if(!/\.csv$/i.test(dataset.name)) continue;
    for(const row of dataset.rows) if(row.main&&row.sole) {
      csvPairPoints.add(row.main);
      csvPairPoints.add(row.sole);
    }
  }
  const originalMeasurement=p=>p.role==='Messpunkt'&&/\.(asc|xml)$/i.test(p.source);
  const sameSurveyValues=(a,b)=>['x','y','z','code'].every(key=>a[key]===b[key]);
  const working=new Map(points.map(p=>{
    const edit=project.pointEdits&&Object.hasOwn(project.pointEdits,p.id)?project.pointEdits[p.id]:null;
    const copy=edit?{...p,num:edit.num,code:edit.code,x:edit.x,y:edit.y,z:edit.z,
      isybauKind:edit.isybauKind,isybauAttr:edit.isybauAttr,originalPoint:p}:p;
    return [p.id,copy];
  }));
  for(const p of working.values()) if(p.num&&!isZeroPointNumber(p.num)&&!removedPointIds.has(p.id)) {
    if(!byNumber.has(p.num)) byNumber.set(p.num,[]);
    byNumber.get(p.num).push(p);
  }
  for(const [num,items] of byNumber) {
    if(items.length<2) continue;
    const available=items.filter(p=>!excluded.has(p.id));
    if(!available.length) continue;
    const first=available.find(p=>p.role==='Messpunkt')||available[0];
    const fieldsChanged=['x','y','z','code'].filter(key=>items.some(p=>p[key]!==first[key]));
    const conflict=fieldsChanged.some(key=>available.some(p=>p[key]!==first[key]));
    const choice=project.pointChoices&&Object.hasOwn(project.pointChoices,num)?project.pointChoices[num]:null;
    const manual=available.find(p=>p.id===choice);
    const measured=available.filter(originalMeasurement);
    const original=measured[0];
    // CSV supplies the relationship. Only select a survey record if the measurements agree.
    const automatic=!manual&&original&&available.some(p=>csvPairPoints.has(p.id))&&
      ['5200','5280'].includes(original.code)&&Number.isFinite(original.z)&&
      available.every(p=>p.code===original.code&&
        (csvPairPoints.has(p.id)||(originalMeasurement(p)&&sameSurveyValues(p,original))));
    const chosen=manual||(available.length===1?first:automatic?original:null);
    if(chosen) chosenPoints.set(num,chosen);
    const summary=conflict?`Abweichend: ${fieldsChanged.map(key=>fields[key]).join(', ')}`:'Identische Punktwerte';
    const sources=[...new Set(items.map(p=>p.source))].join(', ');
    const title=automatic?`Originalmesswert übernommen · ${num}`:chosen?`Projektpunkt gewählt · ${num}`:
      conflict?`Widerspruch · ${num}`:`Doppelte Punktnummer · ${num}`;
    const info=chosen?`${chosen.source} · ${/\.xml$/i.test(chosen.source)?'Datensatz':'Zeile'} ${chosen.line} · ${items.length} Originaleinträge`:
      `${summary} · ${items.length} Originaleinträge · ${sources}`;
    const omitted=items.length-available.length;
    warn(chosen?.id||first.id,omitted&&!conflict?`Dubletten entfernt · ${num}`:title,
      info+(automatic&&conflict?` · ${summary}`:'')+(omitted?` · ${omitted} aus Nutzung entfernt`:''),
      conflict&&!chosen?'Konflikt':'Hinweis',true);
    const comparison={items,available,summary,fieldsChanged,chosen,conflict,automatic,manual:!!manual};
    for(const p of items) {
      duplicates.set(p.id,comparison);
      if(conflict&&!chosen&&!excluded.has(p.id)) alerts.add(p.id);
    }
  }
  const projectPoint=p=>{
    if(!p||removedPointIds.has(p.id)) return undefined;
    const current=working.get(p.id)||p;
    if(excluded.has(current.id)) {
      const replacement=chosenPoints.get(current.num)||byNumber.get(current.num)?.find(q=>!excluded.has(q.id));
      return replacement?working.get(replacement.id):undefined;
    }
    return working.get(chosenPoints.get(current.num)?.id||current.id)||p;
  };
  const activePoints=points.map(projectPoint).filter((p,i)=>p?.id===points[i].id);
  for(const p of activePoints) if(isZeroPointNumber(p.num)&&p.role!=='ISYBAU-Geometrie')
    warn(p.id,'Punktnummer 0 vergeben',`${p.source} · Zeile ${p.line}. Bitte eine eigene Punktnummer eintragen.`,
      'Konflikt',false,{type:'point-number'});
  for(const [id,p] of working) byId.set(id,p);
  for(const holding of project.holdings||[]) {
    const edit=editForLine(project,holding.id);
    const ends=['start','end'].map((key,i)=>{
      const last=byId.get(edit[key])||byId.get(holding[key]);
      if(removedPointIds.has(last?.id)) return pointXY(last);
      const base=projectPoint(byId.get(holding[key]));
      const p=projectPoint(byId.get(edit[key]))||base;
      return p?pointXY(p):holding.lastVertices?.[i];
    });
    if(ends.some(xy=>!xy)) continue;
    const line={id:holding.id,type:'LINE',layer:'Haltungen',object:holding.number,native:true,holding,vertices:ends};
    lines.push(line);
    entities.push(line);
    byId.set(line.id,line);
  }
  const usedNames=new Set(entities.map(e=>e.object).filter(Boolean).map(s=>String(s).toLowerCase()));
  for(const line of lines) {
    const edit=editForLine(project,line.id);
    if(!line.native&&edit.attributes?.number) usedNames.add(edit.attributes.number.toLowerCase());
  }
  for(const line of lines) if(!line.native) {
    const edit=editForLine(project,line.id), base=(line.layer.toLowerCase()==='rohrdurchlass'?'AL-':'H-')+(line.handle||lines.indexOf(line)+1);
    let name=base,n=2;
    while(usedNames.has(name.toLowerCase())) name=base+'-'+n++;
    line.object=edit.attributes?.number||name;
    line.attributes=edit.attributes;
    usedNames.add(line.object.toLowerCase());
  }
  for(let i=lines.length-1;i>=0;i--) if(editForLine(project,lines[i].id).removed) {
    const [line]=lines.splice(i,1);
    line.removed=true;
    warn(line.id,`Haltung entfernt · ${line.object}`,'Kann in den Eigenschaften wiederhergestellt werden.','Hinweis');
  }
  const shaftRows=new Map();
  for(const ds of project.datasets) {
    for(const p of ds.problems) warn(p.point,p.message,`${ds.name} · Zeile ${p.line}`);
    for(const row of ds.rows) {
      const lid=working.get(row.main),sole=working.get(row.sole);
      if(!lid || !sole) continue;
      const prefer=(p)=>{
        if(removedPointIds.has(p.id)) return undefined;
        if(chosenPoints.has(p.num)) return projectPoint(p);
        const candidates=(byNumber.get(p.num)||[]).filter(q=>!excluded.has(q.id)&&q.role==='Messpunkt'&&q.code===p.code);
        const first=candidates[0];
        if(!first || candidates.some(q=>q.x!==first.x||q.y!==first.y||q.z!==first.z)) return projectPoint(p);
        return projectPoint(first);
      };
      const correction=Object.hasOwn(project.shaftPairEdits||{},row.main)?project.shaftPairEdits[row.main]:null;
      const a=correction?.deck?projectPoint(working.get(correction.deck)):prefer(lid);
      const b=correction?.sole?projectPoint(working.get(correction.sole)):prefer(sole);
      shaftRows.set(row.main,{id:row.main,source:ds.name,line:row.line,lid,sole,a,b,correction,
        omitted:!!correction?.omit,valid:a?.code==='5200'&&b?.code==='5280'&&!!a.num&&!!b.num&&
          ![a.num,b.num].some(isZeroPointNumber)&&a.num!==b.num,
        reported:row.distance});
    }
  }
  const shaftGroups=new Map(), rowsByPoint=new Map(), activePartners=new Map();
  const shaftKey=p=>p?.num&&!isZeroPointNumber(p.num)?p.num:p?.id;
  for(const row of shaftRows.values()) {
    for(const key of new Set([row.lid,row.sole,row.a,row.b].map(shaftKey).filter(Boolean))) {
      if(!rowsByPoint.has(key)) rowsByPoint.set(key,[]);
      rowsByPoint.get(key).push(row);
    }
    if(row.omitted||!row.valid) continue;
    for(const [p,q] of [[row.a,row.b],[row.b,row.a]]) {
      const key=shaftKey(p);
      if(!activePartners.has(key)) activePartners.set(key,new Set());
      activePartners.get(key).add(shaftKey(q));
    }
  }
  const seenRows=new Set(), visitedPoints=new Set();
  for(const first of shaftRows.values()) {
    if(seenRows.has(first.id)) continue;
    const rows=[first];
    seenRows.add(first.id);
    for(const row of rows) {
      for(const key of [row.lid,row.sole,row.a,row.b].map(shaftKey).filter(Boolean)) {
        if(visitedPoints.has(key)) continue;
        visitedPoints.add(key);
        for(const other of rowsByPoint.get(key)) if(!seenRows.has(other.id)) {
          rows.push(other);
          seenRows.add(other.id);
        }
      }
    }
    const conflict=rows.find(row=>!row.omitted&&(!row.valid||
      [row.a,row.b].some(p=>activePartners.get(shaftKey(p))?.size>1)));
    if(conflict||rows.some(row=>row.correction)) {
      const points=conflict?[conflict.a,conflict.b].filter(Boolean):[first.a||first.lid];
      const marker=points.find(p=>activePartners.get(shaftKey(p))?.size>1)||points[0]||first.lid;
      shaftGroups.set(first.id,rows);
      warn(marker.id,`Deckel-Sohlen-Zuordnung · ${marker.num||'Punkt ohne Nummer'}`,
        conflict?`${rows.length} CSV-Zuordnung(en) vergleichen und korrigieren.`:'Korrektur gespeichert. CSV-Zeilen bleiben erhalten.',
        conflict?'Konflikt':'Geprüft',false,{type:'shaft-pairs',id:first.id});
    }
    for(const row of rows) {
      const {lid,sole,a,b,omitted,valid}=row;
      if(omitted||!valid||[a,b].some(p=>activePartners.get(shaftKey(p))?.size>1)) continue;
      const pair={a,b,dxy:distance(pointXY(a),pointXY(b)),reported:row.reported};
      const related=new Set(row.correction?[a,b]:[lid,sole,a,b]);
      for(const p of [a,b]) {
        const number=p.num;
        if(chosenPoints.has(number)) for(const original of byNumber.get(number)) related.add(original);
      }
      for(const p of related) pairs.set(p.id,pair);
    }
  }
  const byLine=new Map(), unclearArrows=new Set(), pendingMaterials=new Map();
  const attachableLines=new Map(lines.map(line=>[line.id,line]));
  for(const label of labels) {
    const labelRange=label.dn?project.dnRange??defaultDnRange:project.range;
    if(label.combined) warn(label.id,`Mehrere Rohrangaben · ${label.text}`,
      'Material und Nennweite für die zugehörige Haltung im Editor festlegen.','Beschriftung');
    else if(label.materialCode&&!label.material) {
      const current=pendingMaterials.get(label.materialCode);
      if(current) current.count++;
      else pendingMaterials.set(label.materialCode,{id:label.id,count:1});
    }
    const candidates=label.projectText?[]:lines.filter(l=>!l.native&&l.plan===label.plan).map(line=>({line,d:drawingTextDistance(label,line)}))
      .filter(c=>c.d<=labelRange+(labelRange>0?dxfDistanceTolerance:0)).sort((a,b)=>a.d-b.d);
    const acceptedId=Object.hasOwn(project.accepted,label.id)?project.accepted[label.id]:'';
    const manual=attachableLines.get(acceptedId);
    if(acceptedId&&!manual) {
      warn(label.id,`Zugeordnete Haltung fehlt · ${label.text}`,'Ordne den Text bei Bedarf einer anderen Haltung zu.','Hinweis');
      continue;
    }
    if(manual&&!candidates.some(c=>c.line.id===manual.id)) candidates.unshift({line:manual,d:drawingTextDistance(label,manual)});
    if(!candidates.length) {
      warn(label.id,`Text ohne Linie · ${label.text}`,`Kein Treffer im Suchabstand von ${fmt(labelRange)} m.`,'Beschriftung');
      continue;
    }
    const accepted=candidates.find(c=>c.line.id===acceptedId);
    const choice=accepted||candidates[0];
    const aligned=!!accepted||candidates.length===1;
    const direction=aligned?directionAlongLine(label,choice.line):0;
    const preferred=!!accepted&&editForLine(project,choice.line.id).pipeText===label.id;
    const link={label,candidates,choice,accepted:!!accepted,preferred,aligned,direction,range:labelRange};
    associate.set(label.id,link);
    if(!byLine.has(choice.line.id)) byLine.set(choice.line.id,[]);
    byLine.get(choice.line.id).push(link);
    if(candidates.length>1&&!accepted) {
      warn(label.id,`Mehrdeutige Zuordnung · ${label.text}`,`${candidates.length} Linien im Suchabstand. Bitte bestätigen.`,'Beschriftung');
      for(const c of candidates) {
        alerts.add(c.line.id);
        if(label.direction) unclearArrows.add(c.line.id);
      }
    }
    if(aligned&&label.direction&&!direction)
      warn(label.id,`Pfeilrichtung prüfen · ${label.text}`,'Der Pfeil aus dem DXF-Text lässt sich nicht eindeutig auf die Linie übertragen.','Beschriftung');
  }
  const endpoint=new Map(), flowByLine=new Map(), linesByPoint=new Map();
  const soleRange=project.soleRange??defaultSoleRange;
  const byCode=new Map(['5280','4100'].map(code=>{
    const pointsForCode=activePoints.filter(p=>p.code===code&&isSolePoint(p));
    const surveyNumbers=new Set(pointsForCode.filter(p=>p.role==='Messpunkt'&&p.num).map(p=>p.num));
    const distinct=new Map();
    for(const p of pointsForCode) {
      if(p.role!=='Messpunkt'&&surveyNumbers.has(p.num)) continue;
      const key=JSON.stringify([p.num,p.x,p.y,p.z]);
      if(!distinct.has(key)) distinct.set(key,p);
    }
    const numbers=new Set(), conflicts=new Set();
    for(const p of distinct.values()) if(p.num) {
      if(numbers.has(p.num)) conflicts.add(p.num);
      numbers.add(p.num);
    }
    return [code,{candidates:[...distinct.values()],conflicts}];
  }));
  for(const line of lines) {
    // Keep inlet points available for explicit assignments, outside the mainline search.
    const code=line.layer.toLowerCase()==='schachtsohle'?'5280':'4100';
    const {candidates,conflicts}=byCode.get(code);
    const edit=editForLine(project,line.id);
    const ids=[edit.start,edit.end];
    const vertices=[line.vertices[0],line.vertices.at(-1)];
    const ends=vertices.map((v,i)=>{
      const originalId=line.native?[line.holding.start,line.holding.end][i]:null;
      const original=projectPoint(byId.get(originalId));
      const removed=removedEndpointIds.has(JSON.stringify([line.id,i]))||removedPointIds.has(originalId);
      const automatic=removed?{status:'removed'}:line.native?
        (isSolePoint(original)?{p:original,status:'linked',manual:true}:{status:original?'wrongCode':'invalid'}):
        endCandidate(v,candidates,soleRange,conflicts);
      if(!ids[i]) return automatic;
      const p=projectPoint(byId.get(ids[i]));
      return isSolePoint(p)?{p,...(line.native?{}:{d:distance(v,pointXY(p))}),status:'linked',manual:true,automatic}:
        {status:p?'wrongCode':removedPointIds.has(ids[i])?'removed':'invalid',manual:true,automatic};
    });
    endpoint.set(line.id,ends);
    const via=(edit.via||[]).map(id=>projectPoint(byId.get(id)));
    const measured=downhillFromEnds(ends,via);
    const links=(byLine.get(line.id)||[]).filter(l=>l.label.direction);
    const ambiguousArrow=unclearArrows.has(line.id)||links.some(l=>!l.direction)||new Set(links.map(l=>l.direction)).size>1;
    const arrow=ambiguousArrow?0:links[0]?.direction||0;
    const manualDirection=edit.direction===1||edit.direction===-1;
    const activeDirection=manualDirection?edit.direction:arrow||(!ambiguousArrow?measured.downhill||0:0);
    const conflict=Boolean(activeDirection&&measured.downhill&&activeDirection!==measured.downhill);
    const linked=ends.every(m=>m.status==='linked');
    let deviation=null;
    if(!line.native&&linked&&ends.some(m=>m.d>geometryWarningDistance)) {
      const reviewKey=ends.some(m=>m.manual)?
        JSON.stringify(ends.map((m,i)=>[vertices[i],m.p.id,m.p.x,m.p.y,!!m.manual])):null;
      const reviewed=reviewKey!==null&&edit.deviationReview===reviewKey;
      const [a,b]=ends.map(m=>fmt(m.d,3)+' m');
      deviation={reviewKey,reviewed,info:`Abstand zu Messpunkten · Anfang ${a} · Ende ${b}`};
    }
    const projectVertices=linked&&measured.horizontal>0?measured.routePoints.map(pointXY):null;
    flowByLine.set(line.id,{...measured,code,arrow,ambiguousArrow,activeDirection,manualDirection,conflict,deviation,projectVertices,native:line.native});
    for(const id of new Set(ends.filter(m=>m.status==='linked').map(m=>m.p.id))) {
      if(!linesByPoint.has(id)) linesByPoint.set(id,[]);
      linesByPoint.get(id).push(line);
    }
    const ref=line.native||line.attributes?.number?line.object:`${line.layer}${line.handle?' #'+line.handle:''}`;
    if(conflict) warn(line.id,`Prüfen · ${ref}`,
      `${manualDirection?'Gewählte Fließrichtung':'DXF-Pfeil'} zeigt bergauf. Gefälle: ${fmt(measured.slope,2)} ‰ in Gegenrichtung.`,'Gefälle');
    if(ends.some(m=>m.status!=='linked')) {
      const message=ends.flatMap((m,i)=>{
        const reason=soleEndpointIssue(m,code,soleRange);
        return reason?[`${i===0?'Anfang':'Ende'} · ${reason}`]:[];
      }).join(' ');
      warn(line.id,`Sohlenzuordnung offen · ${ref}`,message,'Geometrie',false,
        {type:'line-ends',end:ends.findIndex(m=>m.status!=='linked')});
    }
    else if(linked) {
      if(measured.reason) warn(line.id,`Gefälle offen · ${ref}`,measured.reason+'.','Geometrie',false,{type:'line-ends',end:0});
      if(!line.native&&line.vertices.length>2&&!via.length)
        warn(line.id,`DXF-Linienzug · ${ref}`,'Für eine 3D-Länge entlang der Knicke gemessene Zwischenpunkte zuordnen.','Geometrie');
      if(deviation)
        warn(line.id,`DXF-Abweichung · ${ref}`,deviation.info,deviation.reviewed?'Geprüft':'Geometrie');
    }
  }
  for(const [code,{id,count}] of pendingMaterials)
    warn(id,`Materialkürzel offen · ${code}`,`${count} Beschriftung(en). Unter Einstellungen in der DXF-Materiallegende zuordnen.`,'Beschriftung');
  for(const [id,links] of byLine) if(links.length>1) {
    const {conflict}=linePipeValues(links);
    warn(id,conflict?'Widersprüchliche Rohrangaben':'Mehrere Texte an einer Linie',
      links.map(l=>l.label.text).join(' · '),'Beschriftung');
  }
  return {points,activePoints,entities,lines,labels,checks,alerts,byId,associate,byLine,endpoint,pairs,shaftRows,shaftGroups,
    flowByLine,linesByPoint,duplicates,removedPointIds,isRemovedDrawingText,projectPoint};
}
