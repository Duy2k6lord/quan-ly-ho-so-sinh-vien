(() => {
  const STORAGE_KEY = "eduflow.mock.students.v1";
  const documentNames = ["Căn cước công dân", "Học bạ THPT", "Giấy khai sinh", "Bằng tốt nghiệp tạm thời"];
  const makeDocs = (submitted) => documentNames.map((name, i) => ({
    name,
    is_submitted: submitted.includes(i),
    fileName: submitted.includes(i) ? `${name.toLowerCase().replaceAll(" ", "-")}.pdf` : "",
    note: ""
  }));
  const seed = [
    {id:"s1",student_code:"SV2026001",full_name:"Nguyễn Minh Anh",dob:"2005-02-14",gender:"Nữ",phone:"0901 000 001",email:"minhanh@example.edu.vn",address:"Quận 1, TP. Hồ Chí Minh",class_name:"CNTT-K26A",major:"Công nghệ thông tin",cohort:"K26",profile_status:"complete",note:"",documents:makeDocs([0,1,2,3])},
    {id:"s2",student_code:"SV2026002",full_name:"Trần Quốc Bảo",dob:"2005-07-22",gender:"Nam",phone:"0901 000 002",email:"quocbao@example.edu.vn",address:"Thủ Đức, TP. Hồ Chí Minh",class_name:"CNTT-K26A",major:"Công nghệ thông tin",cohort:"K26",profile_status:"incomplete",note:"Chờ bổ sung học bạ bản sao.",documents:makeDocs([0,2])},
    {id:"s3",student_code:"SV2026003",full_name:"Lê Thu Hà",dob:"2004-11-03",gender:"Nữ",phone:"0901 000 003",email:"thuha@example.edu.vn",address:"Biên Hòa, Đồng Nai",class_name:"QTKD-K25B",major:"Quản trị kinh doanh",cohort:"K25",profile_status:"pending_supplement",note:"Cần bổ sung bản sao công chứng.",documents:makeDocs([0,1])},
    {id:"s4",student_code:"SV2026004",full_name:"Phạm Gia Huy",dob:"2005-04-18",gender:"Nam",phone:"0901 000 004",email:"giahuy@example.edu.vn",address:"Dĩ An, Bình Dương",class_name:"NNA-K26C",major:"Ngôn ngữ Anh",cohort:"K26",profile_status:"complete",note:"",documents:makeDocs([0,1,2,3])},
    {id:"s5",student_code:"SV2026005",full_name:"Võ Khánh Linh",dob:"2004-09-09",gender:"Nữ",phone:"0901 000 005",email:"khanhlinh@example.edu.vn",address:"Tân Bình, TP. Hồ Chí Minh",class_name:"KT-K25A",major:"Kế toán",cohort:"K25",profile_status:"incomplete",note:"",documents:makeDocs([0,1,3])},
    {id:"s6",student_code:"SV2026006",full_name:"Đặng Hoàng Nam",dob:"2005-01-29",gender:"Nam",phone:"0901 000 006",email:"hoangnam@example.edu.vn",address:"Gò Vấp, TP. Hồ Chí Minh",class_name:"CNTT-K26B",major:"Công nghệ thông tin",cohort:"K26",profile_status:"complete",note:"",documents:makeDocs([0,1,2,3])},
    {id:"s7",student_code:"SV2026007",full_name:"Bùi Ngọc Mai",dob:"2004-06-12",gender:"Nữ",phone:"0901 000 007",email:"ngocmai@example.edu.vn",address:"Long Khánh, Đồng Nai",class_name:"QTKD-K25A",major:"Quản trị kinh doanh",cohort:"K25",profile_status:"pending_supplement",note:"Đã liên hệ sinh viên.",documents:makeDocs([0,2,3])},
    {id:"s8",student_code:"SV2026008",full_name:"Ngô Đức Minh",dob:"2005-12-01",gender:"Nam",phone:"0901 000 008",email:"ducminh@example.edu.vn",address:"Tân Uyên, Bình Dương",class_name:"NNA-K26C",major:"Ngôn ngữ Anh",cohort:"K26",profile_status:"incomplete",note:"",documents:makeDocs([0,1])}
  ];
  const clone = (value) => JSON.parse(JSON.stringify(value));
  function getStudents() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (_) { /* Private browsing may disable localStorage; use the in-memory seed. */ }
    return clone(seed);
  }
  function saveStudents(students) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(students)); } catch (_) { /* Keep changes in the current page session. */ }
  }
  window.EduFlowMock = {
    documentNames,
    getStudents,
    saveStudents,
    statusLabels: {complete:"Đầy đủ",incomplete:"Chưa đầy đủ",pending_supplement:"Cần bổ sung"},
    demoAccounts: [
      {role:"admin",name:"Admin Demo",email:"admin@demo.edu.vn",label:"Quản trị viên"},
      {role:"staff",name:"Cán bộ Demo",email:"staff@demo.edu.vn",label:"Cán bộ quản lý"},
      {role:"student",name:"Nguyễn Minh Anh",email:"student@demo.edu.vn",label:"Sinh viên"}
    ]
  };
})();
