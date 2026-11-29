const loginForm = document.getElementById("login-form");
const btnEntrar = document.getElementById("btn-entrar");
const alertBox = document.getElementById("login-alert");

function mostrarError(mensaje) {
  alertBox.textContent = mensaje;
  alertBox.className = "alert alert-error show";
}

async function iniciarSesion(e) {
  if (e) e.preventDefault();
  alertBox.className = "alert";

  const correo = document.getElementById("correo").value.trim();
  const password = document.getElementById("password").value;

  if (!correo || !password) {
    mostrarError("Ingresa tu correo o ID y tu contraseña.");
    return;
  }

  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ correo, password }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.mensaje || "Credenciales incorrectas.");
    }

    localStorage.setItem("token", data.token);
    localStorage.setItem("usuario", JSON.stringify(data.usuario));

    if (data.usuario.rol === "Administrador") {
      window.location.href = "/admin.html";
    } else if (data.usuario.rol === "Encargado") {
      window.location.href = "/encargado.html";
    } else {
      window.location.href = "/catalogo.html";
    }
  } catch (err) {
    mostrarError(err.message);
  }
}

if (loginForm) {
  loginForm.addEventListener("submit", iniciarSesion);
}

if (btnEntrar) {
  btnEntrar.addEventListener("click", iniciarSesion);
}
