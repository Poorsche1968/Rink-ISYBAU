const defaultTiles={name:'OpenTopoMap',template:'https://tile.opentopomap.org/{z}/{x}/{y}.png',
  attribution:'© OpenStreetMap-Mitwirkende · SRTM · OpenTopoMap (CC BY-SA)',creditUrl:'https://opentopomap.org/about',maxZoom:17};
const basemapRaster=style=>({template:`https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_${style}/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png`,
  attribution:'© GeoBasis-DE / BKG · basemap.de (CC BY 4.0)',creditUrl:'https://basemap.de/produkte-und-dienste/web-raster/',maxZoom:19});
const onlineMaps={
  topo:defaultTiles,
  color:{name:'basemap.de · Farbe',...basemapRaster('farbe')},
  gray:{name:'basemap.de · Grau',...basemapRaster('grau')},
  sh:{name:'Luftbild Schleswig-Holstein · 20 cm',wms:'https://dienste.gdi-sh.de/WMS_SH_DOP20col_OpenGBD',layer:'sh_dop20_rgb',
    attribution:'© GeoBasis-DE / LVermGeo SH / CC BY-SA 4.0',creditUrl:'https://www.geoportal.de/info/f4ff3454-2140-4eb6-a50e-2305a5a7e2a9',bounds:[7.95,53.35,11.35,55.1],maxZoom:19},
  by:{name:'Luftbild Bayern · 20 cm',wms:'https://geoservices.bayern.de/od/wms/dop/v1/dop20',layer:'by_dop20c',
    attribution:'© Bayerische Vermessungsverwaltung (CC BY 4.0)',creditUrl:'https://geodatenonline.bayern.de/geodatenonline/seiten/wms_dop20cm',bounds:[8.95,47.26,13.85,50.57],maxZoom:19}
};
function estimatedLocation(crs,prefix,coordinates) {
  if(!coordinates.length||utmInputProblem(crs,prefix,coordinates)) return null;
  const transform=mapTransforms(crs,prefix);
  if(!transform) return null;
  try {
    const [minX,minY,maxX,maxY]=coordinates.reduce(([a,b,c,d],[x,y])=>
      [Math.min(a,x),Math.min(b,y),Math.max(c,x),Math.max(d,y)],[Infinity,Infinity,-Infinity,-Infinity]);
    const location=proj4('EPSG:3857','EPSG:4326',transform.toMap([(minX+maxX)/2,(minY+maxY)/2]));
    return location.every(Number.isFinite)?location:null;
  } catch {return null;}
}
const coversLocation=(map,[lon,lat])=>{const [west,south,east,north]=map.bounds;return lon>=west&&lon<=east&&lat>=south&&lat<=north;};
function automaticMap(location) {
  return location&&[onlineMaps.sh,onlineMaps.by].find(map=>coversLocation(map,location))||onlineMaps.color;
}
const mercatorHalf=20037508.342789244;
const mercatorSize=mercatorHalf*2;
let projectionsDefined=false;
function mapTransforms(crs,prefix) {
  if(typeof proj4==='undefined'||!Object.hasOwn(systems,crs)) return null;
  if(!projectionsDefined) {
    for(const zone of [31,32,33]) {
      proj4.defs('EPSG:258'+zone,`+proj=utm +zone=${zone} +ellps=GRS80 +towgs84=0,0,0 +units=m +no_defs`);
      proj4.defs('EPSG:326'+zone,`+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`);
    }
    for(const zone of [2,3,4,5]) proj4.defs('EPSG:3146'+(zone+4),
      `+proj=tmerc +lat_0=0 +lon_0=${zone*3} +k=1 +x_0=${zone*1e6+500000} +y_0=0 +ellps=bessel +towgs84=598.1,73.7,418.2,0.202,0.045,-2.455,6.7 +units=m +no_defs`);
    projectionsDefined=true;
  }
  const offset=prefix&&/^(258|326)/.test(crs)?Number(crs.slice(-2))*1e6:0;
  const transform=proj4('EPSG:'+crs,'EPSG:3857');
  return {
    toMap:([x,y])=>transform.forward([x-offset,y]),
    fromMap:xy=>{const [x,y]=transform.inverse(xy);return [x+offset,y];}
  };
}
function validTileTemplate(template) {
  if(!['{z}','{x}','{y}'].every(key=>template.includes(key))) return false;
  try {
    const url=new URL(template.replaceAll('{z}','0').replaceAll('{x}','0').replaceAll('{y}','0'));
    if(url.protocol!=='https:'||url.username||url.password) return false;
    return url.hostname!=='tile.openstreetmap.org'||/^https?:$/.test(globalThis.location?.protocol||'');
  } catch {return false;}
}
function utmInputProblem(crs,prefix,coordinates) {
  if(/^3146[6-9]$/.test(crs)&&coordinates.length) {
    const zone=Number(crs.at(-1))-4;
    if(coordinates.some(([x])=>Math.floor(x/1e6)!==zone)) return `Die Millionenziffer der Rechtswerte passt nicht zur Gauß-Krüger-Zone ${zone}.`;
  }
  if(!/^(258|326)3[123]$/.test(crs)||!coordinates.length) return '';
  const zone=Number(crs.slice(-2)), offset=prefix?zone*1e6:0;
  const inconsistent=coordinates.some(([x])=>!Number.isFinite(x)||x-offset<0||x-offset>=1e6);
  if(!inconsistent) return '';
  if(prefix) return `Das UTM-Präfix ${zone} passt zu mindestens einem Rechtswert nicht. Vergleiche die Zonenangabe in den Originaldaten.`;
  return 'Mindestens ein Rechtswert passt nicht zum UTM-Format ohne Zonenpräfix. Prüfe das Bezugssystem anhand der Originaldaten.';
}
function createOsmRenderer(redraw,status) {
  const cache=new Map();
  return function drawTiles(ctx,settings,frame) {
    if(!settings) return false;
    if(globalThis.navigator?.onLine===false) {status('Offline');return false;}
    const {w,h,world,at}=frame;
    const t=mapTransforms(settings.crs,settings.prefix);
    if(!t) {status('Projektbezug fehlt');return false;}
    try {
      const corners=[[0,0],[w,0],[0,h],[w,h]].map(p=>t.toMap(world(...p)));
      if(corners.some(p=>!p.every(Number.isFinite))) {status('Außerhalb des Kartenbereichs');return false;}
      const [xs,ys]=[0,1].map(i=>corners.map(p=>p[i]));
      const tilePixels=settings.wms?512:256;
      const resolution=Math.max((Math.max(...xs)-Math.min(...xs))/w,(Math.max(...ys)-Math.min(...ys))/h);
      const zoom=Math.max(0,Math.min(settings.maxZoom,Math.round(Math.log2(mercatorSize/Math.max(.001,resolution)/tilePixels))));
      const limit=2**zoom,size=mercatorSize/limit;
      const tileX=x=>Math.max(0,Math.min(limit-1,Math.floor((x+mercatorHalf)/size)));
      const tileY=y=>Math.max(0,Math.min(limit-1,Math.floor((mercatorHalf-y)/size)));
      const [left,right]=[tileX(Math.min(...xs)),tileX(Math.max(...xs))];
      const [top,bottom]=[tileY(Math.max(...ys)),tileY(Math.min(...ys))];
      if((right-left+1)*(bottom-top+1)>45) return false;
      let drawn=0,loading=0,failed=0;
      for(let x=left;x<=right;x++) for(let y=top;y<=bottom;y++) {
        const mx=x*size-mercatorHalf,my=mercatorHalf-y*size;
        const url=settings.wms?`${settings.wms}?${new URLSearchParams({SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',
          LAYERS:settings.layer,STYLES:'',CRS:'EPSG:3857',BBOX:[mx,my-size,mx+size,my].join(','),
          WIDTH:tilePixels,HEIGHT:tilePixels,FORMAT:'image/png',TRANSPARENT:'TRUE'})}`:
          settings.template.replaceAll('{z}',zoom).replaceAll('{x}',x).replaceAll('{y}',y);
        let tile=cache.get(url);
        if(!tile) {
          tile={image:new Image(),state:'loading'};
          tile.image.onload=()=>{tile.state='ready';redraw();};
          tile.image.onerror=()=>{tile.state='error';redraw();};
          cache.set(url,tile);
          if(cache.size>240) cache.delete(cache.keys().next().value);
          tile.image.src=url;
        }
        if(tile.state==='loading') {loading++;continue;}
        if(tile.state!=='ready') {failed++;continue;}
        const project=xy=>at(t.fromMap(xy));
        const a=project([mx,my]), b=project([mx+size,my]), c=project([mx,my-size]);
        if([...a,...b,...c].some(v=>!Number.isFinite(v))) continue;
        ctx.save();
        ctx.globalAlpha=.68;
        ctx.transform(b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1],a[0],a[1]);
        ctx.drawImage(tile.image,0,0,1.002,1.002);
        ctx.restore();
        drawn++;
      }
      status(drawn?'':loading?'Karte lädt …':failed?'Kartenquelle nicht erreichbar':'Karte nicht verfügbar');
      return drawn>0;
    } catch {status('Karte nicht verfügbar');return false;}
  };
}

