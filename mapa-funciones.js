// ============================================================================
// mapa-funciones.js
// Configuración, PWA, utilidades geodésicas, GPS, parcelas, bases KML y bares
// ============================================================================

const DURACION_PULSACION_PARCELA_MS = 5000;
const TOLERANCIA_MOVIMIENTO_HOLD_PX = 20;

const _APP_ENV = (typeof window !== "undefined" && window.__TOPVIEW_CONFIG__) || {};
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

// --- Utilidades generales y descarga ---

function escapeHtml(texto) {
    return String(texto ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function obtenerCampo(obj, ...claves) {
    if (!obj || typeof obj !== 'object') return "";
    for (const clave of claves) {
        if (obj[clave] !== undefined && obj[clave] !== null && String(obj[clave]).trim() !== "") {
            return String(obj[clave]).trim();
        }
    }
    const mapaNormalizado = {};
    for (const k of Object.keys(obj)) {
        const limpio = k.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "_");
        mapaNormalizado[limpio] = obj[k];
    }
    for (const clave of claves) {
        const norm = clave.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "_");
        if (mapaNormalizado[norm] !== undefined && mapaNormalizado[norm] !== null && String(mapaNormalizado[norm]).trim() !== "") {
            return String(mapaNormalizado[norm]).trim();
        }
    }
    return "";
}

function esParcelaOkValor(val) {
    const v = String(val ?? "").trim().toUpperCase();
    return v === "SI" || v === "SÍ" || v === "TRUE" || v === "1" || v === "OK";
}

async function descargarArchivo(url, nombreArchivo) {
    try {
        let respuesta = await fetch(url, { cache: "no-store" });
        if (!respuesta.ok) throw new Error('Error al descargar');
        let blob = await respuesta.blob();
        let blobUrl = window.URL.createObjectURL(blob);
        let enlace = document.createElement('a');
        enlace.href = blobUrl;
        enlace.download = nombreArchivo;
        document.body.appendChild(enlace);
        enlace.click();
        document.body.removeChild(enlace);
        window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
        window.open(url, '_blank');
    }
}

function descargarParcelaCompleta(urlDxf, urlGml, nombreObra) {
    descargarArchivo(urlDxf, `${nombreObra}.dxf`);
    setTimeout(() => {
        descargarArchivo(urlGml, `${nombreObra}.gml`);
    }, 300);
}

// --- Conversión UTM y extracción de coordenadas ---

function utmToLatLon(x, y, zone = 30) {
    let k0 = 0.9996;
    let a = 6378137.0;
    let eccSquared = 0.00669438;
    let falseing = 500000.0;
    let x_val = x - falseing;
    let y_val = y;
    let m = y_val / k0;
    let mu = m / (a * (1.0 - eccSquared / 4.0 - 3.0 * eccSquared * eccSquared / 64.0 - 5.0 * eccSquared * eccSquared * eccSquared / 256.0));
    let e1 = (1.0 - Math.sqrt(1.0 - eccSquared)) / (1.0 + Math.sqrt(1.0 - eccSquared));
    let phi1 = mu + (3.0 * e1 / 2.0 - 27.0 * e1 * e1 * e1 / 32.0) * Math.sin(2.0 * mu) +
               (21.0 * e1 * e1 / 16.0 - 55.0 * e1 * e1 * e1 * e1 / 32.0) * Math.sin(4.0 * mu) +
               (151.0 * e1 * e1 * e1 / 96.0) * Math.sin(6.0 * mu);
    let N1 = a / Math.sqrt(1.0 - eccSquared * Math.sin(phi1) * Math.sin(phi1));
    let T1 = Math.tan(phi1) * Math.tan(phi1);
    let C1 = eccSquared * Math.cos(phi1) * Math.cos(phi1) / (1.0 - eccSquared);
    let R1 = a * (1.0 - eccSquared) / Math.pow(1.0 - eccSquared * Math.sin(phi1) * Math.sin(phi1), 1.5);
    let D = x_val / (N1 * k0);
    let lat = phi1 - (N1 * Math.tan(phi1) / R1) * (D * D / 2.0 - (5.0 + 3.0 * T1 + 10.0 * C1 - 4.0 * C1 * C1 - 9.0 * eccSquared) * D * D * D * D / 24.0 +
              (61.0 + 90.0 * T1 + 298.0 * C1 + 45.0 * T1 * T1 - 252.0 * eccSquared - 3.0 * C1 * C1) * D * D * D * D * D * D / 720.0);
    let lon = (D - (1.0 + 2.0 * T1 + C1) * D * D * D / 6.0 +
              (5.0 - 2.0 * C1 + 28.0 * T1 - 3.0 * C1 * C1 + 8.0 * eccSquared + 24.0 * T1 * T1) * D * D * D * D * D / 120.0) / Math.cos(phi1);
    let lonOrigin = (zone - 1) * 6 - 180 + 3;
    return {
        lat: lat * (180.0 / Math.PI),
        lng: lon * (180.0 / Math.PI) + lonOrigin
    };
}

