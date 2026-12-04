"use client";

import { useState } from "react";

/**
 * The offer's picture, shown from the publisher's own site. Decorative (the title says what the
 * offer is), loaded lazily, sent without a referrer, and hidden if the site doesn't serve it.
 */
export function OfferImage({ src, className = "" }: { src: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div className={`overflow-hidden bg-subtle ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static export: pictures stay on the publisher's site */}
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="size-full object-cover"
      />
    </div>
  );
}
