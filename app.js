import { db, auth, authReady } from "./firebase-config.js";
import {
  collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc,
  setDoc, getDocs, increment, serverTimestamp, query, orderBy
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

/* =========================================================
   CONFIG — change this PIN before you share the link.
   This is a light deterrent for a small internal tool, not
   real security. See README for locking Firestore down too.
========================================================= */
const SHOP_PIN = "1234";

const DUMMY_NAMES = [
  "Marcus Reid", "Dana Whitfield", "Carlos Ibarra", "Priya Nandakumar",
  "Jake Sorensen", "Lena Ostrowski", "Devon Marsh", "Aaliyah Brooks",
  "Ty Callahan", "Sophia Villanueva"
];

const STATUS = {
  called_off: { label: "Called Off", color: "#e08a1e", tint: "#fdf1de", deducts: true },
  missed:     { label: "Missed",     color: "#d62026", tint: "#fdeaea", deducts: false },
  vacation:   { label: "Vacation",   color: "#2563a8", tint: "#e7f0f9", deducts: true },
  late:       { label: "Late",       color: "#6c4fc2", tint: "#efe9fb", deducts: false },
};

let employees = [];
let entries = [];
let currentView = "month";
let anchorDate = new Date();
let editingEntryId = null;
let editingEntryDate = null;
let selectedStatus = null;
let editingEmpId = null;

/* ---------------- Utilities ---------------- */
const pad = n => String(n).padStart(2, "0");
const fmtDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const isSameDay = (a, b) => fmtDate(a) === fmtDate(b);
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WEEKDAY_SHORT = ["S","M","T","W","T","F","S"];

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---------------- Lock screen ---------------- */
function initLock() {
  const lock = document.getElementById("lock");
  const app = document.getElementById("app");
  const input = document.getElementById("lockInput");
  const btn = document.getElementById("lockBtn");
  const err = document.getElementById("lockError");

  if (sessionStorage.getItem("unlocked") === "1") {
    lock.classList.add("hidden");
    app.classList.remove("hidden");
    return;
  }
  const tryUnlock = () => {
    if (input.value === SHOP_PIN) {
      sessionStorage.setItem("unlocked", "1");
      lock.classList.add("hidden");
      app.classList.remove("hidden");
    } else {
      err.textContent = "Incorrect PIN, try again.";
      input.value = "";
    }
  };
  btn.addEventListener("click", tryUnlock);
  input.addEventListener("keydown", e => { if (e.key === "Enter") tryUnlock(); });
}

/* ---------------- Firestore wiring ---------------- */
async function seedIfEmpty() {
  const snap = await getDocs(collection(db, "employees"));
  if (!snap.empty) return;
  for (let i = 0; i < DUMMY_NAMES.length; i++) {
    await addDoc(collection(db, "employees"), {
      name: DUMMY_NAMES[i],
      pto: 10,
      counters: { called_off: 0, missed: 0, vacation: 0, late: 0 },
      active: true,
      order: i,
      createdAt: serverTimestamp()
    });
  }
}

function listenEmployees() {
  const q = query(collection(db, "employees"), orderBy("order", "asc"));
  onSnapshot(q, snap => {
    employees = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    setSyncOk(true);
    renderEmployeeDropdown();
    renderCurrentTab();
  }, () => setSyncOk(false));
}

function listenEntries() {
  onSnapshot(collection(db, "entries"), snap => {
    entries = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderCurrentTab();
  }, () => setSyncOk(false));
}

function setSyncOk(ok) {
  document.getElementById("syncDot").classList.toggle("off", !ok);
}

/* ---------------- Tabs ---------------- */
function initTabs() {
  document.querySelectorAll("nav.tabs button").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("nav.tabs button").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.tab;
      document.getElementById("tab-calendar").style.display = tab === "calendar" ? "" : "none";
      document.getElementById("tab-employees").style.display = tab === "employees" ? "" : "none";
      renderCurrentTab();
    });
  });
}

function activeTab() {
  return document.querySelector("nav.tabs button.active").dataset.tab;
}

function renderCurrentTab() {
  if (activeTab() === "calendar") renderCalendar();
  else renderEmployees();
}

