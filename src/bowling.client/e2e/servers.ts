/**
 * Server der Browsertests: je Datenbestand ein eigenes Backend mit frischer Demodatenbank und ein eigener
 * Vite-Server (vite preview, siehe playwright.config.ts), auf Ports, die nicht mit Debug (5081/5173) oder Produktiv
 * (5080) kollidieren.
 */
export const DATASETS = {
  /** die kleinen Demodaten (11 Spieler, zweieinhalb Jahre) */
  small: { apiPort: 5091, webPort: 5183, size: 'small' },
  /** ein großer Verein über zehn Jahre: Suche, gekürzte Listen und Blättern erscheinen erst hier */
  large: { apiPort: 5092, webPort: 5184, size: 'large' },
} as const

export type Dataset = keyof typeof DATASETS

export const baseUrl = (dataset: Dataset) => `http://localhost:${DATASETS[dataset].webPort}`
