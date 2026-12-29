"use client";

import { Suspense, useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { List } from "lucide-react";
import {
  MapErrorBoundary,
  DataErrorBoundary,
} from "~/components/ui/error-boundary";
import {
  MapErrorFallback,
  DataErrorFallback,
} from "~/components/ui/error-fallbacks";
import { ScrollArea } from "~/components/ui/scroll-area";

import { api } from "~/trpc/react";
import PlaygroundList from "./playground-list";
import { type MapFlyToRequest } from "./mapbox-map";
import { MobileMapControls } from "./mobile-map-controls";

// Transparent: the static placeholder underneath already shows the map
function MapLoadingFallback() {
  const t = useT();
  return (
    <div className="h-full w-full" aria-busy="true">
      <span className="sr-only">{t("map.loadingMap")}</span>
    </div>
  );
}

/**
 * A pre-rendered image of the map's default view (see
 * scripts/generate-map-placeholder.ts), unscaled and centred so it lines up
 * with the WebGL map that later draws over it. mapbox-gl is ~440 KB and
 * seconds of CPU on a phone; this makes the page look complete long before.
 */
function MapPlaceholder() {
  return (
    <picture>
      <source
        media="(min-width: 768px)"
        srcSet="/map/placeholder-desktop.webp"
        width={MAP_PLACEHOLDERS.desktop.width}
        height={MAP_PLACEHOLDERS.desktop.height}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- fixed-size, unscaled image; next/image would resize it */}
      <img
        src="/map/placeholder-mobile.webp"
        width={MAP_PLACEHOLDERS.mobile.width}
        height={MAP_PLACEHOLDERS.mobile.height}
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        className="pointer-events-none absolute inset-0 h-full w-full select-none object-none object-center"
      />
    </picture>
  );
}

// Dynamic import for Mapbox — no SSR (mapbox-gl uses WebGL which requires a browser)
// The map mounts only once the URL state is applied, after hydration. Start
// fetching its ~440 KB chunk now, alongside hydration, rather than then.
if (typeof window !== "undefined") {
  void import("./mapbox-map");
}
const MapComponent = dynamic(
  () => import("./mapbox-map").then((mod) => ({ default: mod.MapboxMap })),
  { ssr: false, loading: MapLoadingFallback },
);

// Keeps react-modal-sheet out of the desktop bundle
const MobilePlaygroundSheet = dynamic(
  () => import("./mobile-playground-sheet"),
  { ssr: false },
);

import PlaygroundFilters, {
  type PlaygroundFilters as PlaygroundFiltersType,
} from "./playground-filters";
import { type Playground } from "~/types";
import { type UserLocation } from "~/lib/geo-utils";
import { useT } from "~/lib/i18n";
import { MAP_PLACEHOLDERS } from "~/lib/map-defaults";
import {
  type MapViewportState,
  parseHomeMapParams,
  recordInAppNavigation,
  replaceUrlSearchParams,
  serializeHomeMapParams,
} from "~/lib/url-state";

type SearchParamsLike = Parameters<typeof parseHomeMapParams>[0];

/**
 * Reads the URL query and reports every change. Kept in its own Suspense
 * boundary: `useSearchParams` in a statically rendered page bails out to
 * client rendering up to the nearest boundary, and without this one that was
 * the whole home page, so the HTML carried only a skeleton.
 */