/* ---------------- View switch + nav ---------------- */
function initCalendarControls() {
  document.getElementById("viewSwitch").addEventListener("click", e => {
    const btn = e.target.closest("button[data-view]");
    if (!btn) return;
    currentView = btn.dataset.view;
    document.querySelectorAll("#viewSwitch button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    renderCalendar();
  });
  document.getElementById("prevBtn").addEventListener("click", () => shiftAnchor(-1));
  document.getElementById("nextBtn").addEventListener("click", () => shiftAnchor(1));
}

function shiftAnchor(dir) {
  const d = new Date(anchorDate);
  if (currentView === "day") d.setDate(d.getDate() + dir);
  else if (currentView === "week") d.setDate(d.getDate() + dir * 7);
  else if (currentView === "month") d.setMonth(d.getMonth() + dir);
  else if (currentView === "year") d.setFullYear(d.getFullYear() + dir);
  anchorDate = d;
  renderCalendar();
}

function entriesOn(dateStr) {
  return entries.filter(e => e.date === dateStr);
}

/* ---------------- Calendar rendering ---------------- */
function renderCalendar() {
  const host = document.getElementById("calendarHost");
  const title = document.getElementById("calTitle");
  host.innerHTML = "";

  if (currentView === "month") {
    title.textContent = `${MONTH_NAMES[anchorDate.getMonth()]} ${anchorDate.getFullYear()}`;
    host.appendChild(buildMonthGrid(anchorDate));
  } else if (currentView === "week") {
    const start = startOfWeek(anchorDate);
    const end = new Date(start); end.setDate(end.getDate() + 6);
    title.textContent = `${MONTH_NAMES[start.getMonth()].slice(0,3)} ${start.getDate()} – ${MONTH_NAMES[end.getMonth()].slice(0,3)} ${end.getDate()}`;
    host.appendChild(buildWeekList(start));
  } else if (currentView === "day") {
    title.textContent = `${MONTH_NAMES[anchorDate.getMonth()]} ${anchorDate.getDate()}, ${anchorDate.getFullYear()}`;
    host.appendChild(buildDayDetail(anchorDate));
  } else if (currentView === "year") {
    title.textContent = `${anchorDate.getFullYear()}`;
    host.appendChild(buildYearGrid(anchorDate));
  }
}

function startOfWeek(d) {
  const r = new Date(d);
  r.setDate(r.getDate() - r.getDay());
  return r;
}

function dotsFor(dateStr) {
  const wrap = document.createElement("div");
  wrap.className = "day-dots";
  const list = entriesOn(dateStr);
  list.slice(0, 6).forEach(e => {
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = STATUS[e.status]?.color || "#ccc";
    wrap.appendChild(dot);
  });
  return { wrap, count: list.length };
}

function buildMonthGrid(anchor) {
  const wrapper = document.createElement("div");
  wrapper.className = "month-grid";

  const weekdayRow = document.createElement("div");
  weekdayRow.className = "weekday-row";
  WEEKDAY_SHORT.forEach(w => { const d = document.createElement("div"); d.textContent = w; weekdayRow.appendChild(d); });
  wrapper.appendChild(weekdayRow);

  const grid = document.createElement("div");
  grid.className = "days-grid";

  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const gridStart = startOfWeek(firstOfMonth);
  const today = new Date();

  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(d.getDate() + i);
    const cell = document.createElement("div");
    cell.className = "day-cell";
    if (d.getMonth() !== anchor.getMonth()) cell.classList.add("othermonth");
    if (isSameDay(d, today)) cell.classList.add("today");

    const num = document.createElement("div");
    num.className = "num";
    num.textContent = d.getDate();
    cell.appendChild(num);

    const dateStr = fmtDate(d);
    const { wrap, count } = dotsFor(dateStr);
    cell.appendChild(wrap);
    if (count > 6) {
      const badge = document.createElement("div");
      badge.className = "day-count-badge";
      badge.textContent = `+${count - 6}`;
      cell.appendChild(badge);
    }

    cell.addEventListener("click", () => {
      anchorDate = d;
      currentView = "day";
      document.querySelectorAll("#viewSwitch button").forEach(b => b.classList.toggle("active", b.dataset.view === "day"));
      renderCalendar();
    });

    grid.appendChild(cell);
  }
  wrapper.appendChild(grid);
  return wrapper;
}

function buildWeekList(start) {
  const wrap = document.createElement("div");
  wrap.className = "week-list";
  const today = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const dateStr = fmtDate(d);
    const card = document.createElement("div");
    card.className = "week-day-card";
    const head = document.createElement("div");
    head.className = "week-day-head";
    head.innerHTML = `<b>${MONTH_NAMES[d.getMonth()].slice(0,3)} ${d.getDate()}${isSameDay(d,today) ? " · Today" : ""}</b><span>${["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getDay()]}</span>`;
    card.appendChild(head);
    const { wrap: dots, count } = dotsFor(dateStr);
    if (count) card.appendChild(dots);
    card.addEventListener("click", () => {
      anchorDate = d;
      currentView = "day";
      document.querySelectorAll("#viewSwitch button").forEach(b => b.classList.toggle("active", b.dataset.view === "day"));
      renderCalendar();
    });
    wrap.appendChild(card);
  }
  return wrap;
}

