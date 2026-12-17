import Image from "next/image";

/**
 * Branded IAQ loading mark: the Coldprime IAQ emblem inside a rotating
 * blue/green air ring. Motion is disabled automatically for users who prefer
 * reduced motion (see app/globals.css).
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
      <svg
        className="iaq-loader-ring"
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="50" cy="50" r="43" fill="none" stroke="#d9e7f6" strokeWidth="5" />
        <path
          d="M 50 7 A 43 43 0 0 1 93 50"
          fill="none"
          stroke="#0176d3"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M 50 93 A 43 43 0 0 1 7 50"
          fill="none"
          stroke="#6fb33f"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </svg>
      <Image
        src="/brand/iaq-logo.svg"
        alt=""
        width={size}
        height={size}
        unoptimized
        className="iaq-loader-logo"
      />
    </span>
  );
}
