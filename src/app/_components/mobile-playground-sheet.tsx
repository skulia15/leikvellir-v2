"use client";

/**
 * Mobile drawer for the one playground picked on the map. Small by default
 * (photo, name, distance, actions); pulled up it adds photos, equipment and
 * amenities. Everything comes from the `getAll` payload the map already holds,
 * so it opens without a request.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { Camera, Footprints, GraduationCap, Navigation, X } from "lucide-react";
import { Sheet, type SheetRef } from "react-modal-sheet";
import { Button } from "~/components/ui/button";
import { getDirectionsUrl } from "~/lib/directions";
import {
  formatDistance,
  getPlaygroundDistance,
  type UserLocation,
} from "~/lib/geo-utils";
import {
  resolveEquipment,
  useEquipmentLookup,
} from "~/lib/hooks/use-equipment-lookup";
import { useLocale, useT } from "~/lib/i18n";
import {
  blurPlaceholderProps,
  playgroundImageBlurProps,
} from "~/lib/image-placeholder";
import { estimateWalkingTime } from "~/lib/map-utils";
import { getEquipmentDisplayName } from "~/lib/multilingual-utils";
import { isSchoolGroundAccessible } from "~/lib/school-hours";
import { AMENITY_FILTER_KEYS } from "~/lib/search-utils";
import { type Playground } from "~/types";

const EXPANDED_SNAP = 0;
const PEEK_SNAP = 1;
/** Kept clear above the expanded sheet, in px: the 64px header and some map. */
const EXPANDED_TOP_GAP = 120;

/**
 * motion won't start a drag from a press that lands on a button or link itself,
 * and these fill the lower part of the small sheet. A child that covers the
 * control takes the press instead, so swiping up from a button works.
 */
const DRAGGABLE_LABEL = "flex w-full items-center justify-center";
/** A press that travelled further than this was a drag, not a click. */
const DRAG_CLICK_TOLERANCE = 8;

interface MobilePlaygroundSheetProps {
  /** The picked playground; null closes the sheet. */
  playground: Playground | null;
  userLocation: UserLocation | null;
  /** Height of the small state, which is whatever its content needs. */
  peekHeight: number;
  onPeekHeightChange: (height: number) => void;
  onClose: () => void;
}

export default function MobilePlaygroundSheet({
  playground,
  userLocation,
  peekHeight,
  onPeekHeightChange,
  onClose,
}: MobilePlaygroundSheetProps) {
  const sheetRef = useRef<SheetRef>();
  const [snapIndex, setSnapIndex] = useState(PEEK_SNAP);
  const isExpanded = snapIndex === EXPANDED_SNAP;
  const isOpen = playground !== null;

  // Keeps the content in place while the sheet slides out
  const lastPlaygroundRef = useRef<Playground | null>(null);
  if (playground) lastPlaygroundRef.current = playground;
  const shown = playground ?? lastPlaygroundRef.current;

  // Asked to snap before it has been laid out, the library takes the zero
  // height for a sheet dragged shut and closes it, which dropped the playground
  // of a "view on map" link. Until then initialSnap decides the position.
  const containerRef = useRef<HTMLDivElement>(null);
  const snapToPeek = useCallback(() => {
    const height = containerRef.current?.offsetHeight ?? 0;
    if (height > peekHeight) sheetRef.current?.snapTo(PEEK_SNAP);
  }, [peekHeight]);

  // The small state follows its content
  const snapIndexRef = useRef(snapIndex);
  snapIndexRef.current = snapIndex;
  useEffect(() => {
    if (snapIndexRef.current === PEEK_SNAP) snapToPeek();
  }, [snapToPeek]);

  // Another pin starts small again
  const playgroundId = playground?.id;
  const snapToPeekRef = useRef(snapToPeek);
  snapToPeekRef.current = snapToPeek;
  useEffect(() => {
    if (playgroundId !== undefined) snapToPeekRef.current();
  }, [playgroundId]);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") onClose();
  };

  return (
    <Sheet
      ref={sheetRef}
      isOpen={isOpen}
      onClose={onClose}
      // The 0 lets a swipe down from the small state dismiss the sheet
      snapPoints={[-EXPANDED_TOP_GAP, peekHeight, 0]}
      initialSnap={PEEK_SNAP}
      onSnap={setSnapIndex}
      disableScrollLocking
      style={{ zIndex: 30 }}
      onKeyDown={handleKeyDown}
    >
      <Sheet.Container
        ref={containerRef}
        style={{
          // A drawer the width of a tablet is mostly empty; centre it instead
          maxWidth: "42rem",
          marginInline: "auto",
          right: 0,
          borderTopLeftRadius: "20px",
          borderTopRightRadius: "20px",
          boxShadow: "0 -4px 20px rgba(0, 0, 0, 0.1)",
          backgroundColor: "hsl(var(--card))",
        }}
      >
        <Sheet.Header>
          {shown && (
            <SheetSummary
              playground={shown}
              userLocation={userLocation}
              onHeightChange={onPeekHeightChange}
              onClose={onClose}
              isExpanded={isExpanded}
              onToggleExpanded={() =>
                sheetRef.current?.snapTo(isExpanded ? PEEK_SNAP : EXPANDED_SNAP)
              }
            />
          )}
        </Sheet.Header>
        {/* Once expanded, a swipe here scrolls the details; only the header
            drags. Letting both drag is what threw the old sheet to the top. */}
        <Sheet.Content disableDrag={isExpanded}>
          <div
            className={`h-full ${isExpanded ? "overflow-y-auto overscroll-contain" : "overflow-hidden"}`}
            // Off screen in the small state, so keep it out of the tab order
            inert={isExpanded ? undefined : true}
          >
            {shown && <SheetDetails playground={shown} />}
          </div>
        </Sheet.Content>
      </Sheet.Container>
    </Sheet>
  );
}

