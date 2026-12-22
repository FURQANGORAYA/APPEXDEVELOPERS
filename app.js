
/* APEXDEVELOPERS offline-first frontend */

const SHEETS = Array.from({length:15},(_,i)=>({
  name:`SHEET${i+1}`,
  headers:Array.from({length:24},(_,j)=>String((i*100)+7+j))
}));

const $ = id => document.getElementById(id);

const state = {
  user:null,
  sheet:null,
  records:[],
  editingId:null,
  settings:{
    dataUrl:"",
    authUrl:"",
    apiSecret:""
  }
};

const DB_NAME = "apexdevelopers_local_v1";
const STORE = "records";

let db;

/* Notifications */

function toast(message){
  const t = $("toast");
  t.textContent = message;
  t.classList.add("show");
  setTimeout(()=>t.classList.remove("show"),2600);
}

/* Local database */

function openDB(){
  return new Promise((resolve,reject)=>{
    const r = indexedDB.open(DB_NAME,1);

    r.onupgradeneeded = ()=>{
      const d = r.result;
      if(!d.objectStoreNames.contains(STORE)){
        const st = d.createObjectStore(STORE,{keyPath:"id"});
        st.createIndex("sheet","sheet");
      }
    };

    r.onsuccess = ()=>resolve(r.result);
    r.onerror = ()=>reject(r.error);
  });
}

function tx(mode="readonly"){
  return db.transaction(STORE,mode).objectStore(STORE);
}

function allRecords(sheet){
  return new Promise((resolve,reject)=>{
    const r = tx().index("sheet").getAll(sheet);
    r.onsuccess = ()=>resolve(r.result||[]);
    r.onerror = ()=>reject(r.error);
  });
}

function putRecord(item){
  return new Promise((resolve,reject)=>{
    const r = tx("readwrite").put(item);
    r.onsuccess = resolve;
    r.onerror = ()=>reject(r.error);
  });
}

function delRecord(id){
  return new Promise((resolve,reject)=>{
    const r = tx("readwrite").delete(id);
    r.onsuccess = resolve;
    r.onerror = ()=>reject(r.error);
  });
}

/* Settings */

function getSettings(){
  try{
    return {
      ...state.settings,
      ...JSON.parse(localStorage.getItem("apex_settings")||"{}")
    };
  }catch{
    return {...state.settings};
  }
}

function saveSettings(){

  state.settings = {
    dataUrl:$("dataUrl").value.trim(),
    authUrl:$("authUrl").value.trim(),
    apiSecret:$("apiSecret").value.trim()
  };

  localStorage.setItem(
    "apex_settings",
    JSON.stringify(state.settings)
  );

  $("settingsMsg").textContent = "Settings saved successfully.";

  toast("Settings saved");

  $("settingsView").classList.add("hidden");
}

/* API */

async function api(url,body){

  if(!url){
    throw Error("Script URL is not configured in Settings.");
  }

  const r = await fetch(url,{
    method:"POST",
    headers:{
      "Content-Type":"text/plain;charset=utf-8"
    },
    body:JSON.stringify(body)
  });

  if(!r.ok){
    throw Error("Server HTTP error: "+r.status);
  }

  const j = await r.json();

  if(!j.ok){
    throw Error(j.error||"Server request failed");
  }

  return j;
}

/* Login */

async function login(){

  const username = $("username").value.trim();
  const pin = $("pin").value.trim();

  if(!username||!pin){
    $("loginMsg").textContent = "Enter username and PIN.";
    return;
  }

  try{

    state.settings = getSettings();

    const x = await api(
      state.settings.authUrl,
      {
        action:"login",
        username,
        pin,
        secret:state.settings.apiSecret
      }
    );

    state.user = x.user||{username};

    localStorage.setItem(
      "apex_session",
      JSON.stringify(state.user)
    );

    showApp();

    $("loginMsg").textContent = "";

  }catch(e){

    $("loginMsg").textContent = e.message;

  }
}

/* Show application */

function showApp(){

  $("loginView").classList.add("hidden");
  $("appView").classList.remove("hidden");

  $("userBadge").textContent =
    state.user?.username||"User";

  renderNav();

  selectSheet(state.sheet?.name||SHEETS[0].name);
}

/* Navigation */

