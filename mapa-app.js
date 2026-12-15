// ============================================================================
// mapa-app.js
// Inicialización del mapa Leaflet, estado global, navegación, carga de Supabase
// ============================================================================

const datosUbicacionesMenu = {}, capasParcelas = {}, basesPorObra = {}, etiquetasParcela = {}, estadoBasesVisibles = {}, boundsGlobal = L.latLngBounds();
let obraSeleccionadaId = null;
let vueloPendienteHandler = null;
let watchId = null;
let ubicacionActiva = false;
let circunferenciasActivas = false;
let ultimaCoordsUsuario = null;
let userMarker = null;
let radioCirculos = [];
let primerCentrado = true;
let actualizandoVista = false;

const map = L.map('map', {
    center: [36.7213, -4.4214],
    zoom: 13,
    maxZoom: 22,
    minZoom: 5,
    doubleClickZoom: false,
    preferCanvas: true,
    zoomSnap: 0.25,
    zoomAnimationThreshold: 4,
    inertiaDeceleration: 3000,
    attributionControl: false
});

const userLocationGroup = L.layerGroup().addTo(map);
const obrasGroup = L.layerGroup().addTo(map);
const parcelasGroup = L.layerGroup().addTo(map);
const basesGroup = L.layerGroup().addTo(map);
// Capa BBDD_BARES: oculta por defecto, activable desde el control de capas
const baresGroup = L.layerGroup();

const satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 22,
    maxNativeZoom: 19,
    updateWhenIdle: true,
    updateWhenZooming: false,
    keepBuffer: 2
}).addTo(map);

if (map.attributionControl) {
    map.attributionControl.remove();
}

const mapElement = document.getElementById('map');
const pullIndicator = document.getElementById('pull-refresh-indicator');

function marcarObraSeleccionadaEnDropdown(keyId) {
    const listaDropdown = document.getElementById('custom-dropdown-list');
    if (!listaDropdown) return;
    const items = listaDropdown.querySelectorAll('.dropdown-item');
    items.forEach(el => el.classList.remove('selected'));
    if (keyId) {
        const seleccionado = document.getElementById(`opt_${keyId}`);
        if (seleccionado) {
            seleccionado.classList.add('selected');
        }
    }
}

function actualizarVisibilidadEtiquetasCirculos() {
    const zoomActual = map.getZoom();
    let cercaDelMarcador = zoomActual >= ZOOM_MIN_ETIQUETAS_CIRCULOS;

    if (cercaDelMarcador && ultimaCoordsUsuario && map.getCenter) {
        const distanciaCentro = map.getCenter().distanceTo([ultimaCoordsUsuario.lat, ultimaCoordsUsuario.lng]);
        cercaDelMarcador = distanciaCentro <= 140;
    }

    mapElement.classList.toggle('ocultar-etiquetas-circulos', !cercaDelMarcador);
}

function actualizarVisibilidadEtiquetas() {
    const zoomActual = map.getZoom();
    const mostrar = zoomActual >= ZOOM_MIN_ETIQUETAS && zoomActual <= ZOOM_MAX_ETIQUETAS;
    mapElement.classList.toggle('ocultar-etiquetas', !mostrar);

    const mostrarEtiquetaParcela = zoomActual >= ZOOM_MIN_ETIQUETA_PARCELA;
    mapElement.classList.toggle('ocultar-etiqueta-parcela', !mostrarEtiquetaParcela);

    actualizarVisibilidadEtiquetasCirculos();
}

map.on('zoomend moveend', actualizarVisibilidadEtiquetas);

function limpiarSeleccionAnterior() {
    if (obraSeleccionadaId) {
        actualizarColorMarcadorObra(obraSeleccionadaId, false);
    }
    if (vueloPendienteHandler) {
        map.off('moveend', vueloPendienteHandler);
        vueloPendienteHandler = null;
    }
    map.closePopup();
    parcelasGroup.clearLayers();
    basesGroup.clearLayers();
    for (let key in etiquetasParcela) {
        delete etiquetasParcela[key];
    }
    for (let key in estadoBasesVisibles) {
        estadoBasesVisibles[key] = false;
    }
}

