/* PSU Class Performance Analyzer - Firebase Version
   Data is saved in the cloud and works on every device
*/

let records = [];
let currentUser = null;
let gradeChart = null;
let subjectChart = null;
let compareChart = null;

// Wait until Firebase is ready
function waitForFirebase() {
  return new Promise((resolve) => {
    const check = () => {
      if (window.firebaseAuth && window.firebaseDb && window.firebaseModules) {
        resolve();
      } else {
        setTimeout(check, 50);
      }
    };
    check();
  });
}

// ---------- Helpers ----------
function toast(msg, ms = 2800) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), ms);
}

function avg(arr) {
  if (!arr.length) return null;
  return arr.reduce((s, n) => s + n, 0) / arr.length;
}

function formatScore(n) {
  return Number.isInteger(n) ? n.toString() : n.toFixed(1);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// ---------- Grading Scale ----------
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
  const map = {
    "1.00": "Excellent",
    "1.25": "Superior",
    "1.50": "Very Good",
    "1.75": "Good",
    "2.00": "Very Satisfactory",
    "2.25": "High Average",
    "2.50": "Average",
    "2.75": "Fair",
    "3.00": "Passed",
    "4.00": "Conditional",
    "5.00": "Failed"
  };
  return map[g] || "";
}

// ---------- Firebase Data Functions ----------
async function loadRecordsFromCloud() {
  if (!currentUser) return [];
  const { collection, getDocs, query, orderBy } = window.firebaseModules;
  const db = window.firebaseDb;

  try {
    const colRef = collection(db, "users", currentUser.uid, "records");
    const snapshot = await getDocs(colRef);
    const data = [];
    snapshot.forEach((docSnap) => {
      data.push({ id: docSnap.id, ...docSnap.data() });
    });
    return data;
  } catch (err) {
    console.error("Load error:", err);
    toast("Failed to load data from cloud");
    return [];
  }
}

async function saveRecordToCloud(record) {
  if (!currentUser) return;
  const { doc, setDoc } = window.firebaseModules;
  const db = window.firebaseDb;

  try {
    const docRef = doc(db, "users", currentUser.uid, "records", record.id);
    await setDoc(docRef, {
      name: record.name,
      subject: record.subject,
      term: record.term,
      score: record.score,
      grade: record.grade,
      created: record.created || new Date().toISOString()
    });
  } catch (err) {
    console.error("Save error:", err);
    toast("Failed to save to cloud");
  }
}

async function deleteRecordFromCloud(id) {
  if (!currentUser) return;
  const { doc, deleteDoc } = window.firebaseModules;
  const db = window.firebaseDb;

  try {
    await deleteDoc(doc(db, "users", currentUser.uid, "records", id));
  } catch (err) {
    console.error("Delete error:", err);
    toast("Failed to delete from cloud");
  }
}

// ---------- Auth ----------
document.querySelectorAll(".auth-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".auth-tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".auth-form").forEach((f) => f.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(tab.dataset.tab + "-form").classList.add("active");
  });
});

// Register
document.getElementById("register-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim().toLowerCase();
  const pass = document.getElementById("reg-password").value;
  const confirm = document.getElementById("reg-confirm").value;
  const msg = document.getElementById("register-msg");

  if (pass !== confirm) {
    msg.textContent = "Passwords do not match.";
    msg.className = "auth-msg err";
    return;
  }
  if (pass.length < 6) {
    msg.textContent = "Password must be at least 6 characters.";
    msg.className = "auth-msg err";
    return;
  }

  msg.textContent = "Creating account...";
  msg.className = "auth-msg";

  try {
    await waitForFirebase();
    const { createUserWithEmailAndPassword, updateProfile } = window.firebaseModules;
    const userCredential = await createUserWithEmailAndPassword(window.firebaseAuth, email, pass);
    await updateProfile(userCredential.user, { displayName: name });
    msg.textContent = "Account created! You can now login.";
    msg.className = "auth-msg ok";
    document.getElementById("register-form").reset();
    setTimeout(() => {
      document.querySelector('.auth-tab[data-tab="login"]').click();
    }, 1000);
  } catch (err) {
    console.error(err);
    if (err.code === "auth/email-already-in-use") {
      msg.textContent = "Email already registered. Please login.";
    } else {
      msg.textContent = err.message || "Registration failed.";
    }
    msg.className = "auth-msg err";
  }
});

