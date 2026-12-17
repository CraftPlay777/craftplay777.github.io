import { setBaseUrl } from "@workspace/api-client-react";

const configuredApiUrl = import.meta.env.VITE_MAPA_API_BASE_URL?.trim() ?? "";
const localHosts = new Set(["localhost", "127.0.0.1"]);

function configureDiagnosticApi(): { ready: boolean; message: string } {
  if (!configuredApiUrl) {
    return import.meta.env.DEV
      ? { ready: true, message: "" }
      : {
          ready: false,
          message:
            "La API segura aún no tiene una URL pública configurada. No se consultó GPS ni IP y no se enviaron datos.",
        };
  }

  try {
    const url = new URL(configuredApiUrl);
    const isLocalHttp =
      import.meta.env.DEV &&
      url.protocol === "http:" &&
      localHosts.has(url.hostname);
    const isSecureRemote = url.protocol === "https:";

    if (
      (!isSecureRemote && !isLocalHttp) ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      return {
        ready: false,
        message:
          "La URL de la API debe ser un origen HTTPS, sin credenciales ni rutas adicionales. No se consultó GPS ni IP.",
      };
    }

    setBaseUrl(url.origin);
    return { ready: true, message: "" };
  } catch {
    return {
      ready: false,
      message:
        "La URL de la API no es válida. No se consultó GPS ni IP y no se enviaron datos.",
    };
  }
}

export const diagnosticApiConfig = configureDiagnosticApi();
