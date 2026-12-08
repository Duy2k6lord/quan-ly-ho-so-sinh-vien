(async () => {
  const $ = (selector) => document.querySelector(selector);
  const auth = await window.__authReady;
  if (!auth) return;
  const client = window.supabaseClient;
  const loading = $("#portalLoading");
  const content = $("#portalContent");
  const escapeHTML = (value) => String(value ?? "—").replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;", "'":"&#39;"}[char]));
  const initials = (name = "") => name.trim().split(/\s+/).slice(-2).map((part) => part[0] || "").join("").toUpperCase() || "SV";
  const toast = (message, isError = false) => {
    let node = $("#toast");
    if (!node) { node = document.createElement("div"); node.id = "toast"; node.className = "toast"; node.setAttribute("role", "status"); document.body.append(node); }
    node.textContent = message; node.classList.toggle("toast-error", isError); node.classList.add("show");
    clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove("show"), 4200);
  };
  const statusCopy = {
    complete: { title: "Hồ sơ đã đầy đủ", description: "Hồ sơ của bạn đã hoàn tất. Cảm ơn bạn đã cập nhật đầy đủ thông tin." },
    incomplete: { title: "Hồ sơ chưa đầy đủ", description: "Một số giấy tờ hoặc thông tin còn thiếu. Vui lòng xem danh sách bên dưới." },
    pending_supplement: { title: "Hồ sơ cần bổ sung", description: "Nhà trường cần bạn bổ sung giấy tờ. Vui lòng xem ghi chú và liên hệ phòng công tác sinh viên." }
  };
  const formatDate = (value) => {
    if (!value) return "Chưa cập nhật";
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime()) ? "Chưa cập nhật" : new Intl.DateTimeFormat("vi-VN").format(date);
  };
  const signedFileUrl = async (path) => {
    if (!path) return null;
    // Accept existing public/absolute URLs as well as object paths in the private bucket.
    if (/^https?:\/\//i.test(path)) return path;
    const { data, error } = await client.storage.from("student-files").createSignedUrl(path, 3600);
    if (error) { console.warn("Could not sign student file URL:", error.message); return null; }
    return data?.signedUrl || null;
  };
  try {
    const { data: profile, error: profileError } = await client.from("profiles").select("student_id").eq("id", auth.user.id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile?.student_id) throw new Error("Tài khoản chưa được liên kết với hồ sơ sinh viên. Hãy liên hệ cán bộ quản lý.");

    const [{ data: student, error: studentError }, { data: documents, error: documentsError }, { data: requiredTypes, error: typesError }] = await Promise.all([
      client.from("students").select("id, student_code, full_name, dob, gender, phone, email, address, class_name, major, cohort, avatar_url, profile_status, updated_at").eq("id", profile.student_id).maybeSingle(),
      client.from("student_documents").select("id, student_id, document_name, file_url, is_submitted, note, updated_at").eq("student_id", profile.student_id).order("document_name"),
      client.from("document_types").select("document_name").eq("is_active", true).order("sort_order")
    ]);
    if (studentError) throw studentError;
    if (documentsError) throw documentsError;
    if (typesError) throw typesError;
    if (!student) throw new Error("Không tìm thấy hồ sơ sinh viên được liên kết với tài khoản này.");

    const studentName = student.full_name || "Sinh viên";
    const studentInitials = initials(studentName);
    $("#portalAvatar").textContent = studentInitials;
    $("#portalAvatarLarge").textContent = studentInitials;
    $("#portalNameTop").textContent = studentName.split(/\s+/).slice(-2).join(" ");
    $("#portalGreeting").textContent = studentName.split(/\s+/).slice(-2).join(" ");
    $("#portalFullName").textContent = studentName;
    $("#portalStudentCode").textContent = student.student_code || "—";
    $("#portalMajorClass").textContent = `${student.major || "Chưa cập nhật ngành"} · ${student.class_name || "Chưa cập nhật lớp"}`;
    $("#portalCohort").textContent = `Khóa ${student.cohort || "—"}`;

    const status = statusCopy[student.profile_status] || statusCopy.incomplete;
    $("#portalStatusTitle").textContent = status.title;
    $("#portalStatusDescription").textContent = status.description;
    $("#statusRing").classList.remove("is-pending", "is-incomplete");
    if (student.profile_status !== "complete") $("#statusRing").classList.add(student.profile_status === "pending_supplement" ? "is-pending" : "is-incomplete");
    $("#statusRingIcon").textContent = student.profile_status === "complete" ? "✓" : "!";

    const details = [
      ["Ngày sinh", formatDate(student.dob)], ["Giới tính", student.gender], ["Email", student.email],
      ["Số điện thoại", student.phone], ["Địa chỉ", student.address], ["Lớp", student.class_name]
    ];
    $("#profileDetails").innerHTML = details.map(([label, value]) => `<div class="detail-item"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value || "Chưa cập nhật")}</strong></div>`).join("");

    const avatarUrl = await signedFileUrl(student.avatar_url);
    if (avatarUrl) {
      for (const avatar of [$("#portalAvatar"), $("#portalAvatarLarge")]) {
        avatar.textContent = "";
        avatar.style.backgroundImage = `url("${avatarUrl.replace(/["\\]/g, "")}")`;
        avatar.style.backgroundSize = "cover";
        avatar.style.backgroundPosition = "center";
      }
    }

    const activeNames = new Set((requiredTypes || []).map((item) => item.document_name));
    const docs = (documents || []).filter((doc) => activeNames.has(doc.document_name));
    const submitted = docs.filter((doc) => doc.is_submitted).length;
    const percent = docs.length ? Math.round(submitted / docs.length * 100) : 0;
    $("#portalDocCount").textContent = `${submitted}/${docs.length}`;
    $("#docProgressText").textContent = `${percent}%`;
    $("#docProgressBar").style.width = `${percent}%`;
    $("#portalDocuments").innerHTML = docs.length ? docs.map((doc) => {
      const subtitle = doc.is_submitted ? `Đã tiếp nhận${doc.note ? ` · ${escapeHTML(doc.note)}` : ""}` : `Chưa nộp${doc.note ? ` · ${escapeHTML(doc.note)}` : ""}`;
      const fileLink = doc.is_submitted && doc.file_url ? `<a class="portal-doc-link" data-file-path="${escapeHTML(doc.file_url)}" target="_blank" rel="noopener">Xem tệp</a>` : "";
      return `<div class="portal-doc-row"><span class="doc-file-icon">▤</span><span class="portal-doc-copy"><strong>${escapeHTML(doc.document_name)}</strong><small>${subtitle}</small>${fileLink}</span><span class="doc-state ${doc.is_submitted ? "done" : "missing"}">${doc.is_submitted ? "Đã nộp" : "Còn thiếu"}</span></div>`;
    }).join("") : `<p class="empty-state">Chưa có danh sách giấy tờ cho hồ sơ này. Vui lòng liên hệ cán bộ quản lý.</p>`;

    for (const link of document.querySelectorAll("[data-file-path]")) {
      const url = await signedFileUrl(link.dataset.filePath);
      if (url) link.href = url;
      else { link.removeAttribute("href"); link.textContent = "Tệp không khả dụng"; }
    }
    $("#portalUpdated").textContent = student.updated_at ? formatDate(student.updated_at.slice(0, 10)) : "Chưa cập nhật";
    loading.hidden = true;
    content.hidden = false;
  } catch (error) {
    console.error("Student portal load failed:", error);
    loading.hidden = true;
    toast(`Không tải được hồ sơ: ${error.message || "Lỗi không xác định"}`, true);
  }
  $("#portalLogout")?.addEventListener("click", () => window.signOutAndRedirect());
})();

