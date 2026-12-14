let exchangeOptions;
const safeBaseName=value=>String(value||'Rink-Projekt').replace(/[^\p{L}\p{N}_. -]/gu,'-').trim()||'Rink-Projekt';
const localDate=()=>{
  const d=new Date();
  return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
};
function showExport() {
  dialog('Export',`<div class="dialog-actions">
    <button class="secondary" data-exchange="isybau">${icon('file')} ISYBAU-XML</button>
    <button class="secondary" data-exchange="dxf">${icon('map')} DXF-Zeichnung</button>
    <button class="secondary" data-exchange="csv">${icon('download')} CSV · Haltungsliste</button>
  </div>`,cancelButton,true);
}
function showIsybauOptions() {
  const v={collective:'STA01',...project.exportSettings,...exchangeOptions};
  const option=(key,name,current)=>`<option value="${esc(key)}" ${String(current)===key?'selected':''}>${esc(name)}</option>`;
  const field=(name,label,opts='')=>`<label class="form-field">${esc(label)}<input name="${name}" type="text" value="${esc(v[name]||'')}" ${opts}></label>`;
  dialog('ISYBAU-XML vorbereiten',`<form id="isybauForm">
  <div class="fields-grid">
    <label class="form-field">Version<select name="year" required><option value="">Bitte auswählen</option>
      ${Object.entries(isybauVersion).map(([k,n])=>option(k,'XML '+n,v.year)).join('')}</select></label>
    <label class="form-field">Datenstatus<select name="status" required><option value="">Bitte auswählen</option>
      ${Object.entries(isybauCodes['2024'].DatenstatusType).map(([k,n])=>option(k,k+' · '+n,v.status)).join('')}</select></label>
    <div><label class="form-field">Kollektivkennung (5 Zeichen)
      <input name="collective" type="text" value="${esc(v.collective??'STA01')}" maxlength="5" required aria-describedby="collectiveHelp">
    </label><small id="collectiveHelp">Kennzeichnet den Stammdatenblock in der XML-Datei. Eine Auftragsvorgabe kannst du hier eintragen.</small></div>
    <label class="form-field">Erstellungsdatum<input name="date" type="date" value="${esc(v.date||localDate())}" required></label>
    <label class="form-field">Bearbeitungsstand<input name="revision" type="date" value="${esc(v.revision||'')}" required></label>
    ${field('heightCrs','Höhenbezug (optional)','maxlength="30"')}
    ${field('property','Liegenschaftsnummer (XML 2006/2013)','maxlength="20"')}
    ${field('propertyName','Liegenschaftsbezeichnung (XML 2006/2013)','maxlength="255"')}
    <label class="form-field">Entwässerungsart für Kanten ohne eigene Angabe<select name="drainageDefault">
      ${option('','Offen lassen',v.drainageDefault||'')}
      ${Object.entries(isybauCodes['2024'].EntwaesserungsartType).map(([k,n])=>option(k,k+' · '+n,v.drainageDefault)).join('')}</select></label>
    <label class="form-field">Exportumfang<select name="nodeScope">
      ${option('all','Alle Entwässerungsknoten und Kanten',v.nodeScope||'all')}
      ${option('omit-free-rap','Ohne unverknüpfte Rohrdurchlasspunkte',v.nodeScope)}
      ${option('network','Nur Kanten und ihre Zulauf- und Ablaufknoten',v.nodeScope)}</select></label>
  </div>
  <p>Ausgabe von Knoten und Kanten als Stammdaten. Projektbezug ${esc(isybauCrs(project)||'noch offen')}.</p>
  <label class="checkbox"><input type="checkbox" name="requireHydraulics" value="yes" ${v.requireHydraulics==='yes'?'checked':''}> Auftrag verlangt zusätzlich Hydraulikdaten</label>
  ${project.confirmed?'':'<button type="button" class="secondary" data-exchange="crs-options">Projektbezug bestätigen</button>'}
  </form>`,cancelButton+'<button type="submit" form="isybauForm" class="primary">Export prüfen</button>');
}
function showIsybauPreview() {
  const preview=makeIsybau(project,analysis,exchangeOptions);
  const issues=(list,title)=>list.length?`<strong>${title}</strong><ul class="export-notes">${list.map(i=>`<li>${esc(i)}</li>`).join('')}</ul>`:'';
  dialog('ISYBAU-Export prüfen',
    `<p>XML ${esc(isybauVersion[exchangeOptions.year]||'offen')} · ${preview.nodes.size} Knoten · ${preview.edges.length} Kanten</p>`+
    issues(preview.error,'Offene Pflichtangaben oder Konflikte')+
    (project.confirmed?'':'<button type="button" class="secondary" data-exchange="crs-preview">Projektbezug bestätigen</button>')+
    issues(preview.warnings,'Hinweise')+
    (preview.error.length?'':'<label class="checkbox"><input type="checkbox" id="isybauReviewed"> Angaben und Hinweise geprüft</label>')+
    '<div id="modalError" class="error" role="alert"></div>',
    '<button class="secondary" data-exchange="isybau">Eingaben bearbeiten</button>'+cancelButton+
    `<button id="saveIsybau" class="primary" ${preview.error.length?'disabled':''}>XML speichern</button>`);
}
function showDxfExport() {
  dialog('DXF ausgeben',`<form id="dxfExportForm">
    <label class="form-field">Zeichnungsgrundlage<select name="plan">
      <option value="">Separate Projektzeichnung</option>
      ${project.plans.map(p=>`<option value="${esc(p.id)}">Kopie von ${esc(p.name)}</option>`).join('')}
    </select></label>
    <p>Projektpunkte, Haltungen und Texte kommen auf eigene RINK-Ebenen.</p>
    <div id="modalError" class="error" role="alert"></div></form>`,cancelButton+
    '<button type="submit" form="dxfExportForm" class="primary">DXF speichern</button>',true);
}
function saveExchangeCsv() {
  const field=value=>{
    const text=String(value??'');
    const safe=/^[=+@\t\r]|^-(?!\d+(?:[,.]\d+)?$)/.test(text)?"'"+text:text;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  const german=(value,places)=>Number.isFinite(value)?value.toFixed(places).replace('.',','):'';
  const rows=[['Kennung','Startpunkt','Endpunkt','Material','Durchmesser_mm','Länge_horizontal_m','Länge_3D_m','Gefälle_in_Fließrichtung_Promille'],
    ...exchangeLines(analysis).map(e=>{
      const {flow}=e;
      const points=flow.activeDirection===-1?[...e.points].reverse():e.points;
      return [e.number,points[0].num,points.at(-1).num,e.material,e.diameter,german(flow.horizontal,3),
        german(flow.length3d,3),flow.activeDirection?german(flow.conflict?-flow.slope:flow.slope,2):''];
    })];
  saveFile(safeBaseName(project.title)+'-Haltungen.csv',new Blob(['\ufeff'+rows.map(row=>row.map(field).join(';')).join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'}));
  dlg.close();
}
function exchangeClick(button) {
  if(button.dataset.exchange==='isybau') showIsybauOptions();
  if(button.dataset.exchange==='isybau-preview') showIsybauPreview();
  if(button.dataset.exchange==='crs-options') {
    exchangeOptions=readExchangeOptions(new FormData($('isybauForm')));
    showCrs('options');
  }
  if(button.dataset.exchange==='crs-preview') showCrs('preview');
  if(button.dataset.exchange==='dxf') showDxfExport();
  if(button.dataset.exchange==='csv') saveExchangeCsv();
  if(button.id==='saveIsybau') {
    if(!$('isybauReviewed')?.checked) return modalError('Bitte Angaben und Hinweise bestätigen.');
    try {
      const preview=makeIsybau(project,analysis,exchangeOptions);
      const xml=isybauXml(preview);
      if(JSON.stringify(project.exportSettings)!==JSON.stringify(exchangeOptions)) {
        recordEdit('Änderung der Exportvorgaben');
        project.exportSettings={...exchangeOptions};
        render();
      }
      saveFile(safeBaseName(project.title)+'-ISYBAU-'+exchangeOptions.year+'.xml',new Blob([xml],{type:'application/xml'}));
      dlg.close();
    } catch(e) {modalError(e.message);}
  }
}
function readExchangeOptions(form) {
  return Object.fromEntries([...form].map(([key,value])=>[key,String(value).trim()]));
}
function exchangeSubmit(type,form) {
  if(type==='isybauForm') {
    exchangeOptions=readExchangeOptions(form);
    showIsybauPreview();
  }
  if(type==='dxfExportForm') {
    const plan=project.plans.find(p=>p.id===form.get('plan'));
    try {
      const dxf=buildProjectDxf(analysis,plan);
      const base=plan?plan.name.replace(/\.dxf$/i,''):project.title;
      saveFile(safeBaseName(base)+'-Rink.dxf',dxf);
      dlg.close();
    } catch(e) {modalError(e.message);}
  }
}
