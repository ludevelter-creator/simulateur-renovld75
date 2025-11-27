// ====== Helpers ======
const qs  = (s, r=document) => r.querySelector(s);
const qsa = (s, r=document) => [...r.querySelectorAll(s)];
const money = (n)=> Math.round(Number(n||0));
const ceil  = (n)=> Math.ceil(Number(n||0));

// --- Admin helpers chiffres (n'affecte pas le mode client) ---
const parseNum = (v)=> Number(String(v||'').replace(/[^\d.-]/g,'')) || 0;
const fmtEur   = (n)=> `${Math.round(Number(n||0))} €`;

// --- Admin token (URL: …?admin=ld75-2025) ---
const ADMIN_TOKEN = 'ld75-2025';
const isAdmin = new URLSearchParams(location.search).get('admin') === ADMIN_TOKEN;

function exitAdmin(){
  const url = new URL(location.href);
  url.searchParams.delete('admin');
  location.href = url.toString();
}

// Ajoute une ligne vierge et rend la ligne éditable + recalcule les totaux
function addBlankRowToTable(table){
  const tbody = table.querySelector('tbody');
  const tr = document.createElement('tr');
  tr.dataset.unitMo = '0';
  tr.dataset.unitF  = '0';
  tr.innerHTML = `
    <td contenteditable="true">Nouveau poste</td>
    <td class="right"><input type="number" min="0" step="1" value="1" style="width:80px;text-align:right"></td>
    <td class="right"><input type="number" min="0" step="1" value="0" style="width:90px;text-align:right"></td>
    <td class="right"><input type="number" min="0" step="1" value="0" style="width:100px;text-align:right"></td>
    <td class="right">0</td>
  `;
  tbody.appendChild(tr);
  makeRecapEditable(); // branche les listeners (et ajoute le bouton 🗑)
  recomputeAllTotals();
}

function installContextAddButtons(){
  document.querySelectorAll('.context-add-btn-wrapper').forEach(w=>w.remove());

  document.querySelectorAll('#summary table.recap-table').forEach(table=>{
    const wrap = document.createElement('div');
    wrap.className = 'context-add-btn-wrapper';
    wrap.style.position = 'relative';
    table.parentNode.insertBefore(wrap, table);
    wrap.appendChild(table);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn alt context-add-btn';
    btn.textContent = '➕ Ajouter un poste';
    btn.style.cssText = `
      position:absolute; right:8px; top:-34px;
      opacity:0; pointer-events:none; transition:opacity .15s ease;
    `;
    wrap.appendChild(btn);
    wrap.addEventListener('mouseenter', ()=>{ btn.style.opacity='1'; btn.style.pointerEvents='auto'; });
    wrap.addEventListener('mouseleave', ()=>{ btn.style.opacity='0'; btn.style.pointerEvents='none'; });
    btn.addEventListener('click', ()=> addBlankRowToTable(table));
  });
}


// Ajoute un bouton contextuel au survol de chaque tableau recap pour créer une ligne dans CE tableau
function installContextAddButtons(){
  // Nettoyage anti-doublon
  document.querySelectorAll('.context-add-btn').forEach(b=> b.remove());

  document.querySelectorAll('#summary table.recap-table').forEach(table=>{
    // conteneur visuel
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn alt context-add-btn';
    btn.textContent = '➕ Ajouter un poste';
    btn.style.cssText = `
      position:absolute; right:8px; top:-34px;
      opacity:0; pointer-events:none; transition:opacity .15s ease;
    `;

    // wrapper positionné autour du tableau
    const wrap = document.createElement('div');
    wrap.style.position = 'relative';
    table.parentNode.insertBefore(wrap, table);
    wrap.appendChild(table);
    wrap.appendChild(btn);

    // affichage au survol
    wrap.addEventListener('mouseenter', ()=>{ btn.style.opacity='1'; btn.style.pointerEvents='auto'; });
    wrap.addEventListener('mouseleave', ()=>{ btn.style.opacity='0'; btn.style.pointerEvents='none'; });

    // action d’ajout
    btn.addEventListener('click', ()=>{
      addBlankRowToTable(table);
    });
  });
}

// ====== Données de base ======
const ROOMS = [
  { key:'cuisine',   label:'Cuisine',               baseM2:8,  img:'https://heartfelt-cactus-c4cba7.netlify.app/images/cuisine.jpg?nf_resize=fit&w=600',   pos:'center center' },
  { key:'salon',     label:'Salle à manger / Salon',baseM2:20, img:'https://heartfelt-cactus-c4cba7.netlify.app/images/salon.jpg?nf_resize=fit&w=600',     pos:'center bottom' },
  { key:'chambre',   label:'Chambre',               baseM2:12, img:'https://heartfelt-cactus-c4cba7.netlify.app/images/chambre.jpg?nf_resize=fit&w=600',   pos:'center center' },
  { key:'sdb',       label:'Salle de bain',         baseM2:5,  img:'https://heartfelt-cactus-c4cba7.netlify.app/images/sdb.jpg?nf_resize=fit&w=600',       pos:'center center' },
  { key:'toilettes', label:'Toilettes',             baseM2:2,  img:'https://heartfelt-cactus-c4cba7.netlify.app/images/toilettes.jpg?nf_resize=fit&w=600',  pos:'center bottom' },
  { key:'couloir',   label:'Entrée ou Couloir',     baseM2:5,  img:'https://heartfelt-cactus-c4cba7.netlify.app/images/entree.jpg?nf_resize=fit&w=600',    pos:'center center' }
];

// Pièces "étroites"
const NARROW_KEYS = new Set(['toilettes','couloir']);
const ADMIN_MODE = new URLSearchParams(location.search).get('admin') === '1';

// Coefficients mur/m² sol selon HSP
const WALL_COEF = {
  normal: { '2.5': 3.25, '3.0': 3.90, '3.5': 4.55 },
  narrow: { '2.5': 6.50, '3.0': 7.75, '3.5': 9.00 }
};

const OWNER_PHONE = '+33669489037';
let currentStepIndex = 0; // 0: step1, 1: step2, 2: step3works, 3: step3 (récap)


// Tarifs (€/m² sauf mention)
const PRICES = {
  // Mise en chantier
  setup_forfait: 150,
  setup_no_elevator_per_floor: 20,

  // Préparation supports murs (source : tes barèmes)
  prep_peinture_to_peinture: { mo:8, fourn:2 },     // 12 €/m²
  prep_pp_to_pp:            { mo:8,  fourn:0 },      // 8 €/m² (dépose)
  prep_pp_to_peinture:      { mo:28, fourn:12 },     // 40 €/m²
  prep_peinture_to_pp:      { mo:0,  fourn:2 },      // 2 €/m² (égrenage)

  // Plafond — PRÉPA + FINI
  prep_plafond_peinture:    { mo:7, fourn:2 },      // 12 €/m² (aligné murs)
  fin_plafond_peinture:     { mo:10, fourn:3 },      // 12 €/m² (blanc mat)

  // Finition murs
  fin_murs_peinture:        { mo:9, fourn:3 },      // 12 €/m²
  fin_papiers:              { mo:15, fourn:15 },     // 30 €/m²
  portes_unit:              { mo:35, fourn:5 },

  // Sol - rénovation parquet
  sol_reno_forfait: 200,                              // € par chantier
  sol_reno_m2:      { mo:25, fourn:0 },              

  // Préparation ancien sol
  depose_m2:        { mo:10, fourn:0 },
  dechet_m2:        { mo:5,  fourn:0 },
  prep_support_carrelage:   { mo:15, fourn:0 },
  ragreage_m2:      { mo:13, fourn:7 },              // 17 €/m²

  // Pose nouveau sol (€/m²)
  pose_massif_m2:   { mo:25, fourn:60 },             // 85
  pose_contrec_m2:  { mo:25, fourn:45 },             // 65
  pose_stratif_m2:  { mo:25, fourn:22 },             // 47
  pose_souple_m2:   { mo:20, fourn:15 },             // 35

  // Finition sol
  finition_sol_m2:  { mo:8,  fourn:8 }               // 16 €/m²
};

const PRICES_EXTRA = {
  carrelage_pose_m2:   { mo:30, fourn:0 },  // 30 €/m² pose (double encollage + croisillons)
  joints_carrelage_m2: { mo:4,  fourn:4 },  // 8 €/m² (MO+Fourn)
};


// ====== State ======
const state = { selected: new Set(), details: {} };

function updateSteps(activeIndex){
  currentStepIndex = activeIndex;
  qsa('.steps li').forEach((li,i)=>{
    li.classList.toggle('active', i===activeIndex);
    li.classList.toggle('clickable', i < activeIndex); // étapes passées = cliquables
  });
}

// Clic sur les étapes (retour seulement)
qsa('.steps li').forEach((li, i) => {
  li.addEventListener('click', () => {
    if (i >= currentStepIndex) return; // pas d'avance

    // navigation vers l'étape i
    // 0: step1, 1: step2, 2: step3works, 3: step3
    qs('#step1').hidden      = (i !== 0);
    qs('#step2').hidden      = (i !== 1);
    qs('#step3works').hidden = (i !== 2);
    qs('#step3').hidden      = (i !== 3);

    // si on revient sur Travaux/Récap, s’assurer que les vues sont prêtes
    if (i === 2) buildWorksForm();
    if (i === 3) { renderSummary(); populateContactFormHiddenFields(); }

    updateSteps(i);

    // après updateSteps(i) :
const ids = ['#step1','#step2','#step3works','#step3'];
requestAnimationFrame(()=> scrollToSectionTop(qs(ids[i])));

  });
});


function estimatedWallM2(roomKey, floorM2, hsp){
  const cat = NARROW_KEYS.has(roomKey) ? 'narrow' : 'normal';
  const coef = WALL_COEF[cat][String(hsp)] || WALL_COEF[cat]['2.5'];
  return (floorM2 || 0) * coef;
}

 function writeStateFromInput(inp){
   const key = inp.dataset.k, field = inp.dataset.field;
   if(!key || !field) return;
   state.details[key] = state.details[key] || {};
   if(inp.type === 'checkbox'){
     state.details[key][field] = inp.checked;
   } else if(inp.type === 'number'){
     state.details[key][field] = parseFloat(inp.value || '0');
   } else {
     state.details[key][field] = inp.value;
   }
-
-  // fallback ultime
-  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
}

