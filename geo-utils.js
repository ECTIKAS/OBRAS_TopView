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
        const limpio = k.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "_");
        mapaNormalizado[limpio] = obj[k];
    }
    for (const clave of claves) {
        const norm = clave.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "_");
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
