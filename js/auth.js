(() => {
  const form = document.querySelector("#loginForm");
  const emailInput = document.querySelector("#loginIdentity");
  const passwordInput = document.querySelector("#loginPassword");
  const errorBox = document.querySelector("#loginError");
  const submitButton = document.querySelector("#loginSubmit");
  const showError = (message) => { errorBox.textContent = message; errorBox.hidden = false; };

  try {
    const notice = sessionStorage.getItem("eduflow.auth.notice");
    if (notice) { showError(notice); sessionStorage.removeItem("eduflow.auth.notice"); }
  } catch (_) {}

  document.querySelector("#showPassword").addEventListener("click", (event) => {
    const visible = passwordInput.type === "password";
    passwordInput.type = visible ? "text" : "password";
    event.currentTarget.textContent = visible ? "Ẩn" : "Hiện";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault(); errorBox.hidden = true;
    const email = emailInput.value.trim(); const password = passwordInput.value;
    if (!email || !password) { showError("Vui lòng nhập email và mật khẩu."); return; }
    submitButton.disabled = true; submitButton.innerHTML = "<span>Đang xác thực...</span><b>…</b>";
    let signedIn = false;
    try {
      const { data: authData, error: signInError } = await window.supabaseClient.auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;
      signedIn = true;
      const { data: profile, error: profileError } = await window.supabaseClient
        .from("profiles")
        .select("role, is_active, student_id")
        .eq("id", authData.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profile) {
        await window.supabaseClient.auth.signOut(); signedIn = false;
        showError("Tài khoản chưa được cấp hồ sơ và vai trò trong hệ thống. Vui lòng liên hệ quản trị viên.");
        return;
      }
      if (!profile.is_active) {
        await window.supabaseClient.auth.signOut(); signedIn = false;
        showError("Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.");
        return;
      }
      if (profile.role === "admin" || profile.role === "staff") {
        window.location.replace("index.html");
      } else if (profile.role === "student") {
        window.location.replace("student-portal.html");
      } else {
        await window.supabaseClient.auth.signOut(); signedIn = false;
        showError("Tài khoản chưa được gán vai trò hợp lệ. Vui lòng liên hệ quản trị viên.");
      }
    } catch (error) {
      console.error("Login error:", error);
      if (signedIn) await window.supabaseClient.auth.signOut().catch(() => {});
      showError(error.message || "Đăng nhập thất bại. Vui lòng kiểm tra thông tin và thử lại.");
    } finally {
      submitButton.disabled = false; submitButton.innerHTML = "<span>Đăng nhập</span><b>→</b>";
    }
  });
})();
