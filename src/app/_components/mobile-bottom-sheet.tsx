"use client";

import {
  useEffect,
  useRef,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { Sheet, type SheetRef } from "react-modal-sheet";
import { ScrollArea } from "~/components/ui/scroll-area";
import {
  MOBILE_SHEET_PEEK_SNAP,
  MOBILE_SHEET_SNAP_POINTS,
} from "~/lib/map-defaults";

export interface MobileBottomSheetHandle {
  snapTo: (index: number) => void;
}

interface MobileBottomSheetProps {
  sheetHandleRef: MutableRefObject<MobileBottomSheetHandle | null>;
  isOpen: boolean;
  onSnap?: (snapIndex: number) => void;
  /** Fires once the opening slide-up has finished. */
  onOpenEnd?: () => void;
  header: ReactNode;
  children: ReactNode;
}

export default function MobileBottomSheet({
  sheetHandleRef,
  isOpen,
  onSnap,
  onOpenEnd,
  header,
  children,
}: MobileBottomSheetProps) {
  const internalRef = useRef<SheetRef>();

  useEffect(() => {
    sheetHandleRef.current = {
      snapTo: (index: number) => {
        internalRef.current?.snapTo(index);
      },
    };
    return () => {
      sheetHandleRef.current = null;
    };
  }, [sheetHandleRef]);

  return (
    <Sheet
      ref={internalRef}
      isOpen={isOpen}
      onClose={() => {
        // Snap to minimized (15%) instead of fully closing,
        // so a fast swipe down collapses rather than hides the sheet
        internalRef.current?.snapTo(MOBILE_SHEET_PEEK_SNAP);
      }}
      snapPoints={MOBILE_SHEET_SNAP_POINTS}
      initialSnap={1} // Start at 60% — show content immediately
      onSnap={onSnap}
      onOpenEnd={onOpenEnd}
      disableScrollLocking
      style={{
        zIndex: 30,
      }}
    >
      <Sheet.Container
        style={{
          borderTopLeftRadius: "20px",
          borderTopRightRadius: "20px",
          boxShadow: "0 -4px 20px rgba(0, 0, 0, 0.1)",
          backgroundColor: "hsl(var(--card))",
        }}
      >
        <Sheet.Header className="border-b border-border bg-card px-4 pb-2 pt-3">
          {header}
        </Sheet.Header>
        <Sheet.Content className="bg-card">
          <ScrollArea className="h-full px-2">
            <div className="pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              {children}
            </div>
          </ScrollArea>
        </Sheet.Content>
      </Sheet.Container>
    </Sheet>
  );
}