function renderNav(){

  $("sheetNav").innerHTML = "";

  SHEETS.forEach((s,i)=>{

    const b = document.createElement("button");

    b.className =
      "nav-item"+
      (s.name===state.sheet?.name?" active":"");

    b.innerHTML =
      `<span class="nav-icon">${i+1}</span>
       <span>${s.name}</span>`;

    b.onclick = ()=>selectSheet(s.name);

    $("sheetNav").append(b);

  });
}

async function selectSheet(name){

  state.sheet = SHEETS.find(s=>s.name===name);

  state.editingId = null;

  renderNav();

  $("pageTitle").textContent = name;

  $("pageSubtitle").textContent =
    `${state.sheet.headers.length} data fields · Local-first records`;

  $("fieldCount").textContent =
    `${state.sheet.headers.length} fields`;

  renderFields();

  await refreshRecords();
}

/* Form */

function renderFields(values={}){

  $("fieldsGrid").innerHTML = "";

  state.sheet.headers.forEach(h=>{

    const wrap = document.createElement("div");
    wrap.className = "field";

    const label = document.createElement("label");
    label.textContent = `Field ${h}`;

    const input = document.createElement("input");
    input.name = h;
    input.value = values[h]??"";
    input.autocomplete = "off";

    wrap.append(label,input);

    $("fieldsGrid").append(wrap);

  });
}

function formData(){

  const o = {};

  $("fieldsGrid").querySelectorAll("input").forEach(x=>{
    o[x.name] = x.value.trim();
  });

  return o;
}

async function saveRecord(e){

  e.preventDefault();

  const vals = formData();
  const now = new Date();

  const item = {
    id:state.editingId||crypto.randomUUID(),
    sheet:state.sheet.name,
    values:vals,
    createdAt:
      state.editingId
        ? state.records.find(x=>x.id===state.editingId)?.createdAt
          ||now.toISOString()
        : now.toISOString(),
    updatedAt:now.toISOString(),
    syncStatus:"pending"
  };

  await putRecord(item);

  state.editingId = null;

  renderFields();

  $("saveBtn").textContent = "Save Record";

  await refreshRecords();

  toast("Record saved on this device");
}

/* Records */

async function refreshRecords(){

  state.records = await allRecords(state.sheet.name);

  renderTable();
}

function renderTable(){

  const heads = [
    "Date",
    "Status",
    ...state.sheet.headers.slice(0,10),
    "Actions"
  ];

  $("tableHead").innerHTML =
    "<tr>"+heads.map(h=>`<th>${h}</th>`).join("")+"</tr>";

  const q = $("searchBox").value.toLowerCase();
  const from = $("dateFrom").value;
  const to = $("dateTo").value;

  const rows = state.records.filter(r=>{

    const d = (r.createdAt||"").slice(0,10);

    const v = Object.values(r.values||{})
      .slice(0,3)
      .join(" ")
      .toLowerCase();

    return (!q||v.includes(q)) &&
           (!from||d>=from) &&
           (!to||d<=to);

  }).sort((a,b)=>
    (b.createdAt||"").localeCompare(a.createdAt||"")
  );

  $("tableBody").innerHTML = "";

  rows.forEach(r=>{

    const tr = document.createElement("tr");

    const vals = [
      new Date(r.createdAt).toLocaleString(),
      r.syncStatus||"pending",
      ...state.sheet.headers.slice(0,10).map(h=>r.values[h]||"")
    ];

    tr.innerHTML =
      vals.map(v=>`<td>${escapeHtml(v)}</td>`).join("")+
      `<td>
        <div class="row-actions">
          <button class="secondary" data-edit="${r.id}">Edit</button>
          <button class="danger" data-del="${r.id}">Delete</button>
        </div>
      </td>`;

    $("tableBody").append(tr);

  });

  $("recordCount").textContent = `${rows.length} records`;

  $("tableBody").querySelectorAll("[data-edit]")
    .forEach(b=>{
      b.onclick = ()=>editRecord(b.dataset.edit);
    });

  $("tableBody").querySelectorAll("[data-del]")
    .forEach(b=>{
      b.onclick = ()=>deleteRecord(b.dataset.del);
    });
}

function escapeHtml(v){

  return String(v??"").replace(/[&<>"']/g,c=>({
    "&":"&amp;",
    "<":"&lt;",
    ">":"&gt;",
    '"':"&quot;",
    "'":"&#39;"
  }[c]));
}

function editRecord(id){

  const r = state.records.find(x=>x.id===id);

  if(!r)return;

  state.editingId = id;

  renderFields(r.values);

  $("saveBtn").textContent = "Update Record";

  window.scrollTo({top:0,behavior:"smooth"});
}