function verTodo() {
    limpiarSeleccionAnterior();
    obraSeleccionadaId = null;
    marcarObraSeleccionadaEnDropdown(null);
    document.getElementById('dropdown-title').innerText = '📍 Seleccionar Obra...';

    if (boundsGlobal.isValid()) {
        map.stop();
        const padding = [50, 50];
        const centroGlobal = boundsGlobal.getCenter();
        const zoomObjetivo = map.getBoundsZoom(boundsGlobal, false, padding);

        map.flyTo(centroGlobal, zoomObjetivo, {
            duration: 1.0,
            easeLinearity: 0.25
        });
    }
}

function viajarAObra(lat, lng, keyId, gmlDxfText, nombreObra, kmlUrl) {
    if (obraSeleccionadaId !== keyId) {
        limpiarSeleccionAnterior();
        obraSeleccionadaId = keyId;
    } else if (vueloPendienteHandler) {
        map.off('moveend', vueloPendienteHandler);
        vueloPendienteHandler = null;
    }
    actualizarColorMarcadorObra(keyId, true);
    marcarObraSeleccionadaEnDropdown(keyId);
    document.getElementById('dropdown-title').innerText = `📍 ${nombreObra}`;

    map.stop();
    let zoomActual = map.getZoom();
    let distancia = map.getCenter().distanceTo([lat, lng]);

    if (distancia < 20 && zoomActual >= 18) {
        dibujarParcelaEnMapa(keyId, gmlDxfText, nombreObra, kmlUrl, true);
        return;
    }

    dibujarParcelaEnMapa(keyId, gmlDxfText, nombreObra, kmlUrl, false);

    const alTerminarVuelo = () => {
        vueloPendienteHandler = null;
        if (obraSeleccionadaId === keyId) {
            dibujarParcelaEnMapa(keyId, gmlDxfText, nombreObra, kmlUrl, true);
        }
    };

    vueloPendienteHandler = alTerminarVuelo;
    map.once('moveend', alTerminarVuelo);

    map.flyTo([lat, lng], 18.75, {
        duration: 1.8,
        easeLinearity: 0.2
    });
}

document.addEventListener('click', e => {
    if (!document.getElementById('custom-dropdown-container').contains(e.target))
        document.getElementById('custom-dropdown-list').classList.remove('show');
});

