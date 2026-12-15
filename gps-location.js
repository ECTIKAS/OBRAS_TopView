let watchId = null;
let ubicacionActiva = false;
let circunferenciasActivas = false;
let ultimaCoordsUsuario = null;
let userMarker = null;
let radioCirculos = [];
let primerCentrado = true;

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