function buildDayDetail(d) {
  const wrap = document.createElement("div");
  const dateStr = fmtDate(d);
  const header = document.createElement("div");
  header.className = "day-header-card";
  header.innerHTML = `<b>${MONTH_NAMES[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}</b>`;
  const addBtn = document.createElement("button");
  addBtn.textContent = "+ Add entry";
  addBtn.addEventListener("click", () => openEntrySheet(dateStr));
  header.appendChild(addBtn);
  wrap.appendChild(header);

  const list = entriesOn(dateStr);
  const card = document.createElement("div");
  card.className = "day-entry-card";
  if (!list.length) {
    card.innerHTML = `<div class="empty-note">No entries for this day yet.</div>`;
  } else {
    list.forEach(e => card.appendChild(entryRow(e)));
  }
  wrap.appendChild(card);
  return wrap;
}

function entryRow(e) {
  const s = STATUS[e.status] || { label: e.status, color: "#999", tint: "#eee" };
  const row = document.createElement("div");
  row.className = "entry-row";
  row.innerHTML = `
    <div class="entry-badge" style="background:${s.color}"></div>
    <div class="entry-info">
      <b>${escapeHtml(e.employeeName || "Unknown")}</b>
      <span>${escapeHtml(e.note || "No note")}</span>
    </div>
    <div class="entry-status-tag" style="background:${s.tint};color:${s.color}">${s.label}</div>
  `;
  const editBtn = document.createElement("button");
  editBtn.className = "entry-edit";
  editBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  editBtn.addEventListener("click", () => openEntrySheet(e.date, e));
  row.appendChild(editBtn);
  return row;
}

function buildYearGrid(anchor) {
  const wrap = document.createElement("div");
  wrap.className = "year-grid";
  for (let m = 0; m < 12; m++) {
    const monthCard = document.createElement("div");
    monthCard.className = "year-month";
    monthCard.innerHTML = `<b>${MONTH_NAMES[m].slice(0,3)}</b>`;
    const mini = document.createElement("div");
    mini.className = "mini-grid";
    const firstOfMonth = new Date(anchor.getFullYear(), m, 1);
    const gridStart = startOfWeek(firstOfMonth);
    for (let i = 0; i < 35; i++) {
      const d = new Date(gridStart);
      d.setDate(d.getDate() + i);
      const cell = document.createElement("div");
      cell.className = "mini-cell";
      if (d.getMonth() === m) {
        const count = entriesOn(fmtDate(d)).length;
        if (count > 0) {
          const list = entriesOn(fmtDate(d));
          cell.style.background = STATUS[list[0].status]?.color || "#ccc";
          cell.style.opacity = Math.min(1, 0.4 + count * 0.2);
        }
      } else {
        cell.style.background = "transparent";
      }
      mini.appendChild(cell);
    }
    monthCard.appendChild(mini);
    monthCard.addEventListener("click", () => {
      anchorDate = new Date(anchor.getFullYear(), m, 1);
      currentView = "month";
      document.querySelectorAll("#viewSwitch button").forEach(b => b.classList.toggle("active", b.dataset.view === "month"));
      renderCalendar();
    });
    wrap.appendChild(monthCard);
  }
  return wrap;
}

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str ?? "";
  return d.innerHTML;
}

