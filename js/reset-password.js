(() => {
  const client = window.supabaseClient;
  const requestForm = document.querySelector("#requestResetForm");
  const updateForm = document.querySelector("#updatePasswordForm");
  const show = (element, message) => { element.textContent = message; element.hidden = false; };
  const recoveryMode = new URLSearchParams(window.location.search).get("mode") === "update";

  function activatePasswordForm() {
    requestForm.hidden = true;
    updateForm.hidden = false;
    document.querySelector("#resetHeading").innerHTML = "Tạo mật khẩu<br>mới";
    document.querySelector("#resetIntro").textContent = "Chọn mật khẩu mới cho tài khoản của bạn.";
  }

  client.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY" && session) activatePasswordForm();
  });

  if (recoveryMode) {
    client.auth.getSession().then(({ data }) => {
      if (data.session) activatePasswordForm();
      else show(document.querySelector("#requestError"), "Liên kết đã hết hạn hoặc không hợp lệ. Hãy yêu cầu liên kết mới.");
    });
  }

  requestForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.querySelector("#resetEmail").value.trim();
    const error = document.querySelector("#requestError");
    const success = document.querySelector("#requestSuccess");
    const button = document.querySelector("#requestButton");
    error.hidden = true; success.hidden = true;
    if (!email) { show(error, "Vui lòng nhập email tài khoản."); return; }
    button.disabled = true;
    try {
      const folder = window.location.pathname.slice(0, window.location.pathname.lastIndexOf("/") + 1);
      const redirectTo = `${window.location.origin}${folder}reset-password.html?mode=update`;
      const { error: resetError } = await client.auth.resetPasswordForEmail(email, { redirectTo });
      if (resetError) throw resetError;
      show(success, "Nếu email này thuộc tài khoản Supabase, liên kết khôi phục sẽ được gửi tới hộp thư của bạn.");
    } catch (errorValue) {
      show(error, errorValue.message || "Không gửi được email khôi phục. Hãy thử lại.");
    } finally { button.disabled = false; }
  });

  updateForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = document.querySelector("#newPassword").value;
    const confirm = document.querySelector("#confirmPassword").value;
    const error = document.querySelector("#updateError");
    const success = document.querySelector("#updateSuccess");
    const button = document.querySelector("#updateButton");
    error.hidden = true; success.hidden = true;
    if (password.length < 8) { show(error, "Mật khẩu mới cần có ít nhất 8 ký tự."); return; }
    if (password !== confirm) { show(error, "Hai mật khẩu chưa khớp nhau."); return; }
    button.disabled = true;
    try {
      const { error: updateError } = await client.auth.updateUser({ password });
      if (updateError) throw updateError;
      show(success, "Đã đổi mật khẩu. Bạn sẽ được đưa về trang đăng nhập.");
      await client.auth.signOut();
      setTimeout(() => window.location.replace("login.html"), 1300);
    } catch (errorValue) {
      show(error, errorValue.message || "Không đổi được mật khẩu. Hãy yêu cầu liên kết recovery mới.");
    } finally { button.disabled = false; }
  });
})();
