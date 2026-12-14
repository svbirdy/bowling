import { hostname } from 'node:os'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Rechnername wird bei jedem Start vom aktuellen Rechner gelesen (nicht konfiguriert).
const machineName = hostname()
const machineHost = machineName.toLowerCase()

const devPort = Number(process.env.BOWLING_DEV_PORT ?? 5173)
const apiPort = Number(process.env.BOWLING_API_PORT ?? 5080)
const devUrl = `http://${machineHost}:${devPort}`

// Ausgabe des Builds direkt in den wwwroot-Ordner des ASP.NET-Core-Backends.
const wwwroot = fileURLToPath(new URL('../Bowling.Server/wwwroot', import.meta.url))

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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), printHostnameUrl()],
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
      },
    },
  },
  preview: {
    host: true,
    port: devPort,
    allowedHosts: [machineHost, machineName],
  },
  build: {
    outDir: wwwroot,
    emptyOutDir: true,
  },
})
