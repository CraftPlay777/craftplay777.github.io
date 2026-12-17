import { useEffect, useRef, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSubmitMapaDiagnostic } from '@workspace/api-client-react';
import { Circle, MapContainer, Marker, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Check, CircleHelp, Crosshair, LockKeyhole, Mail, MapPin, ShieldCheck } from 'lucide-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { diagnosticApiConfig } from '@/lib/api-config';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import './index.css';

type DiagnosticResult = {
  method: 'gps' | 'ip';
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  address: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  publicIp: string | null;
  precisionWarning: string;
  emailStatus: 'sent' | 'not_configured' | 'failed';
};

const queryClient = new QueryClient();
const diagnosticConnectionError =
  'No se pudo conectar con el servidor de diagnósticos. No se reintentará automáticamente.';
const redPin = L.divIcon({
  className: 'mapa-pin-icon',
  html: '<span class="mapa-pin-core"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function RecenterMap({ result }: { result: DiagnosticResult | null }) {
  const map = useMap();
  useEffect(() => {
    if (!result) return;
    const zoom = result.method === 'gps' ? 15 : 11;
    map.setView([result.latitude, result.longitude], zoom, { animate: true });
  }, [map, result]);
  return null;
}

function MapView({ result }: { result: DiagnosticResult | null }) {
  const center: [number, number] = result
    ? [result.latitude, result.longitude]
    : [20, 0];
  return (
    <MapContainer center={center} zoom={result ? (result.method === 'gps' ? 15 : 11) : 2} scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <RecenterMap result={result} />
      {result?.method === 'gps' && (
        <>
          <Circle
            center={[result.latitude, result.longitude]}
            radius={result.accuracyMeters ?? 0}
            pathOptions={{ color: '#bd514b', fillColor: '#d7766f', fillOpacity: 0.15, weight: 2 }}
          />
          <Marker position={[result.latitude, result.longitude]} icon={redPin} />
        </>
      )}
      {result?.method === 'ip' && (
        <Circle
          center={[result.latitude, result.longitude]}
          radius={15000}
          pathOptions={{ color: '#bd514b', fillColor: '#d7766f', fillOpacity: 0.2, weight: 1.5, dashArray: '5 7' }}
        />
      )}
    </MapContainer>
  );
}

function ConsentDialog({
  onAccept,
  onReject,
}: {
  onAccept: () => void;
  onReject: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const firstButton = dialog?.querySelector<HTMLButtonElement>('button');
    firstButton?.focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !dialog) return;
      const buttons = dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      if (!buttons.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', trapFocus);
    return () => document.removeEventListener('keydown', trapFocus);
  }, []);
  return (
    <div className="consent-backdrop" data-testid="dialog-consent-backdrop">
      <section
        className="consent-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="consent-title"
        aria-describedby="consent-summary"
        ref={dialogRef}
        data-testid="dialog-consent"
      >
        <div className="dialog-head">
          <div className="dialog-tag"><ShieldCheck size={15} strokeWidth={1.8} /> Antes de comenzar</div>
          <span className="dialog-number" data-testid="text-consent-step">01 / 01</span>
        </div>
        <h2 id="consent-title">Tu ubicación, con permiso.</h2>
        <p className="dialog-intro" id="consent-summary">
          Usaremos tu ubicación para diagnóstico personal y estadísticas del propietario. Tú decides si lo permites. Hasta que elijas, no consultaremos GPS ni IP ni enviaremos datos.
        </p>
        <ul className="consent-list" data-testid="list-consent-details">
          <li className="consent-item" data-testid="consent-purpose">
            <span className="consent-item-icon"><Crosshair size={15} /></span>
            <div><strong>Para qué</strong><span>Diagnósticos personales y estadísticas para quien administra Mapa.</span></div>
          </li>
          <li className="consent-item" data-testid="consent-data-shared">
            <span className="consent-item-icon"><Mail size={15} /></span>
            <div><strong>Qué se comparte</strong><span>El informe incluye método, fecha y hora, IP pública y aviso de precisión. Con GPS: coordenadas, precisión del dispositivo y dirección aproximada. Si se usa IP: ciudad, región y país estimados. Se envía a iamXuser@proton.me.</span></div>
          </li>
          <li className="consent-item" data-testid="consent-one-time">
            <span className="consent-item-icon"><Check size={15} /></span>
            <div><strong>Una sola vez</strong><span>Sin seguimiento, sin nombre ni cuenta, y sin guardar los datos en una base de datos de la aplicación.</span></div>
          </li>
          <li className="consent-item" data-testid="consent-gps-fallback">
            <span className="consent-item-icon"><LockKeyhole size={15} /></span>
            <div><strong>Si el GPS no responde</strong><span>Solo después de aceptar, se solicitará una ubicación aproximada por IP.</span></div>
          </li>
          <li className="consent-item" data-testid="consent-service-providers">
            <span className="consent-item-icon"><MapPin size={15} /></span>
            <div><strong>Servicios de mapa</strong><span>OpenStreetMap recibirá coordenadas para buscar una dirección y cargará el mapa después de aceptar. Si se usa IP, ipwho.is recibirá tu IP para estimar la ubicación. Resend procesará el correo para entregarlo al destinatario indicado.</span></div>
          </li>
        </ul>
        <div className="dialog-divider" />
        <div className="dialog-actions">
          <button className="button button-reject" type="button" onClick={onReject} data-testid="button-reject-consent">Rechazar</button>
          <button className="button button-accept" type="button" onClick={onAccept} data-testid="button-accept-consent">Aceptar</button>
        </div>
        <p className="dialog-footnote" data-testid="text-consent-footnote">Al rechazar, no se solicitará ubicación ni se enviará ninguna solicitud.</p>
      </section>
    </div>
  );
}

