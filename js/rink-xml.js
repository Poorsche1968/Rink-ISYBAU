const xmlChildren=node=>Array.from(node?.children||[]);
const xmlChild=(node,name)=>xmlChildren(node).find(child=>child.localName===name);
const xmlValue=(node,name)=>xmlChild(node,name)?.textContent.trim()||'';
const xmlNodes=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));

function decodeXml(bytes) {
  const [a,b,c,d]=bytes;
  if(a===255&&b===254||a===254&&b===255) return decode(bytes);
  if(a===60&&b===0&&d===0) return decode(bytes,'utf-16le');
  if(a===0&&b===60&&c===0) return decode(bytes,'utf-16be');
  const head=new TextDecoder('windows-1252').decode(bytes.subarray(0,512)).replace(/^ï»¿/,'');
  const declared=head.match(/^<\?xml\s+[^?]*?\bencoding\s*=\s*['"]([^'"]+)['"]/i)?.[1];
  return decode(bytes,declared);
}

function openXml(source) {
  const decoded=decodeXml(source.bytes);
  if(/<!DOCTYPE\b/i.test(decoded.text)) throw new Error('Bitte die XML-Datei ohne DOCTYPE speichern.');
  const doc=new DOMParser().parseFromString(decoded.text,'application/xml');
  const root=doc.documentElement;
  if(!root||root.localName==='parsererror'||xmlNodes(doc,'parsererror').length)
    throw new Error('Die XML-Datei ist nicht wohlgeformt.');
  const isybau=root.localName==='Identifikation'&&(/bfr-abwasser\.de|ofd-hannover\.la/i.test(root.namespaceURI||'')||xmlNodes(doc,'AbwassertechnischeAnlage').length>0);
  return {...decoded,doc,suggestedFormat:isybau?'isybau':'measurements'};
}

function readIsybauXml(root) {
  const names=['Punktnummer','Punktcode','Rechtswert','Hochwert','Punkthöhe','Objektbezeichnung','PunktattributAbwasser','Index'];
  const rows=[], paths=[], systems=new Set();
  let skipped=0;
  const version=xmlValue(root,'Version');
  for(const geometry of xmlNodes(root,'Geometriedaten')) {
    let owner=geometry.parentElement;
    while(owner&&owner.localName!=='AbwassertechnischeAnlage') owner=owner.parentElement;
    if(!owner) continue;
    const object=xmlValue(owner,'Objektbezeichnung'), crs=xmlValue(geometry.parentElement,'CRSLage');
    if(crs) systems.add(crs);
    for(const node of xmlChildren(xmlChild(geometry,'Knoten')).filter(n=>n.localName==='Punkt')) {
      const attr=xmlValue(node,'PunktattributAbwasser'), pointIndex=xmlValue(node,'Index');
      const line=rows.length+1;
      const id=object?`${object} · ${attr||'Punkt'} · ${pointIndex||line}`:`XML-Punkt ${line}`;
      const code=({DMP:'5200',SMP:'5280'})[attr]||attr;
      rows.push({line,cells:[id,code,xmlValue(node,'Rechtswert'),xmlValue(node,'Hochwert'),xmlValue(node,'Punkthoehe'),object,attr,pointIndex]});
    }
    for(const edge of xmlChildren(xmlChild(geometry,'Kanten')).filter(e=>e.localName==='Kante')) {
      const start=xmlChild(edge,'Start'),end=xmlChild(edge,'Ende');
      const mid=xmlChildren(edge).filter(n=>n!==start&&n!==end).flatMap(n=>[n,...xmlNodes(n,'Punkt')])
        .filter(n=>xmlChild(n,'Rechtswert')||xmlChild(n,'Hochwert'));
      const vertices=[start,...mid,end].map(n=>[number(xmlValue(n,'Rechtswert')),number(xmlValue(n,'Hochwert'))]);
      if(vertices.some(xy=>!xy.every(Number.isFinite))) {skipped++;continue;}
      paths.push({object,vertices});
    }
  }
  const mappable=rows.filter(r=>number(r.cells[2])!==null&&number(r.cells[3])!==null).length;
  const hydraulicsCount=xmlChildren(xmlChild(root,'Datenkollektive'))
    .filter(node=>node.localName==='Hydraulikdatenkollektiv').length;
  return {isIsybau:true,version,names,rows,paths,systems:[...systems],skipped,mappable,hydraulicsCount};
}

