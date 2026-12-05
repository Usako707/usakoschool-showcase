type ScrollToCenterOptions = {
  behavior?: ScrollBehavior;
  floatingHeaderOffset?: number;
};

export function scrollElementToViewportCenter(
  element: Element | null,
  options: ScrollToCenterOptions = {},
) {
  if (!element || typeof window === "undefined") {
    return;
  }

  const rect = element.getBoundingClientRect();
  const elementCenterY = rect.top + window.scrollY + rect.height / 2;
  const viewportCenterY = window.innerHeight / 2;
  const floatingHeaderOffset = options.floatingHeaderOffset ?? 78;
  const targetTop = Math.max(0, elementCenterY - viewportCenterY - floatingHeaderOffset / 2);

  window.scrollTo({
    top: targetTop,
    behavior: options.behavior ?? "smooth",
  });
}
