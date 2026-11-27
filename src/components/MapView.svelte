<script lang="ts">
  import { onMount } from 'svelte';
  import { Marker, type MapMouseEvent, type GeoJSONSource } from 'maplibre-gl';
  import { app, areaStats } from '../lib/state.svelte';
  import { createMap, placesToGeoJSON, setPlaces, setOverview, setSelectedArea, setPrefCounts, setTint, fitArea, setRoute } from '../lib/map';
  import { mapRef, flyToPlace } from '../lib/mapRef';
  import { checkMessage } from '../lib/messages';

  let container: HTMLDivElement;
  let ready = $state(false);
  let draftMarker: Marker | null = null;
  let tapMarker: Marker | null = null;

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
      map.on('click', 'pins', (e) => {
        const id = e.features?.[0]?.properties.id as string | undefined;
        if (!id || app.pickingOnMap || app.draft) return;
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
      for (const layer of ['pins', 'clusters', 'pref-bubbles']) {
        map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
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
    const hits = map.queryRenderedFeatures(e.point, { layers: ['pins', 'clusters', 'pref-bubbles'] });
    if (hits.length) return;
    const pt = { lat: e.lngLat.lat, lng: e.lngLat.lng };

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

  // pins
  $effect(() => {
    if (!ready || !mapRef.map) return;
    const visible = (p: (typeof app.places)[number]) => app.visibleStatus(p);
    void app.statusFilter;
    setPlaces(mapRef.map, placesToGeoJSON(app.places, visible));
    setPrefCounts(mapRef.map, app.geo!, app.places, visible);
  });

  // trip or day-plan route
  $effect(() => {
    if (!ready || !mapRef.map) return;
    setRoute(mapRef.map, app.mode === 'map' ? app.route : null);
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
    mapRef.map.getCanvas().style.cursor = app.pickingOnMap ? 'crosshair' : '';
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
