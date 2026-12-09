import Image from "next/image";
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Image
        src="/app-icon.png"
        width={compact ? 28 : 32}
        height={compact ? 28 : 32}
        alt="Shoppy"
        className="shrink-0 rounded-lg"
        priority
      />
      <span className="text-[15px] font-semibold tracking-normal text-ink">
        Shoppy
      </span>
    </span>
  );
}
