/**
 * Wordmark — typography-only MJ Store brand (no image/logo mark).
 * Restrained, premium treatment in the spirit of Linear / Vercel / Stripe.
 */
export default function Wordmark({
  size = "md",
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const sz = size === "lg" ? "text-2xl" : size === "sm" ? "text-[15px]" : "text-lg";
  return (
    <span className={`inline-flex items-baseline gap-[0.3em] ${className}`} aria-label="MJ Store">
      <span className={`${sz} font-black tracking-[-0.03em] text-white`}>MJ</span>
      <span className={`${sz} font-medium tracking-[-0.01em] text-white/45`}>Store</span>
    </span>
  );
}