function parsearCoordenadasParcela(gmlDxfText) {
    if (!gmlDxfText) return [];
    let puntos = [];
    let regex = /(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/g;
    let match;
    while ((match = regex.exec(gmlDxfText)) !== null) {
        let x = parseFloat(match[1]);
        let y = parseFloat(match[2]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x >= 100000 && x <= 950000 && y >= 3800000 && y <= 4900000) {
            let latLon = utmToLatLon(x, y);
            if (latLon.lat >= -90 && latLon.lat <= 90 && latLon.lng >= -180 && latLon.lng <= 180) {
                puntos.push([latLon.lat, latLon.lng]);
            }
        } else if (Math.abs(x) <= 90 && Math.abs(y) <= 180) {
            puntos.push([x, y]);
        }
    }
    return puntos;
}

function extraerLatLngDeTexto(texto) {
    if (!texto || typeof texto !== 'string') return null;

    const matches3d4d = [...texto.matchAll(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/g)];
    if (matches3d4d.length > 0) {
        const ultimo = matches3d4d[matches3d4d.length - 1];
        const lat = parseFloat(ultimo[1]);
        const lng = parseFloat(ultimo[2]);
        if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
            return { lat, lng };
        }
    }

    const patronesUrl = [
        /@(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
        /[?&]q=(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
        /[?&]query=(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
        /[?&]ll=(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/
    ];
    for (const regex of patronesUrl) {
        const m = texto.match(regex);
        if (m) {
            const lat = parseFloat(m[1]);
            const lng = parseFloat(m[2]);
            if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
                return { lat, lng };
            }
        }
    }

    if (!/^https?:\/\//i.test(texto.trim())) {
        const mDirecto = texto.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]+\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
        if (mDirecto) {
            const lat = parseFloat(mDirecto[1]);
            const lng = parseFloat(mDirecto[2]);
            if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
                return { lat, lng };
            }
        }

        const limpia = texto.replace(/,/g, '.');
        const matchUtm = limpia.match(/(-?\d{6}(?:\.\d+)?)\s*[,;\s]+\s*(-?\d{7}(?:\.\d+)?)/);
        if (matchUtm) {
            const x = parseFloat(matchUtm[1]);
            const y = parseFloat(matchUtm[2]);
            if (Number.isFinite(x) && Number.isFinite(y)) {
                return utmToLatLon(x, y);
            }
        }
    }

    return null;
}

function extraerCoordenadas(ubicacionTxt, coordsObra) {
    return extraerLatLngDeTexto(coordsObra) || extraerLatLngDeTexto(ubicacionTxt);
}

// --- Parcelas, bases KML y actualización de PARCELA_OK ---

async function marcarParcelaOkEnSupabase(idObra, nombreObra) {
    const headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
    };

    const intentarPatch = async (filtroQuery, payload) => {
        const url = `${SUPABASE_URL}/rest/v1/resumen_obras?${filtroQuery}`;
        const res = await fetch(url, {
            method: "PATCH",
            headers,
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            const errText = await res.text();
            throw new Error(`HTTP ${res.status}: ${errText}`);
        }
        const data = await res.json();
        return Array.isArray(data) && data.length > 0;
    };

    const payloads = [{ "PARCELA_OK": "SI" }, { "PARCELA OK": "SI" }];

    for (const payload of payloads) {
        if (idObra) {
            const okId = await intentarPatch(`ID=eq.${encodeURIComponent(idObra)}`, payload).catch(() => false);
            if (okId) return;
            const okIdMin = await intentarPatch(`id=eq.${encodeURIComponent(idObra)}`, payload).catch(() => false);
            if (okIdMin) return;
        }
        if (nombreObra) {
            const okNom = await intentarPatch(`NOMBRE_OBRA=eq.${encodeURIComponent(nombreObra)}`, payload).catch(() => false);
            if (okNom) return;
            const okNomMin = await intentarPatch(`nombre_obra=eq.${encodeURIComponent(nombreObra)}`, payload).catch(() => false);
            if (okNomMin) return;
        }
    }

    throw new Error("No se encontró la fila en resumen_obras para actualizar PARCELA_OK");
}

function mostrarEtiquetaDebajoParcela(keyId, nombreObra, poligono) {
    if (!poligono) return;
    const bounds = poligono.getBounds();
    if (!bounds.isValid()) return;

    const textoEtiqueta = `${nombreObra}`;
    const puntoInferior = [bounds.getSouth(), bounds.getCenter().lng];

    if (etiquetasParcela[keyId]) {
        etiquetasParcela[keyId].setLatLng(puntoInferior);
        etiquetasParcela[keyId].setIcon(L.divIcon({
            className: 'parcela-bottom-label',
            html: escapeHtml(textoEtiqueta),
            iconSize: [0, 0],
            iconAnchor: [0, -6]
        }));
        if (!parcelasGroup.hasLayer(etiquetasParcela[keyId])) {
            parcelasGroup.addLayer(etiquetasParcela[keyId]);
        }
    } else {
        const etiquetaBottom = L.marker(puntoInferior, {
            interactive: false,
            icon: L.divIcon({
                className: 'parcela-bottom-label',
                html: escapeHtml(textoEtiqueta),
                iconSize: [0, 0],
                iconAnchor: [0, -6]
            })
        });

        etiquetasParcela[keyId] = etiquetaBottom;
        parcelasGroup.addLayer(etiquetaBottom);
    }

    actualizarVisibilidadEtiquetas();
}

async function toggleBasesKml(kmlUrl, nombreObra, poligono) {
    if (!basesPorObra[nombreObra]) {
        try {
            let respuesta = await fetch(kmlUrl, { cache: "no-store" });
            if (!respuesta.ok) return;
            let kmlText = await respuesta.text();

            let parser = new DOMParser();
            let xmlDoc = parser.parseFromString(kmlText, "text/xml");
            let placemarks = xmlDoc.getElementsByTagName("Placemark");
            let grupoBasesObra = L.layerGroup();

            for (let pm of placemarks) {
                let nameElem = pm.getElementsByTagName("name")[0];
                let nombreBase = nameElem ? nameElem.textContent : "Base";

                let coordElem = pm.getElementsByTagName("coordinates")[0];
                if (coordElem) {
                    let coordsText = coordElem.textContent.trim();
                    let partes = coordsText.split(/[\s,]+/);
                    if (partes.length >= 2) {
                        let lng = parseFloat(partes[0]);
                        let lat = parseFloat(partes[1]);

                        if (!isNaN(lat) && !isNaN(lng)) {
                            let baseMarker = L.circleMarker([lat, lng], {
                                radius: 5,
                                fillColor: "#3498db",
                                color: "#ffffff",
                                weight: 1.5,
                                fillOpacity: 0.9
                            }).bindTooltip(nombreBase, {
                                permanent: true,
                                direction: 'right',
                                className: 'base-map-label'
                            });

                            grupoBasesObra.addLayer(baseMarker);
                        }
                    }
                }
            }

            basesPorObra[nombreObra] = grupoBasesObra;
            basesGroup.addLayer(grupoBasesObra);
            estadoBasesVisibles[nombreObra] = true;
        } catch (e) {
            console.warn("No se pudo cargar el KML de bases para:", nombreObra);
        }
    } else {
        let grupo = basesPorObra[nombreObra];

        if (estadoBasesVisibles[nombreObra]) {
            basesGroup.removeLayer(grupo);
            estadoBasesVisibles[nombreObra] = false;
        } else {
            basesGroup.addLayer(grupo);
            estadoBasesVisibles[nombreObra] = true;
        }
    }
}

function aplicarEstiloParcelaSegunEstado(poligono, parcelaOk) {
    if (!poligono) return;
    if (parcelaOk) {
        poligono.setStyle({
            color: '#00ff00',
            weight: 3.5,
            fillColor: '#00ff00',
            fillOpacity: 0.25
        });
    } else {
        poligono.setStyle({
            color: '#ff0000',
            weight: 3,
            fillColor: '#ff0000',
            fillOpacity: 0.25
        });
    }
    if (typeof poligono.redraw === 'function') {
        poligono.redraw();
    }
}

function puntoDentroDePoligono(latlng, poligono) {
    if (!latlng || !poligono || !parcelasGroup.hasLayer(poligono)) return false;
    const bounds = poligono.getBounds();
    if (!bounds.isValid() || !bounds.contains(latlng)) return false;

    const latlngs = poligono.getLatLngs();
    const anillo = Array.isArray(latlngs[0]) && Array.isArray(latlngs[0][0]) ? latlngs[0][0] : (Array.isArray(latlngs[0]) ? latlngs[0] : latlngs);
    if (!Array.isArray(anillo) || anillo.length < 3) return true;

    let dentro = false;
    const x = latlng.lng;
    const y = latlng.lat;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
        const xi = anillo[i].lng, yi = anillo[i].lat;
        const xj = anillo[j].lng, yj = anillo[j].lat;
        const intersecta = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-12) + xi);
        if (intersecta) dentro = !dentro;
    }
    return dentro;
}

