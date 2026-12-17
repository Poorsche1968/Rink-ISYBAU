function exchangeLines(model) {
  return model.lines.flatMap(line=>{
    const flow=model.flowByLine.get(line.id);
    if(!flow?.projectVertices) return [];
    const ends=model.endpoint.get(line.id);
    const label=linePipeValues(model.byLine.get(line.id));
    const meta=line.holding||line.attributes||{};
    return [{line,flow,points:flow.routePoints||ends.map(m=>m.p),material:meta.material||label?.material||'',
      diameter:meta.diameter??label?.diameter??null,number:line.object||line.layer+(line.handle?' #'+line.handle:''),meta}];
  });
}

const dxfLayers=[['RINK_PUNKTE',3],['RINK_HALTUNGEN',4],['RINK_TEXTE',7]];
const dxfText=value=>String(value).replace(/[\r\n\u0000-\u001f]/g,' ').replace(/[^\x20-\x7e]/g,c=>
  '\\U+'+c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0'));
const dxfNumber=value=>Number.isFinite(value)?Number(value.toFixed(7)).toString():null;
const dxfPairs=(pairs,newline)=>pairs.filter(([,v])=>v!==null&&v!==undefined).map(([k,v])=>k+newline+v+newline).join('');
function dxfOverlay(model,nextHandle,modern,owner) {
  const entity=(kind,layer,className,rest)=>[[0,kind],[5,nextHandle()],...(modern?[[330,owner],[100,'AcDbEntity']]:[]),
    [8,layer],...(modern?[[100,className]]:[]),...rest];
  const vertex=(p,i=0)=>[[10+i,dxfNumber(p.x)],[20+i,dxfNumber(p.y)],[30+i,dxfNumber(p.z)]];
  const all=model.activePoints.filter(p=>p.role!=='ISYBAU-Geometrie').flatMap(p=>entity('POINT','RINK_PUNKTE','AcDbPoint',vertex(p)));
  for(const text of model.entities||[]) if(text.projectText) {
    const [x,y]=text.vertices[0], position={x,y,z:0};
    all.push(...entity('TEXT','RINK_TEXTE','AcDbText',[
      ...vertex(position),[40,.24],[1,dxfText(text.text)],[72,1],...vertex(position,1),
      ...(modern?[[100,'AcDbText']]:[]),[73,2]
    ]));
  }
  for(const item of exchangeLines(model)) {
    let points=item.points;
    if(item.flow.activeDirection<0) points=[...points].reverse();
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i];
      all.push(...entity('LINE','RINK_HALTUNGEN','AcDbLine',[...vertex(a),...vertex(b,1)]));
    }
    const a=points[0],b=points.at(-1), [x,y]=center(pointXY(a),pointXY(b));
    let angle=Math.atan2(b.y-a.y,b.x-a.x);
    const flipped=angle>Math.PI/2||angle<-Math.PI/2;
    if(flipped) angle+=angle>0?-Math.PI:Math.PI;
    const text=[item.number,item.material,item.diameter!==null?item.diameter+' mm':'',
      item.flow.activeDirection?(flipped?'<-':'->'):''].filter(Boolean).join(' ');
    all.push(...entity('TEXT','RINK_TEXTE','AcDbText',[
      [10,dxfNumber(x-Math.sin(angle)*.25)],[20,dxfNumber(y+Math.cos(angle)*.25)],
      [30,Number.isFinite(a.z)&&Number.isFinite(b.z)?dxfNumber((a.z+b.z)/2):null],
      [40,.24],[1,dxfText(text)],[50,dxfNumber(angle*180/Math.PI)],...(modern?[[100,'AcDbText']]:[])
    ]));
  }
  return all;
}
function layerRecords(nextHandle,modern,existing=new Set(),owner) {
  return dxfLayers.filter(([name])=>!existing.has(name.toUpperCase())).flatMap(([name,color])=>
    [[0,'LAYER'],[5,nextHandle()],...(modern?[[330,owner],[100,'AcDbSymbolTableRecord'],[100,'AcDbLayerTableRecord']]:[]),
      [2,name],[70,0],[62,color],[6,'CONTINUOUS']]);
}
function buildProjectDxf(model,plan) {
  let handle=0x100;
  const nextHandle=()=> (++handle).toString(16).toUpperCase();
  if(!plan) {
    const layers=layerRecords(nextHandle,false);
    const overlay=dxfOverlay(model,nextHandle,false);
    return new Blob([dxfPairs([[0,'SECTION'],[2,'HEADER'],[9,'$ACADVER'],[1,'AC1009'],[0,'ENDSEC'],
      [0,'SECTION'],[2,'TABLES'],[0,'TABLE'],[2,'LAYER'],[70,dxfLayers.length],...layers,[0,'ENDTAB'],[0,'ENDSEC'],
      [0,'SECTION'],[2,'ENTITIES'],...overlay,[0,'ENDSEC'],[0,'EOF']],'\r\n')]);
  }
  const bytes=Uint8Array.from(atob(plan.originalBytes),c=>c.charCodeAt(0));
  if(/^utf-16/i.test(plan.encoding)) throw new Error('Für diese UTF-16-DXF bitte eine separate Projektzeichnung ausgeben.');
  const raw=new TextDecoder('windows-1252',{ignoreBOM:true}).decode(bytes);
  const textLines=[...raw.matchAll(/[^\r\n]*(?:\r\n|\n|\r|$)/g)].filter(m=>m[0].length);
  const newline=raw.match(/\r\n|\n|\r/)?.[0]||'\r\n';
  const pairs=[];
  for(let i=0;i+1<textLines.length;i+=2) pairs.push({k:Number(textLines[i][0].trim()),
    v:textLines[i+1][0].trim(),pos:textLines[i].index,valuePos:textLines[i+1].index,
    valueEnd:textLines[i+1].index+textLines[i+1][0].length});
  const sections=new Map(),tableLayers=new Set(),removedLines=[];
  let section='',layerTable=false,layerInsert,layerCount,layerOwner,modelOwner,seed,version='AC1009',count=0;
  for(const [i,pair] of pairs.entries()) {
    const next=pairs[i+1];
    if(pair.k===5&&/^[\da-f]{1,12}$/i.test(pair.v)) handle=Math.max(handle,parseInt(pair.v,16));
    if(pair.k===9&&pair.v==='$HANDSEED'&&next?.k===5) seed=next;
    if(pair.k===9&&pair.v==='$ACADVER'&&next?.k===1) version=next.v;
    if(pair.k!==0) continue;
    if(pair.v==='SECTION'&&next?.k===2) section=next.v;
    if(pair.v==='ENDSEC') {sections.set(section,pair.pos);section='';}
    if(section==='ENTITIES'&&pair.v==='LINE') {
      let end=i+1, layer;
      while(end<pairs.length&&pairs[end].k!==0) {
        if(layer===undefined&&pairs[end].k===8) layer=pairs[end].v;
        end++;
      }
      if(pairs[end]&&isLooseRoundManholeLine(pair.v,layer))
        removedLines.push({pos:pair.pos,end:pairs[end].pos,text:''});
    }
    if(section==='TABLES'&&pair.v==='TABLE') {
      layerTable=next?.k===2&&next.v==='LAYER';
      if(layerTable) layerCount=pairs.slice(i+2).find(p=>p.k===0||p.k===70);
      if(layerTable) {
        const owner=pairs.slice(i+2).find(p=>p.k===0||p.k===5);
        if(owner?.k===5) layerOwner=owner.v;
      }
    }
    if(section==='TABLES'&&pair.v==='BLOCK_RECORD') {
      const record=pairs.slice(i+1,i+15);
      const end=record.findIndex(p=>p.k===0);
      const data=end>=0?record.slice(0,end):record;
      if(data.some(p=>p.k===2&&p.v.toLowerCase()==='*model_space')) modelOwner=data.find(p=>p.k===5)?.v;
    }
    if(layerTable&&pair.v==='ENDTAB') {layerInsert=pair.pos;layerTable=false;}
    if(layerTable&&pair.v==='LAYER') {
      const name=pairs.slice(i+1,i+15).find(p=>p.k===0||p.k===2);
      if(name?.k===2) {tableLayers.add(name.v.toUpperCase());count++;}
    }
  }
  if(!sections.has('ENTITIES')) throw new Error('Die Original-DXF hat keinen vollständigen ENTITIES-Abschnitt.');
  if(dxfLayers.some(([name])=>tableLayers.has(name))) throw new Error('Die Zeichnung enthält bereits RINK-Ausgabeebenen. Wähle die unveränderte Original-DXF oder eine separate Projektzeichnung.');
  const modern=Number(version.slice(2))>=1012;
  const layers=layerRecords(nextHandle,modern,tableLayers,layerOwner);
  const overlay=dxfOverlay(model,nextHandle,modern,modelOwner);
  const edits=[...removedLines,{pos:sections.get('ENTITIES'),text:dxfPairs(overlay,newline)}];
  if(layerInsert!==undefined) {
    edits.push({pos:layerInsert,text:dxfPairs(layers,newline)});
    if(layerCount?.k===70) edits.push({pos:layerCount.valuePos,end:layerCount.valueEnd,text:(count+dxfLayers.length)+newline});
  } else {
    const table=[[0,'TABLE'],[2,'LAYER'],[70,dxfLayers.length],...layers,[0,'ENDTAB']];
    if(sections.has('TABLES')) edits.push({pos:sections.get('TABLES'),text:dxfPairs(table,newline)});
    else {
      const at=pairs.findIndex((p,i)=>p.k===0&&p.v==='SECTION'&&pairs[i+1]?.v==='ENTITIES');
      if(at>=0) edits.push({pos:pairs[at].pos,text:dxfPairs([[0,'SECTION'],[2,'TABLES'],...table,[0,'ENDSEC']],newline)});
    }
  }
  if(seed) edits.push({pos:seed.valuePos,end:seed.valueEnd,text:nextHandle()+newline});
  const parts=[];
  let pos=0;
  for(const edit of edits.sort((a,b)=>a.pos-b.pos)) {
    parts.push(bytes.subarray(pos,edit.pos),edit.text);
    pos=edit.end??edit.pos;
  }
  parts.push(bytes.subarray(pos));
  return new Blob(parts);
}
