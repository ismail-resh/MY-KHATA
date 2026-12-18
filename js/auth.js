// ==================================================
// AUTH: LOGIN / SIGNUP / PASSWORD RESET / LOGOUT
// ==================================================

const MIN_PASSWORD_LENGTH = 6;      // Supabase > Auth > Password length-এর সাথে মিলিয়ে রাখুন
const OTP_RESEND_SECONDS = 60;      // Supabase-এর OTP resend limit (৬০ সেকেন্ড)
const AUTH_PAGE_IDS = ["loginPage", "signupPage", "forgotPage", "otpPage", "resetPage"];

// Email redirect (পুরনো link-based email-এর জন্য fallback)
const AUTH_REDIRECT_URL = "https://ismail-resh.github.io/MY-KHATA/";

// বর্তমানে চলমান OTP প্রক্রিয়া: "signup" | "recovery" | "email_change"
let otpState = { email: "", purpose: "" };
let otpTimer = null;
let recoveryVerified = false;       // Reset OTP আগেই verify হয়ে গেলে true
let passwordRecoveryActive = false; // Reset flow চলাকালীন app খুলবে না

// পুরনো email link (type=recovery) দিয়ে ঢুকলে সরাসরি app-এ না গিয়ে নতুন password পেজ দেখাব
const OPENED_FROM_RECOVERY_LINK = /(^|[#&?])type=recovery(&|$)/.test(window.location.hash + "&" + window.location.search);

supabaseClient.auth.onAuthStateChange((event) => {
  if(event === "PASSWORD_RECOVERY"){
    passwordRecoveryActive = true;
    recoveryVerified = true;
    showResetPage("", "link");
    if(typeof finishBoot === "function") finishBoot();
  }
});

function setButtonBusy(id, busy, busyText, normalText){
  const btn = document.getElementById(id);
  if(!btn) return;
  btn.disabled = !!busy;
  if(busy) btn.dataset.normalText = btn.textContent;
  btn.textContent = busy ? busyText : (normalText || btn.dataset.normalText || btn.textContent);
}

function cleanOtp(value){
  return String(value || "").replace(/\D/g, "").slice(0, 8);
}

function isValidEmail(email){
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

// OTP input-এ শুধু সংখ্যা রাখো (paste/autofill-এর জন্যও)
document.addEventListener("input", function(e){
  if(e.target && e.target.classList && e.target.classList.contains("av2-otp")){
    const cleaned = cleanOtp(e.target.value);
    if(e.target.value !== cleaned) e.target.value = cleaned;
  }
});

// Enter চাপলে সংশ্লিষ্ট বাটন চলবে
document.addEventListener("keydown", function(e){
  if(e.key !== "Enter") return;
  const map = {
    loginEmail:"login", loginPassword:"login",
    signupName:"signup", signupEmail:"signup", signupPassword:"signup", signupConfirm:"signup",
    forgotEmail:"resetPassword",
    otpCode:"verifySignupOtp",
    resetOtp:"verifyResetOtp", resetPassword1:"submitNewPassword", resetPassword2:"submitNewPassword",
    guestOtpCode:"verifyGuestUpgradeOtp"
  };
  const fn = e.target && map[e.target.id];
  if(fn && typeof window[fn] === "function"){ e.preventDefault(); window[fn](); }
});

function hideAuthPages(){
  AUTH_PAGE_IDS.forEach(id => {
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
  stopOtpTimer();
  hideAuthPages();
  document.getElementById("loginPage")?.classList.remove("hidden");
}

function showSignup(){
  stopOtpTimer();
  hideAuthPages();
  document.getElementById("signupPage").classList.remove("hidden");
}

function showForgotPassword(){
  stopOtpTimer();
  hideAuthPages();
  clearMessage("forgotMessage");
  // Login পেজে email লেখা থাকলে সেটা এখানে বসিয়ে দাও
  const loginEmail = document.getElementById("loginEmail")?.value.trim();
  const forgotEmail = document.getElementById("forgotEmail");
  if(forgotEmail && loginEmail && !forgotEmail.value) forgotEmail.value = loginEmail;
  document.getElementById("forgotPage").classList.remove("hidden");
}

// ---------- OTP resend countdown ----------
function otpResendButtons(){
  return ["otpResendBtn", "resetResendBtn", "guestOtpResendBtn"]
    .map(id => document.getElementById(id)).filter(Boolean);
}

function stopOtpTimer(){
  if(otpTimer){ clearInterval(otpTimer); otpTimer = null; }
  otpResendButtons().forEach(btn => { btn.disabled = false; btn.textContent = "আবার পাঠান"; });
}

function startOtpTimer(seconds){
  stopOtpTimer();
  let left = seconds || OTP_RESEND_SECONDS;
  const tick = () => {
    otpResendButtons().forEach(btn => {
      btn.disabled = true;
      btn.textContent = "আবার পাঠান (" + left + "s)";
    });
    if(left <= 0){ stopOtpTimer(); return; }
    left--;
  };
  tick();
  otpTimer = setInterval(tick, 1000);
}

function currentOtpMessageId(){
  if(otpState.purpose === "recovery") return "resetMessage";
  if(otpState.purpose === "email_change") return "guestUpgradeMessage";
  return "otpMessage";
}

async function resendOtp(){
  if(!otpState.email) return;
  const msgId = currentOtpMessageId();
  clearMessage(msgId);
  otpResendButtons().forEach(btn => btn.disabled = true);

  let error = null;
  if(otpState.purpose === "signup"){
    ({error} = await supabaseClient.auth.resend({type:"signup", email:otpState.email}));
  }else if(otpState.purpose === "recovery"){
    ({error} = await supabaseClient.auth.resetPasswordForEmail(otpState.email));
  }else if(otpState.purpose === "email_change"){
    ({error} = await supabaseClient.auth.resend({type:"email_change", email:otpState.email}));
  }

  if(error){
    showMessage(msgId, translateAuthError(error.message), false);
    // rate limit হলে কিছুক্ষণ অপেক্ষা করাও
    startOtpTimer(OTP_RESEND_SECONDS);
    return;
  }
  showMessage(msgId, "📧 নতুন কোড পাঠানো হয়েছে।", true);
  startOtpTimer(OTP_RESEND_SECONDS);
}

// ---------- LOGIN ----------
async function login(){
  clearMessage("loginMessage");
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;

  if(!email) return showMessage("loginMessage","Email দিন।",false);
  if(!password) return showMessage("loginMessage","Password দিন।",false);

  const { data, error } = await supabaseClient.auth.signInWithPassword({email,password});
  if(error){
    // Email verify করা নেই: নতুন কোড পাঠিয়ে সরাসরি verify পেজে নিয়ে যাও
    if(String(error.message).toLowerCase().includes("email not confirmed")){
      const {error:resendError} = await supabaseClient.auth.resend({type:"signup", email});
      showOtpPage(email, "signup");
      showMessage("otpMessage", resendError
        ? "📧 আপনার email এখনো verify হয়নি। নিচে \"আবার পাঠান\" চাপুন।"
        : "📧 আপনার email এখনো verify হয়নি। নতুন কোড পাঠানো হয়েছে।", !resendError);
      return;
    }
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
      "Guest mode চালু করা যায়নি। Supabase-এ Anonymous Sign-ins চালু আছে কি না দেখুন।",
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

// ---------- SIGNUP + EMAIL OTP ----------
function showOtpPage(email, purpose){
  otpState = { email, purpose };
  hideAuthPages();
  clearMessage("otpMessage");
  const label = document.getElementById("otpEmailLabel");
  if(label) label.textContent = email;
  const code = document.getElementById("otpCode");
  if(code) code.value = "";
  document.getElementById("otpPage")?.classList.remove("hidden");
  startOtpTimer(OTP_RESEND_SECONDS);
  setTimeout(() => code?.focus(), 50);
}

async function signup(){
  clearMessage("signupMessage");
  const name = document.getElementById("signupName")?.value.trim() || "";
  const email = document.getElementById("signupEmail").value.trim();
  const password = document.getElementById("signupPassword").value;
  const confirm = document.getElementById("signupConfirm").value;

  if(!name) return showMessage("signupMessage","আপনার নাম লিখুন।",false);
  if(!email) return showMessage("signupMessage","Email দিন।",false);
  if(!isValidEmail(email)) return showMessage("signupMessage","সঠিক email দিন।",false);
  if(password.length < MIN_PASSWORD_LENGTH) return showMessage("signupMessage","Password কমপক্ষে " + MIN_PASSWORD_LENGTH + " অক্ষরের হতে হবে।",false);
  if(password !== confirm) return showMessage("signupMessage","দুইটি Password একই নয়।",false);

  const btn = document.querySelector("#signupPage .av2-btn");
  if(btn){ btn.disabled = true; btn.dataset.t = btn.textContent; btn.textContent = "⏳ অপেক্ষা করুন..."; }

  try{
    const {data,error} = await supabaseClient.auth.signUp({
      email,
      password,
      options:{
        emailRedirectTo: AUTH_REDIRECT_URL,
        data:{ full_name:name }
      }
    });

    if(error){
      showMessage("signupMessage",translateAuthError(error.message),false);
      return;
    }

    // Email আগে থেকেই verified account থাকলে Supabase fake user ফেরত দেয় (identities খালি)
    if(data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0){
      showMessage("signupMessage","এই email দিয়ে আগে থেকেই account আছে। Login করুন অথবা Password ভুলে গেলে Reset করুন।",false);
      return;
    }

    if(data.session){
      // Supabase-এ "Confirm email" বন্ধ থাকলে সরাসরি ঢুকে যাবে
      showMessage("signupMessage","✅ Account তৈরি হয়েছে!",true);
      setTimeout(() => startApp(data.session),300);
    }else{
      showOtpPage(email, "signup");
    }
  }finally{
    if(btn){ btn.disabled = false; btn.textContent = btn.dataset.t || "Account তৈরি করুন"; }
  }
}

async function verifySignupOtp(){
  clearMessage("otpMessage");
  const token = cleanOtp(document.getElementById("otpCode")?.value);
  if(token.length < 6) return showMessage("otpMessage","ইমেইলে পাঠানো কোডটি লিখুন।",false);

  setButtonBusy("otpSubmit", true, "⏳ Verify হচ্ছে...");
  try{
    const {data,error} = await supabaseClient.auth.verifyOtp({
      email: otpState.email,
      token,
      type: "signup"
    });
    if(error){
      showMessage("otpMessage",translateAuthError(error.message),false);
      return;
    }
    stopOtpTimer();
    showMessage("otpMessage","✅ Email verify হয়েছে!",true);
    setTimeout(() => startApp(data.session),300);
  }finally{
    setButtonBusy("otpSubmit", false, "", "Verify করুন");
  }
}

// ---------- PASSWORD RESET (OTP) ----------
async function resetPassword(){
  clearMessage("forgotMessage");
  const email = document.getElementById("forgotEmail").value.trim();
  if(!email) return showMessage("forgotMessage","Email দিন।",false);
  if(!isValidEmail(email)) return showMessage("forgotMessage","সঠিক email দিন।",false);

  setButtonBusy("forgotSubmit", true, "⏳ পাঠানো হচ্ছে...");
  try{
    const {error} = await supabaseClient.auth.resetPasswordForEmail(email);
    if(error){
      showMessage("forgotMessage",translateAuthError(error.message),false);
      return;
    }
    // নিরাপত্তার জন্য: email আছে কি না তা আলাদা করে বলা হয় না
    showResetPage(email, "otp");
    showMessage("resetMessage","📧 ওই email-এ account থাকলে কোড পাঠানো হয়েছে।",true);
  }finally{
    setButtonBusy("forgotSubmit", false, "", "কোড পাঠান");
  }
}

function showResetStep(step){
  const isOtp = step === "otp";
  document.getElementById("resetStepOtp")?.classList.toggle("hidden", !isOtp);
  document.getElementById("resetStepPassword")?.classList.toggle("hidden", isOtp);
  const title = document.getElementById("resetTitle");
  if(title) title.textContent = isOtp ? "কোড Verify করুন" : "নতুন Password";
  const hint = document.getElementById("resetHint");
  if(hint){
    if(isOtp){
      hint.innerHTML = "আমরা <b></b>-এ একটি কোড পাঠিয়েছি। কোডটি নিচে লিখুন।";
      const b = hint.querySelector("b");
      if(b) b.textContent = otpState.email;
    }else{
      hint.textContent = "✅ Verify সম্পন্ন। এখন আপনার নতুন Password দিন।";
    }
  }
}

function showResetPage(email, mode){
  hideAuthPages();
  document.getElementById("app")?.classList.add("hidden");
  document.getElementById("bootLoader")?.classList.add("hide");
  clearMessage("resetMessage");

  const isLink = mode === "link";
  otpState = { email, purpose: "recovery" };
  recoveryVerified = isLink;

  ["resetOtp","resetPassword1","resetPassword2"].forEach(id => {
    const el = document.getElementById(id); if(el) el.value = "";
  });
  showResetStep(isLink ? "password" : "otp");
  document.getElementById("resetPage")?.classList.remove("hidden");

  if(isLink){
    setTimeout(() => document.getElementById("resetPassword1")?.focus(), 50);
  }else{
    startOtpTimer(OTP_RESEND_SECONDS);
    setTimeout(() => document.getElementById("resetOtp")?.focus(), 50);
  }
}

// ধাপ ১: শুধু কোড verify
async function verifyResetOtp(){
  clearMessage("resetMessage");
  const token = cleanOtp(document.getElementById("resetOtp")?.value);
  if(token.length < 6) return showMessage("resetMessage","ইমেইলে পাঠানো কোডটি লিখুন।",false);

  setButtonBusy("resetOtpSubmit", true, "⏳ Verify হচ্ছে...");
  try{
    const {error} = await supabaseClient.auth.verifyOtp({
      email: otpState.email,
      token,
      type: "recovery"
    });
    if(error){
      showMessage("resetMessage",translateAuthError(error.message),false);
      return;
    }
    recoveryVerified = true;
    passwordRecoveryActive = true; // নতুন password না দেওয়া পর্যন্ত app খুলবে না
    stopOtpTimer();
    showResetStep("password");
    setTimeout(() => document.getElementById("resetPassword1")?.focus(), 50);
  }finally{
    setButtonBusy("resetOtpSubmit", false, "", "Verify করুন");
  }
}

// ধাপ ২: নতুন password সেট
async function submitNewPassword(){
  clearMessage("resetMessage");
  const p1 = document.getElementById("resetPassword1").value;
  const p2 = document.getElementById("resetPassword2").value;

  if(!recoveryVerified){
    showResetStep("otp");
    return showMessage("resetMessage","আগে কোড verify করুন।",false);
  }
  if(p1.length < MIN_PASSWORD_LENGTH) return showMessage("resetMessage","Password কমপক্ষে " + MIN_PASSWORD_LENGTH + " অক্ষরের হতে হবে।",false);
  if(p1 !== p2) return showMessage("resetMessage","দুইটি Password একই নয়।",false);

  setButtonBusy("resetSubmit", true, "⏳ অপেক্ষা করুন...");
  try{
    const {error} = await supabaseClient.auth.updateUser({password:p1});
    if(error){
      showMessage("resetMessage",translateAuthError(error.message),false);
      return;
    }

    passwordRecoveryActive = false;
    recoveryVerified = false;
    if(window.history && history.replaceState) history.replaceState(null, "", window.location.pathname);

    showMessage("resetMessage","✅ Password পরিবর্তন হয়েছে!",true);
    const {data:{session}} = await supabaseClient.auth.getSession();
    setTimeout(() => startApp(session || null),600);
  }finally{
    setButtonBusy("resetSubmit", false, "", "Password পরিবর্তন করুন");
  }
}

async function cancelPasswordReset(){
  // Reset অসম্পূর্ণ রেখে বের হলে recovery session ফেলে দাও, যাতে না চাইতেই app খুলে না যায়
  if(recoveryVerified || passwordRecoveryActive){
    try{ await supabaseClient.auth.signOut(); }catch(_){}
  }
  recoveryVerified = false;
  passwordRecoveryActive = false;
  showLogin();
}


// ==================================================
// GUEST -> PERMANENT ACCOUNT
// Keeps the SAME Supabase user id, so all guest
// customers and transactions stay attached to the account.
// ==================================================

function isGuestSession(session){
  return !!session?.user?.is_anonymous;
}

let guestUpgradeDraft = null; // শুধু memory-তে; password কোথাও সেভ হয় না

function guestShowStep(step){
  document.getElementById("guestStepForm")?.classList.toggle("hidden", step !== "form");
  document.getElementById("guestStepOtp")?.classList.toggle("hidden", step !== "otp");
  const submit = document.getElementById("guestUpgradeSubmit");
  if(submit){
    submit.textContent = step === "otp" ? "Verify করুন" : "কোড পাঠান";
    submit.onclick = step === "otp" ? verifyGuestUpgradeOtp : upgradeGuestAccount;
  }
}

function openGuestUpgrade(){
  const modal = document.getElementById("guestUpgradeModal");
  if(!modal) return;
  modal.classList.remove("hidden");
  guestUpgradeDraft = null;
  guestShowStep("form");
  clearMessage("guestUpgradeMessage");
  const email = document.getElementById("guestUpgradeEmail");
  if(email) email.focus();
}

function closeGuestUpgrade(){
  const modal = document.getElementById("guestUpgradeModal");
  if(modal) modal.classList.add("hidden");
  stopOtpTimer();
  guestUpgradeDraft = null;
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

  if(!email) return showMessage("guestUpgradeMessage","Email দিন।",false);
  if(!isValidEmail(email)) return showMessage("guestUpgradeMessage","সঠিক email দিন।",false);
  if(password.length < MIN_PASSWORD_LENGTH) return showMessage("guestUpgradeMessage","Password কমপক্ষে " + MIN_PASSWORD_LENGTH + " অক্ষরের হতে হবে।",false);
  if(password !== confirm) return showMessage("guestUpgradeMessage","দুইটি Password একই নয়।",false);

  setButtonBusy("guestUpgradeSubmit", true, "⏳ কোড পাঠানো হচ্ছে...");

  try{
    const {data:{session}} = await supabaseClient.auth.getSession();

    if(!isGuestSession(session)){
      showMessage("guestUpgradeMessage","এই session আর Guest mode-এ নেই।",false);
      return;
    }

    // Supabase anonymous user upgrade করলে user id একই থাকে।
    const {data,error} = await supabaseClient.auth.updateUser({email},{emailRedirectTo:AUTH_REDIRECT_URL});

    if(error){
      showMessage("guestUpgradeMessage",translateAuthError(error.message),false);
      return;
    }

    // Email confirmation বন্ধ থাকলে সরাসরি password সেট করা যায়
    if(data?.user?.email_confirmed_at){
      await finalizeGuestUpgrade(password, email);
      return;
    }

    // পুরনো link-ভিত্তিক flow-এর fallback হিসেবে flag রাখা হলো
    localStorage.setItem("mykhata_guest_upgrade_pending", "1");
    guestUpgradeDraft = { email, password };
    otpState = { email, purpose: "email_change" };
    const label = document.getElementById("guestOtpEmailLabel");
    if(label) label.textContent = email;
    const code = document.getElementById("guestOtpCode");
    if(code) code.value = "";
    guestShowStep("otp");
    startOtpTimer(OTP_RESEND_SECONDS);
    setTimeout(() => code?.focus(), 50);

  }catch(error){
    console.error("Guest upgrade error:",error);
    showMessage("guestUpgradeMessage","Account তৈরি করা যায়নি। আবার চেষ্টা করুন।",false);
  }finally{
    const stepIsOtp = !document.getElementById("guestStepOtp")?.classList.contains("hidden");
    setButtonBusy("guestUpgradeSubmit", false, "", stepIsOtp ? "Verify করুন" : "কোড পাঠান");
  }
}

async function verifyGuestUpgradeOtp(){
  clearMessage("guestUpgradeMessage");
  const token = cleanOtp(document.getElementById("guestOtpCode")?.value);
  if(token.length < 6) return showMessage("guestUpgradeMessage","ইমেইলে পাঠানো কোডটি লিখুন।",false);
  if(!guestUpgradeDraft) return showMessage("guestUpgradeMessage","আবার শুরু করুন।",false);

  setButtonBusy("guestUpgradeSubmit", true, "⏳ Verify হচ্ছে...");
  try{
    const {error} = await supabaseClient.auth.verifyOtp({
      email: guestUpgradeDraft.email,
      token,
      type: "email_change"
    });
    if(error){
      showMessage("guestUpgradeMessage",translateAuthError(error.message),false);
      return;
    }
    await finalizeGuestUpgrade(guestUpgradeDraft.password, guestUpgradeDraft.email);
  }catch(error){
    console.error("Guest OTP error:",error);
    showMessage("guestUpgradeMessage","Verify করা যায়নি। আবার চেষ্টা করুন।",false);
  }finally{
    setButtonBusy("guestUpgradeSubmit", false, "", "Verify করুন");
  }
}

async function finalizeGuestUpgrade(password, email){
  const {error:passwordError} = await supabaseClient.auth.updateUser({password});
  if(passwordError){
    // Email verify হয়ে গেছে কিন্তু password সেট হয়নি: পরে password সেট করার modal দেখানো হবে
    showMessage("guestUpgradeMessage",translateAuthError(passwordError.message),false);
    return;
  }
  localStorage.removeItem("mykhata_guest_upgrade_pending");
  guestUpgradeDraft = null;
  stopOtpTimer();
  closeGuestUpgrade();
  showGuestUpgradeButton(false);
  const userEmailEl = document.getElementById("userEmail");
  if(userEmailEl) userEmailEl.innerText = email;
  alert("✅ Account তৈরি হয়েছে! আপনার আগের সব হিসাব ঠিক রাখা হয়েছে।");
}

async function finishGuestUpgrade(){
  clearMessage("guestPasswordMessage");

  const password = document.getElementById("guestFinalPassword")?.value || "";
  const confirm = document.getElementById("guestFinalConfirm")?.value || "";
  const submit = document.getElementById("guestPasswordSubmit");

  if(password.length < MIN_PASSWORD_LENGTH) return showMessage("guestPasswordMessage","Password কমপক্ষে " + MIN_PASSWORD_LENGTH + " অক্ষরের হতে হবে।",false);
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