function SheetSummary({
  playground,
  userLocation,
  onHeightChange,
  onClose,
  isExpanded,
  onToggleExpanded,
}: {
  playground: Playground;
  userLocation: UserLocation | null;
  onHeightChange: (height: number) => void;
  onClose: () => void;
  isExpanded: boolean;
  onToggleExpanded: () => void;
}) {
  const t = useT();
  const { locale } = useLocale();
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const pressStartY = useRef(0);

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      onHeightChange(element.offsetHeight),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [onHeightChange]);

  // The sheet is portalled to the end of the page, so move focus to it: that
  // announces the playground and puts its actions next in the tab order.
  // It cannot take focus while the library still hides it, hence the retries.
  useEffect(() => {
    let frame = 0;
    let attemptsLeft = 60;
    const focusTitle = () => {
      titleRef.current?.focus({ preventScroll: true });
      if (document.activeElement !== titleRef.current && attemptsLeft-- > 0) {
        frame = requestAnimationFrame(focusTitle);
      }
    };
    focusTitle();
    return () => cancelAnimationFrame(frame);
  }, [playground.id]);

  const distance = getPlaygroundDistance(playground, userLocation);
  const isSchoolOpen =
    playground.isSchoolGround && isSchoolGroundAccessible(true);
  const coverImage = playground.coverImage?.trim();

  return (
    <div
      ref={rootRef}
      className="px-4 pb-4"
      onPointerDownCapture={(event) => {
        pressStartY.current = event.clientY;
      }}
      // The sheet follows the pointer, so a mouse drag ends on the control it
      // began on and would click it. detail is 0 for a keyboard click.
      onClickCapture={(event) => {
        const travelled = Math.abs(event.clientY - pressStartY.current);
        if (event.detail > 0 && travelled > DRAG_CLICK_TOLERANCE) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      {/* The drag handle; as a button it also works without dragging */}
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={isExpanded}
        aria-label={t("playground.moreInfo")}
        className="mx-auto flex h-7 w-24 rounded-full"
      >
        <span className={DRAGGABLE_LABEL}>
          <span className="h-1 w-10 rounded-full bg-border" />
        </span>
      </button>
      <div className="flex gap-3">
        {coverImage ? (
          <Image
            src={coverImage}
            {...blurPlaceholderProps(playground.coverImageBlur)}
            alt=""
            width={150}
            height={150}
            draggable={false}
            className="h-20 w-20 flex-shrink-0 rounded-xl object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-20 w-20 flex-shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground"
          >
            <Camera className="h-6 w-6" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2
            ref={titleRef}
            tabIndex={-1}
            className="line-clamp-2 font-sans text-base font-semibold leading-snug text-foreground outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
          >
            {playground.title}
          </h2>
          {playground.municipality && (
            <p className="mt-0.5 truncate text-sm text-muted-foreground">
              {playground.municipality}
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {distance !== undefined && (
              <span className="flex items-center gap-1.5 font-medium tabular-nums text-foreground">
                <Footprints className="h-3 w-3" aria-hidden="true" />
                {estimateWalkingTime(distance, locale).text} ·{" "}
                {formatDistance(distance, locale)}
              </span>
            )}
            {playground.isSchoolGround && (
              <span
                className={`flex items-center gap-1.5 font-medium ${isSchoolOpen ? "text-status-limited" : "text-status-closed"}`}
              >
                <GraduationCap className="h-3 w-3" aria-hidden="true" />
                {t(isSchoolOpen ? "playground.openNow" : "playground.closedNow")}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common.close")}
          className="-mr-2 -mt-2 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button
          className="h-auto whitespace-normal p-0"
          onClick={() =>
            window.open(
              getDirectionsUrl(playground.latitude, playground.longitude),
              "_blank",
            )
          }
        >
          <span className={`${DRAGGABLE_LABEL} min-h-11 px-3 py-2`}>
            <Navigation
              className="pointer-events-none mr-1.5 h-4 w-4 flex-shrink-0"
              aria-hidden="true"
            />
            {t("playground.getDirections")}
          </span>
        </Button>
        <Button
          asChild
          variant="secondary"
          className="h-auto whitespace-normal p-0"
        >
          <Link href={`/playground/${playground.id}`} draggable={false}>
            <span className={`${DRAGGABLE_LABEL} min-h-11 px-3 py-2`}>
              {t("playground.viewDetails")}
            </span>
          </Link>
        </Button>
      </div>
    </div>
  );
}

function SheetDetails({ playground }: { playground: Playground }) {
  const t = useT();
  const { locale } = useLocale();
  const equipmentLookup = useEquipmentLookup();

  const images = [
    ...new Set([playground.coverImage, ...(playground.images ?? [])]),
  ].filter((image): image is string => Boolean(image?.trim()));

  const equipmentNames = [
    ...new Set(
      resolveEquipment(playground, equipmentLookup).map((item) =>
        getEquipmentDisplayName(item.name, locale, t),
      ),
    ),
  ];

  const features = [
    ...(playground.publiclyAccessible ? ["playground.publiclyAccessible"] : []),
    ...(playground.toddlerFriendly ? ["playground.toddlerFriendly"] : []),
    ...AMENITY_FILTER_KEYS.filter((key) => playground[key]).map(
      (key) => `forms.${key}`,
    ),
  ];

  return (
    <div className="space-y-5 border-t border-border pb-8 pt-4">
      {images.length > 0 && (
        <ul className="flex snap-x snap-mandatory gap-2 overflow-x-auto px-4">
          {images.map((image, index) => (
            <li
              key={image}
              className={`relative h-52 flex-shrink-0 snap-center overflow-hidden rounded-xl bg-muted ${images.length > 1 ? "w-[85%]" : "w-full"}`}
            >
              <Image
                src={image}
                {...playgroundImageBlurProps(playground, image)}
                alt={`${playground.title} - ${index + 1}`}
                fill
                sizes="100vw"
                className="object-cover"
              />
            </li>
          ))}
        </ul>
      )}

      <section className="px-4">
        <h3 className="mb-2 font-sans text-sm font-semibold text-foreground">
          {t("playground.playgroundEquipment")}
        </h3>
        {equipmentNames.length > 0 ? (
          <PillList items={equipmentNames} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("playground.noEquipment")}
          </p>
        )}
      </section>

      {features.length > 0 && (
        <section className="px-4">
          <h3 className="mb-2 font-sans text-sm font-semibold text-foreground">
            {t("forms.amenities")}
          </h3>
          <PillList items={features.map((key) => t(key))} />
        </section>
      )}
    </div>
  );
}

function PillList({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li
          key={item}
          className="rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground"
        >
          {item}
        </li>
      ))}
    </ul>
  );
}
