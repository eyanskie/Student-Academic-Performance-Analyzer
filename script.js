/* AetherGrade - Offline-friendly + Section + Term separation + Rankings */
let records = [];
let currentUser = null;
let gradeChart = null, subjectChart = null, compareChart = null;
const LOCAL_KEY = "aethergrade_records_v3";

function waitForFirebase() {
  return new Promise(resolve => {
    const check = () => window.firebaseAuth && window.firebaseDb && window.firebaseModules ? resolve() : setTimeout(check, 40);
    check();
  });
}

function toast(msg, ms = 2800) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), ms);
}
function avg(a) { return a.length ? a.reduce((s, n) => s + n, 0) / a.length : null; }
function formatScore(n) { return Number.isInteger(n) ? String(n) : n.toFixed(1); }
function escapeHtml(s) { return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function scoreToGrade(score) {
  if (score >= 96) return "1.00";
  if (score >= 94) return "1.25";
  if (score >= 91) return "1.50";
  if (score >= 89) return "1.75";
  if (score >= 86) return "2.00";
  if (score >= 83) return "2.25";
  if (score >= 80) return "2.50";
  if (score >= 77) return "2.75";
  if (score >= 75) return "3.00";
  if (score >= 70) return "4.00";
  return "5.00";
}
function gradeLabel(g) {
  const m = {"1.00":"Excellent","1.25":"Superior","1.50":"Very Good","1.75":"Good","2.00":"Very Satisfactory","2.25":"High Average","2.50":"Average","2.75":"Fair","3.00":"Passed","4.00":"Conditional","5.00":"Failed"};
  return m[g] || "";
}

/* ---------- Local + Cloud Storage ---------- */
function saveLocal() {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(records)); } catch(e) {}
}
function loadLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

async function loadFromCloud() {
  if (!currentUser) return [];
  const { collection, getDocs } = window.firebaseModules;
  try {
    const snap = await getDocs(collection(window.firebaseDb, "users", currentUser.uid, "records"));
    const data = [];
    snap.forEach(d => data.push({ id: d.id, ...d.data() }));
    return data;
  } catch (e) {
    console.warn("Cloud load failed, using local", e);
    return loadLocal();
  }
}

async function saveToCloud(record) {
  if (!currentUser) return;
  const { doc, setDoc } = window.firebaseModules;
  try {
    await setDoc(doc(window.firebaseDb, "users", currentUser.uid, "records", record.id), {
      name: record.name, section: record.section || "", subject: record.subject,
      term: record.term, score: record.score, grade: record.grade,
      created: record.created || new Date().toISOString()
    });
  } catch (e) { console.warn("Cloud save failed", e); }
}

async function deleteFromCloud(id) {
  if (!currentUser) return;
  try {
    await window.firebaseModules.deleteDoc(window.firebaseModules.doc(window.firebaseDb, "users", currentUser.uid, "records", id));
  } catch (e) { console.warn("Cloud delete failed", e); }
}

/* ---------- Auth ---------- */
document.querySelectorAll(".auth-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".auth-tab").forEach(t => t.classList.remove("active"));
    document.querySelectorAll(".auth-form").forEach(f => f.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(tab.dataset.tab + "-form").classList.add("active");
  });
});

document.getElementById("register-form").addEventListener("submit", async e => {
  e.preventDefault();
  const name = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim().toLowerCase();
  const pass = document.getElementById("reg-password").value;
  const confirm = document.getElementById("reg-confirm").value;
  const msg = document.getElementById("register-msg");
  if (pass !== confirm) { msg.textContent = "Passwords do not match."; msg.className = "auth-msg err"; return; }
  if (pass.length < 6) { msg.textContent = "Password min 6 characters."; msg.className = "auth-msg err"; return; }
  msg.textContent = "Creating account..."; msg.className = "auth-msg";
  try {
    await waitForFirebase();
    const { createUserWithEmailAndPassword, updateProfile } = window.firebaseModules;
    const cred = await createUserWithEmailAndPassword(window.firebaseAuth, email, pass);
    await updateProfile(cred.user, { displayName: name });
    msg.textContent = "Account created! You can login."; msg.className = "auth-msg ok";
    document.getElementById("register-form").reset();
    setTimeout(() => document.querySelector('.auth-tab[data-tab="login"]').click(), 900);
  } catch (err) {
    msg.textContent = err.code === "auth/email-already-in-use" ? "Email already registered." : (err.message || "Failed");
    msg.className = "auth-msg err";
  }
});

