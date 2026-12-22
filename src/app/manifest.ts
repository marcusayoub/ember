import type { MetadataRoute } from "next";
import { copy } from "@/copy";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: copy.app.name,
    short_name: copy.app.shortName,
    description: copy.app.description,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#14181b",
    theme_color: "#14181b",
    orientation: "portrait",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
