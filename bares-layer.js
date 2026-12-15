function cargarBaresEnCapa(listBares) {
    baresGroup.clearLayers();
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
        } catch (errBar) {
            console.warn("Error al procesar fila de BBDD_BARES:", errBar);
        }
    }
}
