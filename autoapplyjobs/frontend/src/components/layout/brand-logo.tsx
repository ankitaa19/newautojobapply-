"use client";

import Image from "next/image";
import { useState } from "react";

export function BrandLogo() {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <div className="flex min-w-0 items-center gap-3">
      {!imageFailed ? (
        <Image
          src="/brand/campuspe-logo.jpg"
          alt="CampusPe"
          width={40}
          height={40}
          className="h-10 w-10 rounded-xl object-contain"
          onError={() => setImageFailed(true)}
          unoptimized
        />
      ) : (
        <div
          aria-hidden
          className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-sm font-semibold text-white"
        >
          CP
        </div>
      )}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-foreground">CampusPe</p>
        <p className="truncate text-xs text-muted">Auto Apply</p>
      </div>
    </div>
  );
}
