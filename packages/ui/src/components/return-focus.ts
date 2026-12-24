export function returnFocus(target: Element | null | undefined): void {
  if (!(target instanceof HTMLElement)) return;
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      if (target.isConnected && !target.closest("[inert]")) target.focus({ preventScroll: true });
    }),
  );
}
