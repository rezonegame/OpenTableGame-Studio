// A gesture only commits on release. Unexpected capture loss and switching
// windows cancel previews just like pointercancel.
export function trackPointer(
  e: PointerEvent,
  move: (m: PointerEvent) => void,
  restore: () => void,
  commit?: () => void,
) {
  if (e.button !== 0 || !e.isPrimary) return;
  const target = e.currentTarget as HTMLElement;
  const doc = target.ownerDocument;
  const threshold = e.pointerType === "touch" ? 6 : e.pointerType === "pen" ? 3 : 0;
  let moved = false;
  function end(m: PointerEvent) {
    if (m.pointerId !== e.pointerId) return;
    if (m.type === "lostpointercapture" && m.target !== target) return;
    finish(m.type === "pointerup" && target.isConnected);
  }
  function cancel() {
    finish(false);
  }
  function finish(released: boolean) {
    target.removeEventListener("pointermove", update);
    target.removeEventListener("lostpointercapture", end);
    doc.removeEventListener("pointerup", end, true);
    doc.removeEventListener("pointercancel", end, true);
    doc.defaultView?.removeEventListener("blur", cancel);
    if (!moved) return;
    if (released) commit?.();
    else restore();
  }
  function update(m: PointerEvent) {
    if (m.pointerId !== e.pointerId) return;
    if (!moved && threshold && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < threshold)
      return;
    moved = true;
    move(m);
  }
  target.setPointerCapture(e.pointerId);
  target.addEventListener("pointermove", update);
  target.addEventListener("lostpointercapture", end);
  // Detached controls can still receive their release via the document.
  doc.addEventListener("pointerup", end, true);
  doc.addEventListener("pointercancel", end, true);
  doc.defaultView?.addEventListener("blur", cancel);
}
