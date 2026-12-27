# Guía para agentes

Copia publicada de un portafolio estático: HTML, CSS y JavaScript, sin dependencias ni compilación.
GitHub Pages sirve esta carpeta tal cual. El trabajo se hace en otro repositorio y llega aquí listo, así
que no cambies textos ni diseño solo en esta copia.

- `index.html`, `app.js`, `styles.css`: la portada.
- `cv/`: el CV en la web y su PDF.
- `img/`, `fonts/`: dibujos propios y una fuente libre, con su licencia.
- `.nojekyll`: necesario para que Pages no procese los archivos.

Para verlo: `python3 -m http.server 8090 --bind 127.0.0.1`.

Los dos `index.html` llevan la CSP y `referrer` en el `<head>`: no las quites. No uses scripts ni
estilos en línea, ni recursos de otros dominios. Todo lo que subas aquí es público.
