(() => {
  const client = window.supabaseClient;
  const path = window.location.pathname.toLowerCase();
  const isStudentPage = path.endsWith("student-portal.html");
  const login = (notice) => {
    if (notice) {
      try { sessionStorage.setItem("eduflow.auth.notice", notice); } catch (_) {}
    }
    window.location.replace("login.html");
  };

  window.signOutAndRedirect = async () => {
    try { await client.auth.signOut(); } finally { window.location.replace("login.html"); }
  };

  window.__authReady = (async () => {
    if (!client) { login("Không thể khởi tạo Supabase. Hãy kiểm tra cấu hình URL và key."); return null; }
    try {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const session = sessionData.session;
      if (!session) { login(); return null; }

      const { data: profile, error: profileError } = await client
        .from("profiles")
        .select("role, is_active, student_id")
        .eq("id", session.user.id)
        .maybeSingle();
      if (profileError || !profile) {
        await client.auth.signOut();
        login("Tài khoản chưa được cấp hồ sơ hoặc role trong hệ thống.");
        return null;
      }
      if (!profile.is_active) {
        await client.auth.signOut();
        login("Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.");
        return null;
      }
      if (!["admin", "staff", "student"].includes(profile.role)) {
        await client.auth.signOut();
        login("Vai trò tài khoản không hợp lệ. Vui lòng liên hệ quản trị viên.");
        return null;
      }
      if (profile.role === "student" && !isStudentPage) {
        window.location.replace("student-portal.html");
        return null;
      }
      if (profile.role !== "student" && isStudentPage) {
        window.location.replace("index.html");
        return null;
      }
      window.appAuth = { session, user: session.user, profile, role: profile.role };
      return window.appAuth;
    } catch (error) {
      console.error("Auth guard error:", error);
      await client.auth.signOut().catch(() => {});
      login("Không xác thực được phiên đăng nhập. Vui lòng đăng nhập lại.");
      return null;
    }
  })();
})();
