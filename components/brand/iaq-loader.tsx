import Image from "next/image";

/**
 * Branded IAQ loading mark: the Coldprime IAQ emblem with a gentle pulse.
 * Motion is disabled automatically for users who prefer reduced motion
 * (see app/globals.css).
 */
export function IaqLoader({
  size = 56,
  className = "",
  label,
}: {
  size?: number;
  className?: string;
  label?: string;
}) {
  const decorative = !label;
  return (
    <span
      className={`iaq-loader ${className}`}
      style={{ width: size, height: size }}
      role={decorative ? undefined : "img"}
      aria-label={label}
      aria-hidden={decorative ? true : undefined}
    >
      <Image
        src="/brand/coldprime-logo.png"
        alt=""
        width={512}
        height={512}
        unoptimized
        className="iaq-loader-logo"
      />
    </span>
  );
}