/* ---------------- Employees tab ---------------- */
function renderEmployees() {
  const grid = document.getElementById("empGrid");
  grid.innerHTML = "";
  employees.filter(e => e.active !== false).forEach(emp => {
    const c = emp.counters || {};
    const card = document.createElement("div");
    card.className = "emp-card";
    card.innerHTML = `
      <div class="emp-top">
        <div class="emp-name">${escapeHtml(emp.name)}</div>
        <button class="emp-menu" data-edit="${emp.id}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
      </div>
      <div class="pto-box">
        <span>PTO days</span>
        <div class="pto-adjust">
          <button data-pto="-1" data-id="${emp.id}">−</button>
          <b>${emp.pto ?? 0}</b>
          <button data-pto="1" data-id="${emp.id}">+</button>
        </div>
      </div>
      <div class="counters">
        <div class="counter-pill" style="background:${STATUS.called_off.tint};color:${STATUS.called_off.color}"><b>${c.called_off||0}</b><span>Called off</span></div>
        <div class="counter-pill" style="background:${STATUS.missed.tint};color:${STATUS.missed.color}"><b>${c.missed||0}</b><span>Missed</span></div>
        <div class="counter-pill" style="background:${STATUS.vacation.tint};color:${STATUS.vacation.color}"><b>${c.vacation||0}</b><span>Vacation</span></div>
        <div class="counter-pill" style="background:${STATUS.late.tint};color:${STATUS.late.color}"><b>${c.late||0}</b><span>Late</span></div>
      </div>
    `;
    grid.appendChild(card);
  });

  const addCard = document.createElement("div");
  addCard.className = "emp-card";
  addCard.style.alignItems = "center";
  addCard.style.justifyContent = "center";
  addCard.style.cursor = "pointer";
  addCard.style.color = "var(--muted)";
  addCard.innerHTML = `<div style="font-size:28px;">+</div><div style="font-size:12.5px;font-weight:600;">Add employee</div>`;
  addCard.addEventListener("click", () => openEmpSheet());
  grid.appendChild(addCard);

  grid.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => {
      const emp = employees.find(e => e.id === btn.dataset.edit);
      openEmpSheet(emp);
    });
  });
  grid.querySelectorAll("[data-pto]").forEach(btn => {
    btn.addEventListener("click", () => adjustPto(btn.dataset.id, Number(btn.dataset.pto)));
  });
}

async function adjustPto(id, delta) {
  try {
    await updateDoc(doc(db, "employees", id), { pto: increment(delta) });
  } catch (e) {
    toast("Couldn't update PTO — check your connection.");
  }
}

/* ---------------- Employee sheet ---------------- */
function openEmpSheet(emp = null) {
  editingEmpId = emp ? emp.id : null;
  document.getElementById("empSheetTitle").textContent = emp ? "Edit employee" : "Add employee";
  document.getElementById("empName").value = emp ? emp.name : "";
  document.getElementById("empPto").value = emp ? (emp.pto ?? 0) : 10;
  document.getElementById("empDelete").classList.toggle("hidden", !emp);
  document.getElementById("empOverlay").classList.remove("hidden");
}

function closeEmpSheet() {
  document.getElementById("empOverlay").classList.add("hidden");
}

async function saveEmployee() {
  const name = document.getElementById("empName").value.trim();
  const pto = Number(document.getElementById("empPto").value) || 0;
  if (!name) { toast("Enter a name first."); return; }
  try {
    if (editingEmpId) {
      await updateDoc(doc(db, "employees", editingEmpId), { name, pto });
    } else {
      await addDoc(collection(db, "employees"), {
        name, pto,
        counters: { called_off: 0, missed: 0, vacation: 0, late: 0 },
        active: true,
        order: employees.length,
        createdAt: serverTimestamp()
      });
    }
    closeEmpSheet();
    toast("Saved.");
  } catch (e) {
    toast("Couldn't save — check your connection.");
  }
}

async function deleteEmployee() {
  if (!editingEmpId) return;
  if (!confirm("Remove this employee? Their past entries will stay on the calendar.")) return;
  try {
    await updateDoc(doc(db, "employees", editingEmpId), { active: false });
    closeEmpSheet();
    toast("Employee removed.");
  } catch (e) {
    toast("Couldn't remove — check your connection.");
  }
}

/* ---------------- Entry sheet ---------------- */
function renderEmployeeDropdown() {
  const sel = document.getElementById("entryEmployee");
  const prev = sel.value;
  sel.innerHTML = "";
  employees.filter(e => e.active !== false).forEach(emp => {
    const opt = document.createElement("option");
    opt.value = emp.id;
    opt.textContent = emp.name;
    sel.appendChild(opt);
  });
  if (prev) sel.value = prev;
}

function openEntrySheet(dateStr, entry = null) {
  editingEntryId = entry ? entry.id : null;
  editingEntryDate = entry || null;
  document.getElementById("entryTitle").textContent = entry ? "Edit entry" : "New entry";
  document.getElementById("entryDate").value = dateStr;
  document.getElementById("entryNote").value = entry ? (entry.note || "") : "";
  if (entry) document.getElementById("entryEmployee").value = entry.employeeId;
  selectedStatus = entry ? entry.status : null;
  renderStatusChoices();
  document.getElementById("entryDelete").classList.toggle("hidden", !entry);
  document.getElementById("entryOverlay").classList.remove("hidden");
}

