function createMap(canvas, overview, events) {
  const ctx=canvas.getContext('2d'), mini=overview.getContext('2d');
  let w=1,h=1,cx=0,cy=0,scale=1,scene,initial,hit=[],drag,frame,draftCursor,hoveredHolding;
  const at=([x,y])=>[w/2+(x-cx)*scale,h/2-(y-cy)*scale];
  const world=(x,y)=>[cx+(x-w/2)/scale,cy-(y-h/2)/scale];
  const visible=([x,y],padding=0)=>x>=-padding&&x<=w+padding&&y>=-padding&&y<=h+padding;
  const local=e=>{const box=canvas.getBoundingClientRect();return [e.clientX-box.left,e.clientY-box.top];};
  const projectPath=(item,view=scene)=>view?.flowByLine.get(item?.id)?.projectVertices;
  function redraw() {if(!frame) frame=requestAnimationFrame(draw);}
  const drawTiles=createOsmRenderer(redraw,events.osm);
  function resize() {
    const box=canvas.getBoundingClientRect(), dpr=devicePixelRatio||1;
    w=Math.max(1,box.width);h=Math.max(1,box.height);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    redraw();
  }
  function bounds(points) {
    if(!points.length) return null;
    return points.reduce((b,[x,y])=>[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)],[Infinity,Infinity,-Infinity,-Infinity]);
  }
  function setBounds(b,pad=65) {
    if(!b) return;
    [cx,cy]=center(b.slice(0,2),b.slice(2));
    scale=Math.min(80,Math.max(w-pad*2,w*.4)/Math.max(4,b[2]-b[0]),Math.max(h-pad*2,h*.45)/Math.max(4,b[3]-b[1]));
    redraw();
  }
  function zoom(factor,x=w/2,y=h/2) {
    const anchor=world(x,y);
    scale=Math.min(500,Math.max(.0000001,scale*factor));
    const after=world(x,y);cx+=anchor[0]-after[0];cy+=anchor[1]-after[1];
    redraw();
  }
  function focus(item, force=false) {
    const vertices=projectPath(item)||item?.vertices;
    if(force&&vertices?.length>2) {setBounds(bounds(vertices));return;}
    const xy=vertices?center(vertices[0],vertices.at(-1)):item?pointXY(item):null;
    if(!xy || (!force&&visible(at(xy),-60))) return;
    [cx,cy]=xy;
    if(force||scale<1) scale=vertices?.length>1 ? Math.max(1,Math.min(11,Math.min(w,h)*.42/Math.max(2,distance(...vertices.slice(0,2))))) : 7;
    redraw();
  }
  function closestSegment(p,vertices) {
    let best=null, nearest=Infinity;
    for(let i=1;i<vertices.length;i++) {
      const a=vertices[i-1],b=vertices[i],xy=projectOnSegment(p,a,b),d=distance(p,xy);
      if(d<nearest) {nearest=d;best={a,b,xy};}
    }
    return best;
  }
  function focusEndpoint(xy) {
    [cx,cy]=xy;
    scale=Math.max(42,Math.min(scale,110));
    redraw();
  }
  function path(context,arr,color,width,dash=[]) {
    if(arr.length<2) return;
    context.beginPath();context.moveTo(...arr[0]);for(const p of arr.slice(1)) context.lineTo(...p);
    context.strokeStyle=color;context.lineWidth=width;context.setLineDash(dash);context.stroke();context.setLineDash([]);
  }
  function circle(x,y,r,fill,stroke,width=1) {
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();
    if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
  }
  function lineArrow(a,b,direction,color,offset=0) {
    const length=distance(a,b);
    if(length<13) return;
    const dx=(b[0]-a[0])*direction/length, dy=(b[1]-a[1])*direction/length;
    const [mx,my]=center(a,b),x=mx-dy*offset,y=my+dx*offset;
    const size=Math.min(6,length/4);
    const tip=[x+dx*size,y+dy*size];
    const back=[x-dx*size*.65,y-dy*size*.65];
    const arrow=[[back[0]+dy*size*.65,back[1]-dx*size*.65],tip,[back[0]-dy*size*.65,back[1]+dx*size*.65]];
    path(ctx,arrow,'#eff5f8',4.6);
    path(ctx,arrow,color,2.1);
  }
  function alignedLabel(link,direction=link.direction) {
    const label=link.label;
    const {a,b,xy}=closestSegment(label.vertices[0],projectPath(link.choice.line)||link.choice.line.vertices);
    if(distance(a,b)===0) return null;
    const [from,to]=[at(a),at(b)];
    let angle=Math.atan2(to[1]-from[1],to[0]-from[0]);
    const reversed=angle>Math.PI/2||angle<-Math.PI/2;
    if(reversed) angle+=angle>0?-Math.PI:Math.PI;
    const side=direction*(reversed?-1:1);
    const text=side?`${label.caption} ${side>0?'→':'←'}`:label.text;
    return {xy:at(xy),angle,text,centered:true};
  }
  function grid(showRaster) {
    const target=85/scale, exponent=10**Math.floor(Math.log10(target));
    const step=[1,2,5,10].map(v=>v*exponent).find(v=>v>=target)||exponent*10;
    const nice=[1,2,5,10].map(v=>v*exponent).filter(v=>v*scale<=125).at(-1)||step;
    events.scale(nice,nice*scale);
    if(!showRaster) return;
    const [left,bottom]=world(0,h), [right,top]=world(w,0);
    ctx.font='9px Consolas, monospace';ctx.fillStyle='#7295a7';
    const minor=step/5;
    for(let i=0,x=Math.floor(left/minor)*minor;x<=right && i<700;i++,x+=minor) {
      const [px]=at([x,cy]);path(ctx,[[px,0],[px,h]],'#e4edf2',1);
    }
    for(let i=0,y=Math.floor(bottom/minor)*minor;y<=top && i<700;i++,y+=minor) {
      const py=at([cx,y])[1];path(ctx,[[0,py],[w,py]],'#e4edf2',1);
    }
    for(let i=0,x=Math.ceil(left/step)*step;x<=right && i<150;i++,x+=step) {
      const [px]=at([x,cy]);path(ctx,[[px,0],[px,h]],'#d2e2eb',1);
      if(px>122&&px<w-65) ctx.fillText(String(Math.round(x*100)/100),px+3,10);
    }
    for(let i=0,y=Math.ceil(bottom/step)*step;y<=top && i<150;i++,y+=step) {
      const py=at([cx,y])[1];path(ctx,[[0,py],[w,py]],'#d2e2eb',1);
      if(py>50&&py<h-28) ctx.fillText(String(Math.round(y*100)/100),4,py-4);
    }
  }
  function draw() {
    frame=0;ctx.clearRect(0,0,w,h);ctx.fillStyle='#eff5f8';ctx.fillRect(0,0,w,h);
    const drawn=drawTiles(ctx,scene?.osm,{w,h,world,at});
    ctx.save();grid(!drawn);ctx.restore();hit=[];
    if(!scene) return;
    const {points,entities,selected,alerts,labels,endpoint,links,labelLinks,lineLinks,flowByLine,picking,movingText,assigningText}=scene;
    const isPipe=e=>flowByLine.has(e.id);
    const isAttribute=e=>e.type==='ATTRIB'||e.type==='ATTDEF';
    const isText=e=>e.type==='TEXT'||e.type==='MTEXT'||isAttribute(e);
    const inView=arr=>!arr.every(p=>p[0]<-24)&&!arr.every(p=>p[1]<-24)&&!arr.every(p=>p[0]>w+24)&&!arr.every(p=>p[1]>h+24);
    const paintedLabels=[],flowWarnings=[],endHighlights=[];
    const visibleIds=new Set(entities.map(e=>e.id));
    const blocksWithAttributes=new Map(entities.filter(e=>e.blockAttributes?.length).map(e=>[e.id,e]));
    const visiblePoints=new Set(points.map(p=>p.id));
    const associations=links.filter(link=>link.label.id===selected||link.choice.line.id===selected);
    for(const link of associations) {
      if(!labels||!visibleIds.has(link.label.id)) continue;
      const origin=link.label.vertices[0], a=at(origin);
      for(const {line} of link.accepted?[link.choice]:link.candidates) {
        if(!visibleIds.has(line.id)) continue;
        const b=at(closestSegment(origin,line.vertices).xy);
        if(!inView([a,b])) continue;
        const ambiguous=link.candidates.length>1&&!link.accepted;
        path(ctx,[a,b],ambiguous?'#b56b19':'#177f71',1.8,[3,2]);
        circle(...b,4,'#fff',ambiguous?'#b56b19':'#177f71',1.5);
      }
    }
    for(const e of entities) {
      const source=e.vertices.map(at), route=projectPath(e);
      const arr=route?route.map(at):source;
      if((!inView(source)&&!inView(arr))||isText(e)||(e.native&&!route)) continue;
      const attributeBlock=blocksWithAttributes.get(e.blockOwner);
      const chosen=e.id===selected||attributeBlock?.id===selected, pipe=isPipe(e), issue=alerts.has(e.id), point=e.type==='POINT'||e.type==='INSERT';
      if(e.closed) arr.push(arr[0]);
      if(point) {
        const [x,y]=arr[0];
        if(chosen) circle(x,y,9,'#def4ee','#14836e',1.8);
        path(ctx,[[x-3,y],[x+3,y]],'#819ba6',1);
        path(ctx,[[x,y-3],[x,y+3]],'#819ba6',1);
      } else {
        const flow=flowByLine.get(e.id);
        const color=flow?.conflict?'#aa4b13':route?'#087d69':issue&&pipe?'#bd7628':'#7a9bae';
        if(route&&!e.native) path(ctx,source,'#819ba6',1.25,[5,4]);
        if(chosen) path(ctx,arr,route?'#9bdbc8ad':'#c8dce6b0',route?12:7);
        if(assigningText&&e.id===hoveredHolding) path(ctx,arr,'#55c9af99',10);
        path(ctx,arr,color,route?(chosen?4.3:2.7):chosen?2.4:1.2,pipe&&!route?[5,4]:[]);
        if(pipe && scale>.65 && distance(arr[0],arr.at(-1))>12) {
          for(const [x,y] of [arr[0],arr.at(-1)]) circle(x,y,3,'#f8fcfd',color,1.6);
        }
        if(pipe&&flow) {
          const showDxfArrow=labels&&flow.arrow&&lineLinks.get(e.id)?.some(link=>link.direction&&visibleIds.has(link.label.id));
          const arrowSegment=arr.slice(1).map((b,i)=>[arr[i],b]).reduce((best,part)=>
            distance(...part)>distance(...best)?part:best,[arr[0],arr[1]]);
          if(flow.manualDirection||showDxfArrow) lineArrow(...arrowSegment,flow.activeDirection,color);
          if(chosen&&flow.downhill&&(flow.conflict||(!flow.manualDirection&&!flow.arrow&&!flow.ambiguousArrow))) {
            lineArrow(...arrowSegment,flow.downhill,'#087d69',flow.conflict?8:0);
          }
          if(flow.conflict) flowWarnings.push({e,xy:center(...arrowSegment)});
        }
      }
      if(!e.blockPart||e.blockAttributes?.length||attributeBlock) {
        hit.push({item:e.blockAttributes?.length?e:attributeBlock||e,arr,pointKind:point?1:0});
        if(route&&!e.native) hit.push({item:e,arr:source,reference:true});
      }
      if(chosen&&endpoint.has(e.id)) for(const [i,m] of endpoint.get(e.id).entries()) {
        if(!m.p||!visiblePoints.has(m.p.id)) continue;
        const to=at(pointXY(m.p));
        const color=m.status==='linked'?'#819ba6':'#b96b27';
        const original=i===0?source[0]:source.at(-1);
        if(!e.native&&distance(original,to)>2) path(ctx,[original,to],color,1.3,[3,3]);
        if(m.status==='linked') endHighlights.push(to);
      }
    }
    for(const p of points) {
      const xy=at(pointXY(p));
      if(!visible(xy,12)) continue;
      const chosen=p.id===selected, issue=alerts.has(p.id), eligible=picking?.ids.has(p.id), [x,y]=xy;
      if(eligible) circle(x,y,8,'#c9efe4a0','#128876',1.5);
      else if(chosen||issue) circle(x,y,chosen?11:7,chosen?'#9edecb9e':'#ffdfb67c',chosen?'#148771':'#d99a58',1.25);
      circle(x,y,chosen||eligible?5:3.5,picking&&!eligible?'#98acb5':codes[p.code]?.[1]||'#607987','#fff',1.1);
      hit.push({item:p,arr:[xy],pointKind:2});
      if(chosen) paintedLabels.push({e:{text:p.num||'Messpunkt',id:p.id},xy:[x+8,y-7]});
    }
    for(const [x,y] of endHighlights) circle(x,y,7,'#ffffff00','#087d69',1.5);
    if(picking?.vertex) {
      const xy=at(picking.vertex);
      if(picking.creating&&draftCursor) path(ctx,[xy,draftCursor],'#087d69',2,[5,3]);
      const color=picking.creating?'#087d69':'#b96b27';
      circle(...xy,7,picking.creating?'#dbf4ea':'#fff5de',color,1.5);
      circle(...xy,2.4,color);
    }
    if(labels) for(const e of entities) if(isText(e) && e.text) {
      const link=labelLinks.get(e.id);
      const flow=link&&flowByLine.get(link.choice.line.id);
      const linked=link?.aligned&&visibleIds.has(link.choice.line.id)?
        alignedLabel(link,flow?.manualDirection?flow.activeDirection:link.direction):null;
      const owner=blocksWithAttributes.get(e.attributeOwner);
      if(e.attributeOwner&&!owner) continue;
      const priority=e.id===selected||owner?.id===selected?2:link?.choice.line.id===selected?1:0;
      const xy=e.textPositionEdited?at(e.vertices[0]):linked?.xy||at(e.vertices[0]);
      if(!visible(xy,5)) continue;
      if(scale<.32&&!priority&&!isAttribute(e)&&!e.projectText) continue;
      const placement=e.textPositionEdited?{...linked,xy,centered:true}:linked||{xy:[xy[0]+7,xy[1]-6]};
      paintedLabels.push(isAttribute(e)?{e,owner,priority,xy,angle:-e.angle}:{e,priority,...placement});
    }
    const occupied=[];
    paintedLabels.sort((a,b)=>(b.priority??Number(b.e.id===selected)*2)-(a.priority??Number(a.e.id===selected)*2));
    for(const {e,owner,xy:[x,y],angle=0,text=e.text,centered=false,priority=0} of paintedLabels) {
      const selectedText=e.id===selected||owner?.id===selected, issue=alerts.has(e.id);
      ctx.font=`${selectedText?'700':'600'} 11px 'Segoe UI', sans-serif`;
      const label=text.length>55?text.slice(0,52)+'…':text;
      const width=ctx.measureText(label).width+12;
      const left=isAttribute(e)?[1,4].includes(e.horizontal)?-width/2:e.horizontal===2?6-width:-6:centered?-width/2:0;
      const top=isAttribute(e)?e.vertical===3?-3:e.vertical===2?-9:e.vertical===1?-15:-12:
        e.textPositionEdited?-9:centered?-22:-14;
      const bottom=top+18;
      const cos=Math.cos(angle),sin=Math.sin(angle);
      const corners=[[left,top],[left+width,top],[left,bottom],[left+width,bottom]].map(([u,v])=>[x+u*cos-v*sin,y+u*sin+v*cos]);
      const box=bounds(corners);
      if(!selectedText&&!priority&&occupied.some(b=>!(b[2]<box[0]||b[0]>box[2]||b[3]<box[1]||b[1]>box[3]))) continue;
      occupied.push(box);
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.beginPath();
      if(ctx.roundRect) ctx.roundRect(left,top,width,18,4); else ctx.rect(left,top,width,18);
      ctx.fillStyle=selectedText?'#d7f0e9':issue?'#fff5e3':'#fcfefe';ctx.fill();
      ctx.strokeStyle=selectedText?'#80c7b6':issue?'#e4be88':'#d2e4e9';ctx.lineWidth=1;ctx.stroke();
      ctx.fillStyle=selectedText?'#086f5c':issue?'#975714':'#2e5a67';ctx.fillText(label,left+6,top+12);
      ctx.restore();
      hit.push({item:owner||e,arr:[[x,y]],labelBox:{x,y,cos,sin,left,top,width,bottom}});
    }
    if(movingText&&draftCursor&&!drag?.moved) circle(...draftCursor,8,'#ffffff00','#087d69',1.5);
    for(const {e,xy:[x,y]} of flowWarnings) {
      if(!visible([x,y],8)) continue;
      const top=10,bottom=29,left=-24,width=48;
      path(ctx,[[x,y+3],[x,y+top]],'#a95017',1.2);
      ctx.beginPath();
      if(ctx.roundRect) ctx.roundRect(x+left,y+top,width,bottom-top,5);
      else ctx.rect(x+left,y+top,width,bottom-top);
      ctx.fillStyle='#ffecd8';ctx.fill();ctx.strokeStyle='#b46128';ctx.lineWidth=1;ctx.stroke();
      ctx.fillStyle='#843908';ctx.font="700 11px 'Segoe UI', sans-serif";
      ctx.fillText('Prüfen',x+left+7,y+top+13);
      hit.unshift({item:e,arr:[[x,y]],labelBox:{x,y,cos:1,sin:0,left,top,width,bottom}});
    }
    drawOverview();
  }
  function drawOverview() {
    const ww=overview.width,hh=overview.height,b=scene.allBounds;
    mini.fillStyle='#eef5f8';mini.fillRect(0,0,ww,hh);
    if(!b) return;
    const [mx,my]=center(b.slice(0,2),b.slice(2)),k=Math.min((ww-20)/Math.max(1,b[2]-b[0]),(hh-12)/Math.max(1,b[3]-b[1]));
    const go=([x,y])=>[ww/2+(x-mx)*k,hh/2-(y-my)*k];
    mini.fillStyle='#498d99';
    for(const p of scene.points) {const [x,y]=go(pointXY(p));mini.fillRect(x-1,y-1,2.4,2.4);}
    for(const e of scene.entities.filter(e=>e.vertices.length>1&&!e.blockPart)) {
      const route=projectPath(e);
      if(e.native&&!route) continue;
      path(mini,(route||e.vertices).map(go),route?'#3f8e85':'#8ba4af',1.4);
    }
    const [x,y]=go(world(0,0)), [xx,yy]=go(world(w,h));
    mini.fillStyle='#4ab9a235';mini.fillRect(x,y,Math.max(4,xx-x),Math.max(4,yy-y));
    mini.strokeStyle='#168b7b';mini.strokeRect(x,y,Math.max(4,xx-x),Math.max(4,yy-y));
  }
  function labelAt(xy,accept=()=>true) {
    for(const {item,labelBox:b} of hit) if(b&&accept(item)) {
      const x=xy[0]-b.x,y=xy[1]-b.y;
      const u=x*b.cos+y*b.sin,v=-x*b.sin+y*b.cos;
      if(u>=b.left&&u<=b.left+b.width&&v>=b.top&&v<=b.bottom) return item;
    }
  }
  function hitAt(xy) {
    let point=null, pointDistance=Infinity;
    for(const entry of hit) if(entry.pointKind) {
      const d=distance(xy,entry.arr[0]);
      if(d<=(entry.pointKind===2?7:5)&&(!point||entry.pointKind>point.pointKind||
        (entry.pointKind===point.pointKind&&d<pointDistance))) {
        point=entry;
        pointDistance=d;
      }
    }
    if(point) return point.item;
    const label=labelAt(xy);
    if(label) return label;
    return hitGeometry(xy);
  }
  function hitGeometry(xy,holdingsOnly=false) {
    let best=null, nearest=10;
    for(const candidate of hit) {
      if(holdingsOnly&&(candidate.labelBox||!scene.flowByLine.has(candidate.item.id))) continue;
      const {arr}=candidate;
      const d=arr.length===1?distance(xy,arr[0]):Math.min(...arr.slice(1).map((b,i)=>segmentDistance(xy,arr[i],b)));
      const weighted=d+(candidate.reference?2:0)-(candidate.item.id===scene.selected?1:0);
      if(weighted<=nearest) {nearest=weighted;best=candidate.item;}
    }
    return best;
  }
  function pickAt(xy) {
    const seen=new Set(), candidates=[];
    for(const p of scene.points) {
      if(!scene.picking.ids.has(p.id)) continue;
      const d=distance(xy,at(pointXY(p)));
      if(d>11) continue;
      const key=JSON.stringify([p.num,p.code,p.x,p.y,p.z]);
      if(seen.has(key)) continue;
      seen.add(key);
      candidates.push({id:p.id,d});
    }
    return candidates.sort((a,b)=>a.d-b.d).map(p=>p.id);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0) return;drag={start:local(e),base:[cx,cy],moved:false};canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    const [x,y]=local(e);events.cursor(world(x,y));
    if(scene?.movingText||(scene?.picking?.creating&&scene.picking.vertex)) {draftCursor=[x,y];redraw();}
    if(scene?.assigningText&&!drag) {
      const id=hitGeometry([x,y],true)?.id;
      if(id!==hoveredHolding) {hoveredHolding=id;redraw();}
    }
    if(!drag) return;
    const dx=x-drag.start[0],dy=y-drag.start[1];
    drag.moved ||= Math.hypot(dx,dy)>3;
    if(!drag.moved) return;
    canvas.classList.add('dragging');cx=drag.base[0]-dx/scale;cy=drag.base[1]+dy/scale;redraw();
  });
  canvas.addEventListener('pointerup',e=>{
    if(e.button===0&&drag&&!drag.moved&&scene) {
      const xy=local(e);
      if(scene.movingText) events.placeText(world(...xy));
      else if(scene.assigningText) events.assignText(hitGeometry(xy,true)?.id);
      else if(scene.picking) events.pick(pickAt(xy));
      else {
        const p=hitAt(xy);
        if(p) events.select(p.id);
      }
    }
    drag=null;canvas.classList.remove('dragging');
  });
  canvas.addEventListener('pointercancel',()=>{drag=null;canvas.classList.remove('dragging');});
  canvas.addEventListener('contextmenu',e=>{
    if(!scene||scene.picking||scene.movingText||scene.assigningText) return;
    const xy=local(e);
    const item=labelAt(xy,item=>item.id===scene.selected&&isDrawingText(item))||hitAt(xy);
    if(item&&events.contextMenu(item.id,e.clientX,e.clientY)) e.preventDefault();
  });
  canvas.addEventListener('pointerleave',()=>{
    events.cursor(null);
    if(draftCursor) {draftCursor=null;redraw();}
    if(hoveredHolding) {hoveredHolding=undefined;redraw();}
  });
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.18:1/1.18,...local(e));},{passive:false});
  canvas.addEventListener('keydown',e=>{
    if(e.key==='+'||e.key==='=') zoom(1.3);
    else if(e.key==='-') zoom(1/1.3);
    else if(e.key==='ArrowRight') cx+=50/scale;
    else if(e.key==='ArrowLeft') cx-=50/scale;
    else if(e.key==='ArrowDown') cy-=50/scale;
    else if(e.key==='ArrowUp') cy+=50/scale;
    else return;
    e.preventDefault();redraw();
  });
  new ResizeObserver(resize).observe(canvas);
  resize();
  return {
    setScene(data) {
      if(data.picking?.vertex!==scene?.picking?.vertex||data.movingText!==scene?.movingText) draftCursor=null;
      if(data.assigningText!==scene?.assigningText) hoveredHolding=undefined;
      scene=data;
      scene.allBounds=bounds([...data.points.map(pointXY),...data.entities.flatMap(e=>[...e.vertices,...(projectPath(e,data)||[])])]);
      redraw();
    },
    fit(){setBounds(scene?.allBounds);},
    setHome(b){initial=b;},home(){setBounds(initial||scene?.allBounds,45);},
    focus,focusEndpoint,zoom
  };
}
