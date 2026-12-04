// ---------- Referencias al DOM ----------
const btnUbicar = document.getElementById('btn-ubicar');
const btnSeguir = document.getElementById('btn-seguir');
const btnVibrar = document.getElementById('btn-vibrar');
const elCoords = document.getElementById('coordenadas');
const elPrecision = document.getElementById('precision');
const elDestino = document.getElementById('destino');
const elDistancia = document.getElementById('distancia');
const elEstado = document.getElementById('estado');

// ---------- Configuración ----------
const OPCIONES_GPS = {
  enableHighAccuracy: true, // activa el GPS de alta precisión
  timeout: 10000,           // límite en ms para responder
  maximumAge: 0             // no usar posiciones en caché
};
const RADIO_LLEGADA_M = 25; // distancia (m) para considerar que se llegó al destino

// ---------- Estado ----------
let map = null;
let marcadorUsuario = null;
let circuloPrecision = null;
let marcadorDestino = null;
let destino = null;      // { lat, lng }
let watchId = null;
let yaLlego = false;

// ---------- Utilidades ----------
function mostrarEstado(texto, tipo = '') {
  elEstado.textContent = texto;
  elEstado.className = 'estado ' + tipo;
}

function manejarError(err) {
  const mensajes = {
    1: 'PERMISSION_DENIED: rechazaste el acceso a la ubicación. Habilítala en el navegador y en el sistema operativo.',
    2: 'POSITION_UNAVAILABLE: señal satelital o red no disponible.',
    3: 'TIMEOUT: se agotó el tiempo de espera.'
  };
  mostrarEstado(mensajes[err.code] || 'Error: ' + err.message, 'error');
}

// Distancia entre dos puntos (fórmula de Haversine), en metros
function distanciaMetros(a, b) {
  const R = 6371000;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function vibrar(patron) {
  if (typeof navigator.vibrate !== 'function') return null;
  return navigator.vibrate(patron);
}

function explicarFalloVibracion(resultado) {
  if (resultado === null) {
    return 'La vibración no está disponible en este navegador. En iPhone y iPad, los sitios web no pueden activar la vibración.';
  }
  return 'El navegador rechazó la vibración. Comprueba que el dispositivo la permita y vuelve a intentarlo.';
}

// ---------- Mapa (se crea una sola vez) ----------
function iniciarMapa(lat, lng) {
  if (map) return;
  map = L.map('mapa').setView([lat, lng], 16);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; Colaboradores de OpenStreetMap'
  }).addTo(map);

  // Tocar el mapa fija el destino del reto
  map.on('click', (e) => fijarDestino(e.latlng.lat, e.latlng.lng));
}

function actualizarUbicacion(pos, centrar = true) {
  const { latitude, longitude, accuracy } = pos.coords;

  elCoords.textContent = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
  elPrecision.textContent = `± ${Math.round(accuracy)} m`;

  iniciarMapa(latitude, longitude);

  if (!marcadorUsuario) {
    marcadorUsuario = L.marker([latitude, longitude])
      .addTo(map)
      .bindPopup('Ubicación actual')
      .openPopup();
    circuloPrecision = L.circle([latitude, longitude], { radius: accuracy, color: '#087d91', fillColor: '#84cc16' }).addTo(map);
  } else {
    marcadorUsuario.setLatLng([latitude, longitude]);
    circuloPrecision.setLatLng([latitude, longitude]).setRadius(accuracy);
  }

  if (centrar) map.setView([latitude, longitude], map.getZoom());

  revisarLlegada({ lat: latitude, lng: longitude });
}

// ---------- Destino y llegada (reto) ----------
function fijarDestino(lat, lng) {
  destino = { lat, lng };
  yaLlego = false;
  elDestino.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  elDistancia.textContent = '—';

  if (marcadorDestino) {
    marcadorDestino.setLatLng([lat, lng]);
  } else {
    marcadorDestino = L.marker([lat, lng], { title: 'Destino' }).addTo(map);
  }
  marcadorDestino.bindPopup('Destino').openPopup();
  mostrarEstado('Destino fijado. Inicia el seguimiento para recibir el aviso al llegar.', 'ok');
}

function revisarLlegada(actual) {
  if (!destino) return;
  const d = distanciaMetros(actual, destino);
  elDistancia.textContent = d >= 1000 ? `${(d / 1000).toFixed(2)} km` : `${Math.round(d)} m`;

  if (d <= RADIO_LLEGADA_M && !yaLlego) {
    yaLlego = true;
    const resultadoVibracion = vibrar([300, 100, 300, 100, 600]);
    mostrarEstado(
      resultadoVibracion === true
        ? '¡Llegaste a tu destino!'
        : `¡Llegaste a tu destino! ${explicarFalloVibracion(resultadoVibracion)}`,
      resultadoVibracion === true ? 'ok' : 'error'
    );
  }
}

// ---------- Eventos ----------
// Posición única
btnUbicar.addEventListener('click', () => {
  if (!('geolocation' in navigator)) {
    mostrarEstado('Tu navegador no soporta la Geolocation API.', 'error');
    return;
  }
  mostrarEstado('Obteniendo ubicación...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      actualizarUbicacion(pos);
      mostrarEstado('Ubicación obtenida correctamente.', 'ok');
    },
    manejarError,
    OPCIONES_GPS
  );
});

// Seguimiento continuo con watchPosition()
btnSeguir.addEventListener('click', () => {
  if (!('geolocation' in navigator)) {
    mostrarEstado('Tu navegador no soporta la Geolocation API.', 'error');
    return;
  }

  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
    btnSeguir.textContent = 'Iniciar seguimiento';
    btnSeguir.classList.remove('activo');
    mostrarEstado('Seguimiento detenido.');
    return;
  }

  mostrarEstado('Siguiendo tu movimiento...');
  watchId = navigator.geolocation.watchPosition(
    (pos) => actualizarUbicacion(pos),
    manejarError,
    OPCIONES_GPS
  );
  btnSeguir.textContent = 'Detener seguimiento';
  btnSeguir.classList.add('activo');
});

// Botón de vibración manual
btnVibrar.addEventListener('click', () => {
  const resultadoVibracion = vibrar([200, 100, 200]);
  mostrarEstado(
    resultadoVibracion === true ? '¡El teléfono vibró!' : explicarFalloVibracion(resultadoVibracion),
    resultadoVibracion === true ? 'ok' : 'error'
  );
});

// ---------- Service Worker ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => console.log('Service Worker registrado:', reg.scope))
      .catch((err) => console.error('Error al registrar el Service Worker:', err));
  });
}
