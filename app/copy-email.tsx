"use client";

import { useEffect, useState } from "react";
import { siteConfig } from "./site-config";

export function CopyEmail() {
  const [status, setStatus] = useState("Copy email");

  useEffect(() => {
    if (status !== "Copied") return;
    const timeout = window.setTimeout(() => setStatus("Copy email"), 2200);
    return () => window.clearTimeout(timeout);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(siteConfig.email);
      setStatus("Copied");
    } catch {
      setStatus(siteConfig.email);
    }
  }

  return (
    <span className="copy-email" aria-live="polite">
      {status === siteConfig.email ? status : (
        <button className="text-link" type="button" onClick={copy}>{status}</button>
      )}
    </span>
  );
}
