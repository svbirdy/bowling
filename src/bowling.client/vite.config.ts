import { hostname } from 'node:os'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { createLogger, defineConfig, type Plugin, type ProxyOptions } from 'vite'

// Rechnername wird bei jedem Start vom aktuellen Rechner gelesen (nicht konfiguriert).
const machineName = hostname()
const machineHost = machineName.toLowerCase()

const devPort = Number(process.env.BOWLING_DEV_PORT ?? 5173)
const apiPort = Number(process.env.BOWLING_API_PORT ?? 5080)
const devUrl = `http://${machineHost}:${devPort}`

// Ausgabe des Builds in dist/, bewusst außerhalb des Backend-Projekts: dotnet watch beobachtet dort jeden Ordner, und
// ein Build im Debug-Betrieb ließ es sonst abstürzen. Erst `dotnet publish` legt das Ergebnis nach wwwroot (siehe
// Target PublishSpa in Bowling.Server.csproj).
const outDir = fileURLToPath(new URL('./dist', import.meta.url))

/** Gibt zusätzlich zur Local/Network-Ausgabe von Vite die URL mit Rechnernamen aus. */
function printHostnameUrl(): Plugin {
  return {
    name: 'bowling:print-hostname-url',
    apply: 'serve',
    configureServer(server) {
      const printUrls = server.printUrls.bind(server)
      server.printUrls = () => {
        printUrls()
        server.config.logger.info(`  ➜  Hostname: ${devUrl}/  (Rechner: ${machineName})`)
        server.config.logger.info(`  ➜  API-Proxy: /api → http://localhost:${apiPort}`)
      }
    },
  }
}

/**
 * Backend nicht erreichbar (dotnet watch startet neu, oder es läuft noch nicht): Statt eines leeren 502 antwortet
 * /api mit einer verständlichen 503, die die Oberfläche als Fehlermeldung anzeigt.
 */
const answerBackendDown: ProxyOptions['configure'] = (proxy) => {
  proxy.on('error', (_err, _req, res) => {
    if (!('req' in res) || res.headersSent || res.writableEnded) return
    res.writeHead(503, { 'Content-Type': 'application/problem+json; charset=utf-8', 'Retry-After': '1' })
    res.end(
      JSON.stringify({
        status: 503,
        title: 'Backend nicht erreichbar',
        detail: 'Das Backend antwortet gerade nicht (startet dotnet watch neu?). Die Seite lädt neu, sobald es wieder läuft.',
      }),
    )
  })
}

/**
 * Vite schreibt bei jedem fehlgeschlagenen Proxy-Aufruf einen Stacktrace. Während das Backend neu startet, ist das nur
 * Rauschen: Stattdessen höchstens alle paar Sekunden ein kurzer Hinweis. Andere Fehler bleiben unverändert.
 */
function quietBackendRestarts() {
  const logger = createLogger()
  const error = logger.error.bind(logger)
  let lastNotice = 0
  logger.error = (msg, options) => {
    const code = (options?.error as NodeJS.ErrnoException | null | undefined)?.code
    if (msg.includes('proxy error') && (code === 'ECONNREFUSED' || code === 'ECONNRESET')) {
      if (Date.now() - lastNotice > 5000) {
        lastNotice = Date.now()
        logger.warn(`Backend auf Port ${apiPort} nicht erreichbar (${code}) – warte auf dotnet watch …`, { timestamp: true })
      }
      return
    }
    error(msg, options)
  }
  return logger
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), printHostnameUrl()],
  // Eigener Cache je Port: Laufen mehrere Dev-Server zugleich (Debug und die Browsertests mit zwei Datenbeständen), stören
  // sie sich sonst beim Vorbereiten der Abhängigkeiten, und Vite lädt offene Seiten neu.
  cacheDir: fileURLToPath(new URL(`./node_modules/.vite/${devPort}`, import.meta.url)),
  customLogger: quietBackendRestarts(),
  define: {
    __DEV_NETWORK_URL__: JSON.stringify(devUrl),
  },
  server: {
    host: true, // auf allen Netzwerkschnittstellen lauschen
    port: devPort,
    strictPort: true,
    // Vite blockiert unbekannte Host-Header – den eigenen Rechnernamen explizit erlauben.
    allowedHosts: [machineHost, machineName],
    proxy: {
      '/api': {
        target: `http://localhost:${apiPort}`,
        changeOrigin: true,
        configure: answerBackendDown,
      },
    },
    // Einstiegsmodul samt Importen schon beim Start übersetzen: Der erste Seitenaufruf ist schneller.
    warmup: { clientFiles: ['./src/main.tsx'] },
  },
  preview: {
    host: true,
    port: devPort,
    allowedHosts: [machineHost, machineName],
  },
  build: {
    outDir,
    emptyOutDir: true,
  },
})
