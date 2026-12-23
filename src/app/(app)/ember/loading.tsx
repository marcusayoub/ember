"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Ember } from "@/components/ember/Ember";
import { easing, reducedMotion } from "@/components/ui/motion";
import { type EmberRect, emberHeatHint, markEmberLoadingShown, readEmberOrigin } from "@/components/agent/emberChatStore";

/**
 * Shown while the Ember page is fetched: the screen darkens and Ember stays where the round button was, so the page
 * can grow Ember from there. With Reduce Motion, only the background fades in.
 */
export default function EmberLoading() {
  const bgRef = useRef<HTMLDivElement>(null);
  // Only set by a tap on the round button, just before a client side move here, so the server never has one.
  const [origin] = useState<EmberRect | null>(() => (typeof window === "undefined" || reducedMotion() ? null : readEmberOrigin()));
  useLayoutEffect(() => {
    markEmberLoadingShown();
    bgRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: easing.out, fill: "backwards" });
  }, []);
  return (
    <div className="fixed inset-0 z-[35]" aria-hidden="true">
      <div ref={bgRef} className="absolute inset-0 bg-bg" />
      {origin && (
        <div className="absolute" style={{ left: origin.x, top: origin.y }}>
          <Ember variant="still" heat={emberHeatHint().heat} onFire={emberHeatHint().onFire} size={origin.w} />
        </div>
      )}
    </div>
  );
}
