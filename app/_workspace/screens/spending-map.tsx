"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { Map as MapInstance, Marker as MapMarker, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as RasterMap, Marker as RasterMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { EntityLogo } from "../../entity-logo";
import { UiIcon } from "../../ui-icon";
import { findBankForAccount, findBrandForMerchant, type CatalogEntry, type CatalogManifest } from "../../../lib/catalog";
import { asSen, coordinates, dayKey, filteredRows, type FinanceRows, type Window } from "../analytics";
import { displayFilterLabel, FilterSelect, filterOptions } from "../filter-controls";
import { dateLabel, money } from "../format";
import type { Row } from "../types";
import { ReportFilterPanel, useReportSelection } from "./report-filters";

type Pin = { row: Row; position: [number, number]; title: string; logo: CatalogEntry | null; account?: Row };
type View = "2D" | "3D" | "Satellite";
type Bounds = [number, number, number, number];
type MapPadding = { top: number; right: number; bottom: number; left: number };
const satelliteTiles = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const satelliteCredit = "Imagery © Esri, Maxar, Earthstar Geographics and the GIS User Community";
const satellite: StyleSpecification = {
  version: 8,
  sources: {
    imagery: {
      type: "raster",
      tiles: [satelliteTiles],
      tileSize: 256,
      maxzoom: 19,
      attribution: satelliteCredit,
    },
  },
  layers: [{ id: "imagery", type: "raster", source: "imagery" }],
};

function fitPins(map: MapInstance, pins: Pin[], padding: MapPadding) {
  if (!pins.length) return;
  const first = pins[0].position;
  const bounds = pins.reduce<Bounds>(([west, south, east, north], { position: [lng, lat] }) =>
    [Math.min(west, lng), Math.min(south, lat), Math.max(east, lng), Math.max(north, lat)], [...first, ...first]);
  const maxZoom = bounds[0] === bounds[2] && bounds[1] === bounds[3] ? 14 : 15;
  map.fitBounds(bounds, { padding, maxZoom, duration: 0, bearing: map.getBearing() });
}

type CanvasProps = {
  pins: Pin[];
  markerPins: Pin[];
  darkMode: boolean;
  view: View;
  onVisible: (bounds: Bounds | null) => void;
  onPick: (ids: string[]) => void;
  focus: Pin | undefined;
  zoomToFocus: boolean;
  activeId: string | undefined;
  showHeat: boolean;
  getPadding: () => MapPadding;
};

function needsRecenter(y: number, height: number, padding: MapPadding) {
  return y < padding.top || y > height - padding.bottom;
}

function spendingWeight(row: Row) {
  return row.type === "expense" ? Math.min(1, Math.log1p(Math.max(0, asSen(row.amount_sen)) / 100) / 8) : 0;
}

function groupPins(pins: Pin[]) {
  const groups = new Map<string, Pin[]>();
  for (const pin of pins) {
    const key = pin.position.map((value) => value.toFixed(5)).join(",");
    const group = groups.get(key);
    if (group) group.push(pin);
    else groups.set(key, [pin]);
  }
  return groups.values();
}

function pinButton(group: Pin[], onPick: CanvasProps["onPick"]) {
  const button = document.createElement("button");
  const representative = group.find((pin) => pin.logo?.logo?.url) ?? group[0];
  const ids = [representative, ...group.filter((pin) => pin !== representative)].map(({ row }) => String(row.id));
  button.className = "spending-pin";
  button.type = "button";
  button.dataset.pinIds = JSON.stringify(ids);
  button.title = group.length === 1 ? representative.title : `${representative.title}, ${group.length} transactions here`;
  button.setAttribute("aria-label", button.title);
  button.setAttribute("aria-pressed", "false");
  const mark = document.createElement("span");
  mark.className = "spending-pin-mark";
  mark.setAttribute("aria-hidden", "true");
  const fallback = () => {
    mark.textContent = (representative.logo?.short || representative.title).trim().slice(0, 1).toUpperCase() || "?";
  };
  const url = representative.logo?.logo?.url;
  if (url) {
    const image = document.createElement("img");
    image.alt = "";
    image.decoding = "async";
    image.addEventListener("error", fallback, { once: true });
    image.src = url;
    mark.append(image);
  } else {
    fallback();
  }
  button.append(mark);
  if (group.length > 1) {
    const count = document.createElement("span");
    count.className = "spending-pin-count";
    count.textContent = String(group.length);
    count.setAttribute("aria-hidden", "true");
    button.append(count);
  }
  button.addEventListener("click", () => onPick(ids));
  return button;
}

