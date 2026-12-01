<script lang="ts">
  import { onMount } from 'svelte';
  import { Marker, type MapMouseEvent, type GeoJSONSource } from 'maplibre-gl';
  import { app, areaStats } from '../lib/state.svelte';
  import {
    createMap, placesToGeoJSON, setPlaces, setOverview, setSelectedArea, setPrefCounts, setTint, fitArea,
    setRoutes, setPinLayers, setSelection, setGraph, setDailyRoutes, type GraphDraw, type DrawnRoute,
  } from '../lib/map';
  import { mapRef, flyToPlace } from '../lib/mapRef';
  import { checkMessage } from '../lib/messages';
  import { tripVisits } from '../lib/travel';
  import { overviewGraph, cityStops, cityCentroid, pickCityRoot, buildCityTree, selectCities } from '../lib/graph';
  import { decodeLine } from '../lib/polyline';
  import { addPhotoPin } from '../lib/mapImages';

  /** From this zoom the Trip Graph shows each city's stops as a small tree instead of one node per city. */
  const CITY_TREE_ZOOM = 11;
  /** Trip Graph nodes closer than this many pixels are merged. */
  const MERGE_PX = 34;

  let container: HTMLDivElement;
  let ready = $state(false);
  let zoom = $state(5);
  let draftMarker: Marker | null = null;
  let tapMarker: Marker | null = null;
  /** graph nodes on the map by key, to know what was tapped */
  let graphKeys = new Map<string, { codes: string[]; tripIds: string[]; stopId?: string }>();

  onMount(() => {
    let disposed = false;
    createMap(container, app.geo!).then((map) => {
      if (disposed) return map.remove();
      mapRef.map = map;
      ready = true;

      map.on('click', 'clusters', async (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const src = map.getSource('places') as GeoJSONSource;
        const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom + 0.5 });
      });
      zoom = map.getZoom();
      map.on('zoomend', () => (zoom = Math.round(map.getZoom() * 2) / 2));
      map.on('click', 'pins', (e) => {
        const id = e.features?.[0]?.properties.id as string | undefined;
        if (!id || app.pickingOnMap || app.draft || app.mapTap) return;
        if (app.selecting) {
          // "Add from map": a tap toggles the pin in or out of the plan or list
          const s = app.selecting;
          app.selecting = { ...s, ids: s.ids.includes(id) ? s.ids.filter((x) => x !== id) : [...s.ids, id] };
          return;
        }
        app.tapPoint = null;
        app.panel = 'none';
        app.visitEdit = null;
        app.selectedId = id;
        const p = app.places.find((x) => x.id === id);
        if (p) flyToPlace(p.lat, p.lng, map.getZoom());
      });
      // prefecture bubbles (zoomed out): tap to zoom into that prefecture, or into a group of prefectures
      map.on('click', 'pref-bubbles', async (e) => {
        const f = e.features?.[0];
        if (!f || app.pickingOnMap || app.draft) return;
        if (f.properties.cluster) {
          const src = map.getSource('pref-counts') as GeoJSONSource;
          const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id);
          map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom + 0.3 });
        } else {
          fitArea(map, app.geo!, 'pref', f.properties.p as string, true);
        }
      });
      map.on('click', 'graph-nodes', (e) => {
        const key = e.features?.[0]?.properties.key as string | undefined;
        const node = key ? graphKeys.get(key) : undefined;
        if (!node || app.mapTap) return;
        app.selectedId = null;
        app.panel = 'none';
        app.minimisedMode = null;
        app.graphNode = node;
      });
      map.on('click', 'droute-photos', (e) => {
        const id = e.features?.[0]?.properties.id as string | undefined;
        if (!id || app.mapTap) return;
        app.minimisedMode = null;
        app.routePhotoId = id;
      });
      for (const layer of ['pins', 'clusters', 'pref-bubbles', 'graph-nodes', 'droute-photos']) {
        map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = app.mapTap ? 'crosshair' : ''));
      }
      map.on('click', onMapClick);
    });
    return () => {
      disposed = true;
      mapRef.map?.remove();
      mapRef.map = null;
    };
  });

  function onMapClick(e: MapMouseEvent) {
    const map = mapRef.map!;
    const pt = { lat: e.lngLat.lat, lng: e.lngLat.lng };
    if (app.mapTap) {
      // while drawing a route, a tap on one of your pins uses the pin's exact position
      const pin = pinsShown ? map.queryRenderedFeatures(e.point, { layers: ['pins'] })[0] : undefined;
      if (pin?.geometry.type === 'Point') return app.mapTap({ lat: pin.geometry.coordinates[1], lng: pin.geometry.coordinates[0] });
      return app.mapTap(pt);
    }
    const hits = map.queryRenderedFeatures(e.point, { layers: ['pins', 'clusters', 'pref-bubbles', 'graph-nodes', 'droute-photos'] });
    if (hits.length) return;
    if (app.selecting) return;
    if (app.mode === 'graph' || app.mode === 'routes') {
      app.graphNode = null;
      app.routePhotoId = null;
      return;
    }

    if (app.pickingOnMap) {
      const c = app.geo!.index.check(pt);
      if (!c.ok) return app.notify(checkMessage(c), 'error');
      app.pickingOnMap = false;
      app.draft = { placeId: null, point: pt };
      return;
    }
    if (app.draft) return; // editing: move the pin by dragging it
    if (app.mode === 'overview') {
      const layer = app.overviewLevel === 'pref' ? 'ov-pref-fill' : 'ov-muni-fill';
      const f = map.queryRenderedFeatures(e.point, { layers: [layer] })[0];
      app.selectedId = null;
      app.minimisedMode = null;
      app.selectedArea = f ? { level: app.overviewLevel, code: (app.overviewLevel === 'pref' ? f.properties.p : f.properties.c) as string } : null;
      return;
    }
    // A tap on empty map closes an open card; otherwise it offers "Add a place here".
    if (app.selectedId || app.panel !== 'none' || app.visitEdit) {
      app.closeSheets();
      return;
    }
    app.tapPoint = app.tapPoint ? null : pt;
  }

  /** Pins (and their groups and count bubbles) only in Pins mode, in Visited Japan when the setting says so, and while a daily route is being drawn (to pick start and end). */
  const pinsShown = $derived(app.mode === 'map' || (app.mode === 'overview' && app.showPinsInOverview) || (app.mode === 'routes' && !!app.routeDraft));

  // pins
  $effect(() => {
    if (!ready || !mapRef.map) return;
    const visible = (p: (typeof app.places)[number]) => app.visibleStatus(p);
    void app.statusFilter;
    setPlaces(mapRef.map, placesToGeoJSON(app.places, visible));
    // without bubbles the prefecture names go back to their normal place
    setPrefCounts(mapRef.map, app.geo!, app.places, (p) => pinsShown && visible(p));
  });

  /** trips highlighted in the Trips panel */
  const highlighted = $derived(app.trips.filter((t) => app.highlightedTripIds.includes(t.id)));

  // highlighted trips (Pins mode) and the open day plan, as numbered routes; pins only in Pins mode
  $effect(() => {
    if (!ready || !mapRef.map) return;
    const lines = [];
    if (app.mode === 'map') {
      for (const t of highlighted) {
        lines.push({ points: tripVisits(t, app.visits, app.places).map((s) => ({ lat: s.place.lat, lng: s.place.lng })), color: t.color, dashed: false });
      }
      if (app.route) lines.push(app.route);
    }
    const drawn = setRoutes(mapRef.map, lines);
    setPinLayers(mapRef.map, pinsShown, !drawn && !app.selecting);
  });

  // "Add from map": rings around the selected pins
  $effect(() => {
    if (!ready || !mapRef.map) return;
    const byId = new Map(app.places.map((p) => [p.id, p]));
    const pts = (app.selecting?.ids ?? []).map((id) => byId.get(id)).filter((p) => !!p);
    setSelection(mapRef.map, pts, app.selecting?.kind === 'list' ? '#1f2937' : '#2563eb');
  });

  // ---------------------------------------------------------------- Trip Graph
  /** ticked trips; with none ticked the graph shows all trips */
  const graphTrips = $derived(highlighted.length ? highlighted : app.trips);
  $effect(() => {
    if (!ready || !mapRef.map) return;
    if (app.mode !== 'graph') {
      graphKeys = new Map();
      setGraph(mapRef.map, null);
      return;
    }
    const color = new Map(app.trips.map((t) => [t.id, t.color]));
    const colorsOf = (ids: string[]) => ids.map((id) => color.get(id) ?? '#9ca3af');
    const name = (code: string) => app.geo?.index.muniByCode.get(code)?.en ?? code;
    const keys = new Map<string, { codes: string[]; tripIds: string[]; stopId?: string }>();
    const draw: GraphDraw = { nodes: [], lines: [] };
    const order = [...graphTrips].sort((a, b) => a.from.localeCompare(b.from)).map((t) => t.id);
    if (zoom < CITY_TREE_ZOOM) {
      const g = overviewGraph(graphTrips, app.visits, app.places, { zoom, mergePx: app.cityMerging ? MERGE_PX : null, upTo: app.graphUpTo });
      for (const e of g.edges) draw.lines.push({ a: e.a, b: e.b, color: color.get(e.tripId) ?? '#9ca3af' });
      for (const n of g.nodes) {
        const key = n.codes.join(',');
        keys.set(key, { codes: n.codes, tripIds: n.tripIds });
        draw.nodes.push({
          ...n, key, ring: false,
          colors: colorsOf(n.tripIds),
          size: Math.min(16 + 4 * (n.tripIds.length - 1), 34),
          label: n.codes.length > 1 ? `${name(n.codes[0])} area` : name(n.codes[0]),
        });
      }
    } else {
      // city view: every city of the ticked trips as a small tree from its centre
      const mPerPx = (40075016 * Math.cos((35 * Math.PI) / 180)) / (512 * 2 ** zoom);
      for (const city of selectCities(graphTrips, app.visits, app.places, app.graphUpTo)) {
        const code = city.codes[0];
        const stops = cityStops(code, graphTrips, app.visits, app.places, app.graphUpTo);
        const centre = cityCentroid(code, app.places) ?? city;
        const root = pickCityRoot(stops, centre, 20 * mPerPx);
        for (const e of buildCityTree(stops, root, order)) draw.lines.push({ a: e.a, b: e.b, color: color.get(e.tripId) ?? '#9ca3af' });
        if (!root.stop) {
          const key = `c:${code}`;
          keys.set(key, { codes: [code], tripIds: city.tripIds });
          draw.nodes.push({ ...root.at, key, colors: ['#9ca3af'], size: 12, ring: false, label: name(code) });
        }
        for (const s of stops) {
          const key = `s:${s.id}`;
          keys.set(key, { codes: [code], tripIds: s.tripIds, stopId: s.id });
          const isRoot = root.stop === s;
          draw.nodes.push({
            lat: s.lat, lng: s.lng, key, ring: isRoot,
            colors: colorsOf(s.tripIds),
            size: Math.min(14 + 3 * (s.visits - 1), 26),
            label: `${s.title}${s.visits > 1 ? ` · ${s.visits} visits` : ''}${isRoot ? ` (${name(code)} centre)` : ''}`,
          });
        }
      }
    }
    graphKeys = keys;
    setGraph(mapRef.map, draw);
  });

  // ---------------------------------------------------------------- daily routes
  /** routes shown: all (not switched off) in Routes mode; in Pins mode the ones of highlighted trips */
  const shownRoutes = $derived(
    app.mode === 'routes'
      ? app.routes.filter((r) => !app.hiddenRouteIds.includes(r.id))
      : app.mode === 'map'
        ? app.routes.filter((r) => r.tripId && app.highlightedTripIds.includes(r.tripId))
        : [],
  );
  let photoPinsReady = $state(0);
  $effect(() => {
    if (!ready || !mapRef.map) return;
    const map = mapRef.map;
    const ids = new Set(shownRoutes.map((r) => r.id));
    const photos = app.routePhotos.filter((p) => ids.has(p.routeId));
    // thumbnails become map images first; the layer is updated again once they are in
    let missing = photos.filter((p) => !map.hasImage(`rp|${p.id}`));
    if (missing.length) Promise.all(missing.map((p) => addPhotoPin(map, p.id, p.thumb).catch(() => {}))).then(() => photoPinsReady++);
    void photoPinsReady;
    const drawn: DrawnRoute[] = shownRoutes.map((r) => ({
      id: r.id,
      color: r.color,
      parts: r.parts.map((p) => ({ ...p, points: decodeLine(p.line) })),
    }));
    const d = app.routeDraft;
    if (d) {
      drawn.push({ id: 'draft', color: d.color, parts: [...d.parts, ...(d.tracing.length > 1 ? [{ mode: 'indoor' as const, points: d.tracing, label: '', color: d.color, stations: [] }] : [])] });
    }
    setDailyRoutes(map, drawn, photos.filter((p) => map.hasImage(`rp|${p.id}`)));
    missing = [];
  });

  // light wash over visited prefectures (pin view only)
  $effect(() => {
    if (!ready || !mapRef.map) return;
    setTint(mapRef.map, app.tint && app.mode === 'map', areaStats(app.places).prefVisited.keys());
  });

  // overview colors
  $effect(() => {
    if (!ready || !mapRef.map) return;
    setOverview(mapRef.map, app.mode, app.overviewLevel, areaStats(app.places));
  });
  $effect(() => {
    if (!ready || !mapRef.map) return;
    setSelectedArea(mapRef.map, app.mode === 'overview' ? app.selectedArea : null);
  });

  // the temporary "tap" marker
  $effect(() => {
    if (!ready || !mapRef.map) return;
    tapMarker?.remove();
    tapMarker = null;
    if (app.tapPoint) {
      const el = document.createElement('div');
      el.className = 'tap-marker';
      tapMarker = new Marker({ element: el }).setLngLat([app.tapPoint.lng, app.tapPoint.lat]).addTo(mapRef.map);
    }
  });

  // the draggable pin while creating/editing a place
  $effect(() => {
    if (!ready || !mapRef.map) return;
    const pt = app.draft?.point;
    if (!pt) {
      draftMarker?.remove();
      draftMarker = null;
      return;
    }
    if (!draftMarker) {
      const el = document.createElement('div');
      el.className = 'draft-marker';
      el.innerHTML = '<svg viewBox="0 0 36 48" width="40" height="53"><path d="M18 46C14 34 3 28 3 17a15 15 0 0 1 30 0c0 11-11 17-15 29z" fill="#b91c1c" stroke="#fff" stroke-width="2.5"/><circle cx="18" cy="17" r="6" fill="#fff"/></svg>';
      const marker = new Marker({ element: el, draggable: true, anchor: 'bottom' }).setLngLat([pt.lng, pt.lat]).addTo(mapRef.map);
      draftMarker = marker;
      marker.on('dragend', () => {
        const ll = marker.getLngLat();
        const next = { lat: ll.lat, lng: ll.lng };
        const c = app.geo!.index.check(next);
        if (!c.ok) {
          app.notify(checkMessage(c), 'error');
          const prev = app.draft?.point;
          if (prev) marker.setLngLat([prev.lng, prev.lat]);
          return;
        }
        if (app.draft) app.draft = { ...app.draft, point: next };
      });
    } else {
      draftMarker.setLngLat([pt.lng, pt.lat]);
    }
  });

  $effect(() => {
    if (!ready || !mapRef.map) return;
    mapRef.map.getCanvas().style.cursor = app.pickingOnMap || app.mapTap ? 'crosshair' : '';
  });
</script>

<div class="map" bind:this={container}></div>

<style>
  .map {
    position: fixed;
    inset: 0;
  }
  :global(.draft-marker) {
    cursor: grab;
    filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.35));
  }
  :global(.tap-marker) {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--red);
    border: 3px solid #fff;
    box-shadow: 0 0 0 6px rgba(185, 28, 28, 0.25), 0 2px 6px rgba(0, 0, 0, 0.3);
  }
  :global(.me-marker) {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #2563eb;
    border: 3px solid #fff;
    box-shadow: 0 0 0 8px rgba(37, 99, 235, 0.2);
  }
</style>