let osmEnabled=false;
const tileConfig={...defaultTiles};
function osmSettings() {
  if(!osmEnabled||!project.confirmed) return null;
  const coordinates=projectMapCoordinates();
  if(!coordinates.length||utmInputProblem(project.crs,project.prefix,coordinates)) {
    osmEnabled=false;
    return null;
  }
  const source=project.onlineMap||'topo';
  const location=source==='auto'?estimatedLocation(project.crs,project.prefix,coordinates):null;
  const custom=project.customMap;
  const map=source==='auto'?automaticMap(location):source==='custom'&&custom?
    {name:'Eigene Kachelquelle',template:custom.template,attribution:custom.attribution,maxZoom:19}:onlineMaps[source]||defaultTiles;
  return {...map,crs:project.crs,prefix:project.prefix};
}
function toggleOsm() {
  if(!osmEnabled&&!projectMapCoordinates().length) {toast('Für die Online-Karte zuerst Messdaten oder eine Zeichnung importieren.');return;}
  if(!osmEnabled&&!project.confirmed) {showCrs('map');return;}
  if(!osmEnabled) {
    const problem=utmInputProblem(project.crs,project.prefix,projectMapCoordinates());
    if(problem) {showCrs('map');modalError(problem);return;}
  }
  osmEnabled=!osmEnabled;
  render();
}
function setOsmStatus(status) {
  $('osmStatus').textContent=status;
}
