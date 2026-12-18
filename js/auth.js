// ==================================================
// AUTH: LOGIN / SIGNUP / PASSWORD RESET / LOGOUT
// ==================================================

function hideAuthPages(){
  ["loginPage", "signupPage", "forgotPage", "otpPage", "newPasswordPage"].forEach(id => {
    document.getElementById(id)?.classList.add("hidden");
  });
}

function showLogin(){
  // Always hide the app before showing an authentication screen.
  document.getElementById("app")?.classList.add("hidden");
  document.querySelector(".bottom-nav")?.style.setProperty("display", "none");
  // myProfilePage can be outside #app in the current HTML structure, so hide it directly.
  document.querySelectorAll("#myProfilePage, .my-profile-page").forEach(el => el.classList.add("hidden"));
  document.getElementById("myProfileModal")?.classList.add("hidden");
  document.getElementById("transactionSuccessOverlay")?.classList.add("hidden");
  document.getElementById("guestPasswordModal")?.classList.add("hidden");
  hideAuthPages();
  document.getElementById("loginPage")?.classList.remove("hidden");
}

function showSignup(){
  hideAuthPages();
  document.getElementById("signupPage").classList.remove("hidden");
}

function showForgotPassword(){
  hideAuthPages();
  document.getElementById("forgotPage").classList.remove("hidden");
}

async function login(){
  clearMessage("loginMessage");
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;

  if(!email) return showMessage("loginMessage","Email দিন।",false);
  if(!password) return showMessage("loginMessage","Password দিন।",false);

  const { data, error } = await supabaseClient.auth.signInWithPassword({email,password});
  if(error){
    showMessage("loginMessage",translateAuthError(error.message),false);
    return;
  }
  await startApp(data.session);
}


async function guestLogin(){
  clearMessage("loginMessage");

  const guestButton = document.querySelector(".guest-btn");
  if(guestButton){
    guestButton.disabled = true;
    guestButton.textContent = "⏳ Guest mode চালু হচ্ছে...";
  }

  const { data, error } = await supabaseClient.auth.signInAnonymously();

  if(error){
    console.error("Guest login error:", error);
    showMessage(
      "loginMessage",
      "Guest mode চালু করা যায়নি। Supabase-এ Anonymous Sign-ins চালু আছে কি না দেখুন।",
      false
    );
    if(guestButton){
      guestButton.disabled = false;
      guestButton.textContent = "👤 Guest হিসেবে ব্যবহার করুন";
    }
    return;
  }

  await startApp(data.session);
}

async function signup(){
  clearMessage("signupMessage");

  const name = document.getElementById("signupName")?.value.trim() || "";
  const email = document.getElementById("signupEmail")?.value.trim().toLowerCase() || "";
  const password = document.getElementById("signupPassword")?.value || "";
  const confirm = document.getElementById("signupConfirm")?.value || "";
  const button = document.querySelector('#signupPage button[onclick="signup()"]');

  if(!name) return showMessage("signupMessage", "আপনার নাম লিখুন।", false);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showMessage("signupMessage", "সঠিক Email Address লিখুন।", false);
  if(password.length < 6) return showMessage("signupMessage", "Password কমপক্ষে ৬ অক্ষরের হতে হবে।", false);
  if(password !== confirm) return showMessage("signupMessage", "দুইটি Password একই নয়।", false);

  if(button){ button.disabled = true; button.dataset.originalText = button.textContent; button.textContent = "⏳ Account তৈরি হচ্ছে..."; }

  try{
    const {data,error} = await supabaseClient.auth.signUp({
      email,
      password,
      options:{ data:{ full_name:name } }
    });

    if(error){
      showMessage("signupMessage", translateAuthError(error.message), false);
      return;
    }

    // If email confirmation is disabled in Supabase, continue normally.
    if(data.session){
      await startApp(data.session);
      return;
    }

    sessionStorage.setItem("mm_auth_email", email);
    sessionStorage.setItem("mm_auth_mode", "signup");
    showOTPPage("signup", email);
  }catch(error){
    console.error("Signup error:", error);
    showMessage("signupMessage", "Account তৈরি করা যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।", false);
  }finally{
    if(button){ button.disabled = false; button.textContent = button.dataset.originalText || "Account তৈরি করুন"; }
  }
}

