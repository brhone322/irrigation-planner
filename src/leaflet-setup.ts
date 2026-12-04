// Geoman (the drawing plugin) expects Leaflet on `window.L`, so expose it
// before Geoman is imported. Import this module first wherever Geoman is used.
import L from 'leaflet';
(window as unknown as { L: typeof L }).L = L;
export default L;
