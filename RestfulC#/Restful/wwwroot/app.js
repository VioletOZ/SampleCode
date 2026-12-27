const TOKEN_KEY = "restful.token";

function getToken() { return localStorage.getItem(TOKEN_KEY); }
function setToken(t) { localStorage.setItem(TOKEN_KEY, t); }
function clearToken() { localStorage.removeItem(TOKEN_KEY); }

function requireLogin() {
  if (!getToken()) location.replace("login.html");
}

// 401이면 토큰을 지우고 로그인 페이지로 이동
async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (token) headers["Authorization"] = "Bearer " + token;

  const res = await fetch(path, {
    ...options,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 401 && token) {
    clearToken();
    location.replace("login.html");
    throw new Error("로그인이 만료되었습니다.");
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(errorMessage(data, res.status));
  return data;
}

function errorMessage(data, status) {
  if (data?.message) return data.message;
  if (data?.errors) return Object.values(data.errors).flat().join(" / ");
  return "요청 실패 (" + status + ")";
}

function showMsg(el, text, ok = false) {
  el.textContent = text;
  el.className = "msg " + (ok ? "ok" : "error");
}

function fmtDate(s) {
  return s ? new Date(s).toLocaleString("ko-KR") : "-";
}

// textContent로만 채워 XSS 방지
function el(tag, text, attrs = {}) {
  const e = document.createElement(tag);
  if (text !== undefined && text !== null) e.textContent = text;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function renderNav() {
  const nav = document.querySelector("nav");
  if (!nav) return;
  nav.replaceChildren();
  if (getToken()) {
    nav.append(el("a", "유저", { href: "users.html" }), el("a", "우편함", { href: "mail.html" }), el("span", "", { class: "spacer" }));
    const out = el("button", "로그아웃");
    out.onclick = async () => {
      try { await api("/api/auth/logout", { method: "POST" }); } catch { }
      clearToken();
      location.href = "login.html";
    };
    nav.append(out);
  } else {
    nav.append(el("a", "로그인", { href: "login.html" }), el("a", "회원가입", { href: "signup.html" }));
  }
}

document.addEventListener("DOMContentLoaded", renderNav);
