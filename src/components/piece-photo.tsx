/**
 * A catalogue photograph that keeps its own shape and scales with the column.
 * Portrait, square and wide shots all stay fully visible.
 */
export function PiecePhoto({
  src,
  alt,
  priority = false,
  className = "",
}: {
  src: string;
  alt: string;
  priority?: boolean;
  className?: string;
}) {
  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      className={`mx-auto block h-auto w-full max-w-full object-contain object-center ${className}`}
    />
  );
}