document.getElementById("login-form").addEventListener("submit", async e => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const pass = document.getElementById("login-password").value;
  const msg = document.getElementById("login-msg");
  msg.textContent = "Logging in..."; msg.className = "auth-msg";
  try {
    await waitForFirebase();
    await window.firebaseModules.signInWithEmailAndPassword(window.firebaseAuth, email, pass);
  } catch (err) {
    msg.textContent = "Invalid email or password."; msg.className = "auth-msg err";
  }
});

function showApp(user) {
  currentUser = user;
  document.getElementById("auth-screen").style.display = "none";
  document.getElementById("app").classList.remove("hidden");
  document.getElementById("current-user").textContent = user.displayName || user.email;
  loadAndRefresh();
}

async function loadAndRefresh() {
  // Prefer cloud, fallback to local
  let cloud = [];
  try { cloud = await loadFromCloud(); } catch {}
  const local = loadLocal();
  // Merge: prefer longer list or cloud if available
  records = cloud.length >= local.length ? cloud : local;
  if (cloud.length < local.length && local.length) {
    // push local to cloud
    for (const r of local) await saveToCloud(r);
    records = local;
  }
  saveLocal();
  refreshAll();
}

function refreshAll() {
  updateSectionLists();
  updateSubjectList();
  refreshDashboard();
  renderStudentsView();
  renderRankings();
  populateCompareSelect();
  populateIndividualSelect();
}

async function logout() {
  try {
    await waitForFirebase();
    await window.firebaseModules.signOut(window.firebaseAuth);
  } catch {}
  currentUser = null;
  document.getElementById("app").classList.add("hidden");
  document.getElementById("auth-screen").style.display = "flex";
  document.getElementById("login-form").reset();
  document.getElementById("login-msg").textContent = "";
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebar-overlay").classList.remove("open");
}

document.getElementById("logout-btn").addEventListener("click", logout);
document.getElementById("logout-btn-mobile").addEventListener("click", logout);

waitForFirebase().then(() => {
  window.firebaseModules.onAuthStateChanged(window.firebaseAuth, user => {
    if (user) showApp(user);
  });
});

/* ---------- Navigation ---------- */
const sidebar = document.getElementById("sidebar");
const overlay = document.getElementById("sidebar-overlay");
document.getElementById("menu-toggle").addEventListener("click", () => {
  sidebar.classList.toggle("open"); overlay.classList.toggle("open");
});
overlay.addEventListener("click", () => { sidebar.classList.remove("open"); overlay.classList.remove("open"); });

function goDashboard() {
  document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.querySelector('.nav-item[data-view="dashboard"]').classList.add("active");
  document.getElementById("view-dashboard").classList.add("active");
  sidebar.classList.remove("open"); overlay.classList.remove("open");
  refreshDashboard();
}
document.getElementById("sidebar-logo").addEventListener("click", goDashboard);
document.getElementById("mobile-logo").addEventListener("click", goDashboard);

document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("view-" + btn.dataset.view).classList.add("active");
    sidebar.classList.remove("open"); overlay.classList.remove("open");
    if (btn.dataset.view === "dashboard") refreshDashboard();
    if (btn.dataset.view === "students") renderStudentsView();
    if (btn.dataset.view === "rankings") renderRankings();
    if (btn.dataset.view === "compare") populateCompareSelect();
    if (btn.dataset.view === "reports") renderReport();
    if (btn.dataset.view === "individual") populateIndividualSelect();
  });
});

/* ---------- Helpers for filters ---------- */
function filteredRecords(termSel, sectionSel) {
  let data = [...records];
  const term = termSel ? termSel.value : "";
  const section = sectionSel ? sectionSel.value : "";
  if (term) data = data.filter(r => r.term === term);
  if (section) data = data.filter(r => (r.section || "") === section);
  return data;
}

function updateSectionLists() {
  const sections = [...new Set(records.map(r => r.section).filter(Boolean))].sort();
  ["dash-section", "filter-section", "rank-section", "report-section", "section-list"].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.tagName === "DATALIST") {
      el.innerHTML = sections.map(s => `<option value="${escapeHtml(s)}">`).join("");
    } else {
      const cur = el.value;
      el.innerHTML = `<option value="">All Sections</option>` + sections.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
      el.value = cur;
    }
  });
}

