import { mount } from 'svelte';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'photoswipe/style.css';
import './app.css';
import App from './App.svelte';
import { mapRef } from './lib/mapRef';
import { app } from './lib/state.svelte';

// Opened with ?automation (only scripts/screenshots.ts does this): expose the map and the app state,
// so the screenshot script can move the map and open panels without clicking on WebGL pixels.
if (new URLSearchParams(location.search).has('automation')) {
  (window as unknown as { __jtm: unknown }).__jtm = { mapRef, app };
}

export default mount(App, { target: document.getElementById('app')! });