function showOTPPage(mode, email){
  hideAuthPages();
  document.getElementById("app")?.classList.add("hidden");
  document.querySelector(".bottom-nav")?.style.setProperty("display", "none");
  document.getElementById("otpPage")?.classList.remove("hidden");
  const subtitle = document.getElementById("otpSubtitle");
  if(subtitle) subtitle.textContent = `আমরা ${email}-এ ৬ ডিজিটের OTP পাঠিয়েছি।`;
  const input = document.getElementById("otpInput");
  if(input){ input.value = ""; input.focus(); }
  clearMessage("otpMessage");
}

function cancelOTP(){
  sessionStorage.removeItem("mm_auth_email");
  sessionStorage.removeItem("mm_auth_mode");
  showLogin();
}

async function verifyEmailOTP(){
  clearMessage("otpMessage");
  const email = sessionStorage.getItem("mm_auth_email");
  const mode = sessionStorage.getItem("mm_auth_mode");
  const token = document.getElementById("otpInput")?.value.trim() || "";
  const button = document.getElementById("verifyOtpButton");

  if(!email || !["signup", "recovery"].includes(mode)){
    return showMessage("otpMessage", "Verification session পাওয়া যায়নি। আবার OTP পাঠান।", false);
  }
  if(!/^\d{6}$/.test(token)) return showMessage("otpMessage", "সঠিক ৬ ডিজিটের OTP লিখুন।", false);

  if(button){ button.disabled = true; button.textContent = "যাচাই হচ্ছে..."; }
  try{
    const {data,error} = await supabaseClient.auth.verifyOtp({
      email,
      token,
      type: mode === "signup" ? "signup" : "recovery"
    });
    if(error){
      showMessage("otpMessage", translateAuthError(error.message), false);
      return;
    }

    if(mode === "signup"){
      sessionStorage.removeItem("mm_auth_email");
      sessionStorage.removeItem("mm_auth_mode");
      if(!data.session){
        showMessage("otpMessage", "Email verify হয়েছে। এখন Login করুন।", true);
        showLogin();
        return;
      }
      await startApp(data.session);
      return;
    }

    // Keep the recovery session active until updateUser(password) succeeds.
    hideAuthPages();
    document.getElementById("newPasswordPage")?.classList.remove("hidden");
    clearMessage("newPasswordMessage");
  }catch(error){
    console.error("OTP verification error:", error);
    showMessage("otpMessage", "OTP যাচাই করা যায়নি। আবার চেষ্টা করুন।", false);
  }finally{
    if(button){ button.disabled = false; button.textContent = "OTP যাচাই করুন"; }
  }
}

async function resendEmailOTP(){
  clearMessage("otpMessage");
  const email = sessionStorage.getItem("mm_auth_email");
  const mode = sessionStorage.getItem("mm_auth_mode");
  const button = document.getElementById("resendOtpButton");
  if(!email || !["signup", "recovery"].includes(mode)){
    return showMessage("otpMessage", "Email পাওয়া যায়নি। আবার শুরু করুন।", false);
  }

  if(button){ button.disabled = true; button.textContent = "পাঠানো হচ্ছে..."; }
  try{
    const result = mode === "signup"
      ? await supabaseClient.auth.resend({ type:"signup", email })
      : await supabaseClient.auth.resetPasswordForEmail(email);

    if(result.error){
      showMessage("otpMessage", translateAuthError(result.error.message), false);
      return;
    }
    showMessage("otpMessage", "নতুন OTP পাঠানো হয়েছে। Inbox ও Spam folder পরীক্ষা করুন।", true);
  }catch(error){
    console.error("Resend OTP error:", error);
    showMessage("otpMessage", "OTP পাঠানো যায়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।", false);
  }finally{
    if(button){ button.disabled = false; button.textContent = "আবার OTP পাঠান"; }
  }
}

