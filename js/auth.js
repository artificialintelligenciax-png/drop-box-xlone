/*
  ===== Fully simulated auth =====
  Nothing here is checked against anything real. Google/Apple buttons and the
  email form all just create (or reuse) a lightweight "user" record in
  localStorage and set a session — there is no password, no verification.
*/

const DB_USERS_KEY = "dbclone_users";
const DB_SESSION_KEY = "dbclone_session";

function getUsers() { return JSON.parse(localStorage.getItem(DB_USERS_KEY) || "[]"); }
function saveUsers(users) { localStorage.setItem(DB_USERS_KEY, JSON.stringify(users)); }
function setSession(email) { localStorage.setItem(DB_SESSION_KEY, email); }
function getSession() { return localStorage.getItem(DB_SESSION_KEY); }
function clearSession() { localStorage.removeItem(DB_SESSION_KEY); }

function getCurrentUser() {
  const email = getSession();
  if (!email) return null;
  return getUsers().find(u => u.email === email) || null;
}

// creates the user if they don't exist yet, then logs them in — always succeeds
function loginOrCreate(email, name) {
  const users = getUsers();
  let user = users.find(u => u.email === email);
  if (!user) {
    user = { email, name: name || email.split("@")[0] };
    users.push(user);
    saveUsers(users);
  } else if (name && user.name !== name) {
    user.name = name;
    saveUsers(users);
  }
  setSession(email);
}

// ---------- index.html (auth page) wiring ----------
const onAuthPage = document.getElementById("email-form") !== null;

if (onAuthPage) {
  if (getCurrentUser()) {
    window.location.href = "dashboard.html";
  }

  let mode = "signin";
  const heading = document.getElementById("auth-heading");
  const nameField = document.getElementById("name-field");
  const nameInput = document.getElementById("name-input");
  const submitBtn = document.getElementById("submit-btn");
  const switchText = document.getElementById("switch-text");
  const switchBtn = document.getElementById("switch-btn");

  switchBtn.addEventListener("click", () => {
    mode = mode === "signin" ? "signup" : "signin";
    if (mode === "signup") {
      heading.textContent = "Create an account";
      nameField.hidden = false;
      submitBtn.textContent = "Sign up";
      switchText.textContent = "Already have an account?";
      switchBtn.textContent = "Sign in";
    } else {
      heading.textContent = "Sign in";
      nameField.hidden = true;
      submitBtn.textContent = "Continue";
      switchText.textContent = "Don't have an account?";
      switchBtn.textContent = "Sign up";
    }
  });

  document.getElementById("email-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = document.getElementById("email-input").value.trim().toLowerCase();
    if (!email) return;
    const name = mode === "signup" ? nameInput.value.trim() : null;
    loginOrCreate(email, name);
    window.location.href = "dashboard.html";
  });

  document.getElementById("google-btn").addEventListener("click", () => {
    loginOrCreate("you@gmail.com", "Google User");
    window.location.href = "dashboard.html";
  });

  document.getElementById("apple-btn").addEventListener("click", () => {
    loginOrCreate("you@icloud.com", "Apple User");
    window.location.href = "dashboard.html";
  });
}
