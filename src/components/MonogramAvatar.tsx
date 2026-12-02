import { initials, monogramColor } from "@/lib/format";

/** Generated initials avatar. Official logos are deliberately not used. */
export function MonogramAvatar({ id, name, size = "md" }: { id: string; name: string; size?: "sm" | "md" | "lg" }) {
  const dims = size === "lg" ? "size-14 text-lg" : size === "sm" ? "size-8 text-xs" : "size-11 text-sm";
  return (
    <span
      aria-hidden="true"
      className={`${dims} inline-flex shrink-0 select-none items-center justify-center rounded-xl font-semibold tracking-wide text-white`}
      style={{ backgroundColor: monogramColor(id) }}
    >
      {initials(name)}
    </span>
  );
}