async function cargarDatosSupabase() {
    try {
        const headersSupa = {
            "apikey": SUPABASE_KEY,
            "Authorization": `Bearer ${SUPABASE_KEY}`,
            "Range-Unit": "items",
            "Range": "0-999"
        };
        let [resResumen, resDetalle, resBares] = await Promise.all([
            fetch(`${SUPABASE_URL}/rest/v1/resumen_obras?select=*`, {
                cache: "no-store",
                headers: headersSupa
            }),
            fetch(`${SUPABASE_URL}/rest/v1/detalle_personal_obras?select=*`, {
                cache: "no-store",
                headers: headersSupa
            }),
            fetch(`${SUPABASE_URL}/rest/v1/${encodeURIComponent("BBDD_BARES")}?select=*`, {
                cache: "no-store",
                headers: headersSupa
            }).catch(() => null)
        ]);

        if (resBares && resBares.ok) {
            const listBares = await resBares.json();
            cargarBaresEnCapa(listBares);
        }

        if (!resResumen.ok) throw new Error("Error en petición resumen_obras: status " + resResumen.status);

        let listResumen = await resResumen.json();
        let listDetalle = resDetalle.ok ? await resDetalle.json() : [];

        let detalleMap = {};
        if (Array.isArray(listDetalle)) {
            for (let d of listDetalle) {
                let nom = obtenerCampo(d, "nombre_de_obra", "nombre_obra", "NOMBRE_OBRA", "NOMBRE DE OBRA");
                if (nom) detalleMap[nom] = d;
            }
        }

        if (!Array.isArray(listResumen) || listResumen.length === 0) return;

        let menuOpts = [];
        const pinSvgSmall = `<svg width="20" height="27" viewBox="0 0 28 38" xmlns="http://www.w3.org/2000/svg"><path d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 38 14 38C14 38 28 24.5 28 14C28 6.268 21.732 0 14 0Z" fill="#2b5797" stroke="#ffffff" stroke-width="1.5"/><circle cx="14" cy="14" r="5" fill="#ffffff"/></svg>`;

        obrasGroup.clearLayers();

        for (let obra of listResumen) {
            try {
                let idObra = obtenerCampo(obra, "ID", "id");
                let nombreObra = obtenerCampo(obra, "NOMBRE_OBRA", "nombre_obra");
                let ubicacionObra = obtenerCampo(obra, "UBICACION", "ubicacion", "enlace_maps");
                let coordsObra = obtenerCampo(obra, "COORDENADAS OBRA", "coordenadas_obra");
                let gmlDxfObra = obtenerCampo(obra, "GML_DXF", "gml_dxf");
                let parcelaOk = esParcelaOkValor(obtenerCampo(obra, "PARCELA_OK", "PARCELA OK", "parcela_ok"));

                if (!nombreObra) continue;

                let coords = extraerCoordenadas(ubicacionObra, coordsObra);
                if (!coords) continue;

                let keyId = `obra_${idObra || nombreObra}_${Math.random().toString(36).substring(7)}`.replace(/[^a-zA-Z0-9_-]/g, "_");

                boundsGlobal.extend([coords.lat, coords.lng]);
                let detalleObra = detalleMap[nombreObra] || {};

                let kmlUrl = obtenerCampo(detalleObra, "kml", "KML") || `${GITHUB_BASE_RAW}/${encodeURIComponent(nombreObra)}/${encodeURIComponent(nombreObra)}_KML.kml`;
                let kmzUrl = obtenerCampo(detalleObra, "kmz", "KMZ") || `${GITHUB_BASE_RAW}/${encodeURIComponent(nombreObra)}/${encodeURIComponent(nombreObra)}_KMZ.kmz`;
                let dxfGithubRaw = `${GITHUB_BASE_RAW}/${encodeURIComponent(nombreObra)}/${encodeURIComponent(nombreObra)}.dxf`;
                let gmlGithubRaw = `${GITHUB_BASE_RAW}/${encodeURIComponent(nombreObra)}/${encodeURIComponent(nombreObra)}.gml`;

                let codigoObra = obtenerCampo(detalleObra, "codigo_obra", "CODIGO OBRA");
                let formaParte = obtenerCampo(detalleObra, "forma_de_parte", "FORMA DE PARTE");
                let encargado = obtenerCampo(detalleObra, "encargado", "ENCARGADO");
                let jefeObra = obtenerCampo(detalleObra, "jefe_obra", "JEFE OBRA");
                let capataz = obtenerCampo(detalleObra, "capataz", "CAPATAZ");
                let directorObra = obtenerCampo(detalleObra, "director_obra", "DIRECTOR OBRA");
                let replanteador = obtenerCampo(detalleObra, "replanteador", "REPLANTEADOR");
                let ayudante = obtenerCampo(detalleObra, "ayudante", "AYUDANTE");
                let anotacionObra = obtenerCampo(detalleObra, "anotacion_obra", "ANOTACION OBRA");
                let historial = obtenerCampo(detalleObra, "historial", "HISTORIAL");
                let notas = obtenerCampo(detalleObra, "notas", "NOTAS");
                let dondeComer = obtenerCampo(detalleObra, "donde_comer", "DONDE COMER");

                let combinedIcon = L.divIcon({
                    className: 'custom-pin',
                    html: `<div class="pin-wrapper">${pinSvgSmall}<span class="map-label">${escapeHtml(nombreObra)}</span></div>`,
                    iconSize: [20, 27],
                    iconAnchor: [10, 27],
                    popupAnchor: [0, -25]
                });

                let marker = L.marker([coords.lat, coords.lng], { icon: combinedIcon });

                let popupHtml = `
                    <div class="popup-card">
                        <div class="popup-title" title="${escapeHtml(nombreObra)}">🏗️ ${escapeHtml(nombreObra)}</div>

                        ${ubicacionObra ? `<a href="${escapeHtml(ubicacionObra)}" target="_blank" rel="noopener noreferrer" class="pill-btn">📍 UBICACIÓN</a>` : ''}

                        <a href="javascript:void(0);" class="pill-btn btn-descargar-kmz" data-key="${keyId}">≡ BASES</a>

                        <a href="javascript:void(0);" class="pill-btn btn-descargar-parcela" data-key="${keyId}">◇ PARCELA</a>

                        <a href="javascript:void(0);" class="pill-btn btn-donde-comer" data-key="${keyId}">🍽️ DONDE COMER</a>

                        <button type="button" class="btn-toggle-detalles" onclick="let el = document.getElementById('det_${keyId}'); el.classList.toggle('show'); this.innerText = el.classList.contains('show') ? '▲ Ocultar datos' : '📋 Ver todos los datos';">📋 Ver todos los datos</button>

                        <div id="det_${keyId}" class="detalles-completos">
                            <p><strong>ID:</strong> ${escapeHtml(idObra || "-")}</p>
                            <p><strong>PARCELA_OK:</strong> ${parcelaOk ? "SI" : "NO"}</p>
                            <p><strong>Coordenadas:</strong> ${escapeHtml(coordsObra || "-")}</p>
                            <p><strong>Código Obra:</strong> ${escapeHtml(codigoObra || "-")}</p>
                            <p><strong>Forma de Parte:</strong> ${escapeHtml(formaParte || "-")}</p>
                            <p><strong>Encargado:</strong> ${escapeHtml(encargado || "-")}</p>
                            <p><strong>Jefe de Obra:</strong> ${escapeHtml(jefeObra || "-")}</p>
                            <p><strong>Capataz:</strong> ${escapeHtml(capataz || "-")}</p>
                            <p><strong>Director Obra:</strong> ${escapeHtml(directorObra || "-")}</p>
                            <p><strong>Replanteador:</strong> ${escapeHtml(replanteador || "-")}</p>
                            <p><strong>Ayudante:</strong> ${escapeHtml(ayudante || "-")}</p>
                            <p><strong>Anotaciones:</strong> ${escapeHtml(anotacionObra || "-")}</p>
                            <p><strong>Historial:</strong> ${escapeHtml(historial || "-")}</p>
                            <p><strong>Notas:</strong> ${escapeHtml(notas || "-")}</p>
                            ${dondeComer ? `<p><strong>Dónde Comer:</strong> ${escapeHtml(dondeComer)}</p>` : ''}
                        </div>
                    </div>
                `;

                marker.bindPopup(popupHtml);

                marker.on('popupopen', (e) => {
                    const popupNode = e.popup.getElement();
                    if (!popupNode) return;
                    const btnKmz = popupNode.querySelector('.btn-descargar-kmz');
                    const btnParcela = popupNode.querySelector('.btn-descargar-parcela');
                    const btnDondeComer = popupNode.querySelector('.btn-donde-comer');
                    if (btnKmz) {
                        btnKmz.onclick = () => descargarArchivo(kmzUrl, `${nombreObra}_KMZ.kmz`);
                    }
                    if (btnParcela) {
                        btnParcela.onclick = () => descargarParcelaCompleta(dxfGithubRaw, gmlGithubRaw, nombreObra);
                    }
                    if (btnDondeComer) {
                        btnDondeComer.onclick = () => activarBaresCercanosAObra(coords.lat, coords.lng);
                    }
                });

                marker.on('click', () => {
                    viajarAObra(coords.lat, coords.lng, keyId, gmlDxfObra, nombreObra, kmlUrl);
                });

                marker.on('contextmenu', (e) => {
                    L.DomEvent.stopPropagation(e);
                    if (obraSeleccionadaId !== keyId) {
                        limpiarSeleccionAnterior();
                        obraSeleccionadaId = keyId;
                        marcarObraSeleccionadaEnDropdown(keyId);
                        document.getElementById('dropdown-title').innerText = `📍 ${nombreObra}`;
                    }
                    actualizarColorMarcadorObra(keyId, true);
                    marker.openPopup();
                });

                datosUbicacionesMenu[keyId] = {
                    idObra,
                    lat: coords.lat,
                    lng: coords.lng,
                    marker,
                    gmlDxf: gmlDxfObra,
                    nombre: nombreObra,
                    kmlUrl,
                    parcelaOk,
                    keyId
                };
                obrasGroup.addLayer(marker);

                menuOpts.push({ keyId, nombre: nombreObra });
            } catch (errElemento) {
                console.error("Error al procesar una obra:", errElemento);
            }
        }

        menuOpts.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));

        const listaDropdown = document.getElementById('custom-dropdown-list');
        listaDropdown.innerHTML = "";
        for (const o of menuOpts) {
            const li = document.createElement('li');
            li.id = `opt_${o.keyId}`;
            li.className = 'dropdown-item';
            li.textContent = o.nombre;
            li.onclick = () => {
                const d = datosUbicacionesMenu[o.keyId];
                if (d) {
                    viajarAObra(d.lat, d.lng, d.keyId, d.gmlDxf, d.nombre, d.kmlUrl);
                }
                listaDropdown.classList.remove('show');
            };
            listaDropdown.appendChild(li);
        }

        if (boundsGlobal.isValid()) {
            map.fitBounds(boundsGlobal, { padding: [50, 50], animate: false });
        }
        actualizarVisibilidadEtiquetas();

    } catch (e) {
        console.error("Error al conectar con Supabase:", e);
    }
}

