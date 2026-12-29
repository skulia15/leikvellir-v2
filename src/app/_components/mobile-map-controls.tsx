"use client";

/**
 * Search and filters floating over the mobile map. The desktop sidebar has the
 * same controls next to its list; here there is no list, so a search shows its
 * matches in a dropdown under the field.
 */
import { useEffect, useRef, useState } from "react";
import { Clock, SlidersHorizontal, X } from "lucide-react";
import { formatDistance } from "~/lib/geo-utils";
import { useLocale, useT } from "~/lib/i18n";
import {
  countSecondaryMapFilters,
  hasActiveMapFilters,
  type MapPlaygroundFilters,
} from "~/lib/search-utils";
import { cn } from "~/lib/utils";
import { type Playground } from "~/types";
import {
  FilterPill,
  FilterSearchInput,
  PRIMARY_FILTER_OPTIONS,
  SecondaryFilterOptions,
} from "./playground-filters";

const MAX_SEARCH_RESULTS = 20;

interface MobileMapControlsProps {
  filters: MapPlaygroundFilters;
  onFiltersChange: (filters: MapPlaygroundFilters) => void;
  /** Playgrounds on the visible map, or every match while searching. Undefined until the map has loaded. */
  visiblePlaygrounds?: (Playground & { distance?: number | null })[];
  /** Playgrounds on the visible map before filtering. */
  totalVisibleCount: number;
  onPlaygroundSelect: (playground: Playground) => void;
}

export function MobileMapControls({
  filters,
  onFiltersChange,
  visiblePlaygrounds,
  totalVisibleCount,
  onPlaygroundSelect,
}: MobileMapControlsProps) {
  const t = useT();
  const { locale } = useLocale();
  const rootRef = useRef<HTMLDivElement>(null);
  const [openPanel, setOpenPanel] = useState<"results" | "filters" | null>(
    null,
  );

  // Touching the map (or anything else) puts the dropdown away
  useEffect(() => {
    if (!openPanel) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpenPanel(null);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [openPanel]);

  const isSearching = Boolean(filters.search?.trim());
  const areResultsOpen =
    openPanel === "results" && isSearching && visiblePlaygrounds !== undefined;
  const panelPrimaryOptions = PRIMARY_FILTER_OPTIONS.filter(
    ({ key }) => key !== "accessibleNow",
  );
  const panelFilterCount =
    countSecondaryMapFilters(filters) +
    panelPrimaryOptions.filter(({ key }) => filters[key]).length;
  const isFilteredOut =
    !isSearching &&
    hasActiveMapFilters(filters) &&
    visiblePlaygrounds?.length === 0 &&
    totalVisibleCount > 0;

  const toggle = (key: (typeof PRIMARY_FILTER_OPTIONS)[number]["key"]) =>
    onFiltersChange({ ...filters, [key]: filters[key] ? undefined : true });

  const chipClassName =
    "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium shadow-md ring-1 transition-colors";

  return (
    <div
      ref={rootRef}
      // The container spans the map's width; only its controls take touches
      className="pointer-events-none absolute inset-x-3 top-3 z-20 mx-auto flex max-w-2xl flex-wrap gap-2 *:pointer-events-auto lg:hidden"
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpenPanel(null);
      }}
    >
      {/* On a short screen the chips move up beside the field */}
      <FilterSearchInput
        wrapperClassName="w-full short:w-auto short:flex-1"
        value={filters.search ?? ""}
        onChange={(search) => {
          onFiltersChange({ ...filters, search });
          setOpenPanel("results");
        }}
        onFocus={() => setOpenPanel("results")}
        // text-base: iOS zooms the page when a smaller field takes focus
        className="h-12 rounded-full border-transparent bg-card text-base shadow-md ring-1 ring-border"
      />

      {areResultsOpen && (
        <div className="order-last max-h-[45dvh] w-full overflow-y-auto overscroll-contain rounded-xl bg-card shadow-lg ring-1 ring-border">
          {visiblePlaygrounds.length === 0 ? (
            <p className="px-4 py-4 text-sm text-muted-foreground">
              {t("playground.noPlaygroundsMatchingFilters")}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {visiblePlaygrounds
                .slice(0, MAX_SEARCH_RESULTS)
                .map((playground) => (
                  <li key={playground.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenPanel(null);
                        onPlaygroundSelect(playground);
                      }}
                      className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-accent"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-foreground">
                          {playground.title}
                        </span>
                        {playground.municipality && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {playground.municipality}
                          </span>
                        )}
                      </span>
                      {typeof playground.distance === "number" && (
                        <span className="flex-shrink-0 text-xs tabular-nums text-muted-foreground">
                          {formatDistance(playground.distance, locale)}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      <div
        className={cn(
          "!pointer-events-none w-full flex-wrap items-center gap-2 short:w-auto *:pointer-events-auto",
          // The results take the chips' place; the keyboard leaves little room
          areResultsOpen ? "hidden" : "flex",
        )}
        role="group"
        aria-label={t("playground.filterGroupLabel")}
      >
        <button
          type="button"
          aria-pressed={Boolean(filters.accessibleNow)}
          onClick={() => toggle("accessibleNow")}
          className={cn(
            chipClassName,
            filters.accessibleNow
              ? "bg-primary text-primary-foreground ring-primary"
              : "bg-card text-foreground ring-border",
          )}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {t("playground.accessibleNow")}
        </button>
        <button
          type="button"
          aria-expanded={openPanel === "filters"}
          onClick={() =>
            setOpenPanel((panel) => (panel === "filters" ? null : "filters"))
          }
          className={cn(
            chipClassName,
            "bg-card ring-border",
            panelFilterCount > 0 ? "text-primary" : "text-foreground",
          )}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          {t("forms.filters")}
          {panelFilterCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold tabular-nums text-primary-foreground">
              {panelFilterCount}
            </span>
          )}
        </button>
      </div>

      {openPanel === "filters" && (
        <div className="max-h-[60dvh] w-full space-y-3 overflow-y-auto overscroll-contain rounded-xl bg-card p-4 shadow-lg ring-1 ring-border">
          <div className="flex flex-wrap gap-1.5">
            {panelPrimaryOptions.map(({ key, icon, translationKey }) => (
              <FilterPill
                key={key}
                icon={icon}
                label={t(translationKey)}
                isActive={filters[key] === true}
                onClick={() => toggle(key)}
              />
            ))}
          </div>
          <SecondaryFilterOptions
            filters={filters}
            onFiltersChange={onFiltersChange}
          />
          {hasActiveMapFilters(filters) && (
            <button
              type="button"
              onClick={() => onFiltersChange({})}
              className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              {t("forms.clearFilters")}
            </button>
          )}
        </div>
      )}

      {isFilteredOut && openPanel === null && (
        <div
          role="status"
          className="w-full rounded-xl bg-card px-4 py-2 text-sm text-foreground shadow-md ring-1 ring-border"
        >
          {t("playground.noPlaygroundsMatchingFilters")}{" "}
          <button
            type="button"
            onClick={() => onFiltersChange({})}
            className="min-h-9 font-medium text-primary"
          >
            {t("forms.clearFilters")}
          </button>
        </div>
      )}
    </div>
  );
}
