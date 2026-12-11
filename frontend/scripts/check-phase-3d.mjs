import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const fail = (message) => {
  console.error(`Phase 3D check failed: ${message}`);
  process.exitCode = 1;
};
const requireText = (source, value, message) => {
  if (!source.includes(value)) fail(message);
};

const service = read('src/services/tibiaMap.ts');
const page = read('src/pages/TibiaMapPage.tsx');
const viewer = read('src/components/map/TibiaMapViewer.tsx');
const metadataPanel = read('src/components/MapMetadataPanel.tsx');
const questInsets = read('src/components/quest/QuestMapInsets.tsx');
const huntDetail = read('src/pages/HuntZoneDetailPage.tsx');
const styles = read('src/index.css');
const mapTranslations = ['en', 'es', 'pt-BR'].map((locale) => ({
  locale,
  values: JSON.parse(read(`src/locales/${locale}/map.json`)),
}));
const mapWorkspaceStyles = read('src/styles/map-workspace.css');
const api = read('../backend/app/api/v1/tibia_map.py');

for (const state of ['resolved_point', 'resolved_area', 'knowledge_only', 'unresolved']) {
  requireText(service, state, `canonical result contract is missing ${state}`);
}
requireText(service, 'canonical_entity_id', 'canonical map result identity is missing');
requireText(service, 'async viewport(viewport:', 'bounded lazy viewport client is missing');
requireText(service, "api.get('/map/viewport'", 'map client does not use the bounded viewport endpoint');
requireText(service, 'buildMapEntityUrl', 'detail-to-map URL contract is missing');
if (/\bapi\.(post|put|patch|delete)\b/.test(service)) fail('map client must remain a read-only Knowledge consumer');

requireText(page, 'tibiaMapApi.viewport(', 'map page does not lazy-load the active layers for the current viewport');
requireText(page, 'controller.signal', 'lazy viewport requests are not cancellable');
requireText(page, 'if (next.has(layer)) next.delete(layer)', 'layer toggles are not independent');
requireText(page, 'setSearchError(true)', 'search failure is not distinct from no matches');
requireText(page, 'focusBounds=', 'area selection does not request fit-bounds behavior');
requireText(page, 'if (evidence?.z != null && evidence.z !== floor) setFloor(evidence.z)', 'result selection does not switch to the trusted floor');
requireText(page, "kind: 'group'", 'exact-position overlaps are not grouped');
requireText(page, 'onMarkerSelect=', 'layer markers cannot select their canonical result');
requireText(page, 'aria-pressed={active}', 'layer toggle state is not exposed accessibly');
requireText(page, 'aria-live="polite"', 'search/layer status lacks an accessible live region');
requireText(mapWorkspaceStyles, 'min-height: calc(100dvh - var(--app-nav-clearance) - var(--app-mobile-nav-clearance));', 'map does not retain viewport-relative sizing');

requireText(viewer, 'FocusViewport', 'point/area focus controller is missing');
requireText(viewer, 'maxZoom: 3', 'fit-bounds lacks a large-area zoom guard');
requireText(viewer, 'MapMarkerKind', 'semantic marker kinds are missing');
requireText(viewer, 'markerFallbackSvg', 'semantic marker SVG fallback renderer is missing');
requireText(viewer, 'stroke="currentColor"', 'semantic marker SVG fallbacks must inherit theme color');
requireText(viewer, 'markerIcon', 'semantic map pin renderer is missing');
requireText(metadataPanel, 'buildMapEntityUrl', 'Creature/NPC/Location detail-to-map contract is missing');
requireText(questInsets, 'canonicalEntityId: entityId', 'Quest detail-to-map link omits canonical identity');
requireText(huntDetail, 'canonicalEntityId: zone.knowledge_entity_id', 'Hunt detail-to-map link omits canonical identity');

const markerStart = styles.indexOf('.tibia-map-pin');
if (markerStart < 0) fail('semantic map pin styles are missing');
const markerStyles = markerStart >= 0 ? styles.slice(markerStart) : '';
// Theme-token RGB expressions such as rgb(var(--ds-shadow) / .38) are valid.
// Reject only literal/raw color values in the semantic pin styles.
if (/#[0-9a-f]{3,8}\b|rgba?\(\s*[0-9.]/i.test(markerStyles)) {
  fail('Phase 3D marker styles contain raw colors');
}
for (const kind of ['location', 'npc', 'creature', 'boss', 'quest', 'hunt_zone', 'item', 'group', 'town']) {
  requireText(markerStyles, `.tibia-map-pin--${kind}`, `marker system does not distinguish ${kind}`);
}

requireText(api, 'MAP_LAYERS', 'backend layer allow-list is missing');
requireText(api, '@router.get("/layers/{layer}")', 'bounded layer endpoint is missing');
requireText(api, 'HuntZone.knowledge_entity_id.isnot(None)', 'legacy HuntZones are not excluded from canonical map discovery');
requireText(api, 'SpatialEntityLocationLink.verification_state.in_({"unresolved", "ambiguous"})', 'unresolved spatial state is not preserved');
requireText(api, '"role": "obtained_from"', 'Item map evidence lacks relationship context');
requireText(api, 'HuntZone.knowledge_entity_id.isnot(None)', 'Creature Spawn compatibility is not restricted to canonical HuntZones');

for (const key of ['defaultLocations', 'spatialUnresolved', 'layerFailed', 'markerGroup', 'selectedEntity']) {
  for (const { locale, values } of mapTranslations) {
    if (typeof values[key] !== 'string' || !values[key].trim()) {
      fail(`${locale} map translations are missing map.${key}`);
    }
  }
}

if (!process.exitCode) {
  console.log('Phase 3D checks passed: canonical results, exact spatial states, independent viewport layers, safe focus, read-only map behavior, accessibility, and semantic theme markers are present.');
}
