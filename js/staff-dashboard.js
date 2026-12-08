(async () => {
  const auth = await window.__authReady;
  if (!auth) return;
  const client = window.supabaseClient;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const statusLabels = {complete:"Đầy đủ",incomplete:"Chưa đầy đủ",pending_supplement:"Cần bổ sung"};
  let defaultDocs = ["Căn cước công dân","Học bạ THPT","Giấy khai sinh","Bằng tốt nghiệp tạm thời"];
  const roleLabels = {admin:"Quản trị viên",staff:"Cán bộ quản lý",student:"Sinh viên"};
  const accountName = auth.profile.username || auth.user.email || "Người dùng";
  const pageSize = 10;
  let students = [];
  let totalCount = 0;
  let stats = {total:0,complete:0,incomplete:0,pending:0};
  let filterValues = {classes:[],majors:[]};
  let editingId = null;
  let editingDocs = [];
  let editingDocumentNames = [];
  let allDocumentTypes = [];
  let currentPage = 1;
  let loadSequence = 0;
  let searchTimer = 0;

  const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const initials = (name = "") => name.trim().split(/\s+/).slice(-2).map((part) => part[0] || "").join("").toUpperCase();
  const toast = (message, isError = false) => {
    const node = $("#toast"); node.textContent = message; node.classList.toggle("toast-error", isError); node.classList.add("show");
    clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove("show"), 4200);
  };
  const setBusy = (busy) => {
    $("#dashboardLoading").hidden = !busy;
    document.body.setAttribute("aria-busy", String(busy));
  };
  const currentFilters = () => ({
    search: $("#searchInput").value.trim(),
    className: $("#classFilter").value,
    major: $("#majorFilter").value,
    status: $("#statusFilter").value
  });
  const safeSearch = (value) => value.replace(/[\\%_*(),"]/g, " ").replace(/\s+/g, " ").trim();

  function buildStudentsQuery() {
    const filters = currentFilters();
    let query = client.from("students").select("*", {count:"exact"}).order("created_at", {ascending:false});
    if (filters.search) {
      const term = safeSearch(filters.search);
      if (term) query = query.or("student_code.ilike.%"+term+"%,full_name.ilike.%"+term+"%");
    }
    if (filters.className) query = query.eq("class_name", filters.className);
    if (filters.major) query = query.eq("major", filters.major);
    if (filters.status) query = query.eq("profile_status", filters.status);
    return query;
  }

  async function fetchStudentPage(page, size) {
    const from = (page - 1) * size;
    return buildStudentsQuery().range(from, from + size - 1);
  }

  async function fetchStats() {
    const count = async (status) => {
      let query = client.from("students").select("id", {count:"exact",head:true});
      if (status) query = query.eq("profile_status", status);
      const result = await query;
      if (result.error) throw result.error;
      return result.count || 0;
    };
    const [total, complete, incomplete, pending] = await Promise.all([
      count(null), count("complete"), count("incomplete"), count("pending_supplement")
    ]);
    return {total,complete,incomplete,pending};
  }

  async function loadDocumentTypes() {
    const {data,error}=await client.from("document_types").select("id,document_name,is_active,sort_order").order("sort_order").order("document_name");
    if (error) throw error;
    allDocumentTypes=data||[];
    const active=allDocumentTypes.filter((item)=>item.is_active).map((item)=>item.document_name);
    if (active.length) defaultDocs=active;
  }
  async function loadFilterOptions() {
    const classes = new Set();
    const majors = new Set();
    const size = 1000;
    for (let from = 0; ; from += size) {
      const {data,error} = await client.from("students").select("class_name,major").range(from,from+size-1);
      if (error) throw error;
      (data || []).forEach((row) => { if (row.class_name) classes.add(row.class_name); if (row.major) majors.add(row.major); });
      if (!data || data.length < size) break;
    }
    filterValues = {
      classes:[...classes].sort((a,b)=>a.localeCompare(b,"vi")),
      majors:[...majors].sort((a,b)=>a.localeCompare(b,"vi"))
    };
    renderFilterOptions();
  }

  function renderFilterOptions() {
    const fill = (selector, values, label) => {
      const control = $(selector); const selected = control.value;
      control.innerHTML = '<option value="">'+label+'</option>'+values.map((value)=>'<option value="'+escapeHTML(value)+'">'+escapeHTML(value)+'</option>').join("");
      if (values.includes(selected)) control.value = selected;
    };
    fill("#classFilter",filterValues.classes,"Tất cả lớp");
    fill("#majorFilter",filterValues.majors,"Tất cả ngành");
  }

  async function loadStudents() {
    const sequence = ++loadSequence;
    setBusy(true);
    try {
      const [pageResult, nextStats] = await Promise.all([
        fetchStudentPage(currentPage,pageSize),
        fetchStats()
      ]);
      if (pageResult.error) throw pageResult.error;
      if (sequence !== loadSequence) return;
      students = pageResult.data || [];
      totalCount = pageResult.count || 0;
      stats = nextStats;
      renderTable();
    } catch (error) {
      if (sequence === loadSequence) toast("Không tải được dữ liệu sinh viên: "+error.message,true);
    } finally {
      if (sequence === loadSequence) setBusy(false);
    }
  }

  function renderStats() {
    $("#totalKpi").textContent = stats.total.toLocaleString("vi-VN");
    $("#completeKpi").textContent = stats.complete.toLocaleString("vi-VN");
    $("#incompleteKpi").textContent = stats.incomplete.toLocaleString("vi-VN");
    $("#pendingKpi").textContent = stats.pending.toLocaleString("vi-VN");
    [["#completeProgress",stats.complete],["#incompleteProgress",stats.incomplete],["#pendingProgress",stats.pending]].forEach(([selector,value]) => {
      $(selector).style.width = (stats.total ? Math.round(value/stats.total*100) : 0)+"%";
    });
  }

  const formatStatus = (status) => '<span class="status-badge status-'+escapeHTML(status)+'">'+escapeHTML(statusLabels[status] || statusLabels.incomplete)+'</span>';

  async function resolveFileUrl(path) {
    if (!path) return null;
    if (/^https?:\/\//i.test(path)) return path;
    const {data,error} = await client.storage.from("student-files").createSignedUrl(path,3600);
    if (error) { console.warn("Không tạo được signed URL:",error.message); return null; }
    return data?.signedUrl || null;
  }

  async function setPageAvatarImages(pageRows) {
    await Promise.all(pageRows.map(async (student) => {
      if (!student.avatar_url) return;
      const target = $('[data-avatar-for="'+CSS.escape(student.id)+'"]');
      if (!target) return;
      const url = await resolveFileUrl(student.avatar_url);
      if (url) { target.textContent=""; target.style.backgroundImage='url("'+url.replace(/["\\]/g,"")+'")'; target.style.backgroundSize="cover"; target.style.backgroundPosition="center"; }
    }));
  }

  function renderTable() {
    renderStats();
    const pageCount = Math.max(1,Math.ceil(totalCount/pageSize));
    currentPage = Math.min(currentPage,pageCount);
    $("#studentRows").innerHTML = students.map((student,index) =>
      '<tr><td class="student-code">'+escapeHTML(student.student_code)+'</td><td><div class="student-person"><span class="avatar-small avatar-tone-'+(index%5)+'" data-avatar-for="'+escapeHTML(student.id)+'">'+escapeHTML(initials(student.full_name||"SV"))+'</span><span><strong>'+escapeHTML(student.full_name||"—")+'</strong><small>'+escapeHTML(student.email||"Chưa cập nhật email")+'</small></span></div></td><td>'+escapeHTML(student.class_name||"—")+'</td><td>'+escapeHTML(student.major||"—")+'</td><td>'+formatStatus(student.profile_status)+'</td><td><div class="row-actions"><button class="row-action" data-view="'+escapeHTML(student.id)+'">Xem hồ sơ</button><button class="row-action edit" data-edit="'+escapeHTML(student.id)+'">Sửa</button></div></td></tr>'
    ).join("");
    $("#emptyState").hidden = totalCount > 0;
    $(".student-table").hidden = totalCount === 0;
    $("#studentCount").textContent = totalCount.toLocaleString("vi-VN");
    const start = totalCount ? (currentPage-1)*pageSize+1 : 0;
    const end = Math.min(currentPage*pageSize,totalCount);
    $("#tableSummary").textContent = "Hiển thị "+start+"–"+end+" / "+totalCount.toLocaleString("vi-VN")+" sinh viên phù hợp";
    $("#pageIndicator").textContent = currentPage+" / "+pageCount;
    $("#prevPage").disabled = currentPage <= 1;
    $("#nextPage").disabled = currentPage >= pageCount;
    setPageAvatarImages(students).catch((error)=>console.warn("Không tải được ảnh đại diện:",error));
  }

  async function loadStudentDocuments(studentId) {
    const {data,error} = await client.from("student_documents").select("id,student_id,document_name,file_url,is_submitted,note,updated_at").eq("student_id",studentId).order("document_name");
    if (error) throw error;
    return data || [];
  }

  async function loadStudentStaffNote(studentId) {
    const {data,error}=await client.from("student_staff_notes").select("note").eq("student_id",studentId).maybeSingle();
    if (error) throw error;
    return data?.note || "";
  }
  function renderDocumentEditor(existingDocs, readOnly) {
    editingDocs=existingDocs;
    const map=new Map(existingDocs.map((doc)=>[doc.document_name,doc]));
    editingDocumentNames=[...new Set([...defaultDocs,...existingDocs.map((doc)=>doc.document_name)])];
    $("#documentEditor").innerHTML=editingDocumentNames.map((name,index)=>{
      const doc=map.get(name);
      const fileName=doc?.file_url?doc.file_url.split("/").pop():"Chưa có tệp";
      return '<div class="document-edit-row"><label class="document-check"><input type="checkbox" data-doc-check="'+index+'" '+(doc?.is_submitted?"checked":"")+' '+(readOnly?"disabled":"")+'><span>'+escapeHTML(name)+'</span></label><label class="document-upload"><input type="file" data-doc-file="'+index+'" accept=".pdf,.png,.jpg,.jpeg" '+(readOnly?"disabled":"")+'><small class="file-name" data-file-name="'+index+'">'+escapeHTML(fileName)+'</small></label></div>';
    }).join("");
  }

  async function openStudentModal(student, readOnly) {
    student = student || null; readOnly = Boolean(readOnly);
    editingId = student?.id || null;
    const form = $("#studentForm"); form.reset(); $("#formError").hidden = true;
    $("#modalTitle").textContent = student ? (readOnly?"Chi tiết hồ sơ":"Cập nhật hồ sơ") : "Thêm sinh viên";
    $("#modalSubtitle").textContent = student ? student.student_code+" · "+student.full_name : "Điền thông tin để tạo hồ sơ mới.";
    ["student_code","full_name","dob","gender","email","phone","address","class_name","major","cohort","profile_status","note"].forEach((name)=>{
      if (student && form.elements[name]) form.elements[name].value = student[name] || "";
    });
    $("#avatarFileName").textContent = student?.avatar_url ? student.avatar_url.split("/").pop() : "Chưa có ảnh";
    $("#studentModal").hidden = false; document.body.classList.add("modal-open");
    try {
      const [docs,note]=student ? await Promise.all([loadStudentDocuments(student.id),loadStudentStaffNote(student.id)]) : [[], ""];
      renderDocumentEditor(docs,readOnly); form.elements.note.value=note;
    } catch (error) { renderDocumentEditor([],readOnly); toast("Không tải được dữ liệu hồ sơ: "+error.message,true); }
    $$("#studentForm input, #studentForm select, #studentForm textarea").forEach((control)=>control.disabled=readOnly);
    $("#studentForm [type=submit]").hidden=readOnly;
    $("#studentForm [data-close-modal].button-secondary").textContent=readOnly?"Đóng":"Hủy";
    if (!readOnly) setTimeout(()=>form.elements.student_code.focus(),30);
  }

  const closeStudentModal = () => { $("#studentModal").hidden=true; document.body.classList.remove("modal-open"); };
  const showFormError = (message) => { const box=$("#formError"); box.textContent=message; box.hidden=false; };
  const fileExtension = (file) => (file.name.split(".").pop()||"bin").toLowerCase().replace(/[^a-z0-9]/g,"")||"bin";

  async function uploadFile(studentId,file,prefix) {
    const path=studentId+"/"+prefix+"-"+crypto.randomUUID()+"."+fileExtension(file);
    const {error}=await client.storage.from("student-files").upload(path,file,{upsert:false,contentType:file.type||undefined});
    if (error) throw error;
    return path;
  }

  async function checkDuplicateCode(code,exceptId) {
    let query=client.from("students").select("id").eq("student_code",code);
    if (exceptId) query=query.neq("id",exceptId);
    const {data,error}=await query.limit(1);
    if (error) throw error;
    return (data||[]).length>0;
  }

  async function saveStudent(event) {
    event.preventDefault();
    const form=event.currentTarget;
    if (!form.reportValidity()) return;
    const saveButton=$("#studentForm [type=submit]");
    const original=saveButton.innerHTML;
    const formData=new FormData(form);
    const code=String(formData.get("student_code")||"").trim();
    $("#formError").hidden=true; saveButton.disabled=true; saveButton.textContent="Đang lưu...";
    let savedStudent=null;
    const isNew=!editingId;
    try {
      if (await checkDuplicateCode(code,editingId)) { showFormError("Mã sinh viên đã tồn tại. Hãy nhập mã khác."); return; }
      const studentPayload={
        student_code:code,full_name:String(formData.get("full_name")||"").trim(),dob:formData.get("dob")||null,
        gender:formData.get("gender")||null,phone:String(formData.get("phone")||"").trim()||null,
        email:String(formData.get("email")||"").trim()||null,address:String(formData.get("address")||"").trim()||null,
        class_name:String(formData.get("class_name")||"").trim()||null,major:String(formData.get("major")||"").trim()||null,
        cohort:String(formData.get("cohort")||"").trim()||null,
        profile_status:formData.get("profile_status")||"incomplete"
      };
      if (isNew) {
        studentPayload.profile_status="incomplete";
        const {data,error}=await client.from("students").insert(studentPayload).select("*").single();
        if (error) throw error;
        savedStudent=data;
        const defaults=defaultDocs.map((document_name)=>({student_id:data.id,document_name,file_url:null,is_submitted:false,note:null}));
        const {data:createdDocs,error:docsError}=await client.from("student_documents").insert(defaults).select("id,student_id,document_name,file_url,is_submitted,note,updated_at");
        if (docsError) throw new Error("Hồ sơ đã tạo nhưng chưa tạo được giấy tờ mặc định: "+docsError.message);
        editingDocs=createdDocs||[];
      } else {
        const {data,error}=await client.from("students").update(studentPayload).eq("id",editingId).select("*").single();
        if (error) throw error;
        savedStudent=data;
        editingDocs=await loadStudentDocuments(editingId);
      }

      const {error:noteError}=await client.from("student_staff_notes").upsert({
        student_id:savedStudent.id,note:String(formData.get("note")||"").trim()
      },{onConflict:"student_id"});
      if (noteError) throw noteError;
      const avatarFile=form.elements.avatar_file.files[0];
      if (avatarFile) {
        if (!avatarFile.type.startsWith("image/")) throw new Error("Ảnh đại diện phải là tệp hình ảnh.");
        const avatarPath=await uploadFile(savedStudent.id,avatarFile,"avatar");
        const {data,error}=await client.from("students").update({avatar_url:avatarPath}).eq("id",savedStudent.id).select("*").single();
        if (error) throw error;
        savedStudent=data;
      }

      const existingMap=new Map(editingDocs.map((doc)=>[doc.document_name,doc]));
      const docState=[];
      for (let index=0;index<defaultDocs.length;index++) {
        const name=defaultDocs[index];
        const row=$('[data-doc-check="'+index+'"]').closest(".document-edit-row");
        const file=row.querySelector("input[type=file]").files[0];
        const old=existingMap.get(name);
        let path=old?.file_url||null;
        const submitted=row.querySelector("[type=checkbox]").checked||Boolean(file);
        if (file) path=await uploadFile(savedStudent.id,file,"document-"+(index+1));
        docState.push({id:old?.id||null,student_id:savedStudent.id,document_name:name,file_url:path,is_submitted:submitted,note:old?.note||null});
      }
      const stateByName=new Map(docState.map((doc)=>[doc.document_name,doc]));
      const allSubmitted=defaultDocs.length>0&&defaultDocs.every((name)=>stateByName.get(name)?.is_submitted);
      const requestedStatus=formData.get("profile_status");
      const finalStatus=allSubmitted?"complete":(requestedStatus==="pending_supplement"?"pending_supplement":"incomplete");
      for (const doc of docState) {
        const id=doc.id; delete doc.id;
        const result=id ? await client.from("student_documents").update(doc).eq("id",id) : await client.from("student_documents").insert(doc);
        if (result.error) throw result.error;
      }
      if (savedStudent.profile_status!==finalStatus) {
        const {data,error}=await client.from("students").update({profile_status:finalStatus}).eq("id",savedStudent.id).select("*").single();
        if (error) throw error;
        savedStudent=data;
      }
      closeStudentModal();
      await Promise.all([loadFilterOptions(),loadStudents()]);
      toast(isNew?"Đã tạo hồ sơ và 4 giấy tờ mặc định.":"Đã cập nhật hồ sơ sinh viên.");
    } catch (error) {
      console.error("Lưu hồ sơ lỗi:",error);
      showFormError(error.message||"Không lưu được hồ sơ. Hãy thử lại.");
      if (savedStudent) await loadStudents();
    } finally {
      saveButton.disabled=false; saveButton.innerHTML=original;
    }
  }

  function parseCSV(text) {
    text=text.replace(/^\uFEFF/,"");
    const firstLine=(text.split(/\r?\n/,1)[0]||"");
    const delimiter=(firstLine.split(";").length>firstLine.split(",").length)?";":",";
    const rows=[]; let row=[]; let field=""; let quoted=false;
    for (let i=0;i<text.length;i++) {
      const char=text[i];
      if (char==='"' && quoted && text[i+1]==='"') { field+='"'; i++; }
      else if (char==='"') quoted=!quoted;
      else if (char===delimiter && !quoted) { row.push(field); field=""; }
      else if ((char==="\n"||char==="\r")&&!quoted) {
        if (char==="\r"&&text[i+1]==="\n") i++;
        row.push(field); rows.push(row); row=[]; field="";
      } else field+=char;
    }
    if (field.length||row.length) { row.push(field); rows.push(row); }
    return rows.filter((values)=>values.some((value)=>value.trim()!==""));
  }

  function normalizeHeader(value) {
    return value.trim().toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
  }

  function downloadCsvTemplate() {
    const headers=["student_code","full_name","dob","gender","phone","email","address","class_name","major","cohort"];
    const sample=["SV2026001","Nguyen Van An","2006-05-20","Nam","0900000000","an@example.com","Ha Noi","CNTT-K26A","Cong nghe thong tin","K26"];
    const content="\uFEFF"+headers.join(",")+"\r\n"+sample.map((value)=>'"'+value.replace(/"/g,'""')+'"').join(",");
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([content],{type:"text/csv;charset=utf-8"}));
    link.download="mau-import-sinh-vien.csv"; link.click(); URL.revokeObjectURL(link.href);
  }

  async function importCSV(file) {
    const parsed=parseCSV(await file.text());
    if (parsed.length<2) throw new Error("CSV chưa có dòng dữ liệu.");
    const aliases={
      student_code:["studentcode","masinhvien"],full_name:["fullname","hoten"],dob:["dob","ngaysinh"],
      gender:["gender","gioitinh"],phone:["phone","sodienthoai"],email:["email"],
      address:["address","diachi"],class_name:["classname","lop"],major:["major","nganh"],
      cohort:["cohort","khoa"],profile_status:["profilestatus","tinhtranghoso"]
    };
    const headerIndex={};
    parsed[0].forEach((header,index)=>{
      const normalized=normalizeHeader(header);
      Object.entries(aliases).forEach(([field,choices])=>{if(choices.includes(normalized))headerIndex[field]=index;});
    });
    if (headerIndex.student_code===undefined||headerIndex.full_name===undefined) {
      throw new Error("CSV cần có hai cột student_code và full_name. Hãy tải file mẫu để xem định dạng.");
    }
    const valid=[]; const issues=[]; const seen=new Set();
    for (let i=1;i<parsed.length;i++) {
      const cells=parsed[i];
      const value=(field)=>headerIndex[field]===undefined?"":String(cells[headerIndex[field]]||"").trim();
      const code=value("student_code"); const fullName=value("full_name");
      if (!code&&!fullName) continue;
      if (!code||!fullName) { issues.push("Dòng "+(i+1)+": thiếu mã sinh viên hoặc họ tên."); continue; }
      const key=code.toLocaleLowerCase("vi");
      if (seen.has(key)) { issues.push("Dòng "+(i+1)+": mã "+code+" bị lặp trong file."); continue; }
      seen.add(key);
      const dob=value("dob");
      if (dob&&!/^\d{4}-\d{2}-\d{2}$/.test(dob)) { issues.push("Dòng "+(i+1)+": ngày sinh phải theo dạng YYYY-MM-DD."); continue; }
      const requestedStatus=value("profile_status");
      const allowed=["complete","incomplete","pending_supplement"];
      valid.push({
        student_code:code,full_name:fullName,dob:dob||null,gender:value("gender")||null,
        phone:value("phone")||null,email:value("email")||null,address:value("address")||null,
        class_name:value("class_name")||null,major:value("major")||null,cohort:value("cohort")||null,
        profile_status:"incomplete"
      });
    }
    if (!valid.length) throw new Error(issues.slice(0,4).join(" ")||"Không tìm thấy dòng dữ liệu hợp lệ.");
    const codes=valid.map((row)=>row.student_code);
    const existing=new Set();
    for (let i=0;i<codes.length;i+=200) {
      const {data,error}=await client.from("students").select("student_code").in("student_code",codes.slice(i,i+200));
      if (error) throw error;
      (data||[]).forEach((row)=>existing.add(row.student_code.toLocaleLowerCase("vi")));
    }
    const ready=valid.filter((row)=>{
      if (!existing.has(row.student_code.toLocaleLowerCase("vi"))) return true;
      issues.push("Mã "+row.student_code+" đã có trong hệ thống."); return false;
    });
    if (!ready.length) throw new Error(issues.slice(0,5).join(" ")||"Không có hồ sơ mới để nhập.");
    const imported=[];
    for (let i=0;i<ready.length;i+=100) {
      const {data,error}=await client.from("students").insert(ready.slice(i,i+100)).select("id,student_code");
      if (error) throw new Error("Đã nhập "+imported.length+" hồ sơ trước khi gặp lỗi: "+error.message);
      const batch=data||[];
      imported.push(...batch);
      const defaults=batch.flatMap((student)=>defaultDocs.map((document_name)=>({
        student_id:student.id,document_name,file_url:null,is_submitted:false,note:null
      })));
      const {error:docsError}=await client.from("student_documents").insert(defaults);
      if (docsError) throw new Error("Đã nhập "+imported.length+" hồ sơ nhưng tạo giấy tờ mặc định bị lỗi: "+docsError.message);
    }
    currentPage=1;
    await Promise.all([loadFilterOptions(),loadStudents()]);
    toast("Đã nhập "+imported.length+" hồ sơ và tạo giấy tờ mặc định.");
    if (issues.length) alert("Đã bỏ qua "+issues.length+" dòng.\n"+issues.slice(0,12).join("\n")+(issues.length>12?"\n...":""));
  }

  async function exportCSV() {
    try {
      const all=[]; const size=500; let page=1; let count=0;
      do {
        const {data,error,count:found}=await fetchStudentPage(page,size);
        if (error) throw error;
        all.push(...(data||[])); count=found||0; page++;
      } while (all.length<count);
      const quote=(value)=>'"'+String(value??"").replace(/"/g,'""')+'"';
      const rows=[["Mã sinh viên","Họ tên","Ngày sinh","Giới tính","Email","Điện thoại","Địa chỉ","Lớp","Ngành","Khóa","Trạng thái"],...all.map((s)=>[s.student_code,s.full_name,s.dob,s.gender,s.email,s.phone,s.address,s.class_name,s.major,s.cohort,statusLabels[s.profile_status]])];
      const link=document.createElement("a");
      link.href=URL.createObjectURL(new Blob(["\uFEFF"+rows.map((row)=>row.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
      link.download="danh-sach-sinh-vien.csv"; link.click(); URL.revokeObjectURL(link.href);
      toast("Đã xuất "+all.length+" hồ sơ theo bộ lọc hiện tại.");
    } catch (error) { toast("Không xuất được dữ liệu: "+error.message,true); }
  }

  async function openDocumentTypes() {
    if (auth.role!=="admin") return;
    $("#documentTypesModal").hidden=false;document.body.classList.add("modal-open");
    await renderDocumentTypes();
  }

  async function renderDocumentTypes() {
    const list=$("#documentTypesList");
    list.innerHTML='<p class="loading-inline"><i></i> Đang tải danh mục...</p>';
    const {data,error}=await client.from("document_types").select("id,document_name,is_active,sort_order").order("sort_order").order("document_name");
    if (error) { list.innerHTML='<p class="form-error">'+escapeHTML(error.message)+'</p>';toast("Không tải được danh mục giấy tờ: "+error.message,true);return; }
    allDocumentTypes=data||[];
    list.innerHTML=allDocumentTypes.map((item)=>'<div class="document-type-row"><span><strong>'+escapeHTML(item.document_name)+'</strong><small>'+(item.is_active?"Đang yêu cầu trong hồ sơ sinh viên":"Đã ngừng áp dụng; hồ sơ cũ vẫn được giữ")+'</small></span><label><input type="checkbox" data-document-type="'+escapeHTML(item.id)+'" '+(item.is_active?"checked":"")+'> Áp dụng</label></div>').join("")||'<p class="empty-state">Chưa có loại giấy tờ.</p>';
  }

  async function closeDocumentTypes() {
    $("#documentTypesModal").hidden=true;document.body.classList.remove("modal-open");
  }

  async function saveDocumentType(event) {
    event.preventDefault();
    const input=$("#documentTypeName");
    const name=input.value.trim();
    if (!name) return;
    const duplicate=allDocumentTypes.some((item)=>item.document_name.toLocaleLowerCase("vi")===name.toLocaleLowerCase("vi"));
    if (duplicate) { toast("Loại giấy tờ này đã tồn tại.",true);return; }
    const nextOrder=allDocumentTypes.reduce((max,item)=>Math.max(max,Number(item.sort_order)||0),0)+1;
    const {error}=await client.from("document_types").insert({document_name:name,is_active:true,sort_order:nextOrder});
    if (error) { toast("Không thêm được loại giấy tờ: "+error.message,true);return; }
    input.value="";
    await renderDocumentTypes();
    await loadDocumentTypes();
    toast("Đã thêm loại giấy tờ.");
  }

  async function toggleDocumentType(event) {
    const checkbox=event.target.closest("[data-document-type]");
    if (!checkbox) return;
    const item=allDocumentTypes.find((type)=>type.id===checkbox.dataset.documentType);
    if (!item) return;
    if (item.is_active&&!checkbox.checked&&allDocumentTypes.filter((type)=>type.is_active).length<=1) {
      checkbox.checked=true;toast("Cần giữ ít nhất một loại giấy tờ đang áp dụng.",true);return;
    }
    checkbox.disabled=true;
    const {error}=await client.from("document_types").update({is_active:checkbox.checked}).eq("id",item.id);
    checkbox.disabled=false;
    if (error) { checkbox.checked=item.is_active;toast("Không cập nhật được loại giấy tờ: "+error.message,true);return; }
    await renderDocumentTypes();
    await loadDocumentTypes();
    toast(checkbox.checked?"Đã bật loại giấy tờ.":"Đã ngừng áp dụng cho hồ sơ mới.");
  }
  async function renderAccounts() {
    const list=$("#accountsList"); list.innerHTML='<p class="loading-inline"><i></i> Đang tải tài khoản...</p>';
    const {data,error}=await client.from("profiles").select("id,username,role,student_id,is_active").order("username");
    if (error) { list.innerHTML='<p class="form-error">'+escapeHTML(error.message)+'</p>'; return; }
    list.innerHTML=(data||[]).map((item,index)=>'<div class="account-row"><span class="user-avatar avatar-tone-'+(index%5)+'">'+escapeHTML(initials(item.username||item.role))+'</span><div><strong>'+escapeHTML(item.username||("Người dùng "+item.id.slice(0,8)))+'</strong><small>'+escapeHTML(item.student_id||item.id)+'</small></div><span class="account-role">'+escapeHTML(roleLabels[item.role]||item.role)+' · '+(item.is_active?"Đang hoạt động":"Đã khóa")+'</span></div>').join("")||'<p class="empty-state">Chưa có tài khoản nào.</p>';
  }

  async function openAccounts() {
    if (auth.role!=="admin") return;
    $("#accountsModal").hidden=false; document.body.classList.add("modal-open"); await renderAccounts();
  }
  const closeAccounts=()=>{$("#accountsModal").hidden=true;document.body.classList.remove("modal-open");};

  $("#welcomeName").textContent=accountName.split(" ")[0];
  $("#adminName").textContent=accountName;
  $("#adminRole").textContent=roleLabels[auth.role]||auth.role;
  $("#adminAvatar").textContent=initials(accountName);
  $("#topAvatar").textContent=initials(accountName);
  if (auth.role!=="admin") $("#accountsNav").hidden=true;

  const runSearch=()=>{currentPage=1;loadStudents();};
  $("#searchInput").addEventListener("input",()=>{
    clearTimeout(searchTimer);
    searchTimer=setTimeout(runSearch,300);
  });
  ["#classFilter","#majorFilter","#statusFilter"].forEach((selector)=>$(selector).addEventListener("change",runSearch));
  $("#resetFilters").addEventListener("click",()=>{
    $("#searchInput").value="";$("#classFilter").value="";$("#majorFilter").value="";$("#statusFilter").value="";
    currentPage=1;loadStudents();
  });
  $("#prevPage").addEventListener("click",()=>{if(currentPage>1){currentPage--;loadStudents();}});
  $("#nextPage").addEventListener("click",()=>{if(currentPage<Math.ceil(totalCount/pageSize)){currentPage++;loadStudents();}});
  $("#addStudentBtn").addEventListener("click",()=>openStudentModal());
  $("#studentRows").addEventListener("click",(event)=>{
    const view=event.target.closest("[data-view]");const edit=event.target.closest("[data-edit]");
    if(view)openStudentModal(students.find((item)=>item.id===view.dataset.view),true);
    if(edit)openStudentModal(students.find((item)=>item.id===edit.dataset.edit),false);
  });
  $("#studentForm").addEventListener("submit",saveStudent);
  $("#studentForm [name=avatar_file]").addEventListener("change",(event)=>{$("#avatarFileName").textContent=event.target.files[0]?.name||"Chưa có ảnh";});
  $("#documentEditor").addEventListener("change",(event)=>{
    if(event.target.matches("[data-doc-file]")){
      const file=event.target.files[0];
      if(file){const row=event.target.closest(".document-edit-row");row.querySelector("[type=checkbox]").checked=true;row.querySelector(".file-name").textContent=file.name;}
    }
  });
  $$("[data-close-modal]").forEach((button)=>button.addEventListener("click",closeStudentModal));
  $("#studentModal").addEventListener("click",(event)=>{if(event.target.id==="studentModal")closeStudentModal();});
  $("#accountsNav").addEventListener("click",openAccounts);
  $("#documentTypesNav").addEventListener("click",openDocumentTypes);
  $("#documentTypeForm").addEventListener("submit",saveDocumentType);
  $("#documentTypesList").addEventListener("change",toggleDocumentType);
  $$("[data-close-document-types]").forEach((button)=>button.addEventListener("click",closeDocumentTypes));
  $("#documentTypesModal").addEventListener("click",(event)=>{if(event.target.id==="documentTypesModal")closeDocumentTypes();});
  $$("[data-close-accounts]").forEach((button)=>button.addEventListener("click",closeAccounts));
  $("#accountsModal").addEventListener("click",(event)=>{if(event.target.id==="accountsModal")closeAccounts();});
  $("#exportBtn").addEventListener("click",exportCSV);
  $("#downloadTemplateBtn").addEventListener("click",downloadCsvTemplate);
  $("#importCsvBtn").addEventListener("click",()=>$("#csvImportInput").click());
  $("#csvImportInput").addEventListener("change",async(event)=>{
    const file=event.target.files[0];if(!file)return;
    const button=$("#importCsvBtn");button.disabled=true;button.textContent="Đang nhập...";
    try{await importCSV(file);}catch(error){console.error("CSV import failed:",error);toast("Nhập CSV thất bại: "+error.message,true);try{await Promise.all([loadFilterOptions(),loadStudents()]);}catch(_){}}
    finally{button.disabled=false;button.textContent="Nhập CSV";event.target.value="";}
  });
  $("#logoutBtn").addEventListener("click",()=>window.signOutAndRedirect());
  $$("[data-scroll]").forEach((button)=>button.addEventListener("click",()=>{
    document.getElementById(button.dataset.scroll)?.scrollIntoView({behavior:"smooth"});
    $$(".nav-item").forEach((item)=>item.classList.toggle("active",item===button));
    $("#sidebar").classList.remove("open");$("#mobileScrim").classList.remove("open");
  }));
  $("#mobileMenu").addEventListener("click",()=>{$("#sidebar").classList.add("open");$("#mobileScrim").classList.add("open");});
  $("#mobileScrim").addEventListener("click",()=>{$("#sidebar").classList.remove("open");$("#mobileScrim").classList.remove("open");});
  document.addEventListener("keydown",(event)=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"){$("#searchInput").focus();}
    if(event.key==="Escape"){closeStudentModal();closeAccounts();closeDocumentTypes();}
  });

  if (auth.role==="admin") $("#documentTypesNav").hidden=false;
  try { await loadDocumentTypes(); } catch (error) { toast("Chưa tải được danh mục giấy tờ: "+error.message,true); }
  try { await loadFilterOptions(); }
  catch (error) { toast("Không tải được bộ lọc: "+error.message,true); }
  await loadStudents();
})();




