/**
 * Wordmark — the brand, as real text, never an image.
 *
 * The name renders in Press Start 2P (loaded locally via @font-face),
 * one colour per letter, so the brand is colourful, beautiful, and clear.
 * A single aria-label keeps screen readers announcing one word.
 */

const LETTER_COLORS = [
  "#7c3aed", // violet
  "#0284c7", // sky
  "#059669", // emerald
  "#d97706", // amber
  "#e11d48", // rose
  "#0891b2", // cyan
  "#65a30d", // lime
] as const;

export function Wordmark({
  name,
  className = "",
}: {
  name: string;
  className?: string;
}) {
  const letters = name.toUpperCase().split("");
  return (
    <span role="img" aria-label={name} className={`font-brand ${className}`}>
      {letters.map((letter, index) => (
        <span
          key={`${letter}-${index}`}
          style={{ color: LETTER_COLORS[index % LETTER_COLORS.length] }}
        >
          {letter}
        </span>
      ))}
    </span>
  );
}
