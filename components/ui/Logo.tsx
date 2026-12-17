export default function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M6 7H13.5L20 16L26.5 7H34L23.5 21.5V33H16.5V21.5L6 7Z"
        fill="currentColor"
      />
    </svg>
  );
}