function touchToLatLng(touch) {
    if (!touch) return null;
    const rect = map.getContainer().getBoundingClientRect();
    const point = L.point(touch.clientX - rect.left, touch.clientY - rect.top);
    return map.containerPointToLatLng(point);
}

function configurarPulsacionLargaParcela(poligono, keyId, nombreObra, kmlUrl) {
    let holdTimer = null;
    let holdStart = 0;
    let holdCompletedAt = 0;
    let inicioTouch = null;
    let draggingEstabaActivo = map.dragging && map.dragging.enabled();

    const restaurarArrastreMapa = () => {
        if (map.dragging && draggingEstabaActivo && !map.dragging.enabled()) {
            map.dragging.enable();
        }
    };

    const cancelarHold = () => {
        if (holdTimer) {
            clearTimeout(holdTimer);
            holdTimer = null;
        }
        inicioTouch = null;
        restaurarArrastreMapa();
    };

    const completarHold = async () => {
        holdCompletedAt = Date.now();
        cancelarHold();

        const info = datosUbicacionesMenu[keyId] || {};
        info.parcelaOk = true;
        aplicarEstiloParcelaSegunEstado(poligono, true);
        mostrarEtiquetaDebajoParcela(keyId, nombreObra, poligono);

        try {
            await marcarParcelaOkEnSupabase(info.idObra, nombreObra);
        } catch (err) {
            console.error("Error al actualizar PARCELA_OK en Supabase:", err);
        }
    };

    const iniciarHoldMouse = (e) => {
        if (holdTimer && (Date.now() - holdStart < 300)) return;
        if (e && e.originalEvent && typeof e.originalEvent.button === 'number' && e.originalEvent.button !== 0) {
            return;
        }
        cancelarHold();
        holdStart = Date.now();
        const orig = e && e.originalEvent ? e.originalEvent : e;
        inicioTouch = orig && typeof orig.clientX === 'number' ? { x: orig.clientX, y: orig.clientY } : null;

        draggingEstabaActivo = Boolean(map.dragging && map.dragging.enabled());
        if (draggingEstabaActivo && map.dragging) {
            map.dragging.disable();
        }

        holdTimer = setTimeout(() => {
            completarHold();
        }, DURACION_PULSACION_PARCELA_MS);
    };

    const comprobarMovimientoMouse = (e) => {
        if (!holdTimer || !inicioTouch) return;
        const orig = e && e.originalEvent ? e.originalEvent : e;
        if (!orig || typeof orig.clientX !== 'number') return;
        if (Math.hypot(orig.clientX - inicioTouch.x, orig.clientY - inicioTouch.y) > TOLERANCIA_MOVIMIENTO_HOLD_PX) {
            cancelarHold();
        }
    };

    poligono.on('mousedown', iniciarHoldMouse);
    poligono.on('mousemove', comprobarMovimientoMouse);
    poligono.on('mouseup dragstart', cancelarHold);
    window.addEventListener('mouseup', cancelarHold);

    const container = map.getContainer();
    const onContainerTouchStart = (e) => {
        if (!e.touches || e.touches.length !== 1) {
            cancelarHold();
            return;
        }
        const t = e.touches[0];
        const latlng = touchToLatLng(t);
        if (!puntoDentroDePoligono(latlng, poligono)) return;

        cancelarHold();
        holdStart = Date.now();
        inicioTouch = { x: t.clientX, y: t.clientY };

        draggingEstabaActivo = Boolean(map.dragging && map.dragging.enabled());
        if (draggingEstabaActivo && map.dragging) {
            map.dragging.disable();
        }

        holdTimer = setTimeout(() => {
            completarHold();
        }, DURACION_PULSACION_PARCELA_MS);
    };

    const onContainerTouchMove = (e) => {
        if (!holdTimer || !inicioTouch || !e.touches || e.touches.length !== 1) return;
        const t = e.touches[0];
        if (Math.hypot(t.clientX - inicioTouch.x, t.clientY - inicioTouch.y) > TOLERANCIA_MOVIMIENTO_HOLD_PX) {
            cancelarHold();
        }
    };

    const onContainerTouchEnd = () => {
        cancelarHold();
    };

    container.addEventListener('touchstart', onContainerTouchStart, { passive: true });
    container.addEventListener('touchmove', onContainerTouchMove, { passive: true });
    container.addEventListener('touchend', onContainerTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onContainerTouchEnd, { passive: true });

    poligono.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (Date.now() - holdCompletedAt < 1200) {
            return;
        }
        toggleBasesKml(kmlUrl, nombreObra, poligono);
    });
}

