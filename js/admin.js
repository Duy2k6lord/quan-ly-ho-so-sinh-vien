(async () => {
  const auth = await window.__authReady;
  if (!auth) return;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const store = window.EduFlowMock;
  let students = store.getStudents();
  let editingId = null;
  const role = auth.role;
  const roleLabels = { admin:"Quản trị viên", staff:"Cán bộ quản lý", student:"Sinh viên" };
  const account = { name: auth.profile.username || auth.user.email || "Người dùng", label: roleLabels[role] || "Người dùng" };
  const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const initials = (name = "") => name.trim().split(/\s+/).slice(-2).map((part) => part[0] || "").join("").toUpperCase();
  const statusClass = (status) => `status-${status}`;
  const statusBadge = (status) => `<span class="status-badge ${statusClass(status)}">${store.statusLabels[status] || "Chưa đầy đủ"}</span>`;
  const showToast = (message) => { const toast = $("#toast"); toast.textContent = message; toast.classList.add("show"); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600); };
  const save = () => store.saveStudents(students);

  function renderStats() {
    const total = students.length;
    const counts = { complete:0, incomplete:0, pending_supplement:0 };
    students.forEach((student) => counts[student.profile_status] = (counts[student.profile_status] || 0) + 1);
    $("#totalKpi").textContent = total;
    $("#completeKpi").textContent = counts.complete;
    $("#incompleteKpi").textContent = counts.incomplete;
    $("#pendingKpi").textContent = counts.pending_supplement;
    [["#completeProgress",counts.complete],["#incompleteProgress",counts.incomplete],["#pendingProgress",counts.pending_supplement]].forEach(([selector, value]) => { $(selector).style.width = `${total ? Math.round(value / total * 100) : 0}%`; });
  }
  function setFilterOptions(selector, key, label) {
    const select = $(selector); const current = select.value;
    const values = [...new Set(students.map((student) => student[key]).filter(Boolean))].sort((a,b) => a.localeCompare(b,"vi"));
    select.innerHTML = `<option value="">${label}</option>` + values.map((value) => `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`).join("");
    if (values.includes(current)) select.value = current;
  }
  function filteredStudents() {
    const query = $("#searchInput").value.trim().toLocaleLowerCase("vi");
    const className = $("#classFilter").value; const major = $("#majorFilter").value; const status = $("#statusFilter").value;
    return students.filter((student) => {
      const matchesQuery = !query || student.student_code.toLocaleLowerCase("vi").includes(query) || student.full_name.toLocaleLowerCase("vi").includes(query);
      return matchesQuery && (!className || student.class_name === className) && (!major || student.major === major) && (!status || student.profile_status === status);
    });
  }
  function renderRows() {
    const rows = filteredStudents();
    $("#studentRows").innerHTML = rows.map((student, index) => `<tr><td class="student-code">${escapeHTML(student.student_code)}</td><td><div class="student-person"><span class="avatar-small avatar-tone-${index % 5}">${escapeHTML(initials(student.full_name))}</span><span><strong>${escapeHTML(student.full_name)}</strong><small>${escapeHTML(student.email || "Chưa cập nhật email")}</small></span></div></td><td>${escapeHTML(student.class_name || "—")}</td><td>${escapeHTML(student.major || "—")}</td><td>${statusBadge(student.profile_status)}</td><td><div class="row-actions"><button class="row-action" data-view="${escapeHTML(student.id)}">Xem hồ sơ</button><button class="row-action edit" data-edit="${escapeHTML(student.id)}">Sửa</button></div></td></tr>`).join("");
    $("#emptyState").hidden = rows.length !== 0;
    $(".student-table").hidden = rows.length === 0;
    $("#studentCount").textContent = rows.length;
    $("#tableSummary").textContent = `Hiển thị ${rows.length} / ${students.length} sinh viên`;
    renderStats();
  }
  function renderFilters() { setFilterOptions("#classFilter", "class_name", "Tất cả lớp"); setFilterOptions("#majorFilter", "major", "Tất cả ngành"); }
  function renderDocumentEditor(student) {
    const docs = student?.documents || store.documentNames.map((name) => ({ name, is_submitted:false, fileName:"", note:"" }));
    $("#documentEditor").innerHTML = docs.map((doc, index) => `<div class="document-edit-row"><label class="document-check"><input type="checkbox" data-doc-check="${index}" ${doc.is_submitted ? "checked" : ""}><span>${escapeHTML(doc.name)}</span></label><label class="document-upload"><input type="file" data-doc-file="${index}" accept=".pdf,.png,.jpg,.jpeg"><small class="file-name" data-file-name="${index}">${escapeHTML(doc.fileName || "Chưa chọn tệp")}</small></label></div>`).join("");
  }
  function openStudentModal(student = null, readOnly = false) {
    editingId = student?.id || null;
    const form = $("#studentForm"); form.reset(); $("#formError").hidden = true;
    $("#modalTitle").textContent = student ? (readOnly ? "Chi tiết hồ sơ" : "Cập nhật hồ sơ") : "Thêm sinh viên";
    $("#modalSubtitle").textContent = student ? `${student.student_code} · ${student.full_name}` : "Điền thông tin để tạo hồ sơ mới.";
    const names = ["student_code","full_name","dob","gender","email","phone","address","class_name","major","cohort","profile_status","note"];
    names.forEach((name) => { if (student && form.elements[name]) form.elements[name].value = student[name] || ""; });
    renderDocumentEditor(student);
    $$(`#studentForm input, #studentForm select, #studentForm textarea`).forEach((control) => control.disabled = readOnly);
    $("#studentForm [type=submit]").hidden = readOnly;
    $$("[data-close-modal]").forEach((button) => { if (button.type !== "submit") button.textContent = readOnly ? "Đóng" : (button.classList.contains("button-secondary") ? "Hủy" : button.textContent); });
    $("#studentModal").hidden = false; document.body.classList.add("modal-open");
    if (!readOnly) setTimeout(() => form.elements.student_code.focus(), 40);
  }
  function closeStudentModal() { $("#studentModal").hidden = true; document.body.classList.remove("modal-open"); }
  function showFormError(message) { const error = $("#formError"); error.textContent = message; error.hidden = false; }
  function onSaveStudent(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const formData = new FormData(form);
    const code = String(formData.get("student_code")).trim();
    const duplicate = students.some((student) => student.student_code.toLocaleLowerCase() === code.toLocaleLowerCase() && student.id !== editingId);
    if (duplicate) { showFormError("Mã sinh viên này đã tồn tại. Hãy kiểm tra lại."); return; }
    const previous = students.find((student) => student.id === editingId);
    const docs = [...$("#documentEditor").querySelectorAll(".document-edit-row")].map((row, index) => {
      const oldDoc = previous?.documents?.[index] || {};
      const file = row.querySelector("input[type=file]").files[0];
      return { name: store.documentNames[index], is_submitted: row.querySelector("[type=checkbox]").checked, fileName: file?.name || oldDoc.fileName || "", note: oldDoc.note || "" };
    });
    const record = {
      ...(previous || {}), id: previous?.id || (crypto.randomUUID ? crypto.randomUUID() : `s${Date.now()}`),
      student_code: code, full_name: String(formData.get("full_name")).trim(), dob: formData.get("dob"), gender: formData.get("gender"),
      email: String(formData.get("email")).trim(), phone: String(formData.get("phone")).trim(), address: String(formData.get("address")).trim(),
      class_name: String(formData.get("class_name")).trim(), major: String(formData.get("major")).trim(), cohort: String(formData.get("cohort")).trim(),
      profile_status: formData.get("profile_status"), note: String(formData.get("note")).trim(), documents: docs
    };
    if (previous) students = students.map((student) => student.id === editingId ? record : student); else students.unshift(record);
    save(); renderFilters(); renderRows(); closeStudentModal(); showToast(previous ? "Đã cập nhật hồ sơ trong dữ liệu demo." : "Đã thêm sinh viên vào dữ liệu demo.");
  }
  function renderAccounts() {
    $("#accountsList").innerHTML = store.demoAccounts.map((item, index) => `<div class="account-row"><span class="user-avatar avatar-tone-${index}">${escapeHTML(initials(item.name))}</span><div><strong>${escapeHTML(item.name)}</strong><small>${escapeHTML(item.email)}</small></div><span class="account-role">${escapeHTML(item.label)}</span></div>`).join("");
  }
  function openAccounts() { if (role !== "admin") return; renderAccounts(); $("#accountsModal").hidden = false; document.body.classList.add("modal-open"); }
  function closeAccounts() { $("#accountsModal").hidden = true; document.body.classList.remove("modal-open"); }
  function exportCSV() {
    const header = ["Mã sinh viên","Họ tên","Ngày sinh","Giới tính","Email","Điện thoại","Lớp","Ngành","Khóa","Trạng thái"];
    const quote = (value) => `"${String(value ?? "").replaceAll('"','""')}"`;
    const lines = [header, ...filteredStudents().map((s) => [s.student_code,s.full_name,s.dob,s.gender,s.email,s.phone,s.class_name,s.major,s.cohort,store.statusLabels[s.profile_status]])].map((row) => row.map(quote).join(","));
    const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], {type:"text/csv;charset=utf-8"})); link.download = "danh-sach-sinh-vien-demo.csv"; link.click(); URL.revokeObjectURL(link.href); showToast("Đã xuất danh sách đang lọc thành CSV.");
  }
  $("#welcomeName").textContent = account.name.split(" ")[0]; $("#adminName").textContent = account.name; $("#adminRole").textContent = account.label; $("#adminAvatar").textContent = initials(account.name); $("#topAvatar").textContent = initials(account.name);
  if (role !== "admin") $("#accountsNav").hidden = true;
  renderFilters(); renderRows();
  $("#searchInput").addEventListener("input", renderRows);
  ["#classFilter","#majorFilter","#statusFilter"].forEach((selector) => $(selector).addEventListener("change", renderRows));
  $("#resetFilters").addEventListener("click", () => { $("#searchInput").value = ""; $("#classFilter").value = ""; $("#majorFilter").value = ""; $("#statusFilter").value = ""; renderRows(); });
  $("#addStudentBtn").addEventListener("click", () => openStudentModal());
  $("#studentRows").addEventListener("click", (event) => { const view = event.target.closest("[data-view]"); const edit = event.target.closest("[data-edit]"); if (view) openStudentModal(students.find((s) => s.id === view.dataset.view), true); if (edit) openStudentModal(students.find((s) => s.id === edit.dataset.edit), false); });
  $("#studentForm").addEventListener("submit", onSaveStudent);
  $("#documentEditor").addEventListener("change", (event) => { if (event.target.matches("[data-doc-file]")) { const label = $(`[data-file-name="${event.target.dataset.docFile}"]`); if (event.target.files[0]) label.textContent = event.target.files[0].name; } });
  $$('[data-close-modal]').forEach((button) => button.addEventListener("click", closeStudentModal));
  $("#studentModal").addEventListener("click", (event) => { if (event.target.id === "studentModal") closeStudentModal(); });
  $("#accountsNav").addEventListener("click", openAccounts); $$('[data-close-accounts]').forEach((button) => button.addEventListener("click", closeAccounts));
  $("#accountsModal").addEventListener("click", (event) => { if (event.target.id === "accountsModal") closeAccounts(); });
  $("#exportBtn").addEventListener("click", exportCSV);
  $("#logoutBtn").addEventListener("click", () => { window.signOutAndRedirect(); });
  $$("[data-scroll]").forEach((button) => button.addEventListener("click", () => { document.getElementById(button.dataset.scroll)?.scrollIntoView({behavior:"smooth"}); $$(".nav-item").forEach((item) => item.classList.toggle("active", item === button)); $("#sidebar").classList.remove("open"); $("#mobileScrim").classList.remove("open"); }));
  $("#mobileMenu").addEventListener("click", () => { $("#sidebar").classList.add("open"); $("#mobileScrim").classList.add("open"); });
  $("#mobileScrim").addEventListener("click", () => { $("#sidebar").classList.remove("open"); $("#mobileScrim").classList.remove("open"); });
  document.addEventListener("keydown", (event) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("#searchInput").focus(); } if (event.key === "Escape") { closeStudentModal(); closeAccounts(); } });
})();