function updateSubjectList() {
  const subjects = [...new Set(records.map(r => r.subject))].sort();
  document.getElementById("subject-list").innerHTML = subjects.map(s => `<option value="${escapeHtml(s)}">`).join("");
}

/* ---------- Score Entry ---------- */
const form = document.getElementById("score-form");
const formMsg = document.getElementById("form-msg");

// Remember last section & term
const lastSection = localStorage.getItem("last_section") || "";
const lastTerm = localStorage.getItem("last_term") || "Term 1";
if (lastSection) document.getElementById("input-section").value = lastSection;
document.getElementById("input-term").value = lastTerm;

form.addEventListener("submit", async e => {
  e.preventDefault();
  formMsg.textContent = ""; formMsg.className = "form-msg";
  const section = document.getElementById("input-section").value.trim();
  const name = document.getElementById("input-name").value.trim();
  const subject = document.getElementById("input-subject").value.trim();
  const term = document.getElementById("input-term").value;
  const score = parseFloat(document.getElementById("input-score").value);

  if (!section || !name || !subject) {
    formMsg.textContent = "Section, Name and Subject are required."; formMsg.classList.add("err"); return;
  }
  if (isNaN(score) || score < 0 || score > 100) {
    formMsg.textContent = "Score must be 0–100."; formMsg.classList.add("err"); return;
  }
  const dup = records.find(r =>
    r.name.toLowerCase() === name.toLowerCase() &&
    r.subject.toLowerCase() === subject.toLowerCase() &&
    r.term === term &&
    (r.section || "").toLowerCase() === section.toLowerCase()
  );
  if (dup) {
    formMsg.textContent = "This student already has a score for that subject & term."; formMsg.classList.add("err"); return;
  }

  const grade = scoreToGrade(score);
  const rec = { id: uid(), name, section, subject, term, score, grade, created: new Date().toISOString() };
  records.push(rec);
  saveLocal();
  await saveToCloud(rec);

  // Remember for next entry
  localStorage.setItem("last_section", section);
  localStorage.setItem("last_term", term);

  // Keep section & term, clear name/subject/score for faster entry
  document.getElementById("input-name").value = "";
  document.getElementById("input-subject").value = "";
  document.getElementById("input-score").value = "";
  document.getElementById("input-name").focus();

  formMsg.textContent = `Added ${name} (${section}) — ${subject} ${term}: ${formatScore(score)} → ${grade}`;
  formMsg.classList.add("ok");
  toast("Score saved");
  refreshAll();
});

document.getElementById("btn-clear-form").addEventListener("click", () => {
  form.reset(); formMsg.textContent = ""; formMsg.className = "form-msg";
});

/* ---------- Dashboard ---------- */
function refreshDashboard() {
  const data = filteredRecords(document.getElementById("dash-term"), document.getElementById("dash-section"));
  const scores = data.map(r => r.score);
  const n = data.length;
  document.getElementById("stat-students").textContent = new Set(data.map(r => r.name.toLowerCase())).size;
  document.getElementById("stat-avg").textContent = n ? formatScore(avg(scores)) : "—";
  document.getElementById("stat-high").textContent = n ? formatScore(Math.max(...scores)) : "—";
  document.getElementById("stat-low").textContent = n ? formatScore(Math.min(...scores)) : "—";
  renderGradeChart(data);
  renderSubjectChart(data);
}
["dash-term", "dash-section"].forEach(id => {
  document.getElementById(id).addEventListener("change", refreshDashboard);
});

function renderGradeChart(data) {
  const counts = {};
  data.forEach(r => { counts[r.grade] = (counts[r.grade] || 0) + 1; });
  const labels = Object.keys(counts).sort((a,b) => parseFloat(a) - parseFloat(b));
  const ctx = document.getElementById("gradeChart").getContext("2d");
  if (gradeChart) gradeChart.destroy();
  gradeChart = new Chart(ctx, {
    type: "doughnut",
    data: { labels, datasets: [{ data: labels.map(l => counts[l]), backgroundColor: ["#0927D8","#3d5af1","#5b7cfa","#7d9dff","#FFDA27","#f0c800","#e0b800","#d0a800","#0d9f6e","#d14343","#999"], borderWidth: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { color: "#5c6478", font: { size: 11 } } } } }
  });
}
function renderSubjectChart(data) {
  const bySub = {};
  data.forEach(r => { if (!bySub[r.subject]) bySub[r.subject] = []; bySub[r.subject].push(r.score); });
  const labels = Object.keys(bySub).sort();
  const ctx = document.getElementById("subjectChart").getContext("2d");
  if (subjectChart) subjectChart.destroy();
  subjectChart = new Chart(ctx, {
    type: "bar",
    data: { labels, datasets: [{ label: "Average", data: labels.map(s => +avg(bySub[s]).toFixed(1)), backgroundColor: "rgba(9,39,216,0.75)", borderRadius: 6 }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100 }, x: { grid: { display: false } } }, plugins: { legend: { display: false } } }
  });
}