function dibujarParcelaEnMapa(keyId, gmlDxfText, nombreObra, kmlUrl, mostrarNombreDebajo = true) {
    let poligono = capasParcelas[keyId];
    const info = datosUbicacionesMenu[keyId] || {};
    if (!poligono) {
        let coordenadas = parsearCoordenadasParcela(gmlDxfText);
        if (coordenadas.length === 0) return;

        poligono = L.polygon(coordenadas, {
            color: '#ff0000',
            weight: 3,
            fillColor: '#ff0000',
            fillOpacity: 0.25
        });
        aplicarEstiloParcelaSegunEstado(poligono, Boolean(info.parcelaOk));
        configurarPulsacionLargaParcela(poligono, keyId, nombreObra, kmlUrl);

        capasParcelas[keyId] = poligono;
    } else {
        aplicarEstiloParcelaSegunEstado(poligono, Boolean(info.parcelaOk));
    }

    if (!parcelasGroup.hasLayer(poligono)) {
        parcelasGroup.addLayer(poligono);
    }

    if (mostrarNombreDebajo) {
        mostrarEtiquetaDebajoParcela(keyId, nombreObra, poligono);
    }
}

// --- Geolocalización del usuario y círculos de radio ---

function calcularPuntoBordeNorte(lat, lng, radioMetros) {
    const latRad = lat * (Math.PI / 180);
    const metersPerDegLat = 111132.92 - 559.82 * Math.cos(2 * latRad) + 1.175 * Math.cos(4 * latRad);
    return [lat + (radioMetros / metersPerDegLat), lng];
}

