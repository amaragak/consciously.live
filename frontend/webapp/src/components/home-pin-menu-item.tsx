/** Overflow-menu row for Pin / Unpin from Home (consciously-home-pinned). */

export function HomePinMenuItem({
  className,
  pinned,
  onPin,
  onUnpin,
}: {
  className: string;
  pinned: boolean;
  onPin: () => void;
  onUnpin: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={className}
      onClick={() => {
        if (pinned) onUnpin();
        else onPin();
      }}
    >
      <span className="min-w-0 flex-1">
        <span className="block">{pinned ? "Unpin from Home" : "Pin to Home"}</span>
        {!pinned ? (
          <span className="mt-0.5 block text-[12px] font-normal text-muted">
            Shows it at the top of Home
          </span>
        ) : null}
      </span>
    </button>
  );
}