async function resetPassword(){
  clearMessage("forgotMessage");
  const email = document.getElementById("forgotEmail")?.value.trim().toLowerCase() || "";
  const button = document.getElementById("resetPasswordButton");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
    return showMessage("forgotMessage", "সঠিক Email Address লিখুন।", false);
  }

  if(button){ button.disabled = true; button.textContent = "⏳ OTP পাঠানো হচ্ছে..."; }
  try{
    const {error} = await supabaseClient.auth.resetPasswordForEmail(email);
    if(error){
      showMessage("forgotMessage", translateAuthError(error.message), false);
      return;
    }
    sessionStorage.setItem("mm_auth_email", email);
    sessionStorage.setItem("mm_auth_mode", "recovery");
    showOTPPage("recovery", email);
  }catch(error){
    console.error("Password recovery error:", error);
    showMessage("forgotMessage", "OTP পাঠানো যায়নি। আবার চেষ্টা করুন।", false);
  }finally{
    if(button){ button.disabled = false; button.textContent = "OTP পাঠান"; }
  }
}

async function saveNewPassword(){
  clearMessage("newPasswordMessage");
  const password = document.getElementById("newPassword")?.value || "";
  const confirm = document.getElementById("confirmNewPassword")?.value || "";
  const button = document.getElementById("saveNewPasswordButton");

  if(password.length < 8) return showMessage("newPasswordMessage", "নিরাপত্তার জন্য Password কমপক্ষে ৮ অক্ষরের দিন।", false);
  if(password !== confirm) return showMessage("newPasswordMessage", "দুইটি Password একই নয়।", false);

  if(button){ button.disabled = true; button.textContent = "⏳ Password সংরক্ষণ হচ্ছে..."; }
  try{
    const {data:{session}, error:sessionError} = await supabaseClient.auth.getSession();
    if(sessionError || !session){
      showMessage("newPasswordMessage", "Recovery session পাওয়া যায়নি। আবার Password Reset শুরু করুন।", false);
      return;
    }

    const {error} = await supabaseClient.auth.updateUser({ password });
    if(error){
      showMessage("newPasswordMessage", translateAuthError(error.message), false);
      return;
    }

    sessionStorage.removeItem("mm_auth_email");
    sessionStorage.removeItem("mm_auth_mode");
    await supabaseClient.auth.signOut({ scope:"local" });
    document.getElementById("newPassword") && (document.getElementById("newPassword").value = "");
    document.getElementById("confirmNewPassword") && (document.getElementById("confirmNewPassword").value = "");
    showLogin();
    showMessage("loginMessage", "✅ Password সফলভাবে পরিবর্তন হয়েছে। নতুন Password দিয়ে Login করুন।", true);
  }catch(error){
    console.error("Save new password error:", error);
    showMessage("newPasswordMessage", "Password পরিবর্তন করা যায়নি। আবার চেষ্টা করুন।", false);
  }finally{
    if(button){ button.disabled = false; button.textContent = "নতুন Password সংরক্ষণ করুন"; }
  }
}

// ==================================================
// GUEST -> PERMANENT ACCOUNT
// Keeps the SAME Supabase user id, so all guest
// customers and transactions stay attached to the account.
// ==================================================

function isGuestSession(session){
  return !!session?.user?.is_anonymous;
}

function openGuestUpgrade(){
  const modal = document.getElementById("guestUpgradeModal");
  if(!modal) return;
  modal.classList.remove("hidden");
  clearMessage("guestUpgradeMessage");
  const email = document.getElementById("guestUpgradeEmail");
  if(email) email.focus();
}