function closeEntrySheet() {
  document.getElementById("entryOverlay").classList.add("hidden");
}

function renderStatusChoices() {
  document.querySelectorAll(".status-choice").forEach(el => {
    const isSel = el.dataset.status === selectedStatus;
    el.classList.toggle("selected", isSel);
    el.style.background = isSel ? STATUS[el.dataset.status].tint : "#fff";
  });
}

async function saveEntry() {
  const employeeId = document.getElementById("entryEmployee").value;
  const date = document.getElementById("entryDate").value;
  const note = document.getElementById("entryNote").value.trim();
  if (!employeeId) { toast("Add an employee first."); return; }
  if (!date) { toast("Pick a date."); return; }
  if (!selectedStatus) { toast("Choose a status."); return; }
  const emp = employees.find(e => e.id === employeeId);

  try {
    if (editingEntryId) {
      const old = editingEntryDate;
      // revert old effect on old employee (if different or same)
      if (old.employeeId) {
        await applyCounterDelta(old.employeeId, old.status, -1);
      }
      await applyCounterDelta(employeeId, selectedStatus, 1);
      await updateDoc(doc(db, "entries", editingEntryId), {
        employeeId, employeeName: emp?.name || "", date, status: selectedStatus, note
      });
    } else {
      await addDoc(collection(db, "entries"), {
        employeeId, employeeName: emp?.name || "", date, status: selectedStatus, note,
        createdAt: serverTimestamp()
      });
      await applyCounterDelta(employeeId, selectedStatus, 1);
    }
    closeEntrySheet();
    toast("Saved.");
  } catch (e) {
    console.error(e);
    toast("Couldn't save — check your connection.");
  }
}

async function deleteEntry() {
  if (!editingEntryId || !editingEntryDate) return;
  if (!confirm("Delete this entry?")) return;
  try {
    await applyCounterDelta(editingEntryDate.employeeId, editingEntryDate.status, -1);
    await deleteDoc(doc(db, "entries", editingEntryId));
    closeEntrySheet();
    toast("Entry deleted.");
  } catch (e) {
    toast("Couldn't delete — check your connection.");
  }
}

// dir = +1 to apply, -1 to revert
async function applyCounterDelta(employeeId, status, dir) {
  const meta = STATUS[status];
  if (!meta) return;
  const update = { [`counters.${status}`]: increment(dir) };
  if (meta.deducts) update.pto = increment(-1 * dir);
  await updateDoc(doc(db, "employees", employeeId), update);
}

/* ---------------- CSV export ---------------- */
function exportCSV() {
  const rows = [["Date", "Employee", "Status", "Note"]];
  entries
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach(e => rows.push([e.date, e.employeeName || "", STATUS[e.status]?.label || e.status, (e.note || "").replace(/\n/g, " ")]));
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `attendance-ledger-${fmtDate(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------------- Wire up static UI ---------------- */
function initEntrySheet() {
  document.getElementById("statusChoices").addEventListener("click", e => {
    const el = e.target.closest(".status-choice");
    if (!el) return;
    selectedStatus = el.dataset.status;
    renderStatusChoices();
  });
  document.getElementById("entrySave").addEventListener("click", saveEntry);
  document.getElementById("entryCancel").addEventListener("click", closeEntrySheet);
  document.getElementById("entryDelete").addEventListener("click", deleteEntry);
  document.getElementById("entryOverlay").addEventListener("click", e => {
    if (e.target.id === "entryOverlay") closeEntrySheet();
  });
  document.getElementById("fabAdd").addEventListener("click", () => {
    openEntrySheet(fmtDate(currentView === "day" ? anchorDate : new Date()));
  });
}

function initEmpSheet() {
  document.getElementById("empSave").addEventListener("click", saveEmployee);
  document.getElementById("empCancel").addEventListener("click", closeEmpSheet);
  document.getElementById("empDelete").addEventListener("click", deleteEmployee);
  document.getElementById("empOverlay").addEventListener("click", e => {
    if (e.target.id === "empOverlay") closeEmpSheet();
  });
}

/* ---------------- Boot ---------------- */
async function boot() {
  initLock();
  initTabs();
  initCalendarControls();
  initEntrySheet();
  initEmpSheet();
  document.getElementById("exportBtn").addEventListener("click", exportCSV);

  await authReady;
  await seedIfEmpty();
  listenEmployees();
  listenEntries();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

boot();
