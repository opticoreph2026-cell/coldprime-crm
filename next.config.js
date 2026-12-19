/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  redirects: async () => [
    { source: "/emails", destination: "/dashboard", permanent: true },
    { source: "/emails/:path*", destination: "/dashboard", permanent: true },
    { source: "/email-templates", destination: "/dashboard", permanent: true },
    { source: "/email-templates/:path*", destination: "/dashboard", permanent: true },
    { source: "/bids", destination: "/opportunities", permanent: true },
    { source: "/bids/:path*", destination: "/opportunities/:path*", permanent: true },
    { source: "/accreditation", destination: "/accreditations", permanent: true },
    { source: "/accreditation/:path*", destination: "/accreditations/:path*", permanent: true },
  ],
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-XSS-Protection", value: "1; mode=block" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
};

module.exports = nextConfig;
