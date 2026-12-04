/**
 * Wordmark — the brand, as real text, never an image.
 *
 * The name renders in Press Start 2P (loaded locally via @font-face),
 * one colour per letter, so the brand is colourful, beautiful, and clear.
 * A single aria-label keeps screen readers announcing one word.
 */

/**
 * Wordmark letter colours — token references (primitive palette
 * variables emitted by the token pipeline), never hardcoded hex.
 * The values resolve per theme from tokens.css.
 */
const LETTER_COLORS = [
  "var(--color-violet-500)", // violet
  "var(--color-sky-500)", // sky
  "var(--color-emerald-500)", // emerald
  "var(--color-amber-500)", // amber
  "var(--color-rose-500)", // rose
  "var(--color-cyan-500)", // cyan
  "var(--color-lime-500)", // lime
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