function closeGuestUpgrade(){
  const modal = document.getElementById("guestUpgradeModal");
  if(modal) modal.classList.add("hidden");
}

function showGuestUpgradeButton(show){
  const btn = document.getElementById("upgradeGuestBtn");
  if(btn) btn.classList.toggle("hidden", !show);
}

async function upgradeGuestAccount(){
  clearMessage("guestUpgradeMessage");

  const email = document.getElementById("guestUpgradeEmail")?.value.trim();
  const password = document.getElementById("guestUpgradePassword")?.value || "";
  const confirm = document.getElementById("guestUpgradeConfirm")?.value || "";
  const submit = document.getElementById("guestUpgradeSubmit");

  if(!email) return showMessage("guestUpgradeMessage","Email দিন।",false);
  if(password.length < 6) return showMessage("guestUpgradeMessage","Password কমপক্ষে ৬ অক্ষরের হতে হবে।",false);
  if(password !== confirm) return showMessage("guestUpgradeMessage","দুইটি Password একই নয়।",false);

  if(submit){
    submit.disabled = true;
    submit.textContent = "⏳ Account তৈরি হচ্ছে...";
  }

  try{
    const {data:{session}} = await supabaseClient.auth.getSession();

    if(!isGuestSession(session)){
      showMessage("guestUpgradeMessage","এই session আর Guest mode-এ নেই।",false);
      return;
    }

    // Mark the upgrade flow without storing the password.
    localStorage.setItem("mykhata_guest_upgrade_pending", "1");

    // Supabase keeps the same user ID when an anonymous user is upgraded.
    // With email confirmation enabled, password must be set after verification.
    const {data,error} = await supabaseClient.auth.updateUser({
      email,
      options:{
        emailRedirectTo:"https://ismail-resh.github.io/MY-KHATA/"
      }
    });

    if(error){
      localStorage.removeItem("mykhata_guest_upgrade_pending");
      showMessage("guestUpgradeMessage",translateAuthError(error.message),false);
      return;
    }

    const updatedUser = data?.user;

    // If email confirmation is disabled, we can set the password immediately.
    if(updatedUser?.email_confirmed_at){
      const {error:passwordError} = await supabaseClient.auth.updateUser({password});

      if(passwordError){
        showMessage("guestUpgradeMessage",translateAuthError(passwordError.message),false);
        return;
      }

      localStorage.removeItem("mykhata_guest_upgrade_pending");
      closeGuestUpgrade();
      showGuestUpgradeButton(false);
      const userEmailEl = document.getElementById("userEmail");
      if(userEmailEl) userEmailEl.innerText = email;
      alert("✅ Account তৈরি হয়েছে! আপনার আগের সব হিসাব ঠিক রাখা হয়েছে।");
      return;
    }

    closeGuestUpgrade();
    showMessage("loginMessage",`📧 ${email}-এ verification link পাঠানো হয়েছে। Email verify করার পর এই website-এ আবার ঢুকলে password সেট করার option আসবে। আপনার Guest-এর সব হিসাব একই থাকবে।`,true);
    showLogin();

  }catch(error){
    console.error("Guest upgrade error:",error);
    showMessage("guestUpgradeMessage","Account তৈরি করা যায়নি। আবার চেষ্টা করুন।",false);
  }finally{
    if(submit){
      submit.disabled = false;
      submit.textContent = "Account তৈরি করুন";
    }
  }
}