function ciclarTransparenciaCirculo(item) {
    const circulo = item.circle;
    const opOriginal = 0.15;
    const opDoble = 0.075;
    const opDobleDoble = 0.0375;

    item.estadoClick = (item.estadoClick + 1) % 4;

    if (item.estadoClick === 1) {
        circulo.setStyle({ fillOpacity: opDoble, weight: 1.0 });
    } else if (item.estadoClick === 2) {
        circulo.setStyle({ fillOpacity: opDobleDoble, weight: 0.5 });
    } else if (item.estadoClick === 3) {
        circulo.setStyle({ fillOpacity: opDoble, weight: 1.0 });
    } else {
        circulo.setStyle({ fillOpacity: opOriginal, weight: 1.5 });
    }
}

function eliminarCircunferenciasGps() {
    circunferenciasActivas = false;
    radioCirculos.forEach(c => {
        userLocationGroup.removeLayer(c.circle);
        if (c.edgeLabel) {
            userLocationGroup.removeLayer(c.edgeLabel);
        }
    });
    radioCirculos = [];
    if (userMarker && userMarker.bringToFront) {
        userMarker.bringToFront();
    }
}

function crearOActualizarCircunferenciasGps(lat, lng) {
    if (!circunferenciasActivas) return;

    if (radioCirculos.length > 0) {
        radioCirculos.forEach(c => {
            c.circle.setLatLng([lat, lng]);
            if (c.edgeLabel) {
                c.edgeLabel.setLatLng(calcularPuntoBordeNorte(lat, lng, c.radio));
            }
        });
        if (userMarker && userMarker.bringToFront) {
            userMarker.bringToFront();
        }
        actualizarVisibilidadEtiquetasCirculos();
        return;
    }

    ZONAS_RADIO_GPS.forEach(z => {
        if (z.hueco) {
            const circuloHueco = L.circle([lat, lng], {
                radius: z.radio,
                color: z.color,
                fill: false,
                fillOpacity: 0,
                weight: 1.5,
                dashArray: "3, 3",
                interactive: false
            });

            radioCirculos.push({ circle: circuloHueco, radio: z.radio, edgeLabel: null, estadoClick: 0 });
            userLocationGroup.addLayer(circuloHueco);
            return;
        }

        const opOriginal = 0.15;
        const item = { circle: null, radio: z.radio, edgeLabel: null, estadoClick: 0 };

        const circulo = L.circle([lat, lng], {
            radius: z.radio,
            color: z.color,
            fillColor: z.color,
            fillOpacity: opOriginal,
            weight: 1.5
        });

        circulo.on('click', function(e) {
            L.DomEvent.stopPropagation(e);
            ciclarTransparenciaCirculo(item);
        });

        const edgeMarker = L.marker(calcularPuntoBordeNorte(lat, lng, z.radio), {
            icon: L.divIcon({
                className: 'gps-edge-label-wrapper',
                html: `<div class="gps-edge-label" style="border-color:${z.color};">${escapeHtml(z.label)}<span class="gps-edge-sub">Tocar: transparencia</span></div>`,
                iconSize: [0, 0],
                iconAnchor: [0, 0]
            })
        });

        edgeMarker.on('click', function(e) {
            L.DomEvent.stopPropagation(e);
            ciclarTransparenciaCirculo(item);
        });

        item.circle = circulo;
        item.edgeLabel = edgeMarker;

        radioCirculos.push(item);
        userLocationGroup.addLayer(circulo);
        userLocationGroup.addLayer(edgeMarker);
    });

    if (userMarker && userMarker.bringToFront) {
        userMarker.bringToFront();
    }
    actualizarVisibilidadEtiquetasCirculos();
}

