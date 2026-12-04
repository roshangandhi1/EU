import type { Metadata } from "next";

/** Tab, bookmark and home-screen icons (GoCongo leaf on EU blue). Files live in public/. */
export const APP_ICONS: Metadata["icons"] = {
  icon: [
    { url: "/favicon.ico", sizes: "any" },
    { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
    { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
    { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
  ],
  apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
};
export const APP_MANIFEST = "/manifest.webmanifest";