// Login
document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const pass = document.getElementById("login-password").value;
  const msg = document.getElementById("login-msg");

  msg.textContent = "Logging in...";
  msg.className = "auth-msg";

  try {
    await waitForFirebase();
    const { signInWithEmailAndPassword } = window.firebaseModules;
    await signInWithEmailAndPassword(window.firebaseAuth, email, pass);
    // onAuthStateChanged will handle the rest
  } catch (err) {
    console.error(err);
    msg.textContent = "Invalid email or password.";
    msg.className = "auth-msg err";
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
  records = await loadRecordsFromCloud();
  refreshDashboard();
  renderStudentsView();
  populateCompareSelect();
  populateIndividualSelect();
}

async function logout() {
  try {
    await waitForFirebase();
    const { signOut } = window.firebaseModules;
    await signOut(window.firebaseAuth);
  } catch (err) {
    console.error(err);
  }
  currentUser = null;
  records = [];
  document.getElementById("app").classList.add("hidden");
  document.getElementById("auth-screen").style.display = "flex";
  document.getElementById("login-form").reset();
  document.getElementById("login-msg").textContent = "";
  document.getElementById("sidebar").classList.remove("open");
  document.getElementById("sidebar-overlay").classList.remove("open");
}

document.getElementById("logout-btn").addEventListener("click", logout);
document.getElementById("logout-btn-mobile").addEventListener("click", logout);

// Auth state listener
waitForFirebase().then(() => {
  const { onAuthStateChanged } = window.firebaseModules;
  onAuthStateChanged(window.firebaseAuth, (user) => {
    if (user) {
      showApp(user);
    }
  });
});

// ---------- Mobile Menu ----------
const sidebar = document.getElementById("sidebar");
const overlay = document.getElementById("sidebar-overlay");
const menuToggle = document.getElementById("menu-toggle");

menuToggle.addEventListener("click", () => {
  sidebar.classList.toggle("open");
  overlay.classList.toggle("open");
});

overlay.addEventListener("click", () => {
  sidebar.classList.remove("open");
  overlay.classList.remove("open");
});

function goToDashboard() {
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.querySelector('.nav-item[data-view="dashboard"]').classList.add("active");
  document.getElementById("view-dashboard").classList.add("active");
  sidebar.classList.remove("open");
  overlay.classList.remove("open");
  refreshDashboard();
}

document.getElementById("sidebar-logo").addEventListener("click", goToDashboard);
document.getElementById("mobile-logo").addEventListener("click", goToDashboard);

// ---------- Navigation ----------
document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("view-" + btn.dataset.view).classList.add("active");
    sidebar.classList.remove("open");
    overlay.classList.remove("open");

    if (btn.dataset.view === "dashboard") refreshDashboard();
    if (btn.dataset.view === "students") renderStudentsView();
    if (btn.dataset.view === "compare") populateCompareSelect();
    if (btn.dataset.view === "reports") renderReport();
    if (btn.dataset.view === "individual") populateIndividualSelect();
  });
});