function updateActiveMarker(host: HTMLElement | null, activeId: string | undefined) {
  host?.querySelectorAll<HTMLElement>("[data-pin-ids]").forEach((button) => {
    const ids: string[] = JSON.parse(button.dataset.pinIds ?? "[]");
    const selected = activeId !== undefined && ids.includes(activeId);
    button.setAttribute("aria-pressed", String(selected));
    // Leaflet orders the enclosing icon by latitude. Lift the selected group over nearby pins.
    button.closest(".leaflet-marker-icon")?.classList.toggle("is-selected", selected);
  });
}

function MapCanvas(props: CanvasProps) {
  const [fallback, setFallback] = useState(false);
  const fail = useCallback(() => setFallback(true), []);
  const retry = () => setFallback(false);
  return fallback ? <RasterCanvas {...props} onRetry={retry} /> : <VectorCanvas {...props} onFailure={fail} />;
}

function VectorCanvas({ pins, markerPins, darkMode, view, onVisible, onPick, focus, zoomToFocus, activeId, showHeat, getPadding, onFailure }: CanvasProps & {
  onFailure: () => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<MapInstance | null>(null);
  const [readyMap, setReadyMap] = useState<MapInstance>();
  const refreshSelection = useEffectEvent(() => updateActiveMarker(element.current, activeId));

  useEffect(() => {
    let active = true;
    let failed = false;
    let instance: MapInstance | undefined;
    const host = element.current;
    if (!host) return;
    const fail = () => {
      if (!active || failed) return;
      failed = true;
      onVisible(null);
      onFailure();
    };
    const timeout = window.setTimeout(fail, 8_000);
    void import("maplibre-gl").then(({ Map: LibreMap, NavigationControl, setWorkerUrl }) => {
      if (!active || failed) return;
      setWorkerUrl("/map-assets/maplibre-gl-worker.mjs");
      instance = new LibreMap({
        container: host,
        style: view === "Satellite" ? satellite : `https://tiles.openfreemap.org/styles/${darkMode ? "fiord" : "liberty"}`,
        center: pins[0]?.position ?? [101.6869, 3.139],
        zoom: 12,
        pitch: view === "2D" ? 0 : 50,
        bearing: view === "2D" ? 0 : 15,
        renderWorldCopies: false,
        attributionControl: { compact: true },
        cooperativeGestures: true,
      });
      const current = instance;
      map.current = current;
      current.addControl(new NavigationControl({ visualizePitch: true, showCompass: true }), "top-right");
      const visible = () => {
        const bounds = current.getBounds();
        onVisible([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]);
      };
      current.on("moveend", visible);
      current.on("webglcontextlost", fail);
      current.on("error", ({ error }) => {
        if (error.message.includes("Worker failed to load") || ("url" in error && String(error.url).includes("tiles.openfreemap.org/styles/"))) fail();
      });
      current.on("load", () => {
        if (!active || failed) return;
        try {
          current.addSource("recorded-spending", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: pins.filter(({ row }) => row.type === "expense").map(({ position, row }) => ({
                type: "Feature",
                geometry: { type: "Point", coordinates: position },
                properties: { weight: spendingWeight(row) },
              })),
            },
          });
          current.addLayer({
            id: "spending-heat", type: "heatmap", source: "recorded-spending",
            layout: { visibility: "none" },
            paint: {
              "heatmap-weight": ["get", "weight"],
              "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 6, 18, 16, 34],
              "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,117,134,0)", 0.35, "#57ced1", 0.65, "#ffc75f", 1, "#e65438"],
              "heatmap-opacity": 0.78,
            },
          });
          fitPins(current, pins, getPadding());
          visible();
          window.clearTimeout(timeout);
          setReadyMap(current);
        } catch {
          fail();
        }
      });
    }).catch(fail);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      instance?.remove();
      if (map.current === instance) map.current = null;
    };
  }, [pins, darkMode, view, onVisible, onFailure, getPadding]);

  useEffect(() => {
    if (!readyMap || readyMap !== map.current || !markerPins.length) return;
    let active = true;
    const markers: MapMarker[] = [];
    void import("maplibre-gl").then(({ Marker }) => {
      if (!active || readyMap !== map.current) return;
      for (const group of groupPins(markerPins)) {
        markers.push(new Marker({ element: pinButton(group, onPick), anchor: "bottom" }).setLngLat(group[0].position).addTo(readyMap));
      }
      refreshSelection();
    });
    return () => {
      active = false;
      markers.forEach((marker) => marker.remove());
    };
  }, [markerPins, onPick, readyMap]);

  useEffect(() => {
    const current = map.current;
    if (!focus || !current || current !== readyMap) return;
    const padding = getPadding();
    if (zoomToFocus || needsRecenter(current.project(focus.position).y, current.getContainer().clientHeight, padding)) {
      current.easeTo({
        center: focus.position,
        zoom: zoomToFocus ? Math.max(current.getZoom(), 15) : current.getZoom(),
        offset: [0, (padding.top - padding.bottom) / 2],
        duration: 0,
      });
    }
  }, [focus, getPadding, readyMap, zoomToFocus]);

  useEffect(() => {
    if (readyMap && readyMap === map.current) readyMap.setLayoutProperty("spending-heat", "visibility", showHeat ? "visible" : "none");
  }, [readyMap, showHeat]);

  useEffect(() => {
    if (readyMap && readyMap === map.current) updateActiveMarker(element.current, activeId);
  }, [readyMap, activeId]);

  return <>
    <div className="map-canvas" ref={element} aria-label="Interactive map of recorded transaction locations" />
    {!readyMap && <div className="map-message" role="status">Loading map…</div>}
    {readyMap && <button className="button map-fit" onClick={() => { if (map.current) fitPins(map.current, pins, getPadding()); }}>Fit all locations</button>}
  </>;
}

