import { mount } from 'svelte';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'photoswipe/style.css';
import './app.css';
import App from './App.svelte';
import { mapRef } from './lib/mapRef';
import { app } from './lib/state.svelte';
import { db } from './lib/db';
import { loadedRailLines } from './lib/map';
import { railPath, walkingPath } from './lib/railRoute';
import { encodeLine, lineLength } from './lib/polyline';

// Opened with ?automation (only the scripts in scripts/ do this): expose the map, the app state and a few
// helpers, so the scripts can move the map and open panels without clicking on WebGL pixels.
if (new URLSearchParams(location.search).has('automation')) {
  (window as unknown as { __jtm: unknown }).__jtm = { mapRef, app, db, loadedRailLines, railPath, walkingPath, encodeLine, lineLength };
}

export default mount(App, { target: document.getElementById('app')! });