// Remplace TOUTE la fonction scrollTopSmart par ceci
function scrollToSectionTop(el) {
  if (!el) { window.scrollTo(0,0); return; }

  // 1) Remonte l'arbre pour trouver le premier ancêtre scrollable
  let node = el;
  while (node && node !== document.body) {
    const cs = getComputedStyle(node);
    const oy = cs.overflowY;
    const isScrollable = (oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight;
    if (isScrollable) { node.scrollTop = 0; return; }
    node = node.parentElement;
  }

  // 2) Sinon, fallback : scroll fenêtre + ancre
  window.scrollTo(0, 0);
  // sécurise le positionnement si la page a des marges/paddings
  el.scrollIntoView({ block: 'start', inline: 'nearest' });
}


// ====== Étape 1 : Choix des pièces ======
const grid = qs('#roomGrid');
ROOMS.forEach(r=>{
  const el = document.createElement('label');
  el.className = 'room';
  el.setAttribute('tabindex','0');
  el.setAttribute('role','checkbox');
  el.setAttribute('aria-checked','false');

  el.addEventListener('keydown', (ev)=>{
    if(ev.key === ' ' || ev.key === 'Enter'){
      ev.preventDefault();
      el.click();
    }
  });

  el.innerHTML = `
    <input type="checkbox" value="${r.key}">
    <img src="${r.img}" alt="${r.label}" width="300" height="180" loading="lazy" decoding="async" style="object-position:${r.pos}">
    <div class="label">${r.label}</div>
  `;

  el.addEventListener('click', ()=>{
    const cb = el.querySelector('input');
    setTimeout(()=>{
      if(cb.checked) state.selected.add(r.key); else state.selected.delete(r.key);
      el.classList.toggle('selected', cb.checked);
      el.setAttribute('aria-checked', cb.checked ? 'true' : 'false');
      const btn = qs('#toStep2');
      if (btn) btn.disabled = state.selected.size === 0;
    },0);
  });

  grid.appendChild(el);
});

const toStep2Btn = qs('#toStep2');
if (toStep2Btn) toStep2Btn.addEventListener('click', ()=>{
  if(!state.selected.size) return;
  buildDetailsForm();
  qs('#step1').hidden = true;
  qs('#step2').hidden = false;
  updateSteps(1);
  requestAnimationFrame(()=> scrollToSectionTop(qs('#step2')));
});

const backTo1Btn = qs('#backTo1');
if (backTo1Btn) backTo1Btn.addEventListener('click', ()=>{
  qs('#step2').hidden = true;
  qs('#step1').hidden = false;
  updateSteps(0);
  requestAnimationFrame(()=> scrollToSectionTop(qs('#step1')));
});

// ====== Étape 2 : Détails ======
function clampRoomWallDerivedMax(key){
  const v = state.details[key] || {};
  const count = Number(v.count || 0);
  const m2    = Number(v.m2 || 0);
  const hsp   = parseFloat(v.hsp || '2.5');
  const floorM2 = ceil(count * m2);
  let maxWalls = estimatedWallM2(key, floorM2, hsp);
  const portes = Number(v.portes || 0) * count;
  maxWalls = ceil(Math.max(0, maxWalls - portes*2));

  // Limite PP (Détails + Travaux, même field name)
  const ppInputs = qsa(`[data-k="${key}"][data-field="murs_pp_surface"]`);
  ppInputs.forEach(inp=>{
    inp.setAttribute('max', String(maxWalls));
    let val = parseFloat(inp.value || '0');
    if (val > maxWalls){ inp.value = String(maxWalls); writeStateFromInput(inp); }
    if (val < 0){ inp.value = '0'; writeStateFromInput(inp); }
  });

  // Limite surface partielle (Travaux)
  const redo = qs(`[data-k="${key}"][data-field="murs_surface_partielle"]`);
  if (redo){
    redo.setAttribute('max', String(maxWalls));
    let val = parseFloat(redo.value || '0');
    if (val > maxWalls){ redo.value = String(maxWalls); writeStateFromInput(redo); }
    if (val < 0){ redo.value = '0'; writeStateFromInput(redo); }
  }
}

function buildDetailsForm(){
  const form = qs('#detailsForm');
  if(!form) return;
  form.innerHTML = '';

  [...state.selected].forEach(key=>{
    const room = ROOMS.find(r=>r.key===key);
    const v = state.details[key] || {};
    const cnt = v.count ?? 1;
    const m2  = v.m2 ?? room.baseM2;
    const hsp = String(v.hsp ?? '2.5');

    const fs = document.createElement('fieldset');
    fs.classList.add('room-card');
    fs.innerHTML = `
      <legend>${room.label}</legend>

      <div class="row">
        <div class="col">
          <label>Hauteur sous plafond (HSP)</label>
          <select data-k="${key}" data-field="hsp">
            <option value="2.5" ${hsp==='2.5'?'selected':''}>2,5 m</option>
            <option value="3.0" ${hsp==='3.0'?'selected':''}>3,0 m</option>
            <option value="3.5" ${hsp==='3.5'?'selected':''}>3,5 m</option>
          </select>
        </div>
        <div class="col">
          <label>Nombre de ${room.label.toLowerCase()}</label>
          <input type="number" min="1" value="${cnt}" data-k="${key}" data-field="count">
        </div>
        <div class="col">
          <label data-ref="m2label:${key}">${(cnt>1)?'Taille moyenne des pièces en m²':'Taille de la pièce en m²'}</label>
          <input type="number" min="1" value="${m2}" data-k="${key}" data-field="m2">
        </div>
      </div>

      <div class="row">
        <div class="col">
          <label>Nombre de portes dans la pièce</label>
          <input type="number" min="0" max="20" value="${v.portes ?? 1}" data-k="${key}" data-field="portes">
        </div>

        <div class="col">
          <label>Support mural existant (Cochez les deux cases si nécessaires)</label>
          <div class="opt">
            <label><input type="checkbox" ${v.support_peinture?'checked':''} data-k="${key}" data-field="support_peinture"> Peinture</label>
            <label><input type="checkbox" ${v.support_pp?'checked':''} data-k="${key}" data-field="support_pp"> Papier peint</label>
          </div>

          <div class="row" data-cond="support_pp:${key}" style="margin-top:6px; display:${v.support_pp ? '' : 'none'}">

            <div class="col">
              <label>Estimation de la surface des murs avec papiers peints (m²)</label>
              <input type="number" min="0" value="${v.murs_pp_surface ?? 0}" data-k="${key}" data-field="murs_pp_surface">
            </div>
            <div class="col">
              <label>Souhaitez-vous réinstaller du papier peint là où il y en avait ?</label>
              <select data-k="${key}" data-field="reinstall_pp">
                <option value="non" ${(v.reinstall_pp!=='oui')?'selected':''}>Non</option>
                <option value="oui" ${(v.reinstall_pp==='oui')?'selected':''}>Oui</option>
              </select>
            </div>
          </div>
        </div>

        <div class="col">
          <label>—</label>
          <div class="small" style="opacity:.6"> Les choix sur la nature de votre rénovation sera à faire à la page suivante.</div>
        </div>
      </div>
    `;
    form.appendChild(fs);

// -- init visibilité et max au rendu --
const supportPP = fs.querySelector(`[data-k="${key}"][data-field="support_pp"]`);
const blockPP   = fs.querySelector(`[data-cond="support_pp:${key}"]`);
if (blockPP && supportPP) blockPP.style.display = supportPP.checked ? '' : 'none';
clampRoomWallDerivedMax(key);

    // Init clamp selon valeurs initiales
    writeStateFromInput({dataset:{k:key,field:'count'}, type:'number', value:cnt});
    writeStateFromInput({dataset:{k:key,field:'m2'}, type:'number', value:m2});
    writeStateFromInput({dataset:{k:key,field:'hsp'}, value:hsp});
    clampRoomWallDerivedMax(key);
  });

  // Un seul listener sur le form Détails
  form.addEventListener('input', (e)=>{
    const t = e.target;
    if(!t.matches('[data-field]')) return;
    writeStateFromInput(t);

    // label m2 dynamique
    if (t.dataset.field === 'count') {
      const key = t.dataset.k;
      const lbl = qs(`[data-ref="m2label:${key}"]`);
      if (lbl) {
        const n = parseInt(t.value || '1', 10);
        lbl.textContent = (n > 1) ? 'Taille moyenne des pièces en m²' : 'Taille de la pièce en m²';
      }
    }

    // bloc PP visible seulement si support_pp coché + clamp immédiat
    if (t.dataset.field === 'support_pp') {
      const key = t.dataset.k;
      const block = qs(`[data-cond="support_pp:${key}"]`);
      if (block) block.style.display = t.checked ? '' : 'none';
      clampRoomWallDerivedMax(key);
      }


    // Détails – murs_pp_surface
if (t.dataset.field === 'murs_pp_surface') {
  const max = parseFloat(t.getAttribute('max') || 'Infinity');
  const val = Math.min(max, Math.max(0, parseFloat(t.value || '0')));
  if (String(val) !== t.value) t.value = String(val);
  writeStateFromInput(t);
}

    // Recalcule les max quand un paramètre impactant les murs change
    if (['count','m2','hsp','portes','support_pp'].includes(t.dataset.field)) {
      clampRoomWallDerivedMax(t.dataset.k);
    }
  });
  form.addEventListener('change', (e)=> {
  // délègue au même handler que 'input'
  const t = e.target;
  if(!t.matches('[data-field]')) return;
  // re-déclencher la logique d'input (copie les mêmes blocs que dans 'input')
});

}

// Étape 2 → Étape 3 (Travaux)
const toStep3WorksBtn = qs('#toStep3Works');
if (toStep3WorksBtn) toStep3WorksBtn.addEventListener('click', ()=>{
  buildWorksForm();
  qs('#step2').hidden = true;
  qs('#step3works').hidden = false;
  updateSteps(2);
  requestAnimationFrame(()=> scrollToSectionTop(qs('#step3works')));
});

// ====== Étape 3 : Travaux ======
function buildWorksForm(){
  const form = qs('#worksForm');
  if(!form) return;
  form.innerHTML = '';

  [...state.selected].forEach(key=>{
    const room = ROOMS.find(r=>r.key===key);
    const v = state.details[key] || {};

    // Si "réinstaller PP" à l’étape Détails avec surface > 0, on coche Mur + PP par défaut
    if (v.reinstall_pp === 'oui' && (v.murs_pp_surface || 0) > 0) {
      v.murs = true;
      v.murs_pp = true;
    }

    const fs = document.createElement('fieldset');
    fs.innerHTML = `
      <legend>${room.label}</legend>

      <!-- Choix gros : Mur / Plafond / Sol -->
      <div class="opt" style="margin-top:4px">
        <label><input type="checkbox" ${v.murs?'checked':''} data-k="${key}" data-field="murs"> Mur</label>
        <label><input type="checkbox" ${v.plafond?'checked':''} data-k="${key}" data-field="plafond"> Plafond</label>
        <label><input type="checkbox" ${v.sol?'checked':''} data-k="${key}" data-field="sol"> Sol</label>
      </div>

      <!-- MURS -->
      <div data-cond="murs:${key}" style="${v.murs?'':'display:none'}; margin-top:10px">
        <div class="small" style="margin-bottom:6px"><strong>Finitions murs souhaitées</strong> (vous pouvez cocher plusieurs cases)</div>
        <div class="opt">
          <label><input type="checkbox" ${v.murs_peinture?'checked':''} data-k="${key}" data-field="murs_peinture"> Peinture</label>
          <label><input type="checkbox" ${v.murs_pp?'checked':''} data-k="${key}" data-field="murs_pp"> Papier peint</label>
          <label><input type="checkbox" ${v.murs_autre?'checked':''} data-k="${key}" data-field="murs_autre"> Autre finition</label>
        </div>

        <div data-cond="murs_autre_txt:${key}" style="${v.murs_autre?'':'display:none'}; margin-top:6px">
          <label>Précisez “Autre finition”</label>
          <input type="text" placeholder="ex : Enduit décoratif" value="${v.murs_autre_txt||''}" data-k="${key}" data-field="murs_autre_txt">
        </div>

        <div style="margin-top:10px">
          <label>Souhaitez-vous refaire tous les murs de la pièce ?</label>
          <div class="opt">
            <label><input type="radio" name="murs_tout_${key}" value="oui" ${(v.murs_tout==='oui')?'checked':''} data-k="${key}" data-field="murs_tout"> Oui</label>
            <label><input type="radio" name="murs_tout_${key}" value="non" ${(v.murs_tout==='non')?'checked':''} data-k="${key}" data-field="murs_tout"> Non</label>
          </div>
        </div>

        <div data-cond="murs_surface_partielle:${key}" style="${v.murs_tout==='non'?'':'display:none'}; margin-top:6px">
          <label>Quelle surface murale (m²) souhaitez-vous refaire dans cette pièce ?</label>
          <input type="number" min="0" value="${v.murs_surface_partielle ?? 0}" data-k="${key}" data-field="murs_surface_partielle">
          <div class="help-italic" style="margin-top:4px">
            Pour calculer cette surface, multipliez la hauteur par la somme des longueurs totales des murs.
            Si vous ne pouvez pas la mesurer, donnez une approximation.
          </div>
        </div>

        <div data-cond="murs_pp_surface:${key}" style="${v.murs_pp?'':'display:none'}; margin-top:6px">
          <label>Surface murale (m²) où l’on souhaite du papier peint</label>
          <input type="number" min="0" value="${v.murs_pp_surface ?? 0}" data-k="${key}" data-field="murs_pp_surface">
        </div>
      </div>

      <!-- SOL -->
      <div data-cond="sol:${key}" style="${v.sol?'':'display:none'}; margin-top:10px">
        <div class="row">
          <div class="col">
            <label>Type d'intervention</label>
            <select data-k="${key}" data-field="solMode">
              <option value="renovation" ${v.solMode==='renovation'?'selected':''}>Rénovation parquet</option>
              <option value="neuf" ${v.solMode==='neuf'?'selected':''}>Nouveau sol</option>
            </select>
          </div>
          <div class="col" data-extra="solType:${key}" style="${(v.solMode==='neuf')?'':'display:none'}">
            <label>Choix du nouveau sol</label>
            <select data-k="${key}" data-field="solType">
              <option value="massif" ${v.solType==='massif'?'selected':''}>Parquet massif</option>
              <option value="contrecollé" ${v.solType==='contrecollé'?'selected':''}>Parquet contrecollé</option>
              <option value="stratifié" ${v.solType==='stratifié'?'selected':''}>Parquet stratifié</option>
              <option value="souple" ${v.solType==='souple'?'selected':''}>Autre revêtement souple</option>
              <option value="carrelage" ${v.solType==='carrelage'?'selected':''}>Carrelage</option>
              <option value="unsure" ${v.solType==='unsure'?'selected':''}>Je ne suis pas sûr(e)</option>
            </select>
          </div>
          <div class="col" data-extra="ancienSol:${key}" style="${(v.solMode==='neuf')?'':'display:none'}">
            <label>Sol actuel</label>
            <select data-k="${key}" data-field="ancienSol">
              <option value="parquet" ${v.ancienSol==='parquet'?'selected':''}>Parquet</option>
              <option value="carrelage" ${v.ancienSol==='carrelage'?'selected':''}>Carrelage</option>
              <option value="souple" ${v.ancienSol==='souple'?'selected':''}>Sol souple</option>
              <option value="moquette" ${v.ancienSol==='moquette'?'selected':''}>Moquette</option>
              <option value="autre" ${v.ancienSol==='autre'?'selected':''}>Autre</option>
            </select>
          </div>
        </div>

        <!-- Options carrelage -->
        <div data-extra="carrelageOptions:${key}" style="${(v.solMode==='neuf' && v.ancienSol==='carrelage')?'':'display:none'}; margin-top:6px">
          <label>Concernant l’ancien sol :</label>
          <div class="opt">
            <label><input type="radio" name="carrelageAction_${key}" value="depose"  ${(v.carrelageAction==='depose')?'checked':''} data-k="${key}" data-field="carrelageAction"> Carrelage à déposer</label>
            <label><input type="radio" name="carrelageAction_${key}" value="garder"  ${(v.carrelageAction==='garder')?'checked':''} data-k="${key}" data-field="carrelageAction"> On laisse le carrelage</label>
            <label><input type="radio" name="carrelageAction_${key}" value="unsure"  ${(v.carrelageAction==='unsure')?'checked':''} data-k="${key}" data-field="carrelageAction"> Je ne suis pas sûr</label>
          </div>
          <div class="help-italic" style="margin-top:4px" data-note="carrelage">
            On suppose un carrelage sain dans l'estimation de votre devis. Cependant un rendez-vous est nécessaire
            afin d'étudier le support et d'adapter le projet au mieux.
          </div>
        </div>
      </div>

      <!-- PLAFOND -->
      <div data-cond="plafond:${key}" style="${v.plafond?'':'display:none'}; margin-top:10px"></div>
    `;
    form.appendChild(fs);

// valeur par défaut du select si l'utilisateur ne le touche pas
const selMode = fs.querySelector(`[data-k="${key}"][data-field="solMode"]`);
if (selMode && !v.solMode) {
  v.solMode = selMode.value;   // "renovation" par défaut
}

    // Clamp initial (au cas où)
    clampRoomWallDerivedMax(key);
  });

  const paintBanner = qs('#paintInfoBanner');
  const updatePaintBanner = ()=>{
    const anyWalls = Object.values(state.details).some(v=>v && v.murs);
    const anyCeil  = Object.values(state.details).some(v=>v && v.plafond);
    if (paintBanner) paintBanner.style.display = (anyWalls || anyCeil) ? '' : 'none';
  };
  updatePaintBanner();

  // Handlers Étape 3
  form.addEventListener('input', (e)=>{
    const t = e.target;
    if(!t.matches('[data-field]')) return;
    writeStateFromInput(t);
    const key = t.dataset.k;
    
    // Travaux – murs_surface_partielle / murs_pp_surface
    if (['murs_surface_partielle','murs_pp_surface'].includes(t.dataset.field)) {
     const max = parseFloat(t.getAttribute('max') || 'Infinity');
      const val = Math.min(max, Math.max(0, parseFloat(t.value || '0')));
      if (String(val) !== t.value) t.value = String(val);
      writeStateFromInput(t);
    }

    if(t.dataset.field === 'murs' || t.dataset.field === 'sol' || t.dataset.field === 'plafond'){
      const block = qs(`[data-cond="${t.dataset.field}:${key}"]`);
      if(block) block.style.display = t.checked ? '' : 'none';
    }

    if(t.dataset.field === 'murs_autre'){
      const block = qs(`[data-cond="murs_autre_txt:${key}"]`);
      if(block) block.style.display = t.checked ? '' : 'none';
    }

    if(t.dataset.field === 'murs_tout'){
      const block = qs(`[data-cond="murs_surface_partielle:${key}"]`);
      if(block) block.style.display = (t.value==='non') ? '' : 'none';
    }

    if(t.dataset.field === 'murs_pp'){
      const block = qs(`[data-cond="murs_pp_surface:${key}"]`);
      if(block) block.style.display = t.checked ? '' : 'none';
    }

    // SOL logique
    if(t.dataset.field === 'solMode' || t.dataset.field === 'ancienSol'){
      const isNew = (qs(`[data-k="${key}"][data-field="solMode"]`)?.value === 'neuf');
      const anc   = qs(`[data-k="${key}"][data-field="ancienSol"]`)?.value;
      const showNew = isNew ? '' : 'none';
      const elType    = qs(`[data-extra="solType:${key}"]`);
      const elAnc     = qs(`[data-extra="ancienSol:${key}"]`);
      const elCarropt = qs(`[data-extra="carrelageOptions:${key}"]`);
      if(elType)    elType.style.display = showNew;
      if(elAnc)     elAnc.style.display  = showNew;
      if(elCarropt) elCarropt.style.display = (isNew && anc==='carrelage') ? '' : 'none';
    }
    if(t.dataset.field === 'solMode'){
      const isRenov = t.value === 'renovation';
      const elType    = qs(`[data-extra="solType:${key}"]`);
      const elAnc     = qs(`[data-extra="ancienSol:${key}"]`);
      const elCarropt = qs(`[data-extra="carrelageOptions:${key}"]`);
      if(elType)    elType.style.display = isRenov ? 'none' : '';
      if(elAnc)     elAnc.style.display  = isRenov ? 'none' : '';
      if(elCarropt) elCarropt.style.display = 'none';
    }

    // Clamp quand valeurs qui impactent les murs changent
    if (['count','m2','hsp','portes','support_pp','murs_pp','murs_tout'].includes(t.dataset.field)) {
      clampRoomWallDerivedMax(key);
    }

    updatePaintBanner();
  });

  form.addEventListener('change', (e)=> {
  // délègue au même handler que 'input'
  const t = e.target;
  if(!t.matches('[data-field]')) return;
  t.dispatchEvent(new Event('input', { bubbles:true }));
  // re-déclencher la logique d'input (copie les mêmes blocs que dans 'input')
});
}

// Étape 3 → Étape 2 (retour) — tolère deux IDs possibles
const backTo2FromWorks = qs('#backTo2FromWorks') || qs('#step3works #backTo2');
if (backTo2FromWorks) backTo2FromWorks.addEventListener('click', ()=>{
  qs('#step3works').hidden = true;
  qs('#step2').hidden = false;
  updateSteps(1);
  requestAnimationFrame(()=> scrollToSectionTop(qs('#step2')));
});

// Étape 3 → Étape 4 (Récap) avec confirmation si un seul poste
const toRecapBtn = qs('#toRecap');
if (toRecapBtn) toRecapBtn.addEventListener('click', ()=>{
  const any = Object.values(state.details).some(v => v && (v.sol || v.murs || v.plafond));
  if(!any){ alert('Sélectionnez au moins un poste (Mur / Plafond / Sol) dans une pièce.'); return; }

  const hasWalls = Object.values(state.details).some(v=>v && v.murs);
  const hasCeil  = Object.values(state.details).some(v=>v && v.plafond);
  if ((hasWalls && !hasCeil) || (!hasWalls && hasCeil)) {
    const manque = hasWalls ? 'plafonds' : 'murs';
    const seul   = hasWalls ? 'les murs' : 'les plafonds';
    const ok = confirm(`Seuls ${seul} ont été sélectionnés. Confirmez-vous que vous ne souhaitez pas refaire les ${manque} ?`);
    if (!ok) return;
  }

  renderSummary();
  populateContactFormHiddenFields();

  qs('#step3works').hidden = true;
  qs('#step3').hidden = false;
  updateSteps(3);
  requestAnimationFrame(()=> scrollToSectionTop(qs('#step3')));
});

// ====== Étape 4 : Récap ======
function renderSummary(){
  const COLGROUP = `
    <colgroup>
      <col class="poste"><col class="qt"><col class="mo"><col class="fourn"><col class="total">
    </colgroup>
  `;

  const etage = parseInt(qs('#etage')?.value || '0',10);
  const asc   = qs('#ascenseur')?.value === 'oui';

  // Helpers pour pousser des lignes *unitaires*
  // qty: nombre (ex: m² ou "1 forfait")
  // qtyLabel: texte affiché (ex: "12 m²", "1 forfait", "—")
  const addRow = (arr, {label, qty=0, qtyLabel='—', unitMo=0, unitF=0})=>{
    arr.push({ label, qty: Number(qty)||0, qtyLabel, unitMo: Number(unitMo)||0, unitF: Number(unitF)||0 });
  };

  let grandMO = 0, grandF = 0;
  let piecesHTML = '';

  // Mise en chantier (forfait)
  let setupMO = PRICES.setup_forfait + (!asc && etage>0 ? PRICES.setup_no_elevator_per_floor*etage : 0);
  let setupF  = 0;

  Object.entries(state.details).forEach(([k, v])=>{
    const room = ROOMS.find(r=>r.key===k);
    const count   = Number(v.count||0);
    const m2      = Number(v.m2||0);
    const floorM2 = ceil(count * m2);
    const hsp     = parseFloat(v.hsp || '2.5');

    // Fallbacks murs si cochés
    if (v.murs && !v.murs_peinture && !v.murs_pp && !v.murs_autre) v.murs_peinture = true;
    if (v.murs && !v.support_peinture && !v.support_pp) v.support_peinture = true;

    const rowsPrepMurs = [], rowsFinition = [], rowsSolPrep = [], rowsSolPose = [];
    let moPiece = 0, fPiece = 0;

    // ===== SURFACES MURS =====
    let wallM2_estime = estimatedWallM2(k, floorM2, hsp);
    const nbPortes = (v.portes||0) * (v.count||0);
    wallM2_estime = ceil(Math.max(0, wallM2_estime - (nbPortes * 2)));

    if (v.murs && v.murs_tout === 'non' && Number(v.murs_surface_partielle) > 0){
      wallM2_estime = ceil(Number(v.murs_surface_partielle));
    }

    let ppToInstall = 0;
    const ppSurfaceInput = parseFloat(v.murs_pp_surface || '0');
    if ((v.reinstall_pp === 'oui') && ppSurfaceInput > 0) {
      ppToInstall = Math.min(ppSurfaceInput, wallM2_estime);
    }
    if (v.murs && v.murs_pp) {
      const desirePP = ceil(Number(v.murs_pp_surface || ppToInstall || 0));
      ppToInstall = Math.min(desirePP, wallM2_estime);
    }
    let paintSurface = Math.max(0, wallM2_estime - ppToInstall);

    // ===== MURS — PREPA détaillée par origine (unitaires) =====
    if (v.murs){
      const totalWalls = wallM2_estime;
      const histPP     = v.support_pp ? Math.min(ceil(Number(v.murs_pp_surface||0)), totalWalls) : 0;
      const desiredPP  = ppToInstall;

      const ppFromHistoric = Math.min(desiredPP, histPP);              // ancien PP -> nouveau PP
      const ppFromPaint    = Math.max(0, desiredPP - ppFromHistoric);  // ancien peint -> PP

      const paintAll       = Math.max(0, totalWalls - desiredPP);
      const paintFromHist  = Math.max(0, histPP - ppFromHistoric);     // ancien PP -> peinture
      const paintFromPaint = Math.max(0, paintAll - paintFromHist);    // ancien peint -> peinture

      // Prépa -> Peinture (ex-PP)
      if (paintFromHist > 0){
        addRow(rowsPrepMurs, {
          label:`Dépose PP + ratissage (2 passes), impression, préparation pour peinture`,
          qty: paintFromHist,
          qtyLabel: `${paintFromHist} m²`,
          unitMo: PRICES.prep_pp_to_peinture.mo,
          unitF:  PRICES.prep_pp_to_peinture.fourn
        });
        moPiece += PRICES.prep_pp_to_peinture.mo*paintFromHist;
        fPiece  += PRICES.prep_pp_to_peinture.fourn*paintFromHist;
      }
      // Prépa -> Peinture (ex-peint)
      if (paintFromPaint > 0){
        addRow(rowsPrepMurs, {
          label:`Ponçage, rebouchage et préparation des murs peints (avec impression)`,
          qty: paintFromPaint,
          qtyLabel:`${paintFromPaint} m²`,
          unitMo: PRICES.prep_peinture_to_peinture.mo,
          unitF:  PRICES.prep_peinture_to_peinture.fourn
        });
        moPiece += PRICES.prep_peinture_to_peinture.mo*paintFromPaint;
        fPiece  += PRICES.prep_peinture_to_peinture.fourn*paintFromPaint;
      }
      // Prépa -> PP (ex-PP)
      if (ppFromHistoric > 0){
        addRow(rowsPrepMurs, {
          label:`Dépose ancien PP et remise en état du support (pose d’un nouveau PP)`,
          qty: ppFromHistoric,
          qtyLabel:`${ppFromHistoric} m²`,
          unitMo: PRICES.prep_pp_to_pp.mo,
          unitF:  PRICES.prep_pp_to_pp.fourn
        });
        moPiece += PRICES.prep_pp_to_pp.mo*ppFromHistoric;
        fPiece  += PRICES.prep_pp_to_pp.fourn*ppFromHistoric;
      }
      // Prépa -> PP (ex-peint)
      if (ppFromPaint > 0){
        addRow(rowsPrepMurs, {
          label:`Égrenage et préparation des murs peints pour pose de PP`,
          qty: ppFromPaint,
          qtyLabel:`${ppFromPaint} m²`,
          unitMo: PRICES.prep_peinture_to_pp.mo,
          unitF:  PRICES.prep_peinture_to_pp.fourn
        });
        moPiece += PRICES.prep_peinture_to_pp.mo*ppFromPaint;
        fPiece  += PRICES.prep_peinture_to_pp.fourn*ppFromPaint;
      }
    }

    // ===== MURS/PLAFOND — FINITIONS (unitaires) =====
    if(v.murs){
      if(paintSurface>0 && v.murs_peinture){
        addRow(rowsFinition, {
          label:`Peinture acrylique pro en deux couches sur murs`,
          qty: paintSurface, qtyLabel:`${paintSurface} m²`,
          unitMo: PRICES.fin_murs_peinture.mo,
          unitF:  PRICES.fin_murs_peinture.fourn
        });
        moPiece += PRICES.fin_murs_peinture.mo*paintSurface;
        fPiece  += PRICES.fin_murs_peinture.fourn*paintSurface;
      }
      if(ppToInstall>0 && v.murs_pp){
        addRow(rowsFinition, {
          label:`Fourniture et pose de papier peint (marouflage, raccords)`,
          qty: ppToInstall, qtyLabel:`${ppToInstall} m²`,
          unitMo: PRICES.fin_papiers.mo,
          unitF:  PRICES.fin_papiers.fourn
        });
        moPiece += PRICES.fin_papiers.mo*ppToInstall;
        fPiece  += PRICES.fin_papiers.fourn*ppToInstall;
      }
      if(v.murs_autre){
        const autreSurface = Math.max(0, wallM2_estime - (ppToInstall + paintSurface));
        if(autreSurface>0){
          // on chiffre comme PP mais “à préciser” au libellé
          addRow(rowsFinition, {
            label:`Finition murale spécifique (à préciser)`,
            qty: autreSurface, qtyLabel:`${autreSurface} m²`,
            unitMo: PRICES.fin_papiers.mo,
            unitF:  PRICES.fin_papiers.fourn
          });
          moPiece += PRICES.fin_papiers.mo*autreSurface;
          fPiece  += PRICES.fin_papiers.fourn*autreSurface;
        } else {
          addRow(rowsFinition, { label:`Finition murale spécifique : ${v.murs_autre_txt||'à préciser'} (quantification lors de la visite)`, qty:0, qtyLabel:'—', unitMo:0, unitF:0 });
        }
      }
      if (v.murs_peinture && nbPortes>0){
        addRow(rowsFinition, {
          label:`Peinture des portes et bâtis`,
          qty: nbPortes, qtyLabel:`${nbPortes} u`,
          unitMo: PRICES.portes_unit.mo,
          unitF:  PRICES.portes_unit.fourn
        });
        moPiece += PRICES.portes_unit.mo*nbPortes;
        fPiece  += PRICES.portes_unit.fourn*nbPortes;
      }
    }

    if(v.plafond){
      addRow(rowsPrepMurs, {
        label:`Préparation plafond (ponçage léger, rebouchages, reprises) + impression`,
        qty: floorM2, qtyLabel:`${floorM2} m²`,
        unitMo: PRICES.prep_plafond_peinture.mo,
        unitF:  PRICES.prep_plafond_peinture.fourn
      });
      moPiece += PRICES.prep_plafond_peinture.mo*floorM2;
      fPiece  += PRICES.prep_plafond_peinture.fourn*floorM2;

      addRow(rowsFinition, {
        label:`Peinture plafond blanc mat (2 couches)`,
        qty: floorM2, qtyLabel:`${floorM2} m²`,
        unitMo: PRICES.fin_plafond_peinture.mo,
        unitF:  PRICES.fin_plafond_peinture.fourn
      });
      moPiece += PRICES.fin_plafond_peinture.mo*floorM2;
      fPiece  += PRICES.fin_plafond_peinture.fourn*floorM2;
    }

    // ===== SOL =====
    if(v.sol){
      if(v.solMode==='renovation'){
        addRow(rowsSolPrep, {
          label:`Rénovation parquet – mise en place et protections (forfait chantier)`,
          qty:1, qtyLabel:`1 forfait`,
          unitMo: PRICES.sol_reno_forfait, unitF: 0
        });
        moPiece += PRICES.sol_reno_forfait;

        addRow(rowsSolPose, {
          label:`Rénovation parquet – ponçage et reprises`,
          qty: floorM2, qtyLabel:`${floorM2} m²`,
          unitMo: PRICES.sol_reno_m2.mo,
          unitF:  PRICES.sol_reno_m2.fourn
        });
        moPiece += PRICES.sol_reno_m2.mo*floorM2;
        fPiece  += PRICES.sol_reno_m2.fourn*floorM2;

      } else if(v.solMode==='neuf'){

        // Prépa selon ancien sol (+ cas "on garde/ne sait pas" sur carrelage)
        if (v.ancienSol==='carrelage'){
          if (v.carrelageAction==='depose'){
            // dépose + déchets + ragréage
            addRow(rowsSolPrep, {
              label:`Dépose ancien carrelage + évacuation + ragréage`,
              qty: floorM2, qtyLabel:`${floorM2} m²`,
              unitMo: PRICES.depose_m2.mo + PRICES.dechet_m2.mo + PRICES.ragreage_m2.mo,
              unitF:  PRICES.ragreage_m2.fourn
            });
            moPiece += (PRICES.depose_m2.mo + PRICES.dechet_m2.mo + PRICES.ragreage_m2.mo)*floorM2;
            fPiece  += PRICES.ragreage_m2.fourn*floorM2;
          } else {
            // garder / ne sais pas -> prépa à définir
            addRow(rowsSolPrep, {
              label:`Préparation du sol à définir : dépose de l'ancien sol, ou ragréage, ou ponçage du sol, application d'un primaire`,
              qty: floorM2, qtyLabel:`${floorM2} m²`,
              unitMo: 0, unitF: 0
            });
          }
        } else if (v.ancienSol){
          // autre ancien sol -> dépose + évacuation
          addRow(rowsSolPrep, {
            label:`Dépose de l’ancien revêtement de sol et évacuation en déchetterie`,
            qty: floorM2, qtyLabel:`${floorM2} m²`,
            unitMo: PRICES.depose_m2.mo + PRICES.dechet_m2.mo,
            unitF:  0
          });
          moPiece += (PRICES.depose_m2.mo + PRICES.dechet_m2.mo)*floorM2;
        }

        // Pose selon type
        if (v.solType==='carrelage'){
          // 30 €/m² pose
          addRow(rowsSolPose, {
            label:`Pose carrelage au sol (double encollage + croisillons autonivelants) — carrelage à définir`,
            qty: floorM2, qtyLabel:`${floorM2} m²`,
            unitMo: PRICES_EXTRA.carrelage_pose_m2.mo,
            unitF:  PRICES_EXTRA.carrelage_pose_m2.fourn
          });
          moPiece += PRICES_EXTRA.carrelage_pose_m2.mo*floorM2;
          fPiece  += PRICES_EXTRA.carrelage_pose_m2.fourn*floorM2;

          // Joints 8 €/m² (4+4)
          addRow(rowsSolPose, {
            label:`Joints de carrelage`,
            qty: floorM2, qtyLabel:`${floorM2} m²`,
            unitMo: PRICES_EXTRA.joints_carrelage_m2.mo,
            unitF:  PRICES_EXTRA.joints_carrelage_m2.fourn
          });
          moPiece += PRICES_EXTRA.joints_carrelage_m2.mo*floorM2;
          fPiece  += PRICES_EXTRA.joints_carrelage_m2.fourn*floorM2;

          // Finitions spécifiques carrelage (0, à définir)
          addRow(rowsSolPose, {
            label:`À définir : plinthes, barres de seuil`,
            qty: 0, qtyLabel:'—', unitMo:0, unitF:0
          });

        } else {
          let pose=null,label='Nouveau sol (à préciser)';
          switch(v.solType){
            case 'massif':      pose=PRICES.pose_massif_m2;  label='Pose parquet massif (collé/flottant selon support)'; break;
            case 'contrecollé': pose=PRICES.pose_contrec_m2; label='Pose parquet contrecollé'; break;
            case 'stratifié':   pose=PRICES.pose_stratif_m2; label='Pose parquet stratifié'; break;
            case 'souple':      pose=PRICES.pose_souple_m2;  label='Pose revêtement souple'; break;
            case 'unsure':      pose=null;                   label='Nouveau sol à définir'; break;
          }
          if(pose){
            addRow(rowsSolPose, {
              label, qty: floorM2, qtyLabel:`${floorM2} m²`,
              unitMo: pose.mo, unitF: pose.fourn
            });
            moPiece += pose.mo*floorM2; fPiece += pose.fourn*floorM2;
          } else {
            addRow(rowsSolPose, { label, qty:0, qtyLabel:'—', unitMo:0, unitF:0 });
          }

          addRow(rowsSolPose, {
            label:`Finitions de sol : plinthes, seuils, habillages, acrylique autour des bâtis`,
            qty: floorM2, qtyLabel:`${floorM2} m²`,
            unitMo: PRICES.finition_sol_m2.mo,
            unitF:  PRICES.finition_sol_m2.fourn
          });
          moPiece += PRICES.finition_sol_m2.mo*floorM2;
          fPiece  += PRICES.finition_sol_m2.fourn*floorM2;
        }
      }
    }

    // ===== rendu des sections (en utilisant les *unitaires*) =====
    const renderSection = (title, rows)=> rows.length ? `
      <div class="recap-sub">
        <h4 class="recap-subtitle" style="margin:6px 0">${title}</h4>
        <table class="recap-table">
          ${COLGROUP}
          <thead><tr>
            <th>Poste</th>
            <th style="width:86px">Qté</th>
            <th class="right" style="width:90px">MO (€)</th>
            <th class="right" style="width:100px">Fourn (€)</th>
            <th class="right" style="width:105px">Total (€)</th>
          </tr></thead>
          <tbody>
            ${rows.map(r=>{
              const mo    = money(r.unitMo * r.qty);
              const fourn = money(r.unitF * r.qty);
              const tot   = money(mo + fourn);
              return `
                <tr data-unit-mo="${r.unitMo}" data-unit-f="${r.unitF}">
                  <td>${r.label}</td>
                  <td class="right">${r.qtyLabel}</td>
                  <td class="right">${mo}</td>
                  <td class="right">${fourn}</td>
                  <td class="right">${tot}</td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    ` : '';

    piecesHTML += `
      <div class="recap-card">
        <h3 class="recap-room-title">
          Pièce : ${room.label}
          <span class="small" style="font-size:12px;color:#666;font-style:italic">
            — HSP ${hsp} m — Surface ${floorM2} m²
          </span>
        </h3>
        ${renderSection('Préparation des supports (murs / plafond)', rowsPrepMurs)}
        ${renderSection('Finitions', rowsFinition)}
        ${ (rowsSolPrep.length || rowsSolPose.length) ? `
          <div class="recap-sub">
            <h4 class="recap-subtitle" style="margin:6px 0">Sol</h4>
            ${renderSection('Préparation', rowsSolPrep)}
            ${renderSection('Pose & finitions', rowsSolPose)}
          </div>
        ` : ''}

        <div class="piece-subtotal" style="text-align:right;margin:8px 0 4px;color:#333">
          <strong>Sous-total pièce :</strong>
          Main d'œuvre : ${money(moPiece)} € / Fournitures : ${money(fPiece)} € — Total ${money(moPiece+fPiece)} €
        </div>
      </div>
    `;

    grandMO += moPiece; grandF += fPiece;
  });

  grandMO += setupMO; grandF += setupF;
  const grandTotal = money(grandMO + grandF);

  const box = qs('#summary');
  if(!box) return;

  box.innerHTML = `
    <h2 class="recap-room-title" style="margin:16px 0 6px">Mise en chantier</h2>
    <div class="recap-card">
      <table class="recap-table" style="width:100%;border-collapse:collapse;margin-bottom:8px">
        ${COLGROUP}
        <thead><tr>
          <th>Poste</th><th style="width:86px">Qté</th>
          <th class="right" style="width:90px">MO (€)</th>
          <th class="right" style="width:100px">Fourn (€)</th>
          <th class="right" style="width:105px">Total (€)</th>
        </tr></thead>
        <tbody>
          <tr data-unit-mo="${setupMO}" data-unit-f="${setupF}">
            <td>Protection des surfaces (sols, meubles), calfeutrements, petites fournitures</td>
            <td class="right">1 forfait</td>
            <td class="right">${money(setupMO)}</td>
            <td class="right">${money(setupF)}</td>
            <td class="right">${money(setupMO+setupF)}</td>
          </tr>
        </tbody>
      </table>
    </div>

    ${piecesHTML}

<div style="display:flex;justify-content:flex-end;margin-top:10px" id="grandTotalsWrap">
  <div style="border:1px solid #e6e6e6;border-radius:10px;background:#fff;width:360px">
    <table id="grandTotals" style="width:100%;border-collapse:collapse">
      <tr>
        <td style="padding:8px;text-align:right;width:65%">Total main d’œuvre (MO)</td>
        <td id="grandMO" style="padding:8px;text-align:right;font-weight:700">${money(grandMO)} €</td>
      </tr>
      <tr>
        <td style="padding:8px;text-align:right;">Total fournitures</td>
        <td id="grandF" style="padding:8px;text-align:right;font-weight:700">${money(grandF)} €</td>
      </tr>
      <tr>
        <td style="padding:8px;text-align:right;"><strong>Total TTC</strong></td>
        <td style="padding:8px;text-align:right;"><strong id="grandT">${grandTotal} €</strong></td>
      </tr>
    </table>
  </div>
</div>
<p id="tva-note" class="note tva-note">TVA non applicable, art. 293 B du CGI.</p>
`;

  // Mode admin : barre et édition
  if (isAdmin) mountAdminToolbar();
  if (ADMIN_MODE) { makeRecapEditable(); addAdminToolbar(); }
}


// Retour Étape 4 → Étape 3 (bouton “Modifier les détails”)
// (tolère id #backToWorks OU #backTo2 dans la section #step3)
const backToWorksBtn = qs('#step3 #backToWorks') || qs('#step3 #backTo2');
if (backToWorksBtn) backToWorksBtn.addEventListener('click', ()=>{
  qs('#step3').hidden = true;
  qs('#step3works').hidden = false;
  updateSteps(2);
  requestAnimationFrame(()=> scrollToSectionTop(qs('#step3works')));
});

(function addSimulatorNotice(){
  const step1 = qs('#step1');
  if(!step1) return;
  if (step1.querySelector('.simu-warning')) return; // ⬅️ anti-doublon
  const div = document.createElement('div');
  div.className = 'simu-warning';
  div.innerHTML = `
    <strong> Simulateur d’estimation :</strong>
    <tr>Cet outil donne une estimation du coût de votre projet sur les revêtements murs et/ou sols.</tr>
    <tr>Le devis final sera établi après rendez-vous et peut varier selon vos choix de finitions et spécificités.</tr>
    <tr>Pour les projets de salle de bain, de carrelage ou de petit bricolage, merci d’utiliser directement l’onglet « Contact ».</tr>
  `;
  step1.insertBefore(div, step1.firstElementChild);
})();

// Génération Devis Pro (ouvre une fenêtre avec le contenu du récap)
/*
const genBtn = qs('#genDevisBtn');
if (genBtn) genBtn.addEventListener('click', openDevisPro);
*/

function openDevisPro(){
  const sum = document.getElementById('summary');
  if (!sum){ alert('Récap indisponible'); return; }

  // Champs saisis sur la page récap
  const nom     = (document.querySelector('#contactForm [name="client_nom"]')?.value||'').trim();
  const email   = (document.querySelector('#contactForm [name="email"]')?.value||'').trim();
  const tel     = (document.querySelector('#contactForm [name="telephone"]')?.value||'').trim();
  const adr     = (document.querySelector('#contactForm [name="adresse"]')?.value||'').trim();
  const devisNo = (document.querySelector('#contactForm [name="devis_no"]')?.value||'').trim();
  const validJ  = (document.querySelector('#contactForm [name="validite_jours"]')?.value||'60').trim();
  const today   = new Date().toLocaleDateString('fr-FR');

  // Clone du récap, puis purge des éléments non souhaités (dont la note TVA pour éviter le doublon)
  const clean = sum.cloneNode(true);
  clean.querySelectorAll(
    '.estimate-banner, .context-add-btn-wrapper, .context-add-btn, .row-del, #tva-note-summary'
  ).forEach(n=>n.remove());

  // Normalisation des lignes : fige les inputs/ selects et ajoute les "€"
  clean.querySelectorAll('table.recap-table tbody tr').forEach(tr=>{
    const tds = tr.querySelectorAll('td');
    if (tds.length < 5) return;

    // Quantité (col 2) : valeur + unité si présente (select, data-unit ou pill)
    {
      const td = tds[1];
      const qtyInp  = td.querySelector('input');
      const unitSel = td.querySelector('select');
      const unitPill= td.querySelector('[data-unit]');
      const qty  = (qtyInp ? qtyInp.value : td.textContent).toString().trim();
      const unit = (unitSel?.value || unitPill?.dataset.unit || '').trim();
      td.textContent = qty ? (unit ? `${qty} ${unit}` : qty) : '—';
    }

    // MO (col 3) et Fourn (col 4) : lecture input -> texte + €
    [2,3].forEach(i=>{
      const td = tds[i];
      const inp = td.querySelector('input');
      const val = (inp ? inp.value : td.textContent).toString().replace(/[^\d.-]/g,'').trim();
      td.textContent = val ? `${Number(val)} €` : '0 €';
    });

    // Total (col 5) : s’assurer d’avoir "€"
    {
      const td = tds[4];
      const raw = td.textContent.replace(/[^\d.-]/g,'').trim();
      td.textContent = raw ? `${Number(raw)} €` : '0 €';
    }
  });

  // Harmoniser le libellé "Total TTC"
  const totalLbl = clean.querySelector('table:last-of-type tr:nth-child(3) td:first-child strong');
  if (totalLbl) totalLbl.textContent = 'Total TTC';

  // --- Styles PDF (proches de l’aperçu) ---
  const css = `
    :root{--terracotta:#E07B5F;--bg:#F5EDE0;--ink:#333;--line:#e6e6e6}
    *{box-sizing:border-box}
    html,body{margin:0;background:#fff;color:var(--ink);font:14px/1.45 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif}
    .wrap{max-width:960px;margin:18px auto 28px;padding:0 18px}
    .card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:18px}
    .flex{display:flex;gap:18px;justify-content:space-between;flex-wrap:wrap;margin-bottom:10px}
    .col{flex:1 1 260px}
    .meta-box{border:1px solid var(--line);border-radius:10px;padding:10px;background:#fafafa}
    .meta-box .row{display:flex;gap:14px;flex-wrap:wrap}
    .meta-box .item{flex:1 1 140px}
    h1{font:800 26px/1.2 system-ui;margin:0 0 2px}
    h2.sub{font:700 16px/1.2 "Kalam", cursive; color:var(--terracotta); margin:0 0 8px}
    #importedSummary h2{margin:16px 0 8px;padding-bottom:6px;border-bottom:2px solid var(--terracotta);font:700 16px/1.2 system-ui}
    #importedSummary h3.recap-room-title{margin:12px 0 6px;padding-bottom:4px;border-bottom:2px solid var(--terracotta);}
    #importedSummary .recap-card{border:1px solid var(--line);border-radius:12px;background:#fff;padding:12px;margin:12px 0}
    #importedSummary .recap-sub{border:1px dashed var(--line);border-radius:10px;padding:8px;margin:8px 0;background:#fafafa}
    #importedSummary table{width:100%;border-collapse:collapse;margin-top:6px}
    #importedSummary th,#importedSummary td{border-bottom:1px solid #eee;padding:8px;vertical-align:top}
    #importedSummary th{background:#f3f4f6;text-align:left}
    /* — TVA : mêmes styles que le récap — */
#importedSummary .note{font-size:13px;color:#666}
#importedSummary .tva-note{margin:6px 8px 10px;font-style:italic;text-align:right}
    /* Largeurs colonnes (poste plus large, qt et total plus étroits) */
    #importedSummary col.poste{width:auto}
    #importedSummary col.qt{width:88px}
    #importedSummary col.mo{width:92px}
    #importedSummary col.fourn{width:102px}
    #importedSummary col.total{width:110px}
    .divider{height:1px;background:#eee;margin:10px 0}
    .merci{margin-top:14px;text-align:center;color:var(--terracotta);font-weight:700}
    @media print{.card{box-shadow:none;border:1px solid #ddd}}
  `;

  const clientBloc = `
    <strong>Client</strong><br>
    ${nom || '—'}${adr?('<br>'+adr.replace(/\n/g,'<br>')):''}
  `;

  // Place la note TVA AU BON ENDROIT dans le clone "clean" (après les totaux)
(function placeTvaNoteWithinClean(){
  // on supprime toute note TVA existante dans le clone (anti-doublon)
  clean.querySelectorAll('#tva-note-summary, .tva-note, #tva-note').forEach(n=>n.remove());

  const p = clean.ownerDocument.createElement('p');
  p.id = 'tva-note-summary';
  p.className = 'note tva-note';
  p.textContent = 'TVA non applicable, art. 293 B du CGI.';

  // le wrapper des totaux (ta "boîte" à droite)
  const totalsWrap = clean.querySelector('div[style*="justify-content:flex-end"]');
  if (totalsWrap) {
    // on insère la note juste APRÈS le bloc des totaux
    totalsWrap.insertAdjacentElement('afterend', p);
  } else {
    // fallback si la structure change
    clean.appendChild(p);
  }
})();

  const html = `
    <!DOCTYPE html><html lang="fr"><head>
      <meta charset="UTF-8"><title>Devis</title>
      <style>${css}</style>
    </head><body>

      <div class="wrap">
        <div class="card">
          <!-- Titre -->
          <h1>Devis</h1>
          <h2 class="sub">Lucas Develter — RénovationLD75</h2>
          <div class="divider"></div>

          <!-- En-tête infos -->
          <div class="flex">
            <div class="col">
              <strong>Émetteur</strong><br>
              Lucas DEVELTER<br>
              73 rue Broca<br>
              75 013, PARIS<br>
              SIRET&nbsp;: 899&nbsp;053&nbsp;821&nbsp;00018<br>
            </div>
            <div class="col">${clientBloc}</div>
            <div class="col meta-box">
              <div class="row">
                <div class="item"><strong>Date</strong><br>${today}</div>
                <div class="item"><strong>Validité</strong><br>${validJ||'60'} jours</div>
                <div class="item"><strong>Devis n°</strong><br>${devisNo || 'à définir'}</div>
              </div>
            </div>
          </div>
          <div id="importedSummary">${clean.innerHTML}</div>          

          <p class="merci">Merci pour votre confiance !</p>
        </div>
      </div>

      <div class="signature"
           style="margin-top:14px; text-align:center; font-size:14px; color:#444; padding:10px 12px; border:1px solid #e8e2da; border-radius:10px; background:#faf7f0;">
        Lucas Develter — 73 rue Broca, 75013 Paris — renovld75@gmail.com — 06 69 48 90 37
      </div>
    </body></html>
  `;

  const win = window.open('', '_blank');
  win.document.write(html);
  win.document.close();
  win.focus();
}


/*
// Impression PDF
const printBtn = qs('#printBtn');
if (printBtn) printBtn.addEventListener('click', ()=> window.print());
*/
// Rappel téléphone
const callBtn = qs('#callNow');
if (callBtn) callBtn.addEventListener('click', ()=>{ window.location.href = `tel:${OWNER_PHONE}`; });

// Récup texte simple pour envoi
function getPlainTextSummary(){
  let out = [];
  const totalsBox = qs('#summary');
  const totalTxt = totalsBox ? (totalsBox.querySelector('div strong:last-child')?.textContent || '') : '';
  if (totalTxt) out.push(`Total estimatif TTC: ${totalTxt}`);
  qsa('#summary tbody tr').forEach(tr=>{
    const tds = tr.querySelectorAll('td');
    if(tds.length>=5){
      out.push(`- ${tds[0].innerText} | Quantité ${tds[1].innerText} | MO ${tds[2].innerText} | Fourn ${tds[3].innerText} | ${tds[4].innerText}`);
    }
  });
  return out.join('\n');
}

function populateContactFormHiddenFields(){
  const plain = getPlainTextSummary();
  const resume = qs('#resume_texte');
  const total  = qs('#total_estime');
  // on lit le total affiché
  const totalText = (qs('#summary table:last-of-type tr:last-child td:last-child strong')?.textContent || '').trim();
  if(resume) resume.value = plain;
  if(total)  total.value  = totalText;
}

qs('#finalize')?.addEventListener('click', ()=>{
  alert('Parfait ! Le calcul tarifaire arrive dès que tu me donnes la grille de prix.');
});

qs('#year').textContent = new Date().getFullYear(); 

(function enforceContactPreference(){
  const form = document.querySelector('#contactForm') || document.querySelector('#contactFormFS');
  if(!form) return;
  const radios = form.querySelectorAll('input[name="pref"]');
  const email  = form.querySelector('[name="email"]');
  const phone  = form.querySelector('[name="telephone"]');

  function applyPref(){
    const val = (form.querySelector('input[name="pref"]:checked')||{}).value;
    if(!email || !phone) return;
    if(val === 'phone'){
      phone.required = true;  email.required = false;
      phone.closest('div')?.classList.add('highlight');
      email.closest('div')?.classList.remove('highlight');
    }else{
      email.required = true;  phone.required = false;
      email.closest('div')?.classList.add('highlight');
      phone.closest('div')?.classList.remove('highlight');
    }
  }
  radios.forEach(r=> r.addEventListener('change', applyPref));
  applyPref();
})();

['#genDevisBtn','#printBtn'].forEach(sel=>{
  const btn = document.querySelector(sel);
  if(btn){ btn.remove(); }
});



// Recalcule les sous-totaux affichés + le grand total en scannant le DOM
function recomputeAllTotals(){
  let grandMO = 0, grandF = 0;

  document.querySelectorAll('.recap-card').forEach(card=>{
    let sMO = 0, sF = 0;

    card.querySelectorAll('table.recap-table tbody tr').forEach(tr=>{
      const tds = tr.querySelectorAll('td');
      if (tds.length < 5) return;

      // lire MO/Fourn depuis inputs si présents
      const moInp = tds[2].querySelector('input');
      const fInp  = tds[3].querySelector('input');
      const mo = moInp ? Number(moInp.value||0) : Number((tds[2].innerText||'').replace(/[^\d.-]/g,''))||0;
      const f  = fInp  ? Number(fInp.value ||0) : Number((tds[3].innerText||'').replace(/[^\d.-]/g,''))||0;

      // maj total ligne
      tds[4].innerText = `${Math.round(mo+f)} €`;

      sMO += mo; sF += f;

      // Qté : n’influence pas directement le total (on a déjà ajusté MO/Fourn par qté)
      // → on affiche joliment "12 m²" si input/select présents
      const qInp = tds[1].querySelector('input[type="number"]');
      const uSel = tds[1].querySelector('select.unit');
      if (qInp && uSel) {
        const val  = qInp.value || '0';
        const unit = uSel.value || '';
        tds[1].dataset.display = `${val} ${unit}`; // utile pour le PDF
      }
    });

    // réécrire le sous-total pièce s’il existe
    const sub = [...card.querySelectorAll('div')].find(d=>/Sous-total pièce/.test(d.textContent||''));
    if (sub) {
      sub.innerHTML =
        `<strong>Sous-total pièce :</strong>
         Main d'œuvre : ${Math.round(sMO)} € / Fournitures : ${Math.round(sF)} € — Total ${Math.round(sMO+sF)} €`;
    }

    grandMO += sMO; grandF += sF;
  });

  // --- Mise à jour du tableau des totaux globaux (et lui seul) ---
const grandTbl = document.getElementById('grandTotals');
if (grandTbl){
  const moCell = document.getElementById('grandMO');
  const fCell  = document.getElementById('grandF');
  const tCell  = document.getElementById('grandT');

  if (moCell) moCell.textContent = `${Math.round(grandMO)} €`;
  if (fCell)  fCell.textContent  = `${Math.round(grandF)} €`;
  if (tCell)  tCell.textContent  = `${Math.round(grandMO+grandF)} €`;
}
}


function makeRecapEditable(){
  const summary = document.getElementById('summary');
  if(!summary) return;

  // Pour chaque ligne des tableaux
  summary.querySelectorAll('table.recap-table tbody tr').forEach(tr=>{
    const tds = tr.querySelectorAll('td');
    if (tds.length < 5) return;

    // 1) Libellé éditable
    tds[0].setAttribute('contenteditable','true');
    tds[0].dataset.edit = 'label';

    // 2) Convertit Qté / MO / Fourn en <input>
    const parseNum = (s)=> Number(String(s||'').replace(/[^\d.-]/g,'')) || 0;

    // valeur actuelle
    const qty0 = parseNum(tds[1].innerText);
    const mo0  = parseNum(tds[2].innerText);
    const f0   = parseNum(tds[3].innerText);

    // unitaires (déduits) — évite NaN
    const unitMo = qty0>0 ? mo0/qty0 : 0;
    const unitF  = qty0>0 ? f0/qty0  : 0;
    tr.dataset.unitMo = String(unitMo);
    tr.dataset.unitF  = String(unitF);

    // remplace par inputs
    tds[1].innerHTML = `<input type="number" min="0" step="1" value="${qty0||1}" style="width:80px;text-align:right">`;
    tds[2].innerHTML = `<input type="number" min="0" step="1" value="${mo0||0}" style="width:90px;text-align:right">`;
    tds[3].innerHTML = `<input type="number" min="0" step="1" value="${f0||0}"  style="width:100px;text-align:right">`;

    const qtyInput = tds[1].querySelector('input');
    const moInput  = tds[2].querySelector('input');
    const fInput   = tds[3].querySelector('input');
    const totalTd  = tds[4];

    // Au changement de quantité → recalc MO/Fourn via unitaires
    qtyInput.addEventListener('input', ()=>{
      const q = Number(qtyInput.value||0);
      const uMo = Number(tr.dataset.unitMo||0);
      const uF  = Number(tr.dataset.unitF||0);
      moInput.value = String(Math.round(q * uMo));
      fInput.value  = String(Math.round(q * uF));
      totalTd.textContent = String((Number(moInput.value||0) + Number(fInput.value||0)));
      recomputeAllTotals();
    });

    // Quand MO/Fourn changent manuellement → met à jour les unitaires pour les prochains changements de quantité
    [moInput,fInput].forEach(inp=>{
      inp.addEventListener('input', ()=>{
        const q = Math.max(1, Number(qtyInput.value||1)); // évite /0
        tr.dataset.unitMo = String(Number(moInput.value||0)/q);
        tr.dataset.unitF  = String(Number(fInput.value||0)/q);
        totalTd.textContent = String((Number(moInput.value||0) + Number(fInput.value||0)));
        recomputeAllTotals();
      });
    });

    // 3) Bouton supprimer la ligne
    if (!tr.querySelector('.row-del')){
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'row-del';
      del.textContent = '🗑';
      del.style.cssText = 'margin-left:6px;border:none;background:transparent;cursor:pointer';
      // on l’ajoute dans la 1re cellule (libellé)
      tds[0].appendChild(del);
      del.addEventListener('click', ()=>{
        tr.remove();
        recomputeAllTotals();
      });
    }
  });

  recomputeAllTotals();
}

function mountAdminToolbar(){
  if (document.getElementById('adminToolbar')) return;

  const host = document.createElement('div');
  host.id = 'adminToolbar';
  host.style = 'position:sticky;top:6px;z-index:5;display:flex;gap:8px;justify-content:flex-end;margin:10px 0';

  host.innerHTML = `
    <button type="button" id="adminAddSection" class="btn alt">➕ Ajouter une section</button>
    <button type="button" id="adminExport" class="btn">🧾 Générer devis (pro)</button>
    <button type="button" id="adminExit" class="btn alt">Quitter admin</button>
  `;

  const sum = document.getElementById('summary');
  sum.parentElement.insertBefore(host, sum);

  document.getElementById('adminAddSection').addEventListener('click', addManualSection);
  document.getElementById('adminExport').addEventListener('click', openDevisPro);
  document.getElementById('adminExit').addEventListener('click', exitAdmin);

  makeSummaryEditable(); // rend tout éditable
}

function makeSummaryEditable(){
  const rows = document.querySelectorAll('#summary table.recap-table tbody tr');
  rows.forEach(tr=>{
    const tds = tr.querySelectorAll('td');
    if (tds.length < 5) return;

    // 1) Libellé éditable
    tds[0].setAttribute('contenteditable','true');
    tds[0].dataset.edit = 'label';

    // 2) Qté + Unité (m² / u / forfait)
    const rawQtyText = (tds[1].innerText || '').trim();
    const qtyVal   = parseFloat(rawQtyText.replace(/[^\d.]/g,'') || '0');
    const guessUnit =
      /m²/.test(rawQtyText) ? 'm²' :
      /forfait/.test(rawQtyText) ? 'forfait' : 'u';

    tds[1].innerHTML = `
      <div class="qty-edit" style="display:flex;gap:6px;align-items:center">
        <input type="number" min="0" step="1" value="${isFinite(qtyVal)?qtyVal:0}" style="width:70px;text-align:right">
        <select class="unit" style="padding:4px 6px;border:1px solid var(--border);border-radius:8px">
          <option value="m²" ${guessUnit==='m²'?'selected':''}>m²</option>
          <option value="u" ${guessUnit==='u'?'selected':''}>unité</option>
          <option value="forfait" ${guessUnit==='forfait'?'selected':''}>forfait</option>
        </select>
      </div>
    `;

    // 3) MO / Fourn en <input> + mémoriser le prix "par unité" pour auto-maj si on change la quantité
    const moNow = Number((tds[2].innerText||'').replace(/[^\d.-]/g,''))||0;
    const fNow  = Number((tds[3].innerText||'').replace(/[^\d.-]/g,''))||0;
    const base  = Math.max(1, qtyVal || 1);
    tr.dataset.moPer = String(Math.round(moNow/base));
    tr.dataset.fPer  = String(Math.round(fNow /base));

    ['mo','fourn'].forEach((kind, kIdx)=>{
      const td = tds[kIdx+2];
      const v  = (td.innerText||'').replace(/[^\d.-]/g,'') || '0';
      td.innerHTML = `<input type="number" min="0" step="1" value="${v}" style="width:90px;text-align:right">`;
    });

    // 4) Écoutes : modifier Qté → recalcule MO/Fourn par unité
    const qtyInput = tds[1].querySelector('input[type="number"]');
    qtyInput.addEventListener('input', ()=>{
      const q = Math.max(0, Number(qtyInput.value)||0);
      const moPer = Number(tr.dataset.moPer)||0;
      const fPer  = Number(tr.dataset.fPer)||0;
      const moInp = tds[2].querySelector('input');
      const fInp  = tds[3].querySelector('input');
      moInp.value = String(Math.round(moPer*q));
      fInp.value  = String(Math.round(fPer *q));
      recomputeAllTotals();
    });

    // 5) Écoutes directes sur MO/Fourn
    tds[2].querySelector('input').addEventListener('input', recomputeAllTotals);
    tds[3].querySelector('input').addEventListener('input', recomputeAllTotals);
    tds[0].addEventListener('input', recomputeAllTotals);

    // 6) Bouton supprimer la ligne (petite corbeille)
    if (!tds[0].querySelector('.row-del')) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'row-del';
      del.title = 'Supprimer ce poste';
      del.textContent = '🗑';
      del.style.cssText = 'margin-left:6px; border:none; background:transparent; cursor:pointer';
      tds[0].appendChild(del);
      del.addEventListener('click', ()=>{
        tr.remove();
        recomputeAllTotals();
      });
    }
  });

  recomputeAllTotals();
}

// connecte les inputs d'une ligne
function hookRowInputs(tr){
  const tds = tr.querySelectorAll('td');
  if (tds.length<5) return;
  const q = tds[1].querySelector('input');
  const mo= tds[2].querySelector('input');
  const f = tds[3].querySelector('input');

  if (q){
    q.addEventListener('input', ()=>{
      const qty = parseNum(q.value)||0;
      // réapplique à partir des unitaires
      const uMo = parseNum(tr.dataset.unitMo);
      const uF  = parseNum(tr.dataset.unitF);
      if (qty>=0){
        mo.value = Math.round(uMo*qty);
        f.value  = Math.round(uF*qty);
      }
      updateRowTotal(tr);
      recomputeAllTotals();
    });
  }
  if (mo){
    mo.addEventListener('input', ()=>{
      const qty = parseNum(q?.value)||1;
      const moV = parseNum(mo.value);
      tr.dataset.unitMo = String(qty>0 ? moV/qty : 0); // ré-apprend l’unitaire
      updateRowTotal(tr);
      recomputeAllTotals();
    });
  }
  if (f){
    f.addEventListener('input', ()=>{
      const qty = parseNum(q?.value)||1;
      const fV  = parseNum(f.value);
      tr.dataset.unitF = String(qty>0 ? fV/qty : 0); // ré-apprend l’unitaire
      updateRowTotal(tr);
      recomputeAllTotals();
    });
  }
}

function updateRowTotal(tr){
  const tds = tr.querySelectorAll('td');
  if (tds.length<5) return;
  const mo = parseNum(tds[2].querySelector('input')?.value);
  const f  = parseNum(tds[3].querySelector('input')?.value);
  tds[4].textContent = fmtEur(mo+f);
}


function ensureManualSection(){
  const sum = document.getElementById('summary');
  if (!sum) return null;
  let sec = sum.querySelector('#manualSection');
  if (sec) return sec;

  const totalsBox = sum.querySelector('div > div[style*="width:360px"]')?.parentElement?.parentElement || sum;

  const wrapper = document.createElement('div');
  wrapper.id = 'manualSection';
  wrapper.className = 'recap-card';
  wrapper.innerHTML = `
    <h3 class="recap-room-title" contenteditable="true">Postes ajoutés manuellement</h3>
    <div class="recap-sub">
      <table class="recap-table">
        <colgroup>
          <col class="poste"><col class="qt"><col class="mo"><col class="fourn"><col class="total">
        </colgroup>
        <thead><tr>
          <th>Poste</th><th style="width:80px">Qté</th>
          <th class="right" style="width:90px">MO (€)</th>
          <th class="right" style="width:110px">Fourn (€)</th>
          <th class="right" style="width:100px">Total (€)</th>
        </tr></thead>
        <tbody></tbody>
      </table>
    </div>
  `;
  sum.insertBefore(wrapper, totalsBox);
  return wrapper;
}

function addManualRow(){
  const sec = ensureManualSection();
  const tbody = sec.querySelector('tbody');
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td contenteditable="true" data-edit="label">Nouveau poste</td>
    <td class="right">
      <div class="qty-edit" style="display:flex;gap:6px;align-items:center">
        <input type="number" min="0" step="1" value="1" style="width:70px;text-align:right">
        <select class="unit" style="padding:4px 6px;border:1px solid var(--border);border-radius:8px">
          <option value="m²">m²</option>
          <option value="u">unité</option>
          <option value="forfait" selected>forfait</option>
        </select>
      </div>
    </td>
    <td class="right"><input type="number" min="0" step="1" value="0" style="width:90px;text-align:right"></td>
    <td class="right"><input type="number" min="0" step="1" value="0" style="width:90px;text-align:right"></td>
    <td class="right">0 €</td>
  `;
  tbody.appendChild(tr);
  makeSummaryEditable();   // branche les écouteurs et recalcule
  recomputeAllTotals();
}

function addManualSection(){
  const sum = document.getElementById('summary');
  if (!sum) return;

  // insérer avant le bloc totaux (le petit tableau à droite)
  const totalsBox = sum.querySelector('div > div[style*="width:360px"]')?.parentElement?.parentElement || sum;

  const wrap = document.createElement('div');
  wrap.className = 'recap-card';
  wrap.innerHTML = `
    <h3 class="recap-room-title" contenteditable="true">Nouvelle section</h3>
    <div class="recap-sub">
      <table class="recap-table">
        <colgroup>
          <col class="poste"><col class="qt"><col class="mo"><col class="fourn"><col class="total">
        </colgroup>
        <thead><tr>
          <th>Poste</th>
          <th style="width:90px">Qté</th>
          <th class="right" style="width:90px">MO (€)</th>
          <th class="right" style="width:100px">Fourn (€)</th>
          <th class="right" style="width:110px">Total (€)</th>
        </tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <div style="text-align:right;margin:8px 0 4px;color:#333">
      <strong>Sous-total pièce :</strong>
      Main d'œuvre : 0 € / Fournitures : 0 € — Total 0 €
    </div>
  `;
  sum.insertBefore(wrap, totalsBox);
  makeSummaryEditable(); // installe le bouton "Ajouter un poste" du tableau + hooks
  recomputeAllTotals();
}

function recalcAllTotals(){
  let grandMO = 0, grandF = 0;

  document.querySelectorAll('#summary table.recap-table tbody tr').forEach(tr=>{
    const tds = tr.querySelectorAll('td');
    if (tds.length < 5) return;

    const isManual = tr.dataset.manual === '1';

    const qInput  = tds[1].querySelector('input');
    const moInput = tds[2].querySelector('input');
    const fInput  = tds[3].querySelector('input');

    const q  = isManual ? (parseFloat(qInput?.value || '1') || 1) : 1; // pas de qté pour lignes “auto”
    const mo = parseInt((moInput?.value || tds[2].innerText || '0').replace(/[^\d]/g,''),10) || 0;
    const f  = parseInt((fInput?.value || tds[3].innerText || '0').replace(/[^\d]/g,''),10) || 0;

    const lineTotal = Math.round(q * (mo + f));
    tds[4].textContent = String(lineTotal);

    grandMO += Math.round(q * mo);
    grandF  += Math.round(q * f);
  });

  const totalsBox = document.querySelector('#summary > div:last-of-type table');
  if (totalsBox){
    const rows = totalsBox.querySelectorAll('tr');
    if (rows[0]) rows[0].lastElementChild.textContent = `${grandMO} €`;
    if (rows[1]) rows[1].lastElementChild.textContent = `${grandF} €`;
    if (rows[2]) rows[2].lastElementChild.innerHTML  = `<strong>${grandMO+grandF} €</strong>`;
  }
}

function serializeSummaryForPDF(){
  const original = document.getElementById('summary');
  const clone = original.cloneNode(true);

  // Remplacer inputs/select par du texte
  clone.querySelectorAll('table.recap-table tbody tr').forEach(tr=>{
    const tds = tr.querySelectorAll('td');
    if (tds.length < 5) return;

    // Qté : "12 m²" ou dataset.display si présent
    const qtyCell = tds[1];
    const qInp = qtyCell.querySelector('input[type="number"]');
    const uSel = qtyCell.querySelector('select.unit');
    if (qInp && uSel) {
      qtyCell.textContent = `${qInp.value || 0} ${uSel.value || ''}`.trim();
    } else if (qtyCell.dataset.display) {
      qtyCell.textContent = qtyCell.dataset.display;
    }

    // MO / Fourn : valeur + €
    [2,3].forEach(idx=>{
      const inp = tds[idx].querySelector('input');
      if (inp) tds[idx].textContent = `${Math.round(Number(inp.value||0))} €`;
    });

    // Total (déjà texte), s’assurer d’avoir “€” partout
    const tot = Number((tds[4].innerText||'').replace(/[^\d.-]/g,''))||0;
    tds[4].textContent = `${Math.round(tot)} €`;
  });

  // Nettoyage : boutons admin, etc.
  clone.querySelector('#adminToolbar')?.remove();
  clone.querySelectorAll('button, input, select').forEach(e=>e.remove());

  // TVA : garder un seul #tva-note si jamais
  const tvas = clone.querySelectorAll('#tva-note');
  tvas.forEach((n,i)=>{ if(i>0) n.remove(); });

  return clone.innerHTML;
}