const streetTiles = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const streetCredit = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';

function rasterPosition([lng, lat]: Pin["position"]): [number, number] {
  return [lat, lng];
}

function fitRasterPins(map: RasterMap, pins: Pin[], padding: MapPadding) {
  const positions = pins.map((pin) => rasterPosition(pin.position));
  const sameLocation = positions.every(([lat, lng]) => lat === positions[0][0] && lng === positions[0][1]);
  map.fitBounds(positions, {
    paddingTopLeft: [padding.left, padding.top], paddingBottomRight: [padding.right, padding.bottom],
    maxZoom: sameLocation ? 14 : 15, animate: false,
  });
}

function rasterHeat(map: RasterMap, pins: Pin[]) {
  const pane = map.getPanes().overlayPane;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  canvas.className = "raster-heat";
  canvas.setAttribute("aria-hidden", "true");
  pane.append(canvas);
  const points = pins.map((pin) => ({ position: rasterPosition(pin.position), weight: spendingWeight(pin.row) }))
    .filter(({ weight }) => weight > 0);
  const palette = document.createElement("canvas");
  palette.width = 256;
  palette.height = 1;
  const ramp = palette.getContext("2d")!;
  const gradient = ramp.createLinearGradient(0, 0, 256, 0);
  gradient.addColorStop(0, "#57ced1");
  gradient.addColorStop(0.55, "#ffc75f");
  gradient.addColorStop(1, "#e65438");
  ramp.fillStyle = gradient;
  ramp.fillRect(0, 0, 256, 1);
  const colors = ramp.getImageData(0, 0, 256, 1).data;

  const scale = 0.5;
  let frame = 0;
  const paint = () => {
    frame = 0;
    const { x: width, y: height } = map.getSize();
    if (!width || !height) return;
    const origin = map.containerPointToLayerPoint([0, 0]);
    canvas.style.transform = `translate(${origin.x}px, ${origin.y}px)`;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    context.globalCompositeOperation = "lighter";
    const radius = Math.max(18, Math.min(42, 24 + (map.getZoom() - 8) * 2)) * scale;
    for (const { position, weight } of points) {
      const projected = map.latLngToContainerPoint(position);
      const x = projected.x * scale;
      const y = projected.y * scale;
      if (x < -radius || x > canvas.width + radius || y < -radius || y > canvas.height + radius) continue;
      const glow = context.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, `rgba(0,0,0,${Math.min(1, weight * 1.65)})`);
      glow.addColorStop(1, "rgba(0,0,0,0)");
      context.fillStyle = glow;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = pixels;
    for (let i = 0; i < data.length; i += 4) {
      const density = data[i + 3];
      if (!density) continue;
      const color = density * 4;
      data[i] = colors[color];
      data[i + 1] = colors[color + 1];
      data[i + 2] = colors[color + 2];
      data[i + 3] = Math.round(Math.min(0.8, density / 190) * 255);
    }
    context.putImageData(pixels, 0, 0);
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(paint); };
  map.on("move zoom resize", schedule);
  schedule();
  return () => {
    map.off("move zoom resize", schedule);
    cancelAnimationFrame(frame);
    canvas.remove();
  };
}