function acercarAUbicacionUsuario(lat, lng) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    map.stop();
    map.flyTo([lat, lng], ZOOM_UBICACION_CERCA, {
        duration: DURACION_ZOOM_UBICACION,
        easeLinearity: 0.2
    });
}

function toggleCircunferenciasPosicionGps() {
    if (ultimaCoordsUsuario) {
        acercarAUbicacionUsuario(ultimaCoordsUsuario.lat, ultimaCoordsUsuario.lng);
    }

    if (circunferenciasActivas) {
        eliminarCircunferenciasGps();
        return;
    }

    circunferenciasActivas = true;
    if (ultimaCoordsUsuario) {
        crearOActualizarCircunferenciasGps(ultimaCoordsUsuario.lat, ultimaCoordsUsuario.lng);
    } else if (!ubicacionActiva) {
        toggleUbicacionUsuario();
    }
}

function asegurarMarcadorUsuario(lat, lng) {
    ultimaCoordsUsuario = { lat, lng };

    if (!userMarker) {
        userMarker = L.circleMarker([lat, lng], {
            radius: 8,
            fillColor: "#e74c3c",
            color: "#ffffff",
            weight: 2.5,
            fillOpacity: 1
        });
        userMarker.on('click', function(e) {
            L.DomEvent.stopPropagation(e);
            toggleCircunferenciasPosicionGps();
        });
        userLocationGroup.addLayer(userMarker);
    } else {
        userMarker.setLatLng([lat, lng]);
        if (!userLocationGroup.hasLayer(userMarker)) {
            userLocationGroup.addLayer(userMarker);
        }
    }

    crearOActualizarCircunferenciasGps(lat, lng);
    if (userMarker.bringToFront) {
        userMarker.bringToFront();
    }
    actualizarVisibilidadEtiquetasCirculos();
}