function HomeUrlStateSync({
  onParams,
}: {
  onParams: (params: SearchParamsLike, query: string) => void;
}) {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  useEffect(() => {
    onParams(searchParams, query);
    // `query` is the identity that matters; the object changes with it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, onParams]);
  return null;
}

export default function HomeClient() {
  const t = useT();
  const [playgrounds] = api.playground.getAll.useSuspenseQuery();

  // URL state is unknown when the page is prerendered, so it is applied after
  // hydration by HomeUrlStateSync. Until then the map stays unmounted (it is
  // client-only anyway) and nothing is written back to the URL.
  const [isUrlApplied, setIsUrlApplied] = useState(false);
  const [initialViewport, setInitialViewport] =
    useState<MapViewportState | null>(null);

  const [filters, setFilters] = useState<PlaygroundFiltersType>({});
  const [selectedPlayground, setSelectedPlayground] =
    useState<Playground | null>(null);
  const [viewport, setViewport] = useState<MapViewportState | null>(null);
  const [flyToRequest, setFlyToRequest] = useState<MapFlyToRequest | null>(
    null,
  );
  const [scrollToSelectedSeq, setScrollToSelectedSeq] = useState<number>(0);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  // undefined until the map reports its viewport, so the list falls back to
  // all playgrounds and SSR HTML contains real playground links.
  const [visiblePlaygrounds, setVisiblePlaygrounds] = useState<
    (Playground & { distance?: number | null })[] | undefined
  >(undefined);
  const [totalVisibleCount, setTotalVisibleCount] = useState(0);
  const [isMobile, setIsMobile] = useState(false);
  // Height of the mobile playground sheet's small state, measured once it has
  // opened; until then a typical value, so the first pin is centred right too.
  const [sheetPeekHeight, setSheetPeekHeight] = useState(190);
  // The map reports its viewport once it has loaded; until then a count would
  // be a guess, and "0" reads as "there is nothing here".
  const [hasMapReported, setHasMapReported] = useState(false);
  const [locationPermissionGranted, setLocationPermissionGranted] =
    useState(false);
  const flyToSeqRef = useRef(0);
  const lastWrittenQueryRef = useRef<string | null>(null);
  const isUrlAppliedRef = useRef(false);

  // Record in-app navigation so playground detail Back button returns to "/"
  useEffect(() => {
    recordInAppNavigation("/");
  }, []);

  // Match Tailwind's `lg` breakpoint: narrower, the sidebar leaves the
  // map less room than a popup needs. Only drives mobile-only behaviour (the
  // sheet, pin centring, auto-locate); layout itself is responsive CSS, so the
  // map never remounts when this flips after hydration.
  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 1023px)");
    const handleChange = (e: MediaQueryListEvent | MediaQueryList) => {
      setIsMobile(e.matches);
    };
    handleChange(mediaQuery);
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  // Auto-center desktop map if geolocation permission already granted
  useEffect(() => {
    if (!navigator.permissions) return;
    void navigator.permissions.query({ name: "geolocation" }).then((status) => {
      if (status.state === "granted") setLocationPermissionGranted(true);
    });
  }, []);

  // Sync active filters, selected playground, and map viewport to URL via replaceState
  useEffect(() => {
    if (!isUrlApplied) return;
    const params = serializeHomeMapParams({
      filters,
      selectedPlaygroundId: selectedPlayground?.id ?? null,
      viewport,
    });
    const nextQuery = params.toString();
    lastWrittenQueryRef.current = nextQuery;
    replaceUrlSearchParams(params);
  }, [isUrlApplied, filters, selectedPlayground, viewport]);

  // Apply the URL on first load, then react to external URL navigation
  // (e.g. Back/Forward or "View on Map" deep link)
  const handleUrlParams = useCallback(
    (searchParams: SearchParamsLike, query: string) => {
      const isInitial = !isUrlAppliedRef.current;
      if (!isInitial && lastWrittenQueryRef.current === query) {
        return;
      }

      const parsed = parseHomeMapParams(searchParams);
      setFilters(parsed.filters);

      const matchedPlayground =
        parsed.selectedPlaygroundId !== null && playgrounds
          ? (playgrounds.find((p) => p.id === parsed.selectedPlaygroundId) ??
            null)
          : null;
      setSelectedPlayground(matchedPlayground);

      if (matchedPlayground) {
        setScrollToSelectedSeq((seq) => seq + 1);
      }

      const targetViewport =
        parsed.viewport ??
        (matchedPlayground
          ? {
              lat: matchedPlayground.latitude,
              lng: matchedPlayground.longitude,
              zoom: 15,
            }
          : null);

      if (isInitial) {
        // The map mounts after this with the viewport as its starting view
        isUrlAppliedRef.current = true;
        lastWrittenQueryRef.current = query;
        setInitialViewport(targetViewport);
        setViewport(targetViewport);
        setIsUrlApplied(true);
        return;
      }

      if (targetViewport) {
        setViewport(targetViewport);
        flyToSeqRef.current += 1;
        setFlyToRequest({
          lat: targetViewport.lat,
          lng: targetViewport.lng,
          zoom: targetViewport.zoom,
          offsetForPopup: Boolean(matchedPlayground),
          seq: flyToSeqRef.current,
        });
      }
    },
    [playgrounds],
  );

  // Stable callback to prevent infinite loops
  const handleVisiblePlaygroundsChange = useCallback(
    (newVisiblePlaygrounds: (Playground & { distance?: number | null })[]) => {
      setVisiblePlaygrounds(newVisiblePlaygrounds);
      setHasMapReported(true);
    },
    [],
  );

  // Header count: the number of results actually in view, or a placeholder
  // while the map is still establishing its bounds.
  const isCountReady = hasMapReported;
  const resultCountHeader = (
    <div
      className="flex items-center gap-2.5"
      aria-live="polite"
      aria-atomic="true"
    >
      {isCountReady ? (
        <span className="inline-flex items-center justify-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-primary">
          {visiblePlaygrounds?.length ?? 0}
        </span>
      ) : (
        <span
          className="h-5 w-8 animate-pulse rounded-full bg-muted"
          aria-hidden="true"
        />
      )}
      <span className="text-sm font-semibold text-foreground">
        {t("playground.playgroundsInView")}
      </span>
    </div>
  );

  // Handle viewport changes from map pan/zoom
  const handleViewportChange = useCallback((nextViewport: MapViewportState) => {
    setViewport(nextViewport);
  }, []);

  // Handle playground selection from the sidebar list or mobile search -> fly map to pin
  const handleListPlaygroundSelect = useCallback(
    (playground: Playground | null) => {
      setSelectedPlayground(playground);

      if (playground) {
        flyToSeqRef.current += 1;
        setFlyToRequest({
          lat: playground.latitude,
          lng: playground.longitude,
          offsetForPopup: true,
          seq: flyToSeqRef.current,
        });
      }
    },
    [],
  );

  // Handle map marker click -> select playground & scroll sidebar card into view
  const handleMapMarkerSelect = useCallback((playground: Playground) => {
    setSelectedPlayground(playground);
    setScrollToSelectedSeq((seq) => seq + 1);
  }, []);

  // Handle map background click / popup close
  const handleMapPlaygroundSelect = useCallback(
    (playground: Playground | null) => {
      setSelectedPlayground(playground);
    },
    [],
  );

  const clearSelection = useCallback(() => setSelectedPlayground(null), []);

  // Combined content for desktop sidebar (filters + list together)
  const desktopSidebarContent = (
    <DataErrorBoundary fallback={DataErrorFallback}>
      <PlaygroundFilters filters={filters} onFiltersChange={setFilters} />
      <PlaygroundList
        filters={filters}
        userLocation={userLocation}
        selectedPlayground={selectedPlayground}
        onPlaygroundSelect={handleListPlaygroundSelect}
        visiblePlaygrounds={visiblePlaygrounds}
        totalVisibleCount={totalVisibleCount}
        onClearFilters={() => setFilters({})}
        scrollToSelectedSeq={scrollToSelectedSeq}
      />
    </DataErrorBoundary>
  );

  // Visually-hidden H1 for SEO — the home page is map-first with no visible heading
  const seoHeading = (
    <h1 className="sr-only">{t("playground.seoHomeHeading")}</h1>
  );

  // The full list, with the same filters and nearest first when we know where
  const listParams = serializeHomeMapParams({
    filters,
    selectedPlaygroundId: null,
    viewport: null,
  });
  if (userLocation) listParams.set("sort", "proximity");
  const listQuery = listParams.toString();

  // One layout for both breakpoints. Rendering separate mobile/desktop trees
  // keyed off a post-hydration `isMobile` flip unmounted and remounted the
  // whole WebGL map on every mobile load.
  return (
    <div className="relative flex h-[calc(100dvh-4rem)] w-full overflow-hidden">
      {seoHeading}
      <Suspense fallback={null}>
        <HomeUrlStateSync onParams={handleUrlParams} />
      </Suspense>

      {/* Desktop sidebar. Hidden by CSS below lg, so the prerendered HTML has
          the playground links at any width, then dropped on phones. */}
      {!isMobile && (
        <aside className="relative z-10 hidden w-[420px] flex-shrink-0 overflow-hidden bg-card shadow-lg lg:block">
          <ScrollArea className="h-full">
            {/* Sidebar header with count badge */}
            <div className="sticky top-0 z-10 border-b border-border bg-card px-5 py-4">
              {resultCountHeader}
            </div>
            <div className="px-4 pb-4">{desktopSidebarContent}</div>
          </ScrollArea>
        </aside>
      )}

      {/* Single persistent map */}
      <div className="relative z-0 h-full min-w-0 flex-1 bg-[#f5f1ed]">
        {/* Only matches the default view; a deep-linked view waits for the map */}
        {(!isUrlApplied || initialViewport === null) && <MapPlaceholder />}
        <MapErrorBoundary fallback={MapErrorFallback}>
          {!isUrlApplied ? (
            <MapLoadingFallback />
          ) : (
            <MapComponent
              selectedPlayground={selectedPlayground}
              onPlaygroundSelect={handleMapPlaygroundSelect}
              onMarkerSelect={handleMapMarkerSelect}
              filters={filters}
              userLocation={userLocation}
              onUserLocationChange={setUserLocation}
              initialViewport={initialViewport}
              onViewportChange={handleViewportChange}
              flyToRequest={flyToRequest}
              onVisiblePlaygroundsChange={handleVisiblePlaygroundsChange}
              onTotalVisibleCountChange={setTotalVisibleCount}
              isMobile={isMobile}
              sheetHeight={sheetPeekHeight}
              shouldCenterOnUserLocation={true}
              autoRequestLocation={isMobile || locationPermissionGranted}
            />
          )}
        </MapErrorBoundary>

        <MobileMapControls
          filters={filters}
          onFiltersChange={setFilters}
          visiblePlaygrounds={visiblePlaygrounds}
          totalVisibleCount={totalVisibleCount}
          onPlaygroundSelect={handleListPlaygroundSelect}
        />

        {!selectedPlayground && (
          <Link
            href={listQuery ? `/playgrounds?${listQuery}` : "/playgrounds"}
            className="absolute bottom-8 left-1/2 z-10 inline-flex min-h-12 -translate-x-1/2 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-lg lg:hidden"
          >
            <List className="h-4 w-4" aria-hidden="true" />
            {t("playground.showList")}
          </Link>
        )}
      </div>

      {isMobile && (
        <MobilePlaygroundSheet
          playground={selectedPlayground}
          userLocation={userLocation}
          peekHeight={sheetPeekHeight}
          onPeekHeightChange={setSheetPeekHeight}
          onClose={clearSelection}
        />
      )}
    </div>
  );
}
