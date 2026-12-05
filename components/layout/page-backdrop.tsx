export function PageBackdrop() {
  return (
    <div className="page-backdrop" aria-hidden="true">
      <picture>
        <source
          media="(orientation: portrait) and (max-width: 1023px)"
          srcSet="/assets/backgrounds/silk-mobile-portrait.jpg"
        />
        <source media="(min-width: 1024px)" srcSet="/assets/backgrounds/silk-desktop.jpg" />
        <img src="/assets/backgrounds/silk-mobile.jpg" alt="" />
      </picture>
    </div>
  );
}