async function finishGuestUpgrade(){
  clearMessage("guestPasswordMessage");

  const password = document.getElementById("guestFinalPassword")?.value || "";
  const confirm = document.getElementById("guestFinalConfirm")?.value || "";
  const submit = document.getElementById("guestPasswordSubmit");

  if(password.length < 6) return showMessage("guestPasswordMessage","Password কমপক্ষে ৬ অক্ষরের হতে হবে।",false);
  if(password !== confirm) return showMessage("guestPasswordMessage","দুইটি Password একই নয়।",false);

  if(submit){
    submit.disabled = true;
    submit.textContent = "⏳ Password সেট হচ্ছে...";
  }

  try{
    const {data:{session}} = await supabaseClient.auth.getSession();
    if(!session?.user || session.user.is_anonymous){
      showMessage("guestPasswordMessage","Email verify করার পর এই browser-এই ফিরে আসুন।",false);
      return;
    }

    const {data,error} = await supabaseClient.auth.updateUser({password});
    if(error){
      showMessage("guestPasswordMessage",translateAuthError(error.message),false);
      return;
    }

    localStorage.removeItem("mykhata_guest_upgrade_pending");
    document.getElementById("guestPasswordModal")?.classList.add("hidden");
    showGuestUpgradeButton(false);

    const userEmailEl = document.getElementById("userEmail");
    if(userEmailEl) userEmailEl.innerText = data?.user?.email || "";

    alert("✅ Account তৈরি সম্পন্ন হয়েছে! আপনার আগের সব customer ও transaction একই account-এ রাখা হয়েছে।");
  }catch(error){
    console.error("Guest password setup error:",error);
    showMessage("guestPasswordMessage","Password সেট করা যায়নি। আবার চেষ্টা করুন।",false);
  }finally{
    if(submit){
      submit.disabled = false;
      submit.textContent = "Password সেট করুন";
    }
  }
}

async function checkPendingGuestUpgrade(session){
  if(!session?.user) return;

  const pending = localStorage.getItem("mykhata_guest_upgrade_pending");
  if(!pending) return;

  // Once email verification succeeds, Supabase no longer marks the user anonymous.
  if(!session.user.is_anonymous && session.user.email_confirmed_at){
    const modal = document.getElementById("guestPasswordModal");
    if(modal){
      modal.classList.remove("hidden");
      clearMessage("guestPasswordMessage");
      document.getElementById("guestFinalPassword")?.focus();
    }
  }
}

async function logout(){
  const logoutButtons = document.querySelectorAll('[onclick="logout()"]');
  logoutButtons.forEach(button => {
    button.disabled = true;
    button.dataset.originalText = button.textContent;
  });

  try {
    // Do not lose unsynced offline changes: try to sync first, block logout if anything is still pending.
    const off = window.offlineSupport;
    if (off && typeof off.hasPendingChanges === "function") {
      if (navigator.onLine && await off.hasPendingChanges()) { try { await off.processOutbox(); } catch (_) {} }
      if (await off.hasPendingChanges()) {
        alert("কিছু পরিবর্তন এখনো সিঙ্ক হয়নি। ইন্টারনেট চালু করে সিঙ্ক শেষ হওয়া পর্যন্ত অপেক্ষা করুন, তারপর লগ আউট করুন — নইলে ডেটা হারাবে।");
        return;
      }
      var logoutOwnerId = await off.currentOwnerId();
    }
    // Hide app immediately to prevent the dashboard appearing behind login.
    document.getElementById("app")?.classList.add("hidden");
    document.querySelector(".bottom-nav")?.style.setProperty("display", "none");
    // Hide profile independently from #app so it cannot remain below the login card.
    document.querySelectorAll("#myProfilePage, .my-profile-page").forEach(el => el.classList.add("hidden"));
    document.getElementById("myProfileModal")?.classList.add("hidden");
    document.getElementById("transactionSuccessOverlay")?.classList.add("hidden");

    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    if (window.offlineSupport && logoutOwnerId) await offlineSupport.clearLocalDataForCurrentUser(logoutOwnerId);

    transactions = [];
    currentCustomer = null;
    showLogin();
  } catch (error) {
    console.error("Logout error:", error);
    // If sign-out fails, restore the app rather than leaving the user on a broken screen.
    document.getElementById("app")?.classList.remove("hidden");
    if (typeof showHome === "function") showHome();
    alert("লগ আউট করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।");
  } finally {
    logoutButtons.forEach(button => {
      button.disabled = false;
    });
  }
}
