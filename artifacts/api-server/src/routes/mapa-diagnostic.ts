import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { Router, type IRouter } from "express";
import {
  SubmitMapaDiagnosticBody,
  SubmitMapaDiagnosticResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();
const recipient = "iamXuser@proton.me";
const rateLimitWindowMs = 15 * 60 * 1000;
const recentDiagnostics = new Map<string, number>();

type IpLocation = {
  city: string | null;
  region: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  publicIp: string;
};

function normalizeIp(value: string | undefined): string | null {
  if (!value) return null;
  const address = value.trim().replace(/^::ffff:/i, "");
  return isIP(address) ? address : null;
}

function isPublicIp(address: string): boolean {
  if (isIP(address) === 4) {
    const octets = address.split(".").map(Number);
    const [a, b] = octets;
    if (a === undefined || b === undefined) return false;
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 2) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0) ||
      a >= 224
    );
  }

  const normalized = address.toLowerCase();
  return !(
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb")
  );
}

function reserveDiagnostic(ip: string): boolean {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) {
    throw new Error("SESSION_SECRET is required for diagnostic rate limiting");
  }

  const ipHash = createHmac("sha256", sessionSecret)
    .update(ip)
    .digest("hex");
  const now = Date.now();
  for (const [key, timestamp] of recentDiagnostics) {
    if (now - timestamp >= rateLimitWindowMs) recentDiagnostics.delete(key);
  }

  const previous = recentDiagnostics.get(ipHash);
  if (previous !== undefined && now - previous < rateLimitWindowMs) {
    return false;
  }

  recentDiagnostics.set(ipHash, now);
  return true;
}

async function lookupIpLocation(ip: string): Promise<IpLocation> {
  const url = new URL(`https://ipwho.is/${encodeURIComponent(ip)}`);
  url.searchParams.set(
    "fields",
    "success,message,ip,city,region,country,latitude,longitude",
  );
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) {
    throw new Error(`IP lookup returned ${response.status}`);
  }

  const data: unknown = await response.json();
  if (typeof data !== "object" || data === null) {
    throw new Error("IP lookup response was invalid");
  }
  const result = data as Record<string, unknown>;
  if (
    result.success !== true ||
    typeof result.latitude !== "number" ||
    !Number.isFinite(result.latitude) ||
    typeof result.longitude !== "number" ||
    !Number.isFinite(result.longitude)
  ) {
    throw new Error("IP location could not be resolved");
  }

  return {
    city: typeof result.city === "string" ? result.city.slice(0, 120) : null,
    region:
      typeof result.region === "string" ? result.region.slice(0, 120) : null,
    country:
      typeof result.country === "string"
        ? result.country.slice(0, 120)
        : null,
    latitude: result.latitude,
    longitude: result.longitude,
    publicIp:
      typeof result.ip === "string" && isIP(result.ip)
        ? result.ip
        : ip,
  };
}

async function reverseGeocode(
  latitude: number,
  longitude: number,
): Promise<string | null> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", latitude.toFixed(6));
  url.searchParams.set("lon", longitude.toFixed(6));
  url.searchParams.set("zoom", "18");

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "Accept-Language": "es",
        "User-Agent": "Mapa/1.0 (one-time location diagnostic)",
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null) return null;
    const displayName = (data as Record<string, unknown>).display_name;
    return typeof displayName === "string"
      ? displayName.slice(0, 500)
      : null;
  } catch {
    return null;
  }
}

function formatReportTime(date: Date): { time: string; day: string } {
  const time = new Intl.DateTimeFormat("es-ES", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(date);
  const day = new Intl.DateTimeFormat("es-ES", {
    timeZone: "UTC",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
  return { time, day };
}

function valueOrUnavailable(value: string | null): string {
  return value ?? "No disponible";
}

async function sendReport(input: {
  method: "gps" | "ip";
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  address: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  publicIp: string | null;
  precisionWarning: string;
  createdAt: Date;
}): Promise<"sent" | "not_configured" | "failed"> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return "not_configured";

  const { time, day } = formatReportTime(input.createdAt);
  const locationDescription =
    input.method === "gps"
      ? [
          `Dirección aproximada: ${valueOrUnavailable(input.address)}`,
          `Coordenadas: ${input.latitude.toFixed(6)}, ${input.longitude.toFixed(6)}`,
          `Precisión informada por el dispositivo: ${input.accuracyMeters ?? "No disponible"} m`,
        ].join("\n")
      : [
          "Ubicación estimada mediante IP",
          `Ciudad: ${valueOrUnavailable(input.city)}`,
          `Región: ${valueOrUnavailable(input.region)}`,
          `País: ${valueOrUnavailable(input.country)}`,
        ].join("\n");

  const text = [
    "Diagnóstico de ubicación de Mapa",
    `Hora (UTC): ${time}`,
    `Fecha: ${day}`,
    `Método: ${input.method.toUpperCase()}`,
    locationDescription,
    `IP pública: ${valueOrUnavailable(input.publicIp)}`,
    `Advertencia de precisión: ${input.precisionWarning}`,
    "",
    "El visitante aceptó el consentimiento antes de esta consulta.",
    "No se solicitó nombre ni cuenta y la ubicación no se guardó en la aplicación.",
  ].join("\n");

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [recipient],
        subject: `Mapa · diagnóstico ${input.method.toUpperCase()} · ${day}`,
        text,
      }),
      signal: AbortSignal.timeout(7000),
    });
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