async function refrescarVistaDesdeGesto() {
    if (actualizandoVista) return;
    actualizandoVista = true;

    if (pullIndicator) {
        pullIndicator.textContent = "🔄 Actualizando...";
        pullIndicator.style.top = "14px";
        pullIndicator.classList.add("visible");
    }

    await limpiarCacheAlIniciar();
    window.location.reload();
}

(function configurarDeslizarArribaActualizar() {
    const ZONA_SUPERIOR_MAX_Y = 120;
    const UMBRAL_DESLIZAMIENTO_PX = 110;
    let touchStartY = null;
    let touchStartX = null;
    let gestoValidoDesdeArriba = false;
    let distanciaVertical = 0;

    window.addEventListener('touchstart', (e) => {
        if (actualizandoVista || !e.touches || e.touches.length !== 1) return;
        const y = e.touches[0].clientY;
        const x = e.touches[0].clientX;
        const scrollArriba = (window.scrollY || document.documentElement.scrollTop || 0) <= 2;

        if (scrollArriba && y <= ZONA_SUPERIOR_MAX_Y) {
            touchStartY = y;
            touchStartX = x;
            gestoValidoDesdeArriba = true;
            distanciaVertical = 0;
        } else {
            gestoValidoDesdeArriba = false;
        }
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
        if (!gestoValidoDesdeArriba || touchStartY === null || !e.touches || e.touches.length !== 1) return;
        const deltaY = e.touches[0].clientY - touchStartY;
        const deltaX = Math.abs(e.touches[0].clientX - touchStartX);

        if (deltaY > 0 && deltaY > deltaX * 1.2) {
            distanciaVertical = Math.min(deltaY, 170);
            if (pullIndicator && distanciaVertical > 16) {
                const topPx = Math.min(-56 + distanciaVertical * 0.45, 18);
                pullIndicator.style.top = `${topPx}px`;
                pullIndicator.classList.add("visible");
                pullIndicator.textContent = distanciaVertical >= UMBRAL_DESLIZAMIENTO_PX
                    ? "⬆️ Suelta para actualizar"
                    : "⬇️ Desliza para actualizar";
            }
        }
    }, { passive: true });

    window.addEventListener('touchend', () => {
        if (!gestoValidoDesdeArriba) return;
        const disparar = distanciaVertical >= UMBRAL_DESLIZAMIENTO_PX;
        touchStartY = null;
        touchStartX = null;
        gestoValidoDesdeArriba = false;
        distanciaVertical = 0;

        if (disparar) {
            refrescarVistaDesdeGesto();
        } else if (pullIndicator && !actualizandoVista) {
            pullIndicator.classList.remove("visible");
            pullIndicator.style.top = "-56px";
        }
    }, { passive: true });
})();

(async function iniciarApp() {
    await limpiarCacheAlIniciar();
    await cargarDatosSupabase();
})();

L.control.layers(
    { "Satélite (Esri)": satelliteLayer },
    {
        "Obras": obrasGroup,
        "Parcelas Dibujadas": parcelasGroup,
        "Bases KML": basesGroup,
        "Bares": baresGroup,
        "Mi Ubicación": userLocationGroup
    },
    { collapsed: true }
).addTo(map);
