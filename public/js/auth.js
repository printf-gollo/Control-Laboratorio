import {
  apiFetch,
  guardarSesion,
  obtenerSesion,
  redirigirPorRol,
  mostrarAlerta,
} from "./api.js";

const sesionActual = obtenerSesion();
if (sesionActual) {
  redirigirPorRol(sesionActual.usuario.rol);
}

const form = document.getElementById("login-form");
const btnSubmit = document.getElementById("btn-submit");

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const correo = document.getElementById("correo").value.trim();
  const password = document.getElementById("password").value;

  btnSubmit.disabled = true;
  btnSubmit.textContent = "Verificando...";

  try {
    const data = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ correo, password }),
    });
    guardarSesion(data.token, data.usuario);
    redirigirPorRol(data.usuario.rol);
  } catch (error) {
    mostrarAlerta("login-alert", error.message, "error");
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.textContent = "Iniciar sesión";
  }
});