router.post("/mapa/diagnostic", async (req, res): Promise<void> => {
  const parsed = SubmitMapaDiagnosticBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "La solicitud de diagnóstico no es válida." });
    return;
  }

  const input = parsed.data;
  if (input.consentAccepted !== true) {
    res.status(400).json({ error: "Se requiere consentimiento explícito." });
    return;
  }

  if (
    input.method === "gps" &&
    (input.latitude === null ||
      input.longitude === null ||
      input.accuracyMeters === null)
  ) {
    res.status(400).json({
      error: "El resultado GPS necesita coordenadas y precisión.",
    });
    return;
  }

  if (
    input.method === "ip" &&
    (input.latitude !== null ||
      input.longitude !== null ||
      input.accuracyMeters !== null)
  ) {
    res.status(400).json({
      error: "La consulta por IP no debe incluir coordenadas GPS.",
    });
    return;
  }

  const clientIp = normalizeIp(req.ip);
  if (!clientIp) {
    res.status(502).json({
      error: "No se pudo determinar la conexión pública para el diagnóstico.",
    });
    return;
  }

  const createdAt = new Date();
  if (!reserveDiagnostic(clientIp)) {
    res.status(429).json({
      error: "Ya se realizó una consulta desde esta conexión recientemente.",
    });
    return;
  }

  let latitude: number;
  let longitude: number;
  let accuracyMeters: number | null;
  let address: string | null = null;
  let city: string | null = null;
  let region: string | null = null;
  let country: string | null = null;
  let publicIp: string | null = isPublicIp(clientIp) ? clientIp : null;
  let precisionWarning: string;

  if (input.method === "gps") {
    latitude = input.latitude as number;
    longitude = input.longitude as number;
    accuracyMeters = input.accuracyMeters as number;
    address = await reverseGeocode(latitude, longitude);
    precisionWarning = `El dispositivo informó una precisión de ±${accuracyMeters} m; puede variar según el equipo y las condiciones.`;
  } else {
    if (!isPublicIp(clientIp)) {
      res.status(502).json({
        error:
          "El proveedor no puede estimar una ubicación desde una IP de red privada.",
      });
      return;
    }
    try {
      const ipLocation = await lookupIpLocation(clientIp);
      latitude = ipLocation.latitude;
      longitude = ipLocation.longitude;
      accuracyMeters = null;
      city = ipLocation.city;
      region = ipLocation.region;
      country = ipLocation.country;
      publicIp = ipLocation.publicIp;
    } catch (error) {
      req.log.warn(
        { err: error instanceof Error ? error.message : "unknown" },
        "Mapa IP location lookup failed",
      );
      res.status(502).json({
        error:
          "No se pudo estimar la ubicación por IP. No se envió ningún correo.",
      });
      return;
    }
    precisionWarning =
      "La ubicación es una estimación mediante IP; no representa una posición exacta y su precisión no está garantizada.";
  }

  const emailStatus = await sendReport({
    method: input.method,
    latitude,
    longitude,
    accuracyMeters,
    address,
    city,
    region,
    country,
    publicIp,
    precisionWarning,
    createdAt,
  });

  if (emailStatus === "failed") {
    req.log.warn("Mapa report email could not be delivered");
  }

  const result = SubmitMapaDiagnosticResponse.parse({
    method: input.method,
    latitude,
    longitude,
    accuracyMeters,
    address,
    city,
    region,
    country,
    publicIp,
    precisionWarning,
    emailStatus,
  });
  res.json(result);
});

export default router;
