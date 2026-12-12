import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Brouzouf : paris entre amis",
    short_name: "Brouzouf",
    description: "Les paris sportifs entre amis, sans argent réel.",
    start_url: "/",
    display: "standalone",
    background_color: "#fafaf9",
    theme_color: "#15803d",
    lang: "fr",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