// ---------- Score Entry ----------
const form = document.getElementById("score-form");
const formMsg = document.getElementById("form-msg");

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  formMsg.textContent = "";
  formMsg.className = "form-msg";

  const name = document.getElementById("input-name").value.trim();
  const subject = document.getElementById("input-subject").value.trim();
  const term = document.getElementById("input-term").value;
  const score = parseFloat(document.getElementById("input-score").value);

  if (!name || !subject) {
    formMsg.textContent = "Name and subject are required.";
    formMsg.classList.add("err");
    return;
  }
  if (isNaN(score) || score < 0 || score > 100) {
    formMsg.textContent = "Score must be between 0 and 100.";
    formMsg.classList.add("err");
    return;
  }

  const dup = records.find(
    (r) =>
      r.name.toLowerCase() === name.toLowerCase() &&
      r.subject.toLowerCase() === subject.toLowerCase() &&
      r.term === term
  );
  if (dup) {
    formMsg.textContent = "This student already has a score for that subject & term.";
    formMsg.classList.add("err");
    return;
  }

  const grade = scoreToGrade(score);
  const newRecord = {
    id: uid(),
    name,
    subject,
    term,
    score,
    grade,
    created: new Date().toISOString(),
  };

  records.push(newRecord);
  await saveRecordToCloud(newRecord);

  updateSubjectList();
  form.reset();
  formMsg.textContent = `Added ${name} — ${subject} (${term}): ${formatScore(score)} → ${grade}`;
  formMsg.classList.add("ok");
  toast("Score saved to cloud");
  refreshDashboard();
});

document.getElementById("btn-clear-form").addEventListener("click", () => {
  form.reset();
  formMsg.textContent = "";
  formMsg.className = "form-msg";
});

function updateSubjectList() {
  const list = document.getElementById("subject-list");
  const subjects = [...new Set(records.map((r) => r.subject))].sort();
  list.innerHTML = subjects.map((s) => `<option value="${s}">`).join("");

  const filter = document.getElementById("filter-subject");
  const current = filter.value;
  filter.innerHTML =
    `<option value="">All Subjects</option>` +
    subjects.map((s) => `<option value="${s}">${s}</option>`).join("");
  filter.value = current;
}

// ---------- Dashboard ----------
function refreshDashboard() {
  const scores = records.map((r) => r.score);
  const n = records.length;
  document.getElementById("stat-students").textContent = new Set(records.map((r) => r.name.toLowerCase())).size;
  document.getElementById("stat-avg").textContent = n ? formatScore(avg(scores)) : "—";
  document.getElementById("stat-high").textContent = n ? formatScore(Math.max(...scores)) : "—";
  document.getElementById("stat-low").textContent = n ? formatScore(Math.min(...scores)) : "—";

  renderDashTable();
  renderGradeChart();
  renderSubjectChart();
  updateSubjectList();
}

function renderDashTable(filter = "") {
  const tbody = document.querySelector("#dash-table tbody");
  let data = [...records];
  if (filter) {
    const q = filter.toLowerCase();
    data = data.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.term.toLowerCase().includes(q)
    );
  }
  data.sort((a, b) => (b.created || "").localeCompare(a.created || ""));
  tbody.innerHTML = data
    .slice(0, 12)
    .map(
      (r) => `
    <tr>
      <td>${escapeHtml(r.name)}</td>
      <td>${escapeHtml(r.subject)}</td>
      <td>${r.term}</td>
      <td>${formatScore(r.score)}</td>
      <td><span class="grade-badge">${r.grade}</span></td>
      <td><button class="btn-danger" data-del="${r.id}">Delete</button></td>
    </tr>`
    )
    .join("");
}

document.getElementById("dash-search").addEventListener("input", (e) => {
  renderDashTable(e.target.value);
});

document.querySelector("#dash-table tbody").addEventListener("click", async (e) => {
  const id = e.target.dataset.del;
  if (!id) return;
  records = records.filter((r) => r.id !== id);
  await deleteRecordFromCloud(id);
  refreshDashboard();
  toast("Record deleted");
});

// Charts
function renderGradeChart() {
  const counts = {};
  records.forEach((r) => {
    counts[r.grade] = (counts[r.grade] || 0) + 1;
  });
  const labels = Object.keys(counts).sort((a, b) => parseFloat(a) - parseFloat(b));
  const data = labels.map((l) => counts[l]);

  const ctx = document.getElementById("gradeChart").getContext("2d");
  if (gradeChart) gradeChart.destroy();
  gradeChart = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: [
          "#0927D8", "#3d5af1", "#5b7cfa", "#7d9dff",
          "#FFDA27", "#f0c800", "#e0b800", "#d0a800",
          "#0d9f6e", "#d14343", "#999"
        ],
        borderWidth: 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "bottom",
          labels: { color: "#5c6478", font: { family: "Inter", size: 11 } },
        },
      },
    },
  });
}

