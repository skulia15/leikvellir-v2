"use client";

import { Suspense, useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { SlidersHorizontal } from "lucide-react";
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
import type { MobileBottomSheetHandle } from "./mobile-bottom-sheet";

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

// Dynamic import for mobile bottom sheet — keeps react-modal-sheet and framer-motion out of desktop bundles
const MobileBottomSheet = dynamic(() => import("./mobile-bottom-sheet"), {
  ssr: false,
});

import PlaygroundFilters, {
  type PlaygroundFilters as PlaygroundFiltersType,
} from "./playground-filters";
import { type Playground } from "~/types";
import { type UserLocation } from "~/lib/geo-utils";
import { useT } from "~/lib/i18n";
import { MAP_PLACEHOLDERS } from "~/lib/map-defaults";
import { hasActiveMapFilters } from "~/lib/search-utils";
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
  // On mobile the prerendered sidebar doubles as the sheet until the real
  // (client-only) sheet has slid up over it.
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const handleSheetOpenEnd = useCallback(() => setIsSheetOpen(true), []);
  const [actualDrawerHeight, setActualDrawerHeight] = useState(0);
  // The map reports its viewport once it has loaded; until then a count would
  // be a guess, and "0" reads as "there is nothing here".
  const [hasMapReported, setHasMapReported] = useState(false);
  const [currentSnapIndex, setCurrentSnapIndex] = useState(1); // Track snap position for conditional UI
  // onOpenEnd is not reliable on its own: react-modal-sheet skips the open
  // animation under prefers-reduced-motion, and a snap (pin tap, drag) during
  // the slide-up interrupts it — either way it never fires, and the static
  // stand-in would sit over the map for good. Any snap away from the initial
  // one, or a short fallback, retires it too.
  const handleSheetSnap = useCallback((snapIndex: number) => {
    setCurrentSnapIndex(snapIndex);
    if (snapIndex !== 1) setIsSheetOpen(true);
  }, []);
  useEffect(() => {
    if (!isMobile || isSheetOpen) return;
    const timeout = window.setTimeout(() => setIsSheetOpen(true), 1500);
    return () => window.clearTimeout(timeout);
  }, [isMobile, isSheetOpen]);
  const [locationPermissionGranted, setLocationPermissionGranted] =
    useState(false);
  const sheetHandleRef = useRef<MobileBottomSheetHandle | null>(null);
  const flyToSeqRef = useRef(0);
  const lastWrittenQueryRef = useRef<string | null>(null);
  const isUrlAppliedRef = useRef(false);

  // Record in-app navigation so playground detail Back button returns to "/"
  useEffect(() => {
    recordInAppNavigation("/");
  }, []);

  // Measure how much of the map the sheet is actually covering.
  //
  // react-modal-sheet keeps its container at the height of the tallest snap
  // point and slides it with a transform, so offsetHeight is a constant — it
  // reported ~85% of the screen at every snap, including the collapsed one.
  // The covered strip has to be derived from the rect's top edge instead.
  //
  // A transform fires neither resize nor scroll events, so the sheet is
  // followed with rAF until it stops moving and only the settled value is
  // committed: one render per snap rather than one per animation frame.
  // currentSnapIndex in the deps is what restarts that poll.
  useEffect(() => {
    if (!isMobile) {
      setActualDrawerHeight(0);
      return;
    }

    let frame = 0;
    let previous = -1;
    let stableFrames = 0;
    let observedElement: HTMLElement | null = null;

    const schedule = () => {
      previous = -1;
      stableFrames = 0;
      if (!frame) frame = requestAnimationFrame(poll);
    };

    // The sheet's own height still tracks the viewport (mobile browser chrome
    // collapsing, orientation change), and neither shows up as a snap.
    const observer = new ResizeObserver(schedule);

    const measure = () => {
      const drawerElement = document.querySelector<HTMLElement>(
        ".react-modal-sheet-container",
      );
      if (!drawerElement) return null;
      if (drawerElement !== observedElement) {
        if (observedElement) observer.unobserve(observedElement);
        observer.observe(drawerElement);
        observedElement = drawerElement;
      }
      const rect = drawerElement.getBoundingClientRect();
      return Math.max(
        0,
        Math.min(window.innerHeight - rect.top, window.innerHeight),
      );
    };

    const poll = () => {
      const covered = measure();
      const settled = covered !== null && Math.abs(covered - previous) < 1;
      stableFrames = settled ? stableFrames + 1 : 0;
      if (covered !== null) previous = covered;

      // Three quiet frames means the snap animation is over.
      if (covered !== null && stableFrames >= 3) {
        frame = 0;
        setActualDrawerHeight(covered);
        return;
      }
      frame = requestAnimationFrame(poll);
    };

    schedule();
    window.addEventListener("resize", schedule);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [isMobile, currentSnapIndex]);

  // Match Tailwind's `md` breakpoint. Only drives mobile-only behaviour (the
  // sheet, drawer offset, auto-locate); layout itself is responsive CSS, so the
  // map never remounts when this flips after hydration.
  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");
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

  // Handle playground selection from sidebar / drawer list -> fly map to pin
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

        // If on mobile and a playground is selected, minimize the drawer
        if (isMobile && sheetHandleRef.current) {
          sheetHandleRef.current.snapTo(2); // Snap to the smallest state (index 2 = 0.15)
        }
      }
    },
    [isMobile],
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

  // Handle minimizing drawer (for mobile)
  const handleMinimizeDrawer = useCallback(() => {
    if (isMobile && sheetHandleRef.current) {
      sheetHandleRef.current.snapTo(2); // Snap to the smallest state (index 2 = 0.15)
    }
  }, [isMobile]);

  // Expand mobile drawer from peek when user focuses search or taps filter badge
  const handleExpandDrawer = useCallback(() => {
    if (isMobile && currentSnapIndex === 2 && sheetHandleRef.current) {
      sheetHandleRef.current.snapTo(1);
    }
  }, [isMobile, currentSnapIndex]);

  // Calculate drawer height based on actual DOM element instead of state
  const getDrawerHeight = useCallback(() => {
    if (!isMobile) return 0;
    return actualDrawerHeight;
  }, [isMobile, actualDrawerHeight]);

  // Playground list content (without filters — filters are placed separately)
  const playgroundListContent = (
    <DataErrorBoundary fallback={DataErrorFallback}>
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

  const filtersActive = hasActiveMapFilters(filters);

  const isMobilePeek = currentSnapIndex === 2;

  // One layout for both breakpoints. Rendering separate mobile/desktop trees
  // keyed off a post-hydration `isMobile` flip unmounted and remounted the
  // whole WebGL map on every mobile load.
  return (
    <div className="relative flex h-[calc(100dvh-4rem)] w-full overflow-hidden">
      {seoHeading}
      <Suspense fallback={null}>
        <HomeUrlStateSync onParams={handleUrlParams} />
      </Suspense>

      {/* Desktop sidebar. Below md it is a static stand-in for the mobile
          sheet (same 60% snap, handle, header), so the prerendered HTML has
          real content at first paint; it goes once the sheet has opened. */}
      {!(isMobile && isSheetOpen) && (
        <aside className="absolute inset-x-0 bottom-0 z-20 h-[60dvh] overflow-hidden rounded-t-[20px] bg-card shadow-[0_-4px_20px_rgba(0,0,0,0.1)] md:relative md:inset-auto md:z-10 md:block md:h-auto md:w-[420px] md:flex-shrink-0 md:rounded-none md:shadow-lg">
          <ScrollArea className="h-full">
            {/* Sidebar header with count badge */}
            <div className="sticky top-0 z-10 border-b border-border bg-card px-4 pb-2 pt-3 md:px-5 md:py-4">
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-border md:hidden" />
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
              drawerHeight={getDrawerHeight()}
              shouldCenterOnUserLocation={true}
              autoRequestLocation={isMobile || locationPermissionGranted}
              onMinimizeDrawer={handleMinimizeDrawer}
            />
          )}
        </MapErrorBoundary>
      </div>

      {/* Mobile bottom sheet over the map */}
      {isMobile && (
        <MobileBottomSheet
          sheetHandleRef={sheetHandleRef}
          isOpen={true}
          onSnap={handleSheetSnap}
          onOpenEnd={handleSheetOpenEnd}
          header={
            <>
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-border" />
              <div className="flex items-center justify-between gap-2">
                {resultCountHeader}
                {isMobilePeek && (
                  <button
                    type="button"
                    onClick={handleExpandDrawer}
                    className={`inline-flex min-h-9 items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      filtersActive
                        ? "bg-primary/10 text-primary"
                        : "bg-secondary text-secondary-foreground"
                    }`}
                  >
                    <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                    {t("forms.filters")}
                  </button>
                )}
              </div>
              <div className="mt-2">
                <PlaygroundFilters
                  filters={filters}
                  onFiltersChange={setFilters}
                  compact={isMobilePeek}
                  onSearchFocus={handleExpandDrawer}
                />
              </div>
            </>
          }
        >
          {playgroundListContent}
        </MobileBottomSheet>
      )}
    </div>
  );
}