async function deleteRecord(id){

  if(!confirm("Delete this local record?"))return;

  await delRecord(id);

  await refreshRecords();

  toast("Record deleted");
}

/* CSV download */

function downloadCSV(){

  const rows = [
    ["Date","Status",...state.sheet.headers],
    ...state.records.map(r=>[
      r.createdAt,
      r.syncStatus,
      ...state.sheet.headers.map(h=>r.values[h]||"")
    ])
  ];

  const csv = rows.map(row=>
    row.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")
  ).join("\r\n");

  const a = document.createElement("a");

  a.href = URL.createObjectURL(
    new Blob(["\ufeff"+csv],{type:"text/csv"})
  );

  a.download = `${state.sheet.name}.csv`;

  a.click();

  URL.revokeObjectURL(a.href);
}

/* Upload */

async function upload(){

  try{

    state.settings = getSettings();

    const pending = state.records.filter(
      r=>r.syncStatus!=="uploaded"
    );

    if(!pending.length){
      toast("No pending records to upload");
      return;
    }

    if(!state.settings.dataUrl){
      throw Error("Configure Data Apps Script URL in Settings.");
    }

    $("syncState").textContent = "● Uploading…";

    const payload = pending.map(r=>({
      id:r.id,
      sheet:r.sheet,
      createdAt:r.createdAt,
      updatedAt:r.updatedAt,
      values:r.values
    }));

    const res = await api(
      state.settings.dataUrl,
      {
        action:"upload",
        secret:state.settings.apiSecret,
        records:payload
      }
    );

    for(const r of pending){
      r.syncStatus = "uploaded";
      await putRecord(r);
    }

    await refreshRecords();

    $("syncState").textContent = "● Upload complete";

    toast(`${res.count??pending.length} records uploaded`);

  }catch(e){

    $("syncState").textContent = "● Upload pending";

    toast(e.message);

  }
}

/* Application startup */

async function boot(){

  db = await openDB();

  state.settings = getSettings();

  $("dataUrl").value = state.settings.dataUrl;
  $("authUrl").value = state.settings.authUrl;
  $("apiSecret").value = state.settings.apiSecret;

  const sess = localStorage.getItem("apex_session");

  if(sess){

    try{

      state.user = JSON.parse(sess);

      showApp();

    }catch{

      localStorage.removeItem("apex_session");

    }
  }

  if("serviceWorker" in navigator){

    navigator.serviceWorker.register("./sw.js")
      .catch(()=>{});

  }
}

/* Event listeners */

/* Login and login-screen settings */

$("loginBtn").onclick = login;

$("loginSettingsBtn").onclick = ()=>{
  $("settingsView").classList.remove("hidden");
};

$("pin").addEventListener("keydown",e=>{
  if(e.key==="Enter")login();
});

/* Form events */

$("recordForm").onsubmit = saveRecord;

$("clearForm").onclick = ()=>{
  state.editingId = null;
  renderFields();
  $("saveBtn").textContent = "Save Record";
};

/* Search and date */

$("searchBox").oninput = renderTable;

$("dateFrom").onchange = renderTable;

$("dateTo").value = new Date().toISOString().slice(0,10);

$("dateTo").onchange = renderTable;

/* Data operations */

$("downloadBtn").onclick = downloadCSV;

$("uploadBtn").onclick = upload;

/* Settings events */

$("settingsBtn").onclick = ()=>{
  $("settingsView").classList.remove("hidden");
};

$("closeSettings").onclick = ()=>{
  $("settingsView").classList.add("hidden");
};

$("saveSettings").onclick = saveSettings;

/* Local database reset */

$("clearLocal").onclick = async()=>{

  if(!confirm(
    "Permanently clear all APEXDEVELOPERS records stored on this device? Google Sheets data will not be deleted."
  ))return;

  await new Promise((resolve,reject)=>{

    const r = indexedDB.deleteDatabase(DB_NAME);

    r.onsuccess = resolve;

    r.onerror = ()=>reject(r.error);

  });

  db = await openDB();

  await refreshRecords();

  $("settingsMsg").textContent = "Local database cleared.";

  toast("Local database cleared");

};

/* Logout */

$("logoutBtn").onclick = ()=>{

  localStorage.removeItem("apex_session");

  state.user = null;

  $("appView").classList.add("hidden");

  $("loginView").classList.remove("hidden");

};

/* Start */

boot().catch(e=>{
  alert("Startup error: "+e.message);
});
