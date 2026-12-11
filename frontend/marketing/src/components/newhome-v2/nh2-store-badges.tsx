export function Nh2StoreBadges({ className }: { className?: string }) {
  return (
    <div className={className ? `nh2-stores ${className}` : "nh2-stores"}>
      <div className="nh2-stores-row">
        <span className="nh2-store">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M16.4 12.6c0-2.4 2-3.5 2-3.6-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.8-.9-3-.9C7 7.3 5.6 8.2 4.8 9.6c-1.6 2.8-.4 6.9 1.1 9.2.8 1.1 1.7 2.3 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.6zM14.2 5.6c.6-.8 1.1-1.8.9-2.9-.9 0-2 .6-2.7 1.4-.6.7-1.1 1.8-1 2.8 1.1.1 2.1-.5 2.8-1.3z" />
          </svg>
          <span className="nh2-store-text">
            <span className="nh2-store-small">Download on the</span>
            <span className="nh2-store-big">App Store</span>
          </span>
        </span>
        <span className="nh2-store">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
            <path d="M4 3.5l10.2 8.5L4 20.5c-.3-.2-.5-.6-.5-1v-15c0-.4.2-.8.5-1z" fill="#34A853" />
            <path d="M14.2 12L4 3.5c.2-.1.5-.1.8.1l11.9 6.8z" fill="#4285F4" />
            <path d="M14.2 12l2.5 1.6-11.9 6.8c-.3.2-.6.2-.8.1z" fill="#EA4335" />
            <path d="M16.7 10.4l3.2 1.8c.6.4.6 1.2 0 1.6l-3.2 1.8-2.5-3.6z" fill="#FBBC04" />
          </svg>
          <span className="nh2-store-text">
            <span className="nh2-store-small">GET IT ON</span>
            <span className="nh2-store-big">Google Play</span>
          </span>
        </span>
      </div>
      <span className="nh2-soon">Coming soon</span>
    </div>
  );
}