function renderSubjectChart() {
  const bySub = {};
  records.forEach((r) => {
    if (!bySub[r.subject]) bySub[r.subject] = [];
    bySub[r.subject].push(r.score);
  });
  const labels = Object.keys(bySub).sort();
  const data = labels.map((s) => +(avg(bySub[s])).toFixed(1));
  const ctx = document.getElementById("subjectChart").getContext("2d");
  if (subjectChart) subjectChart.destroy();
  subjectChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Average",
        data,
        backgroundColor: "rgba(9, 39, 216, 0.75)",
        borderRadius: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: { beginAtZero: true, max: 100, ticks: { color: "#5c6478" }, grid: { color: "#eef0f7" } },
        x: { ticks: { color: "#5c6478" }, grid: { display: false } },
      },
      plugins: { legend: { display: false } },
    },
  });
}

// ---------- Students View (Grouped) ----------
function renderStudentsView() {
  const q = document.getElementById("student-search").value.toLowerCase();
  const sub = document.getElementById("filter-subject").value;
  const term = document.getElementById("filter-term").value;

  let data = [...records];
  if (q) data = data.filter((r) => r.name.toLowerCase().includes(q));
  if (sub) data = data.filter((r) => r.subject === sub);
  if (term) data = data.filter((r) => r.term === term);

  const byStudent = {};
  data.forEach((r) => {
    if (!byStudent[r.name]) byStudent[r.name] = [];
    byStudent[r.name].push(r);
  });

  const sortedNames = Object.keys(byStudent).sort((a, b) => a.localeCompare(b));
  const container = document.getElementById("students-container");

  if (sortedNames.length === 0) {
    container.innerHTML = `<p class="placeholder-text">No student records found.</p>`;
    return;
  }

  let html = "";
  let num = 1;

  sortedNames.forEach((name) => {
    const entries = byStudent[name].sort((a, b) =>
      a.subject.localeCompare(b.subject) || a.term.localeCompare(b.term)
    );

    html += `
      <div class="student-block">
        <div class="student-block-header">
          <span class="student-num">${num}</span>
          ${escapeHtml(name)}
          <span style="margin-left:auto;font-size:0.8rem;opacity:0.85">${entries.length} entr${entries.length > 1 ? "ies" : "y"}</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Subject</th>
                <th>Term</th>
                <th>Score</th>
                <th>Grade</th>
                <th>Remarks</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${entries
                .map(
                  (r) => `
                <tr>
                  <td>${escapeHtml(r.subject)}</td>
                  <td>${r.term}</td>
                  <td>${formatScore(r.score)}</td>
                  <td><span class="grade-badge">${r.grade}</span></td>
                  <td>${gradeLabel(r.grade)}</td>
                  <td><button class="btn-danger" data-del="${r.id}">Delete</button></td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>`;
    num++;
  });

  container.innerHTML = html;
}

["student-search", "filter-subject", "filter-term"].forEach((id) => {
  const el = document.getElementById(id);
  el.addEventListener("input", renderStudentsView);
  el.addEventListener("change", renderStudentsView);
});

document.getElementById("students-container").addEventListener("click", async (e) => {
  const id = e.target.dataset.del;
  if (!id) return;
  records = records.filter((r) => r.id !== id);
  await deleteRecordFromCloud(id);
  renderStudentsView();
  refreshDashboard();
  toast("Record deleted");
});

// ---------- Export CSV ----------
document.getElementById("btn-export-csv").addEventListener("click", () => {
  if (records.length === 0) {
    toast("No data to export");
    return;
  }

  const headers = ["Student Name", "Subject", "Term", "Score", "Grade", "Remarks"];
  const rows = records
    .sort((a, b) => a.name.localeCompare(b.name) || a.subject.localeCompare(b.subject))
    .map((r) => [
      `"${r.name.replace(/"/g, '""')}"`,
      `"${r.subject.replace(/"/g, '""')}"`,
      r.term,
      r.score,
      r.grade,
      `"${gradeLabel(r.grade)}"`
    ].join(","));

  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `PSU_Class_Records_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast("CSV exported successfully");
});

// ---------- Term Compare ----------
function populateCompareSelect() {
  const sel = document.getElementById("compare-student");
  const names = [...new Set(records.map((r) => r.name))].sort((a, b) => a.localeCompare(b));
  const current = sel.value;
  sel.innerHTML =
    `<option value="">Choose student...</option>` +
    names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  if (names.includes(current)) sel.value = current;
  else renderCompare(null);
}

document.getElementById("compare-student").addEventListener("change", (e) => {
  renderCompare(e.target.value || null);
});

function renderCompare(name) {
  const summary = document.getElementById("compare-summary");
  if (!name) {
    if (compareChart) { compareChart.destroy(); compareChart = null; }
    summary.innerHTML = "<p style='color:var(--text-dim)'>Select a student to compare terms.</p>";
    return;
  }

  const studentRecs = records.filter((r) => r.name === name);
  const byTerm = {};
  studentRecs.forEach((r) => {
    if (!byTerm[r.term]) byTerm[r.term] = [];
    byTerm[r.term].push(r.score);
  });
  const termOrder = ["Term 1", "Term 2", "Term 3", "Final"];
  const labels = termOrder.filter((t) => byTerm[t]);
  const data = labels.map((t) => +(avg(byTerm[t])).toFixed(1));

  const ctx = document.getElementById("compareChart").getContext("2d");
  if (compareChart) compareChart.destroy();
  compareChart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [{
        label: name,
        data,
        borderColor: "#0927D8",
        backgroundColor: "rgba(9, 39, 216, 0.12)",
        fill: true,
        tension: 0.35,
        pointRadius: 6,
        pointBackgroundColor: "#FFDA27",
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: { beginAtZero: true, max: 100, ticks: { color: "#5c6478" }, grid: { color: "#eef0f7" } },
        x: { ticks: { color: "#5c6478" }, grid: { color: "#eef0f7" } },
      },
      plugins: { legend: { display: false } },
    },
  });

  let html = `<h3>${escapeHtml(name)}</h3>`;
  labels.forEach((t, i) => {
    const prev = i > 0 ? data[i - 1] : null;
    let delta = "";
    if (prev !== null) {
      const d = data[i] - prev;
      const cls = d >= 0 ? "delta-up" : "delta-down";
      delta = `<span class="${cls}">${d >= 0 ? "+" : ""}${d.toFixed(1)}</span>`;
    }
    html += `<div class="row"><span>${t}</span><span>${data[i]} ${delta}</span></div>`;
  });
  if (data.length >= 2) {
    const trend = data[data.length - 1] - data[0];
    html += `<div class="row" style="margin-top:0.6rem"><span>Overall change</span>
      <span class="${trend >= 0 ? "delta-up" : "delta-down"}">${trend >= 0 ? "+" : ""}${trend.toFixed(1)}</span></div>`;
  }
  summary.innerHTML = html;
}

// ---------- Class Report ----------
function renderReport() {
  document.getElementById("report-date").textContent =
    "Generated " + new Date().toLocaleString();

  const scores = records.map((r) => r.score);
  const n = records.length;
  const students = new Set(records.map((r) => r.name.toLowerCase())).size;

  document.getElementById("report-stats").innerHTML = `
    <div class="rs"><span>Students</span><strong>${students}</strong></div>
    <div class="rs"><span>Entries</span><strong>${n}</strong></div>
    <div class="rs"><span>Class Avg</span><strong>${n ? formatScore(avg(scores)) : "—"}</strong></div>
    <div class="rs"><span>Highest</span><strong>${n ? formatScore(Math.max(...scores)) : "—"}</strong></div>
    <div class="rs"><span>Lowest</span><strong>${n ? formatScore(Math.min(...scores)) : "—"}</strong></div>
  `;

  const byStudent = {};
  records.forEach((r) => {
    if (!byStudent[r.name]) byStudent[r.name] = [];
    byStudent[r.name].push(r);
  });

  const sortedNames = Object.keys(byStudent).sort((a, b) => a.localeCompare(b));
  let html = "";
  let num = 1;

  sortedNames.forEach((name) => {
    const entries = byStudent[name].sort((a, b) =>
      a.subject.localeCompare(b.subject) || a.term.localeCompare(b.term)
    );

    html += `
      <div class="student-block">
        <div class="student-block-header">
          <span class="student-num">${num}</span>
          ${escapeHtml(name)}
        </div>
        <table>
          <thead>
            <tr>
              <th>Subject</th>
              <th>Term</th>
              <th>Score</th>
              <th>Grade</th>
              <th>Remarks</th>
            </tr>
          </thead>
          <tbody>
            ${entries
              .map(
                (r) => `
              <tr>
                <td>${escapeHtml(r.subject)}</td>
                <td>${r.term}</td>
                <td>${formatScore(r.score)}</td>
                <td><strong>${r.grade}</strong></td>
                <td>${gradeLabel(r.grade)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;
    num++;
  });

  document.getElementById("report-table-container").innerHTML =
    html || "<p class='placeholder-text'>No records yet.</p>";
}

document.getElementById("btn-print").addEventListener("click", () => {
  window.print();
});

// ---------- Individual Report ----------
function populateIndividualSelect() {
  const sel = document.getElementById("individual-student");
  const names = [...new Set(records.map((r) => r.name))].sort((a, b) => a.localeCompare(b));
  const current = sel.value;
  sel.innerHTML =
    `<option value="">Choose student...</option>` +
    names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  if (names.includes(current)) sel.value = current;
}

document.getElementById("individual-student").addEventListener("change", (e) => {
  renderIndividualReport(e.target.value || null);
});

function renderIndividualReport(name) {
  const container = document.getElementById("individual-report");
  if (!name) {
    container.innerHTML = `<p class="placeholder-text">Select a student to view their individual report.</p>`;
    return;
  }

  const entries = records
    .filter((r) => r.name === name)
    .sort((a, b) => a.subject.localeCompare(b.subject) || a.term.localeCompare(b.term));

  const scores = entries.map((r) => r.score);
  const average = avg(scores);

  let html = `
    <div class="report-header">
      <h1 class="student-title">${escapeHtml(name)}</h1>
      <p>Individual Performance Report • ${new Date().toLocaleDateString()}</p>
    </div>
    <div class="report-stats">
      <div class="rs"><span>Subjects</span><strong>${new Set(entries.map(e => e.subject)).size}</strong></div>
      <div class="rs"><span>Entries</span><strong>${entries.length}</strong></div>
      <div class="rs"><span>Average</span><strong>${average ? formatScore(average) : "—"}</strong></div>
      <div class="rs"><span>Highest</span><strong>${scores.length ? formatScore(Math.max(...scores)) : "—"}</strong></div>
      <div class="rs"><span>Lowest</span><strong>${scores.length ? formatScore(Math.min(...scores)) : "—"}</strong></div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Subject</th>
          <th>Term</th>
          <th>Score</th>
          <th>Grade</th>
          <th>Remarks</th>
        </tr>
      </thead>
      <tbody>
        ${entries
          .map(
            (r) => `
          <tr>
            <td>${escapeHtml(r.subject)}</td>
            <td>${r.term}</td>
            <td>${formatScore(r.score)}</td>
            <td><strong>${r.grade}</strong></td>
            <td>${gradeLabel(r.grade)}</td>
          </tr>`
          )
          .join("")}
      </tbody>
    </table>
    <div class="report-footer">
      <p>Pangasinan State University • Class Performance Analyzer</p>
    </div>`;

  container.innerHTML = html;
}

document.getElementById("btn-print-individual").addEventListener("click", () => {
  const name = document.getElementById("individual-student").value;
  if (!name) {
    toast("Please select a student first");
    return;
  }
  window.print();
});
