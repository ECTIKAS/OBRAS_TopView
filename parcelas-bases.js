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
