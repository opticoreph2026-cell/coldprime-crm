import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Coldprime CRM — IAQ & HVAC Workspace",
    short_name: "Coldprime IAQ",
    description:
      "Customer relationship management for Coldprime Enterprises Corporation — indoor air quality and HVAC solutions.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f3f3f3",
    theme_color: "#0176d3",
    icons: [
      {
        src: "/brand/iaq-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/iaq-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/iaq-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
