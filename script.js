/*
 * CONFIGURACIÓN:
 * 1. Publica el Google Apps Script indicado en README.txt como aplicación web.
 * 2. Pega aquí la URL terminada en /exec.
 */
const CONFIG = {
  GOOGLE_APPS_SCRIPT_URL: "PEGA_AQUI_TU_URL_DE_APPS_SCRIPT"
};

const overlay = document.getElementById("consent-overlay");
const acceptButton = document.getElementById("accept-button");
const errorBox = document.getElementById("consent-error");
const mapStatus = document.getElementById("map-status");

const map = L.map("map", { scrollWheelZoom: false }).setView([-34.0, -64.0], 4);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

let marker = null;

function setStatus(message) {
  mapStatus.textContent = message;
}

function getPublicIP() {
  return fetch("https://api.ipify.org?format=json")
    .then(response => {
      if (!response.ok) throw new Error("No se pudo consultar la IP.");
      return response.json();
    })
    .then(data => data.ip || "");
}

function getPosition() {
  return new Promise(resolve => {
    if (!("geolocation" in navigator)) {
      resolve({ granted: false, latitude: "", longitude: "", accuracy: "", reason: "no_disponible" });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      position => resolve({
        granted: true,
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
        reason: ""
      }),
      error => resolve({
        granted: false,
        latitude: "",
        longitude: "",
        accuracy: "",
        reason: error.code === 1 ? "permiso_denegado" :
                error.code === 2 ? "posicion_no_disponible" : "tiempo_agotado"
      }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}

async function reverseGeocode(latitude, longitude) {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.search = new URLSearchParams({
    format: "jsonv2",
    lat: String(latitude),
    lon: String(longitude),
    zoom: "18",
    addressdetails: "1"
  });

  try {
    const response = await fetch(url.toString(), { headers: { "Accept": "application/json" } });
    if (!response.ok) return "";
    const data = await response.json();
    return data.display_name || "";
  } catch {
    return "";
  }
}

async function sendRecord(record) {
  if (!CONFIG.GOOGLE_APPS_SCRIPT_URL.startsWith("https://script.google.com/")) {
    throw new Error("Falta configurar la URL de Google Apps Script en script.js.");
  }

  // no-cors permite enviar el formulario a Apps Script desde GitHub Pages.
  // El navegador no permite leer la respuesta; por eso no se puede confirmar
  // desde esta página que el correo haya llegado a la bandeja de entrada.
  await fetch(CONFIG.GOOGLE_APPS_SCRIPT_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(record)
  });
}

acceptButton.addEventListener("click", async () => {
  acceptButton.disabled = true;
  acceptButton.textContent = "Procesando…";
  errorBox.hidden = true;
  setStatus("Solicitando ubicación…");

  const timestamp = new Date().toISOString();
  let ip = "";
  let position = { granted: false, latitude: "", longitude: "", accuracy: "", reason: "no_disponible" };
  let address = "";

  try {
    // Las consultas empiezan únicamente después de pulsar Aceptar.
    const ipPromise = getPublicIP();
    const positionPromise = getPosition();
    [ip, position] = await Promise.all([ipPromise, positionPromise]);

    if (position.granted) {
      setStatus("Ubicación obtenida");
      map.setView([position.latitude, position.longitude], 16);
      if (marker) map.removeLayer(marker);
      marker = L.marker([position.latitude, position.longitude])
        .addTo(map)
        .bindPopup("Ubicación compartida con tu autorización.")
        .openPopup();
      address = await reverseGeocode(position.latitude, position.longitude);
    } else {
      setStatus("Ubicación no autorizada o no disponible");
    }

    const record = {
      timestamp,
      ip,
      latitude: position.latitude,
      longitude: position.longitude,
      approximateAddress: address,
      geolocationPermission: position.granted ? "concedido" : position.reason,
      accuracyMeters: position.accuracy || ""
    };

    await sendRecord(record);
    overlay.hidden = true;
    document.body.classList.add("consent-given");
    setTimeout(() => map.invalidateSize(), 100);
    setStatus(position.granted
      ? "Ubicación compartida con autorización"
      : "No se compartieron coordenadas GPS");

    // No se muestra un falso mensaje de entrega: no-cors impide verificar
    // la respuesta del servidor desde el navegador.
    console.info("Solicitud de registro transmitida. La recepción del correo debe verificarse en el servidor.");
  } catch (error) {
    acceptButton.disabled = false;
    acceptButton.textContent = "Reintentar";
    errorBox.textContent = error.message || "No se pudo completar el registro. Inténtalo nuevamente.";
    errorBox.hidden = false;
    setStatus("No se pudo completar el registro");
  }
});

// El mapa puede cargarse detrás del aviso, pero no se consulta IP/GPS hasta aceptar.
