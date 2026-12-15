const DURACION_PULSACION_PARCELA_MS = 5000;
const TOLERANCIA_MOVIMIENTO_HOLD_PX = 20;

// Claves inyectadas en tiempo de ejecución vía env.js (window.__TOPVIEW_CONFIG__) sin subir claves a GitHub
const _APP_ENV = (typeof window !== 'undefined' && window.__TOPVIEW_CONFIG__) || {};
const SUPABASE_URL = _APP_ENV.SUPABASE_URL || "";
const SUPABASE_KEY = _APP_ENV.SUPABASE_KEY || "";
const GITHUB_BASE_RAW = _APP_ENV.GITHUB_BASE_RAW || "https://raw.githubusercontent.com/ECTIKAS/OBRAS_TopView/main/01-OBRAS%20TOPVIEW%20WEB";

const ZONAS_RADIO_GPS = [
    { radio: 100, color: "#e74c3c", label: "100 m" },
    { radio: 50,  color: "#e67e22", label: "50 m" },
    { radio: 25,  color: "#f1c40f", label: "25 m" },
    { radio: 10,  color: "#2ecc71", label: "10 m" },
    { radio: 2,   color: "#ffffff", label: "2 m", hueco: true }
];

const ZOOM_MIN_ETIQUETAS = 10.5;
const ZOOM_MAX_ETIQUETAS = 18.5;
const ZOOM_MIN_ETIQUETA_PARCELA = 18.5;
const ZOOM_MIN_ETIQUETAS_CIRCULOS = 17.5;
const ZOOM_UBICACION_CERCA = 19.5;
const DURACION_ZOOM_UBICACION = 2.6;

async function limpiarCacheAlIniciar() {
    try {
        if ('caches' in window) {
            const nombresCache = await caches.keys();
            await Promise.all(nombresCache.map(nombre => caches.delete(nombre)));
        }
        if ('serviceWorker' in navigator) {
            const registros = await navigator.serviceWorker.getRegistrations();
            for (const reg of registros) {
                await reg.update().catch(() => {});
            }
        }
    } catch (e) {
        console.warn("Error limpiando caché al iniciar:", e);
    }
}

(function configurarPwa() {
    const iconoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#1a1a2e"/><path d="M256 88c-79.5 0-144 64.5-144 144 0 108 144 192 144 192s144-84 144-192c0-79.5-64.5-144-144-144zm0 192a48 48 0 1 1 0-96 48 48 0 0 1 0 96z" fill="#2b5797" stroke="#ffffff" stroke-width="18"/></svg>`;
    const iconoUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconoSvg)}`;

    const appleLink = document.createElement('link');
    appleLink.rel = 'apple-touch-icon';
    appleLink.href = iconoUrl;
    document.head.appendChild(appleLink);

    const manifestData = {
        name: "Mapa de Obras de Topografía y Catastro",
        short_name: "Obras TopView",
        start_url: ".",
        scope: ".",
        display: "standalone",
        background_color: "#1a1a2e",
        theme_color: "#1a1a2e",
        icons: [
            {
                src: iconoUrl,
                sizes: "512x512",
                type: "image/svg+xml",
                purpose: "any maskable"
            }
        ]
    };

    const manifestBlob = new Blob([JSON.stringify(manifestData)], { type: "application/manifest+json" });
    const manifestLink = document.createElement('link');
    manifestLink.rel = 'manifest';
    manifestLink.href = URL.createObjectURL(manifestBlob);
    document.head.appendChild(manifestLink);

    if ('serviceWorker' in navigator && window.isSecureContext) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
    }
})();
