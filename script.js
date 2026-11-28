/* AetherGrade — Student Performance System
   Covers: minimal → intermediate → advanced extensions
*/

const STORAGE_KEY = "aethergrade_records_v1";

// ---------- State ----------
let records = loadRecords();
let gradeChart = null;
let subjectChart = null;
let compareChart = null;
let currentSort = { key: "name", dir: 1 };

// ---------- Utilities ----------
function loadRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveRecords() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function classifyGrade(score) {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

function toast(msg, ms = 2600) {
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

// ---------- Navigation ----------
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("view-" + btn.dataset.view).classList.add("active");
    if (btn.dataset.view === "dashboard") refreshDashboard();
    if (btn.dataset.view === "students") renderStudentsTable();
    if (btn.dataset.view === "compare") populateCompareSelect();
    if (btn.dataset.view === "reports") renderReport();
  });
});

// ---------- Score Entry (Minimal + Intermediate) ----------
const form = document.getElementById("score-form");
const formMsg = document.getElementById("form-msg");

form.addEventListener("submit", (e) => {
  e.preventDefault();
  formMsg.textContent = "";
  formMsg.className = "form-msg";

  const name = document.getElementById("input-name").value.trim();
  const subject = document.getElementById("input-subject").value.trim();
  const term = document.getElementById("input-term").value;
  const scoreRaw = document.getElementById("input-score").value;
  const score = parseFloat(scoreRaw);

  if (!name || !subject) {
    formMsg.textContent = "Name and subject are required.";
    formMsg.classList.add("err");
    return;
  }
  if (isNaN(score) || score < 0 || score > 100) {
    formMsg.textContent = "Score must be a number between 0 and 100.";
    formMsg.classList.add("err");
    return;
  }

  // Prevent exact duplicate (same student + subject + term)
  const dup = records.find(
    (r) =>
      r.name.toLowerCase() === name.toLowerCase() &&
      r.subject.toLowerCase() === subject.toLowerCase() &&
      r.term === term
  );
  if (dup) {
    formMsg.textContent = "This student already has a score for that subject & term. Edit or delete the existing one.";
    formMsg.classList.add("err");
    return;
  }

  records.push({
    id: uid(),
    name,
    subject,
    term,
    score,
    grade: classifyGrade(score),
    created: new Date().toISOString(),
  });
  saveRecords();
  updateSubjectList();
  form.reset();
  formMsg.textContent = `Added ${name} — ${subject} (${term}): ${formatScore(score)} → ${classifyGrade(score)}`;
  formMsg.classList.add("ok");
  toast("Score saved");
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
  // newest first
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
      <td><span class="grade-badge grade-${r.grade}">${r.grade}</span></td>
      <td><button class="btn-danger" data-del="${r.id}">Delete</button></td>
    </tr>`
    )
    .join("");
}

document.getElementById("dash-search").addEventListener("input", (e) => {
  renderDashTable(e.target.value);
});

document.querySelector("#dash-table tbody").addEventListener("click", (e) => {
  const id = e.target.dataset.del;
  if (!id) return;
  records = records.filter((r) => r.id !== id);
  saveRecords();
  refreshDashboard();
  toast("Record deleted");
});

// Charts
function renderGradeChart() {
  const counts = { A: 0, B: 0, C: 0, D: 0, F: 0 };
  records.forEach((r) => counts[r.grade]++);
  const ctx = document.getElementById("gradeChart").getContext("2d");
  if (gradeChart) gradeChart.destroy();
  gradeChart = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: ["A", "B", "C", "D", "F"],
      datasets: [
        {
          data: [counts.A, counts.B, counts.C, counts.D, counts.F],
          backgroundColor: [
            "rgba(61, 214, 140, 0.85)",
            "rgba(0, 212, 200, 0.85)",
            "rgba(124, 106, 255, 0.85)",
            "rgba(255, 180, 80, 0.85)",
            "rgba(255, 107, 138, 0.85)",
          ],
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      plugins: {
        legend: {
          position: "bottom",
          labels: { color: "#9ba3c0", font: { family: "Outfit" } },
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
      datasets: [
        {
          label: "Average",
          data,
          backgroundColor: "rgba(124, 106, 255, 0.7)",
          borderRadius: 8,
        },
      ],
    },
    options: {
      responsive: true,
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          ticks: { color: "#9ba3c0" },
          grid: { color: "rgba(255,255,255,0.05)" },
        },
        x: {
          ticks: { color: "#9ba3c0" },
          grid: { display: false },
        },
      },
      plugins: {
        legend: { display: false },
      },
    },
  });
}

// ---------- Students view (search / sort / filter) ----------
function renderStudentsTable() {
  const q = document.getElementById("student-search").value.toLowerCase();
  const sub = document.getElementById("filter-subject").value;
  const term = document.getElementById("filter-term").value;
  const sort = document.getElementById("sort-by").value;

  let data = [...records];
  if (q) data = data.filter((r) => r.name.toLowerCase().includes(q));
  if (sub) data = data.filter((r) => r.subject === sub);
  if (term) data = data.filter((r) => r.term === term);

  data.sort((a, b) => {
    if (sort === "name-asc") return a.name.localeCompare(b.name);
    if (sort === "name-desc") return b.name.localeCompare(a.name);
    if (sort === "score-desc") return b.score - a.score;
    if (sort === "score-asc") return a.score - b.score;
    if (sort === "grade") return a.grade.localeCompare(b.grade);
    return 0;
  });

  const tbody = document.querySelector("#students-table tbody");
  tbody.innerHTML = data
    .map(
      (r) => `
    <tr>
      <td>${escapeHtml(r.name)}</td>
      <td>${escapeHtml(r.subject)}</td>
      <td>${r.term}</td>
      <td>${formatScore(r.score)}</td>
      <td><span class="grade-badge grade-${r.grade}">${r.grade}</span></td>
      <td><button class="btn-danger" data-del="${r.id}">Delete</button></td>
    </tr>`
    )
    .join("");
}

["student-search", "filter-subject", "filter-term", "sort-by"].forEach((id) => {
  document.getElementById(id).addEventListener("input", renderStudentsTable);
  document.getElementById(id).addEventListener("change", renderStudentsTable);
});

document.querySelector("#students-table tbody").addEventListener("click", (e) => {
  const id = e.target.dataset.del;
  if (!id) return;
  records = records.filter((r) => r.id !== id);
  saveRecords();
  renderStudentsTable();
  refreshDashboard();
  toast("Record deleted");
});

// ---------- Term Compare (Advanced) ----------
function populateCompareSelect() {
  const sel = document.getElementById("compare-student");
  const names = [...new Set(records.map((r) => r.name))].sort((a, b) =>
    a.localeCompare(b)
  );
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
    if (compareChart) {
      compareChart.destroy();
      compareChart = null;
    }
    summary.innerHTML = "<p style='color:var(--text-dim)'>Select a student to compare terms.</p>";
    return;
  }

  const studentRecs = records.filter((r) => r.name === name);
  // Group by term → average across subjects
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
      datasets: [
        {
          label: name,
          data,
          borderColor: "#7c6aff",
          backgroundColor: "rgba(124, 106, 255, 0.15)",
          fill: true,
          tension: 0.35,
          pointRadius: 6,
          pointBackgroundColor: "#00d4c8",
        },
      ],
    },
    options: {
      responsive: true,
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          ticks: { color: "#9ba3c0" },
          grid: { color: "rgba(255,255,255,0.05)" },
        },
        x: {
          ticks: { color: "#9ba3c0" },
          grid: { color: "rgba(255,255,255,0.04)" },
        },
      },
      plugins: {
        legend: { display: false },
      },
    },
  });

  // Summary text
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

  // Overall trend
  if (data.length >= 2) {
    const trend = data[data.length - 1] - data[0];
    html += `<div class="row" style="margin-top:0.6rem"><span>Overall change</span>
      <span class="${trend >= 0 ? "delta-up" : "delta-down"}">${trend >= 0 ? "+" : ""}${trend.toFixed(1)}</span></div>`;
  }
  summary.innerHTML = html;
}

// ---------- Reports (Advanced) ----------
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

  const sorted = [...records].sort((a, b) => a.name.localeCompare(b.name) || a.subject.localeCompare(b.subject));
  const tbody = document.querySelector("#report-table tbody");
  tbody.innerHTML = sorted
    .map(
      (r) => `
    <tr>
      <td>${escapeHtml(r.name)}</td>
      <td>${escapeHtml(r.subject)}</td>
      <td>${r.term}</td>
      <td>${formatScore(r.score)}</td>
      <td>${r.grade}</td>
    </tr>`
    )
    .join("");
}

document.getElementById("btn-print").addEventListener("click", () => {
  window.print();
});

// ---------- Save / Load (Advanced) ----------
document.getElementById("btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(records, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `aethergrade-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast("Exported JSON");
});

document.getElementById("btn-import").addEventListener("click", () => {
  document.getElementById("import-file").click();
});

document.getElementById("import-file").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!Array.isArray(data)) throw new Error("Invalid format");
      // Basic validation
      const cleaned = data
        .filter((r) => r.name && r.subject && typeof r.score === "number" && r.score >= 0 && r.score <= 100)
        .map((r) => ({
          id: r.id || uid(),
          name: String(r.name),
          subject: String(r.subject),
          term: r.term || "Term 1",
          score: r.score,
          grade: classifyGrade(r.score),
          created: r.created || new Date().toISOString(),
        }));
      records = cleaned;
      saveRecords();
      refreshDashboard();
      renderStudentsTable();
      populateCompareSelect();
      toast(`Imported ${cleaned.length} records`);
    } catch {
      toast("Import failed — invalid JSON");
    }
  };
  reader.readAsText(file);
  e.target.value = "";
});

// ---------- Helpers ----------
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------- Init ----------
updateSubjectList();
refreshDashboard();
renderStudentsTable();
populateCompareSelect();