/* ---------- Students View (by Section + Term) ---------- */
function renderStudentsView() {
  const term = document.getElementById("filter-term").value;
  const section = document.getElementById("filter-section").value;
  const q = document.getElementById("student-search").value.toLowerCase();
  let data = filteredRecords(document.getElementById("filter-term"), document.getElementById("filter-section"));
  if (q) data = data.filter(r => r.name.toLowerCase().includes(q));

  // Group by Section then by Student
  const bySection = {};
  data.forEach(r => {
    const sec = r.section || "No Section";
    if (!bySection[sec]) bySection[sec] = {};
    if (!bySection[sec][r.name]) bySection[sec][r.name] = [];
    bySection[sec][r.name].push(r);
  });

  const container = document.getElementById("students-container");
  const secNames = Object.keys(bySection).sort();
  if (!secNames.length) {
    container.innerHTML = `<p class="placeholder-text">No records found. Try changing the Term or Section filter.</p>`;
    return;
  }

  let html = "";
  secNames.forEach(sec => {
    html += `<div class="term-section-title">Section: ${escapeHtml(sec)}</div>`;
    const students = Object.keys(bySection[sec]).sort((a,b) => a.localeCompare(b));
    let num = 1;
    students.forEach(name => {
      const entries = bySection[sec][name].sort((a,b) => a.subject.localeCompare(b.subject) || a.term.localeCompare(b.term));
      html += `<div class="student-block">
        <div class="student-block-header">
          <span class="student-num">${num}</span> ${escapeHtml(name)}
          <span style="margin-left:auto;font-size:0.78rem;opacity:0.85">${entries.length} entr${entries.length>1?"ies":"y"}</span>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Subject</th><th>Term</th><th>Score</th><th>Grade</th><th>Remarks</th><th></th></tr></thead>
          <tbody>
            ${entries.map(r => `<tr>
              <td>${escapeHtml(r.subject)}</td><td>${r.term}</td><td>${formatScore(r.score)}</td>
              <td><span class="grade-badge">${r.grade}</span></td><td>${gradeLabel(r.grade)}</td>
              <td><button class="btn-danger" data-del="${r.id}">Delete</button></td>
            </tr>`).join("")}
          </tbody>
        </table></div>
      </div>`;
      num++;
    });
  });
  container.innerHTML = html;
}

["filter-term", "filter-section", "student-search"].forEach(id => {
  const el = document.getElementById(id);
  el.addEventListener("input", renderStudentsView);
  el.addEventListener("change", renderStudentsView);
});

document.getElementById("students-container").addEventListener("click", async e => {
  const id = e.target.dataset.del;
  if (!id) return;
  records = records.filter(r => r.id !== id);
  saveLocal();
  await deleteFromCloud(id);
  renderStudentsView();
  refreshDashboard();
  toast("Deleted");
});

/* ---------- Rankings ---------- */
function renderRankings() {
  const data = filteredRecords(document.getElementById("rank-term"), document.getElementById("rank-section"));
  // Average per student
  const byStudent = {};
  data.forEach(r => {
    if (!byStudent[r.name]) byStudent[r.name] = [];
    byStudent[r.name].push(r.score);
  });
  const ranked = Object.keys(byStudent).map(name => ({
    name,
    average: avg(byStudent[name]),
    count: byStudent[name].length,
    grade: scoreToGrade(avg(byStudent[name]))
  })).sort((a, b) => b.average - a.average);

  const container = document.getElementById("rankings-container");
  if (!ranked.length) {
    container.innerHTML = `<p class="placeholder-text">No data for ranking. Select Term / Section or add scores first.</p>`;
    return;
  }

  let html = `<div class="rank-block"><div class="rank-header">Rankings</div>`;
  ranked.forEach((s, i) => {
    const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : "";
    html += `<div class="rank-row">
      <div class="rank-pos">${i + 1}</div>
      <div class="rank-name">${medal} ${escapeHtml(s.name)}</div>
      <div class="rank-avg">${formatScore(s.average)}</div>
      <span class="grade-badge rank-grade">${s.grade}</span>
    </div>`;
  });
  html += `</div>`;
  container.innerHTML = html;
}
["rank-term", "rank-section"].forEach(id => {
  document.getElementById(id).addEventListener("change", renderRankings);
});