function xmlFields(node) {
  const fields=new Map(Array.from(node.attributes,a=>['@'+a.localName,a.value]));
  for(const child of xmlChildren(node)) {
    if(child.children.length) continue;
    const key=child.localName;
    if(!fields.has(key)) fields.set(key,child.textContent.trim());
  }
  return fields;
}

function xmlPointGroups(doc) {
  const groups=new Map(), paths=new WeakMap();
  for(const node of Array.from(doc.getElementsByTagName('*'))) {
    const path=(paths.get(node.parentElement)||'')+'/'+node.localName;
    paths.set(node,path);
    const fields=xmlFields(node);
    if(fields.size<2) continue;
    if(!groups.has(path)) groups.set(path,{records:[],fields:new Set()});
    const group=groups.get(path);
    group.records.push(fields);
    for(const key of fields.keys()) if(group.fields.size<150) group.fields.add(key);
  }
  return Array.from(groups,([path,group])=>{
    const names=[...group.fields],mapping=mapFields(names);
    const found=mapping.x>=0&&mapping.y>=0&&group.records.slice(0,30).some(record=>
      number(record.get(names[mapping.x]))!==null&&number(record.get(names[mapping.y]))!==null);
    return {path,names,mapping,records:group.records,found};
  }).sort((a,b)=>Number(b.found)-Number(a.found)||b.records.length-a.records.length);
}

function prepareXml(data,options={}) {
  const format=options.format||data.suggestedFormat;
  const {text,encoding}=data;
  if(format==='isybau') {
    const geometry=data.geometry??=readIsybauXml(data.doc.documentElement);
    if(!geometry.rows.length&&!geometry.paths.length) throw new Error(data.suggestedFormat==='isybau'?
      'Das ISYBAU-XML enthält keine lesbare Punkt- oder Kantengeometrie.':
      'Die Datei enthält keine erkennbare ISYBAU-Geometrie. Wähle „Messdaten“, um die Punktfelder zuzuordnen.');
    return {...geometry,text,encoding,decimal:'auto',mapping:{number:0,code:1,x:2,y:3,z:4}};
  }
  if(data.suggestedFormat==='isybau') throw new Error('Die Datei enthält ISYBAU-Geometrie. Wähle „ISYBAU“, um Knoten und Kanten zu übernehmen.');
  const groups=data.groups??=xmlPointGroups(data.doc);
  const group=groups.find(g=>g.path===options.element)||groups[0];
  if(!group) throw new Error('XML enthält keine Punktdatensätze mit auslesbaren Feldern.');
  return {text,encoding,groups,names:group.names,rows:group.records.map((r,i)=>({line:i+1,cells:group.names.map(n=>r.get(n)||'')})),
    element:group.path,decimal:options.decimal||'auto',mapping:{...group.mapping,...options.mapping}};
}

function buildXmlDataset(source,view,crs,index) {
  const ds=buildTable(source,view,crs,index);
  if(!view.isIsybau) return ds;
  ds.isybau={version:view.version,systems:view.systems,hydraulicsCount:view.hydraulicsCount};
  for(const p of ds.points) {
    p.role='ISYBAU-Geometrie';
    [p.xmlObject,p.xmlAttribute]=view.rows[p.line-1].cells.slice(5,7);
  }
  ds.xmlGeometry=view.paths.map(({object,vertices},i)=>({
    id:`${ds.id}:xml:${i}`,type:vertices.length>2?'POLYLINE':'LINE',layer:'ISYBAU · Kanten',xml:true,object,vertices
  }));
  delete ds.sourceText;
  return ds;
}