function RasterCanvas({ pins, markerPins, view, onVisible, onPick, focus, zoomToFocus, activeId, showHeat, getPadding, onRetry }: CanvasProps & { onRetry: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<RasterMap | null>(null);
  const [state, setState] = useState<"loading" | "unavailable" | RasterMap>("loading");
  const [hasTiles, setHasTiles] = useState(true);
  const refreshSelection = useEffectEvent(() => updateActiveMarker(host.current, activeId));

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let active = true;
    let instance: RasterMap | undefined;
    let observer: ResizeObserver | undefined;
    void import("leaflet").then(({ default: leaflet }) => {
      if (!active) return;
      instance = leaflet.map(element, {
        scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false, zoomControl: false,
      });
      const current = instance;
      map.current = current;
      leaflet.control.zoom({ position: "topright" }).addTo(current);
      observer = new ResizeObserver(() => current.invalidateSize({ pan: false }));
      observer.observe(element);
      const imagery = view === "Satellite";
      const tiles = leaflet.tileLayer(imagery ? satelliteTiles : streetTiles, {
        attribution: imagery ? satelliteCredit : streetCredit,
        maxZoom: 19,
      });
      let loadedTiles = 0;
      tiles.on("loading", () => { loadedTiles = 0; });
      tiles.on("tileload", () => { loadedTiles++; });
      tiles.on("load", () => { if (active) setHasTiles(loadedTiles > 0); });
      tiles.addTo(current);
      const visible = () => {
        const bounds = current.getBounds();
        onVisible([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]);
      };
      current.on("moveend", visible);
      current.on("zoomend", visible);
      fitRasterPins(current, pins, getPadding());
      setState(current);
    }).catch(() => {
      if (!active) return;
      setState("unavailable");
      onVisible(null);
    });
    return () => {
      active = false;
      observer?.disconnect();
      instance?.remove();
      if (map.current === instance) map.current = null;
    };
  }, [pins, view, onVisible, getPadding]);

  useEffect(() => {
    const current = map.current;
    if (!current || current !== state || !markerPins.length) return;
    let active = true;
    const markers: RasterMarker[] = [];
    void import("leaflet").then(({ default: leaflet }) => {
      if (!active || current !== map.current) return;
      for (const group of groupPins(markerPins)) {
        const button = pinButton(group, onPick);
        leaflet.DomEvent.disableClickPropagation(button);
        markers.push(leaflet.marker(rasterPosition(group[0].position), {
          keyboard: false,
          icon: leaflet.divIcon({ html: button, className: "spending-raster-marker", iconSize: [44, 44], iconAnchor: [22, 44] }),
        }).addTo(current));
      }
      refreshSelection();
    });
    return () => {
      active = false;
      markers.forEach((marker) => marker.remove());
    };
  }, [markerPins, onPick, state]);

  useEffect(() => {
    const current = map.current;
    if (!focus || !current || current !== state) return;
    const padding = getPadding();
    const position = rasterPosition(focus.position);
    if (zoomToFocus || needsRecenter(current.latLngToContainerPoint(position).y, current.getSize().y, padding)) {
      const zoom = zoomToFocus ? Math.max(current.getZoom(), 15) : current.getZoom();
      const center = current.project(position, zoom).subtract([0, (padding.top - padding.bottom) / 2]);
      current.setView(current.unproject(center, zoom), zoom, { animate: false });
    }
  }, [focus, getPadding, state, zoomToFocus]);

  useEffect(() => {
    if (map.current && map.current === state) updateActiveMarker(host.current, activeId);
  }, [activeId, state]);

  useEffect(() => {
    if (showHeat && map.current && state === map.current) return rasterHeat(map.current, pins);
  }, [pins, showHeat, state]);

  return <>
    <div className="map-canvas map-raster" ref={host} aria-label="Interactive map of recorded transaction locations" />
    {typeof state === "object" ? <>
      <p className="map-render-notice" role="status">{!hasTiles ? "Background tiles unavailable. Pins are still interactive." : view === "Satellite" ? "Satellite view" : "Basic street map"}</p>
      <button className="button map-fit" onClick={() => { if (map.current) fitRasterPins(map.current, pins, getPadding()); }}>Fit all locations</button>
    </> : <div className="map-message" role="status">
      {state === "loading" ? "Loading basic map…" : "Map unavailable. The location list is still available."}
      {state === "unavailable" && <button className="button" onClick={onRetry}>Retry map</button>}
    </div>}
  </>;
}