function desactivarUbicacionUsuario() {
    if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
    }
    ubicacionActiva = false;
    circunferenciasActivas = false;
    userLocationGroup.clearLayers();
    userMarker = null;
    radioCirculos = [];
    primerCentrado = true;
    mapElement.classList.add('ocultar-etiquetas-circulos');

    const btn = document.getElementById('btn-mi-ubicacion');
    btn.classList.remove('activo');
    btn.innerHTML = '🎯 Mi Ubicación';
}

function toggleUbicacionUsuario() {
    const btn = document.getElementById('btn-mi-ubicacion');

    if (ubicacionActiva) {
        desactivarUbicacionUsuario();
        return;
    }

    if (!navigator.geolocation) {
        alert("Geolocalización no soportada.");
        return;
    }

    ubicacionActiva = true;
    btn.classList.add('activo');
    btn.innerHTML = '⏹️ Desactivar Ubicación';

    watchId = navigator.geolocation.watchPosition(
        pos => {
            if (!ubicacionActiva) return;

            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;

            if (primerCentrado) {
                acercarAUbicacionUsuario(lat, lng);
                primerCentrado = false;
            }

            asegurarMarcadorUsuario(lat, lng);
        },
        err => {
            alert("No se pudo obtener la ubicación actual.");
            desactivarUbicacionUsuario();
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
}

// --- Capa de bares ---

const baresDatos = [];

function cargarBaresEnCapa(listBares) {
    baresGroup.clearLayers();
    baresDatos.length = 0;
    if (!Array.isArray(listBares) || listBares.length === 0) return;

    const pinBarNaranjaSvg = `<svg width="20" height="27" viewBox="0 0 28 38" xmlns="http://www.w3.org/2000/svg"><path d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 38 14 38C14 38 28 24.5 28 14C28 6.268 21.732 0 14 0Z" fill="#e67e22" stroke="#ffffff" stroke-width="1.5"/><circle cx="14" cy="14" r="5" fill="#ffffff"/></svg>`;

    for (const bar of listBares) {
        try {
            const nombreBar = obtenerCampo(
                bar,
                "NOMBRE DE BAR", "NOMBRE_DE_BAR", "NOMBRE_BAR", "NOMBRE", "BAR", "ID"
            ) || "Bar";
            const ubicacionBar = obtenerCampo(
                bar,
                "UBICACIÓN", "UBICACION", "ENLACE_MAPS", "COORDENADAS"
            );
            const zonaBar = obtenerCampo(bar, "ZONA");
            const notasBar = obtenerCampo(bar, "NOTAS", "NOTA");

            const coords = extraerLatLngDeTexto(ubicacionBar);
            if (!coords) {
                console.warn("Bar sin coordenadas válidas:", nombreBar, ubicacionBar);
                continue;
            }

            const barIcon = L.divIcon({
                className: 'custom-pin',
                html: `<div class="pin-wrapper">${pinBarNaranjaSvg}<span class="map-label">${escapeHtml(nombreBar)}</span></div>`,
                iconSize: [20, 27],
                iconAnchor: [10, 27],
                popupAnchor: [0, -25]
            });

            const popupBarHtml = `
                <div class="popup-card">
                    <div class="popup-title" title="${escapeHtml(nombreBar)}">🍺 ${escapeHtml(nombreBar)}</div>
                    ${/^https?:\/\//i.test(ubicacionBar) ? `<a href="${escapeHtml(ubicacionBar)}" target="_blank" rel="noopener noreferrer" class="pill-btn">📍 UBICACIÓN</a>` : ''}
                    <div class="popup-comentario">
                        <p><strong>ZONA:</strong> ${escapeHtml(zonaBar || "-")}</p>
                        <p><strong>NOTAS:</strong> ${escapeHtml(notasBar || "-")}</p>
                    </div>
                </div>
            `;

            const markerBar = L.marker([coords.lat, coords.lng], { icon: barIcon }).bindPopup(popupBarHtml);
            baresGroup.addLayer(markerBar);
            baresDatos.push({
                nombre: nombreBar,
                lat: coords.lat,
                lng: coords.lng,
                marker: markerBar
            });
        } catch (errBar) {
            console.warn("Error al procesar fila de BBDD_BARES:", errBar);
        }
    }
}

function activarBaresCercanosAObra(latObra, lngObra) {
    if (!Number.isFinite(latObra) || !Number.isFinite(lngObra)) return;
    if (!Array.isArray(baresDatos) || baresDatos.length === 0) {
        alert("No hay bares cargados en BBDD_BARES.");
        return;
    }

    const origen = L.latLng(latObra, lngObra);
    const ordenados = baresDatos
        .map(b => ({
            ...b,
            distancia: origen.distanceTo([b.lat, b.lng])
        }))
        .sort((a, b) => a.distancia - b.distancia);

    const dosMasCercanos = ordenados.slice(0, 2);

    if (!map.hasLayer(baresGroup)) {
        map.addLayer(baresGroup);
    }

    dosMasCercanos.forEach(item => {
        if (!baresGroup.hasLayer(item.marker)) {
            baresGroup.addLayer(item.marker);
        }
        if (item.marker.setZIndexOffset) {
            item.marker.setZIndexOffset(500);
        }
    });

    map.closePopup();

    const puntosEncuadre = [
        [latObra, lngObra],
        ...dosMasCercanos.map(item => [item.lat, item.lng])
    ];
    const boundsCercanos = L.latLngBounds(puntosEncuadre);

    if (boundsCercanos.isValid()) {
        map.stop();
        map.fitBounds(boundsCercanos, {
            padding: [60, 60],
            maxZoom: 18,
            animate: true
        });
    }
}


function actualizarColorMarcadorObra(keyId, seleccionada) {
    const info = datosUbicacionesMenu[keyId];
    if (!info || !info.marker) return;
    const colorPin = seleccionada ? "#e74c3c" : "#2b5797";
    const pinSvg = `<svg width="20" height="27" viewBox="0 0 28 38" xmlns="http://www.w3.org/2000/svg"><path d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 38 14 38C14 38 28 24.5 28 14C28 6.268 21.732 0 14 0Z" fill="${colorPin}" stroke="#ffffff" stroke-width="1.5"/><circle cx="14" cy="14" r="5" fill="#ffffff"/></svg>`;
    info.marker.setIcon(L.divIcon({
        className: 'custom-pin',
        html: `<div class="pin-wrapper">${pinSvg}<span class="map-label">${escapeHtml(info.nombre)}</span></div>`,
        iconSize: [20, 27],
        iconAnchor: [10, 27],
        popupAnchor: [0, -25]
    }));
    if (info.marker.setZIndexOffset) {
        info.marker.setZIndexOffset(seleccionada ? 600 : 0);
    }
}