/* ---------- Export CSV ---------- */
document.getElementById("btn-export-csv").addEventListener("click", () => {
  if (!records.length) { toast("No data"); return; }
  const headers = ["Section","Student Name","Subject","Term","Score","Grade","Remarks"];
  const rows = records.sort((a,b) => (a.section||"").localeCompare(b.section||"") || a.name.localeCompare(b.name))
    .map(r => [`"${r.section||""}"`,`"${r.name}"`,`"${r.subject}"`,r.term,r.score,r.grade,`"${gradeLabel(r.grade)}"`].join(","));
  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `PSU_Records_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  toast("CSV exported");
});

/* ---------- Term Compare ---------- */
function populateCompareSelect() {
  const sel = document.getElementById("compare-student");
  const names = [...new Set(records.map(r => r.name))].sort((a,b) => a.localeCompare(b));
  const cur = sel.value;
  sel.innerHTML = `<option value="">Choose student...</option>` + names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  if (names.includes(cur)) sel.value = cur; else renderCompare(null);
}
document.getElementById("compare-student").addEventListener("change", e => renderCompare(e.target.value || null));

function renderCompare(name) {
  const summary = document.getElementById("compare-summary");
  if (!name) {
    if (compareChart) { compareChart.destroy(); compareChart = null; }
    summary.innerHTML = "<p style='color:var(--text-dim)'>Select a student</p>";
    return;
  }
  const studentRecs = records.filter(r => r.name === name);
  const byTerm = {};
  studentRecs.forEach(r => { if (!byTerm[r.term]) byTerm[r.term] = []; byTerm[r.term].push(r.score); });
  const termOrder = ["Term 1", "Term 2", "Final"];
  const labels = termOrder.filter(t => byTerm[t]);
  const data = labels.map(t => +avg(byTerm[t]).toFixed(1));
  const ctx = document.getElementById("compareChart").getContext("2d");
  if (compareChart) compareChart.destroy();
  compareChart = new Chart(ctx, {
    type: "line",
    data: { labels, datasets: [{ label: name, data, borderColor: "#0927D8", backgroundColor: "rgba(9,39,216,0.12)", fill: true, tension: 0.35, pointRadius: 6, pointBackgroundColor: "#FFDA27" }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100 } }, plugins: { legend: { display: false } } }
  });
  let html = `<h3>${escapeHtml(name)}</h3>`;
  labels.forEach((t, i) => {
    let delta = "";
    if (i > 0) {
      const d = data[i] - data[i-1];
      delta = `<span class="${d>=0?"delta-up":"delta-down"}">${d>=0?"+":""}${d.toFixed(1)}</span>`;
    }
    html += `<div class="row"><span>${t}</span><span>${data[i]} ${delta}</span></div>`;
  });
  summary.innerHTML = html;
}

/* ---------- Class Report (separated by Term) ---------- */
function renderReport() {
  document.getElementById("report-date").textContent = "Generated " + new Date().toLocaleString();
  const termFilter = document.getElementById("report-term").value;
  const sectionFilter = document.getElementById("report-section").value;
  let data = [...records];
  if (termFilter) data = data.filter(r => r.term === termFilter);
  if (sectionFilter) data = data.filter(r => (r.section || "") === sectionFilter);

  const scores = data.map(r => r.score);
  const n = data.length;
  const students = new Set(data.map(r => r.name.toLowerCase())).size;
  document.getElementById("report-stats").innerHTML = `
    <div class="rs"><span>Students</span><strong>${students}</strong></div>
    <div class="rs"><span>Entries</span><strong>${n}</strong></div>
    <div class="rs"><span>Average</span><strong>${n ? formatScore(avg(scores)) : "—"}</strong></div>
    <div class="rs"><span>Highest</span><strong>${n ? formatScore(Math.max(...scores)) : "—"}</strong></div>
    <div class="rs"><span>Lowest</span><strong>${n ? formatScore(Math.min(...scores)) : "—"}</strong></div>`;

  // Group by Term → Section → Student
  const byTerm = {};
  data.forEach(r => {
    if (!byTerm[r.term]) byTerm[r.term] = {};
    const sec = r.section || "No Section";
    if (!byTerm[r.term][sec]) byTerm[r.term][sec] = {};
    if (!byTerm[r.term][sec][r.name]) byTerm[r.term][sec][r.name] = [];
    byTerm[r.term][sec][r.name].push(r);
  });

  const termOrder = ["Term 1", "Term 2", "Final"];
  let html = "";
  termOrder.forEach(term => {
    if (!byTerm[term]) return;
    html += `<div class="term-section-title">${term}</div>`;
    const secs = Object.keys(byTerm[term]).sort();
    secs.forEach(sec => {
      html += `<p style="font-weight:600;color:var(--psu-blue);margin:0.6rem 0 0.4rem">Section: ${escapeHtml(sec)}</p>`;
      const names = Object.keys(byTerm[term][sec]).sort((a,b) => a.localeCompare(b));
      let num = 1;
      names.forEach(name => {
        const entries = byTerm[term][sec][name].sort((a,b) => a.subject.localeCompare(b.subject));
        html += `<div class="student-block">
          <div class="student-block-header"><span class="student-num">${num}</span> ${escapeHtml(name)}</div>
          <table><thead><tr><th>Subject</th><th>Score</th><th>Grade</th><th>Remarks</th></tr></thead>
          <tbody>${entries.map(r => `<tr>
            <td>${escapeHtml(r.subject)}</td><td>${formatScore(r.score)}</td>
            <td><strong>${r.grade}</strong></td><td>${gradeLabel(r.grade)}</td>
          </tr>`).join("")}</tbody></table>
        </div>`;
        num++;
      });
    });
  });
  document.getElementById("report-table-container").innerHTML = html || "<p class='placeholder-text'>No records for the selected filters.</p>";
}
["report-term", "report-section"].forEach(id => {
  document.getElementById(id).addEventListener("change", renderReport);
});
document.getElementById("btn-print").addEventListener("click", () => window.print());

/* ---------- Individual Report ---------- */
function populateIndividualSelect() {
  const sel = document.getElementById("individual-student");
  const names = [...new Set(records.map(r => r.name))].sort((a,b) => a.localeCompare(b));
  const cur = sel.value;
  sel.innerHTML = `<option value="">Choose student...</option>` + names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  if (names.includes(cur)) sel.value = cur;
}
document.getElementById("individual-student").addEventListener("change", e => renderIndividualReport(e.target.value || null));

function renderIndividualReport(name) {
  const container = document.getElementById("individual-report");
  if (!name) { container.innerHTML = `<p class="placeholder-text">Select a student</p>`; return; }
  const entries = records.filter(r => r.name === name).sort((a,b) => a.term.localeCompare(b.term) || a.subject.localeCompare(b.subject));
  const scores = entries.map(r => r.score);
  const average = avg(scores);
  container.innerHTML = `
    <div class="report-header"><h1>${escapeHtml(name)}</h1>
      <p>Individual Report • ${new Date().toLocaleDateString()}</p></div>
    <div class="report-stats">
      <div class="rs"><span>Entries</span><strong>${entries.length}</strong></div>
      <div class="rs"><span>Average</span><strong>${average ? formatScore(average) : "—"}</strong></div>
      <div class="rs"><span>Highest</span><strong>${scores.length ? formatScore(Math.max(...scores)) : "—"}</strong></div>
      <div class="rs"><span>Lowest</span><strong>${scores.length ? formatScore(Math.min(...scores)) : "—"}</strong></div>
    </div>
    <table><thead><tr><th>Section</th><th>Subject</th><th>Term</th><th>Score</th><th>Grade</th><th>Remarks</th></tr></thead>
    <tbody>${entries.map(r => `<tr>
      <td>${escapeHtml(r.section||"")}</td><td>${escapeHtml(r.subject)}</td><td>${r.term}</td>
      <td>${formatScore(r.score)}</td><td><strong>${r.grade}</strong></td><td>${gradeLabel(r.grade)}</td>
    </tr>`).join("")}</tbody></table>
    <div class="report-footer"><p>Pangasinan State University • Class Performance Analyzer</p></div>`;
}
document.getElementById("btn-print-individual").addEventListener("click", () => {
  if (!document.getElementById("individual-student").value) { toast("Select a student first"); return; }
  window.print();
});
