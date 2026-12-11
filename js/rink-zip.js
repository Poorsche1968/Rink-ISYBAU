const importPattern=/\.(asc|ascii|txt|csv|dxf|xml)$/i;
const fileLimit=35*1024*1024, unzipLimit=85*1024*1024;
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let bit=0;bit<8;bit++) i=(i>>>1)^((i&1)?0xedb88320:0);
  return i>>>0;
});
function crc32(bytes) {
  let crc=-1;
  for(const byte of bytes) crc=(crc>>>8)^crcTable[(crc^byte)&255];
  return (crc^-1)>>>0;
}
async function inflateEntry(packed,method,size) {
  if(method===0) {
    if(packed.length!==size) throw new Error('Ungültige Länge eines ZIP-Eintrags.');
    return packed.slice();
  }
  if(method!==8) throw new Error('ZIP-Einträge müssen gespeichert oder mit Deflate komprimiert sein.');
  let pipe;
  try {pipe=new DecompressionStream('deflate-raw');}
  catch {
    if(typeof fflate==='undefined') throw new Error('ZIP-Deflate steht in diesem Browser nicht zur Verfügung.');
    const out=fflate.inflateSync(packed,{out:new Uint8Array(size)});
    if(out.length!==size) throw new Error('Die entpackte Dateigröße stimmt nicht mit dem ZIP-Verzeichnis überein.');
    return out;
  }
  const reader=new Blob([packed]).stream().pipeThrough(pipe).getReader();
  const bytes=new Uint8Array(size);
  let total=0;
  for(;;) {
    const {value,done}=await reader.read();
    if(done) break;
    if(total+value.length>size) {
      await reader.cancel();
      throw new Error('Die entpackte Dateigröße stimmt nicht mit dem ZIP-Verzeichnis überein.');
    }
    bytes.set(value,total);total+=value.length;
  }
  if(total!==size) throw new Error('Unvollständiger ZIP-Eintrag.');
  return bytes;
}
async function readZip(bytes) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=i=>view.getUint16(i,true), u32=i=>view.getUint32(i,true);
  let end=bytes.length-22;
  while(end>=Math.max(0,bytes.length-65557)&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==bytes.length)) end--;
  if(end<0||end<bytes.length-65557) throw new Error('Kein gültiges ZIP-Verzeichnis gefunden.');
  const count=u16(end+10), length=u32(end+12), dir=u32(end+16);
  if(u16(end+4)||u16(end+6)||count===0xffff||dir+length>end) throw new Error('ZIP64 und mehrteilige Archive werden nicht unterstützt.');
  const entries=[];
  let pos=dir,total=0;
  for(let i=0;i<count;i++) {
    if(pos+46>dir+length||u32(pos)!==0x02014b50) throw new Error('Das ZIP-Verzeichnis ist unvollständig.');
    const flags=u16(pos+8), method=u16(pos+10), crc=u32(pos+16), compressed=u32(pos+20), size=u32(pos+24);
    const nameLength=u16(pos+28), extra=u16(pos+30), comment=u16(pos+32), local=u32(pos+42);
    const next=pos+46+nameLength+extra+comment;
    if(next>dir+length) throw new Error('Ungültiger ZIP-Dateiname.');
    const encodedName=bytes.subarray(pos+46,pos+46+nameLength);
    const name=(flags&0x800?new TextDecoder().decode(encodedName):decode(encodedName).text).split(/[\\/]/).at(-1);
    pos=next;
    if(!name||!importPattern.test(name)) continue;
    if(flags&1) throw new Error('Das ZIP-Archiv enthält verschlüsselte Importdateien.');
    total+=size;
    if(size>fileLimit||total>unzipLimit) throw new Error('Die entpackten Importdateien überschreiten die Größenbegrenzung.');
    if(local+30>dir||u32(local)!==0x04034b50) throw new Error('Ungültiger lokaler ZIP-Eintrag.');
    const offset=local+30+u16(local+26)+u16(local+28);
    if(offset+compressed>dir) throw new Error('Unvollständige ZIP-Daten.');
    const content=await inflateEntry(bytes.subarray(offset,offset+compressed),method,size);
    if(crc32(content)!==crc) throw new Error(`ZIP-Prüfsumme stimmt nicht: ${name}.`);
    entries.push({name,bytes:content});
  }
  if(!entries.length) throw new Error('Im Archiv wurden keine unterstützten Importdateien gefunden.');
  return entries;
}