function transactionPins(transactions: Row[], merchants: Row[], accounts: Row[], catalog: CatalogManifest) {
  const merchantById = new Map(merchants.map((row) => [row.id, row]));
  const accountById = new Map(accounts.map((row) => [row.id, row]));
  return transactions.flatMap<Pin>((row) => {
    const position = coordinates(row);
    if (!position) return [];
    const merchant = merchantById.get(row.merchant_id);
    const account = accountById.get(row.account_id);
    const title = String(merchant?.display_name || row.note || displayFilterLabel(String(row.type ?? "Transaction")));
    const logo = findBrandForMerchant(catalog, merchant?.brand_id, merchant?.display_name, row.note)
      ?? findBankForAccount(catalog, account?.bank_id, account?.name);
    return [{ row, position, title, logo, account }];
  });
}

const embeddedPadding = () => ({ top: 60, right: 28, bottom: 34, left: 28 });
const ignoreBounds = () => {};

export function EmbeddedSpendingMap({ transactions, rows, catalog, darkMode, privacyMode, activeId, onPick }: {
  transactions: Row[];
  rows: FinanceRows;
  catalog: CatalogManifest;
  darkMode: boolean;
  privacyMode: boolean;
  activeId?: string;
  onPick: (ids: string[]) => void;
}) {
  const [heatmap, setHeatmap] = useState(true);
  const pins = useMemo(() => transactionPins(transactions, rows.merchants ?? [], rows.accounts ?? [], catalog),
    [transactions, rows.merchants, rows.accounts, catalog]);
  return <section className="card entity-detail-map" aria-labelledby="entity-detail-map-title">
    <div className="report-section-head">
      <div><h2 id="entity-detail-map-title" className="card-title">Spending map</h2>
        <p className="subtitle">{pins.length} of {transactions.length} transactions mapped</p></div>
      {pins.length > 0 && !privacyMode && <button className="button" type="button" aria-pressed={heatmap} onClick={() => setHeatmap((value) => !value)}>
        <UiIcon name="heatmap" size={16} /> Heatmap
      </button>}
    </div>
    <div className="map-frame entity-detail-map-frame">
      {pins.length ? <MapCanvas key={String(darkMode)} pins={pins} markerPins={pins} darkMode={darkMode} view="2D" onVisible={ignoreBounds}
        onPick={onPick} activeId={activeId} focus={undefined} zoomToFocus={false} showHeat={heatmap && !privacyMode} getPadding={embeddedPadding} />
        : <div className="map-message"><strong>No recorded locations</strong><p>Transactions with saved locations appear here.</p></div>}
    </div>
  </section>;
}