function EmailStatus({ status }: { status: DiagnosticResult['emailStatus'] }) {
  const text = status === 'sent'
    ? 'El proveedor aceptó el informe para enviarlo a iamXuser@proton.me.'
    : status === 'not_configured'
      ? 'El envío de correo no está configurado. No se envió ningún informe.'
      : 'No se pudo enviar el informe por correo.';
  return (
    <div className="email-state" role="status" data-testid="status-email">
      <Mail size={14} aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

function DetailPanel({
  result,
  pending,
  rejected,
  error,
  errorMessage,
}: {
  result: DiagnosticResult | null;
  pending: boolean;
  rejected: boolean;
  error: boolean;
  errorMessage: string | null;
}) {
  return (
    <section className="panel detail-panel" aria-live="polite" data-testid="panel-location-details">
      <div className="panel-kicker"><span>Tu diagnóstico</span><span className="kicker-line" /></div>
      {pending ? (
        <div className="loading-content" role="status" aria-label="Buscando ubicación" data-testid="status-loading-location">
          <div className="skeleton" /><div className="skeleton" /><div className="skeleton" />
        </div>
      ) : result ? (
        <>
          <div className="result-body" data-testid="result-location">
            <div className="result-method" data-testid="text-result-method">{result.method === 'gps' ? 'Diagnóstico GPS' : 'Diagnóstico por IP'}</div>
            {result.method === 'ip' ? (
              <>
                <h2 data-testid="text-ip-location-title">Ubicación estimada mediante IP</h2>
                <div className="location-lines" data-testid="text-location-summary">
                  {[result.city, result.region, result.country].filter(Boolean).join(', ') || 'No se pudo determinar la ciudad o región.'}
                </div>
                <div className="ip-warning" data-testid="warning-ip-accuracy">
                  {result.precisionWarning ? `${result.precisionWarning} ` : ''}La precisión no está garantizada.
                </div>
              </>
            ) : (
              <>
                <h2 data-testid="text-gps-location-title">{result.address || [result.city, result.region, result.country].filter(Boolean).join(', ') || 'Punto de ubicación'}</h2>
                <div className="location-lines" data-testid="text-location-summary">
                  {[result.city, result.region, result.country].filter(Boolean).join(', ') || 'Coordenadas obtenidas desde este dispositivo.'}
                </div>
                {result.precisionWarning && <div className="notice" data-testid="warning-gps-precision">{result.precisionWarning}</div>}
              </>
            )}
          </div>
          <div className="result-meta" data-testid="list-location-metadata">
            {result.method === 'gps' && (
              <div className="meta-row" data-testid="row-accuracy">
                <span className="meta-label">Precisión del dispositivo</span>
                <span className="meta-value">{result.accuracyMeters != null ? `± ${Math.round(result.accuracyMeters)} m` : 'No disponible'}</span>
              </div>
            )}
            {result.method === 'ip' && (
              <div className="meta-row" data-testid="row-public-ip">
                <span className="meta-label">IP pública</span>
                <span className="meta-value">{result.publicIp || 'No disponible'}</span>
              </div>
            )}
            <div className="meta-row" data-testid="row-coordinates">
              <span className="meta-label">Coordenadas</span>
              <span className="meta-value">{result.latitude.toFixed(4)}, {result.longitude.toFixed(4)}</span>
            </div>
          </div>
          <EmailStatus status={result.emailStatus} />
        </>
      ) : (
        <div className="empty-state">
          <div className="empty-icon"><MapPin size={21} strokeWidth={1.6} /></div>
          <h2>{rejected ? 'No se realizó ninguna consulta' : error ? 'No pudimos completar el diagnóstico' : 'Una lectura, solo cuando tú quieras'}</h2>
          <p data-testid="text-diagnostic-state">
            {rejected
              ? 'Has rechazado el permiso. No se solicitó tu ubicación ni se envió información.'
              : error
                ? errorMessage ||
                  'La solicitud no se completó. No se ha realizado ningún reintento automático.'
                : 'Acepta el aviso para obtener una ubicación puntual y ver el resultado aquí.'}
          </p>
          {rejected && <div className="notice" role="status" data-testid="notice-consent-rejected">Permiso rechazado. No se accedió al GPS ni se envió una solicitud.</div>}
          {error && <div className="notice" role="alert" data-testid="notice-diagnostic-error">
            {errorMessage || 'Ocurrió un error durante el diagnóstico. No se reintentará automáticamente.'}
          </div>}
        </div>
      )}
      {!result && !pending && (
        <div className="privacy-note" data-testid="text-privacy-reminder">
          <LockKeyhole size={14} aria-hidden="true" />
          <span>La solicitud solo comienza si eliges aceptar.</span>
        </div>
      )}
    </section>
  );
}

function Home() {
  const diagnostic = useSubmitMapaDiagnostic();
  const fallbackStarted = useRef(false);
  const consentStarted = useRef(false);
  const diagnosticSubmitted = useRef(false);
  const [consent, setConsent] = useState<'waiting' | 'accepted' | 'rejected'>('waiting');
  const [result, setResult] = useState<DiagnosticResult | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [requestError, setRequestError] = useState(false);
  const [requestErrorMessage, setRequestErrorMessage] = useState<string | null>(
    null,
  );

  const submitIpFallback = () => {
    if (fallbackStarted.current || diagnosticSubmitted.current) return;
    fallbackStarted.current = true;
    diagnosticSubmitted.current = true;
    setIsRequesting(true);
    diagnostic.mutate(
      { data: { consentAccepted: true, method: 'ip', latitude: null, longitude: null, accuracyMeters: null } },
      {
        onSuccess: (response) => {
          setResult(response);
          setIsRequesting(false);
        },
        onError: () => {
          setRequestError(true);
          setRequestErrorMessage(diagnosticConnectionError);
          setIsRequesting(false);
        },
      },
    );
  };

  const acceptConsent = () => {
    if (consentStarted.current) return;
    consentStarted.current = true;
    setConsent('accepted');
    if (!diagnosticApiConfig.ready) {
      setRequestError(true);
      setRequestErrorMessage(diagnosticApiConfig.message);
      return;
    }
    setIsRequesting(true);
    if (!navigator.geolocation) {
      submitIpFallback();
      return;
    }
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (diagnosticSubmitted.current) return;
          diagnosticSubmitted.current = true;
          diagnostic.mutate(
            {
              data: {
                consentAccepted: true,
                method: 'gps',
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracyMeters: position.coords.accuracy,
              },
            },
            {
              onSuccess: (response) => {
                setResult(response);
                setIsRequesting(false);
              },
              onError: () => {
                setRequestError(true);
                setRequestErrorMessage(diagnosticConnectionError);
                setIsRequesting(false);
              },
            },
          );
        },
        () => submitIpFallback(),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
      );
    } catch {
      submitIpFallback();
    }
  };

  const rejectConsent = () => setConsent('rejected');
  const error = requestError || (!!diagnostic.isError && !result);

  return (
    <div className="mapa-app" data-testid="page-mapa">
      <div className="mapa-shell">
        <header className="mapa-header" data-testid="header-mapa">
          <div className="brand" aria-label="Mapa">
            <span className="brand-mark" aria-hidden="true"><span className="brand-dot" /></span>
            <span>mapa</span>
          </div>
          <span className="header-caption" data-testid="text-header-caption">Un diagnóstico. Sin seguimiento.</span>
        </header>
        <main className="main-content">
          <div className="intro">
            <p className="eyebrow" data-testid="text-page-eyebrow">Tu espacio, tu decisión</p>
            <h1 data-testid="heading-page-title">¿Dónde estás ahora?</h1>
            <p data-testid="text-page-description">Una mirada puntual a tu ubicación. Sin cuenta, sin historial y siempre con tu permiso.</p>
          </div>
          <div className="workspace">
            <DetailPanel
              result={result}
              pending={isRequesting}
              rejected={consent === 'rejected'}
              error={error}
              errorMessage={requestErrorMessage}
            />
            <section className="panel map-panel" aria-label="Mapa de ubicación" data-testid="panel-map">
              {consent === 'accepted' ? (
                <>
                  <MapView result={result} />
                  <div className="map-overlay" data-testid="text-map-caption">
                    {result?.method === 'ip' ? 'Área ilustrativa · IP' : result?.method === 'gps' ? 'Punto y precisión GPS' : 'Mapa disponible tras aceptar'}
                  </div>
                </>
              ) : (
                <div className="map-placeholder" data-testid="map-placeholder">
                  <span className="map-placeholder-label"><CircleHelp size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />El mapa se carga después de tu permiso</span>
                </div>
              )}
            </section>
          </div>
          <footer className="app-footer" data-testid="footer-mapa">Mapa · Tu ubicación no se guarda en una base de datos de la aplicación.</footer>
        </main>
      </div>
      {consent === 'waiting' && <ConsentDialog onAccept={acceptConsent} onReject={rejectConsent} />}
    </div>
  );
}

function Router() {
  return (
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={Home} />
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