export function SpendingMapScreen({ rows, range, catalog, darkMode, privacyMode, onTransaction }: {
  rows: FinanceRows;
  range: Window;
  catalog: CatalogManifest;
  darkMode: boolean;
  privacyMode: boolean;
  onTransaction: (row: Row) => void;
}) {
  const [selection, setSelection] = useReportSelection(range);
  const [transactionId, setTransactionId] = useState(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("transaction") ?? "");
  const [view, setView] = useState<View>("2D");
  const [heatmap, setHeatmap] = useState(true);
  const [panelOpen, setPanelOpen] = useState(true);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [rowsOnScreen, setRowsOnScreen] = useState<string[]>([]);
  const [pinned, setPinned] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState(transactionId);
  const [focusRequest, setFocusRequest] = useState<{ id: string; zoom: boolean }>();
  const dock = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLElement>(null);
  const mapFrame = useRef<HTMLElement>(null);
  const showHeat = heatmap && !privacyMode;
  const transactions = useMemo(() => (transactionId
    ? (rows.transactions ?? []).filter((row) => row.id === transactionId)
    : filteredRows(rows.transactions ?? [], selection.range, selection.filters))
    .sort((a, b) => dayKey(b).localeCompare(dayKey(a))), [rows.transactions, selection, transactionId]);
  const pins = useMemo(() => transactionPins(transactions, rows.merchants ?? [], rows.accounts ?? [], catalog),
    [transactions, rows.merchants, rows.accounts, catalog]);
  const visible = useMemo(() => pins.filter(({ position: [lng, lat] }) =>
    !bounds || lng >= bounds[0] && lng <= bounds[2] && lat >= bounds[1] && lat <= bounds[3]), [pins, bounds]);
  const selectedPin = pins.find(({ row }) => row.id === selectedId);
  const focus = useMemo(() => {
    const pin = pins.find(({ row }) => row.id === focusRequest?.id);
    return pin ? { ...pin } : undefined;
  }, [pins, focusRequest]);
  const listed = useMemo(() => pinned.length ? pins.filter(({ row }) => pinned.includes(String(row.id))) : visible, [pinned, pins, visible]);
  const markerPins = useMemo(() => {
    if (!panelOpen) return [];
    const ids = new Set(rowsOnScreen);
    return listed.filter(({ row }) => ids.has(String(row.id)));
  }, [listed, panelOpen, rowsOnScreen]);
  const spending = visible.reduce((sum, { row }) => row.type === "expense" ? sum + asSen(row.amount_sen) : sum, 0);
  const category = (rows.categories ?? []).find((row) => row.id === selectedPin?.row.category_id);

  useEffect(() => {
    const panel = details.current;
    if (!panel || !panelOpen) return;
    const visibleRows = new Set<string>();
    // The panel is the root so the observer also accounts for the list's own scroll clipping.
    const threshold = 0.75;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.mapRowId;
        if (id === undefined) continue;
        if (entry.isIntersecting && entry.intersectionRatio >= threshold) visibleRows.add(id);
        else visibleRows.delete(id);
      }
      setRowsOnScreen((previous) => previous.length === visibleRows.size && previous.every((id) => visibleRows.has(id))
        ? previous : [...visibleRows]);
    }, { root: panel, threshold });
    panel.querySelectorAll("[data-map-row-id]").forEach((row) => observer.observe(row));
    return () => observer.disconnect();
  }, [listed, panelOpen]);

  const pick = useCallback((ids: string[]) => {
    setPinned((previous) => ids.length > 1 ? ids : previous);
    setSelectedId(ids[0]);
    setFocusRequest({ id: ids[0], zoom: false });
    setPanelOpen(true);
    if (details.current) details.current.scrollTop = 0;
  }, []);

  const getPadding = useCallback(() => {
    const frame = mapFrame.current?.getBoundingClientRect();
    const panel = dock.current?.getBoundingClientRect();
    const height = frame?.height ?? window.innerHeight;
    return {
      top: Math.min(134, Math.round(height * 0.28)),
      right: 52,
      bottom: Math.min(Math.round(height * 0.57), Math.round(frame && panel ? frame.bottom - panel.top + 12 : 70)),
      left: 48,
    };
  }, []);

  const resetSelection = () => {
    setBounds(null);
    setPinned([]);
    setSelectedId("");
    setFocusRequest(undefined);
  };

  return <section className="spending-map map-frame" aria-labelledby="spending-map-title" ref={mapFrame}>
    <h1 id="spending-map-title" className="map-visually-hidden">Spending map</h1>
    <div className="map-toolbar">
      <ReportFilterPanel rows={rows} selection={selection} fallback={range} onChange={(next) => {
        resetSelection();
        setTransactionId("");
        setSelection(next);
      }}>
        <FilterSelect<View> label="Map layer" value={view} options={filterOptions(["2D", "3D", "Satellite"] as const)}
          onChange={(value) => { setBounds(null); setView(value); }} />
      </ReportFilterPanel>
      <button className="button map-heat" aria-pressed={showHeat} disabled={privacyMode}
        title={privacyMode ? "Heatmap is hidden in privacy mode" : undefined} onClick={() => setHeatmap((value) => !value)}>
        <UiIcon name="heatmap" size={16} /> Heatmap
      </button>
    </div>
    {pins.length ? <MapCanvas key={`${darkMode}:${view}:${transactionId}:${selection.range.start}:${selection.range.end}:${Object.values(selection.filters).join("|")}`}
      pins={pins} markerPins={markerPins} darkMode={darkMode} view={view} onVisible={setBounds} onPick={pick} focus={focus} zoomToFocus={focusRequest?.zoom ?? false}
      activeId={selectedId} showHeat={showHeat} getPadding={getPadding} />
      : <div className="map-message"><strong>No recorded locations</strong><p>{transactionId ? "This transaction has no saved location." : "Try another period or change the filters."}</p></div>}
    {pins.length > 0 && showHeat && <div className="map-heat-legend" aria-label="Heatmap shows lower to higher spending">
      <span>Less</span><span className="map-heat-ramp" aria-hidden="true" /><span>More</span>
    </div>}
    <div className="map-dock" ref={dock}>
      <button type="button" className="button map-panel-toggle" aria-expanded={panelOpen} aria-controls="map-spending-panel" onClick={() => {
        if (panelOpen) setRowsOnScreen([]);
        setPanelOpen(!panelOpen);
      }}>
        {panelOpen ? "Hide spending panel" : "Show spending panel"} <UiIcon name="chevron-down" size={16} />
      </button>
      <section id="map-spending-panel" ref={details} className="card map-details" aria-labelledby="map-details-title" hidden={!panelOpen}>
        <div className="map-details-summary">
          <div className="map-detail-heading">
            {selectedPin && <EntityLogo entry={selectedPin.logo} name={selectedPin.title} />}
            <div aria-live="polite">
              <h2 id="map-details-title" className="card-title">{selectedPin ? selectedPin.title : "Spending in this area"}</h2>
              <p className="subtitle">{selectedPin ? displayFilterLabel(String(selectedPin.row.type ?? "Transaction")) : `${visible.length} in view · ${pins.length} of ${transactions.length} transactions mapped`}</p>
            </div>
            {selectedPin && !transactionId && <button className="icon-button" aria-label="Clear pin" title="Clear pin" onClick={() => { setPinned([]); setSelectedId(""); setFocusRequest(undefined); }}><UiIcon name="close" size={18} /></button>}
          </div>
          {selectedPin ? <>
            <strong className="map-detail-amount">{privacyMode ? "••••" : money(asSen(selectedPin.row.amount_sen))}</strong>
            <dl className="map-detail-fields">
              <div><dt>Date</dt><dd>{dateLabel(selectedPin.row.occurred_at)}</dd></div>
              <div><dt>Account</dt><dd>{String(selectedPin.account?.name ?? "Unknown account")}</dd></div>
              <div><dt>Category</dt><dd>{String(category?.name ?? "Uncategorised")}</dd></div>
            </dl>
            {Boolean(selectedPin.row.note) && selectedPin.row.note !== selectedPin.title && <p className="map-note">{String(selectedPin.row.note)}</p>}
            <button className="text-button map-detail-action" onClick={() => onTransaction(selectedPin.row)}>Open transaction <UiIcon name="arrow-up-right" size={15} /></button>
          </> : <>
            <strong className="map-detail-amount">{privacyMode ? "••••" : money(spending)}</strong>
            {pins.length > 0 && <p className="subtitle">Map pins follow the rows you can see in the list.</p>}
          </>}
          {transactionId && <button className="text-button" onClick={() => {
            resetSelection();
            setTransactionId("");
            setSelection(selection);
          }}>Show all locations</button>}
        </div>
        <div className="map-details-list">
          <h3>{pinned.length ? "Transactions at this location" : "Transactions in view"}</h3>
          {listed.length ? <ul className="map-transactions">{listed.map((pin) => (
            <li key={String(pin.row.id)} data-map-row-id={String(pin.row.id)}>
              <button className="activity-row" aria-pressed={pin === selectedPin} onClick={() => {
                setSelectedId(String(pin.row.id));
                setFocusRequest({ id: String(pin.row.id), zoom: true });
                if (details.current) details.current.scrollTop = 0;
              }}>
                <EntityLogo entry={pin.logo} name={pin.title} />
                <span className="activity-label"><strong>{pin.title}</strong><small>{dateLabel(pin.row.occurred_at)}</small></span>
                <strong className="activity-end">{privacyMode ? "••••" : money(asSen(pin.row.amount_sen))}</strong>
              </button>
            </li>
          ))}</ul> : <p className="subtitle">No transactions in the visible area.</p>}
        </div>
      </section>
    </div>
  </section>;
}
