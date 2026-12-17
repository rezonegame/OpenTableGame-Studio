// Capture one contact. Small touch movements are taps, not layout changes.
export function trackPointer(
  e: PointerEvent,
  move: (m: PointerEvent) => void,
  restore: () => void,
) {
  const target = e.currentTarget as HTMLElement;
  let moved = e.pointerType !== "touch";
  function end(m: PointerEvent) {
    if (m.pointerId !== e.pointerId) return;
    target.removeEventListener("pointermove", update);
    target.removeEventListener("pointerup", end);
    target.removeEventListener("pointercancel", end);
    target.removeEventListener("lostpointercapture", end);
    if (m.type === "pointercancel" && moved) restore();
  }
  function update(m: PointerEvent) {
    if (m.pointerId !== e.pointerId) return;
    if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 6)
      return;
    moved = true;
    move(m);
  }
  target.setPointerCapture(e.pointerId);
  target.addEventListener("pointermove", update);
  target.addEventListener("pointerup", end);
  target.addEventListener("pointercancel", end);
  target.addEventListener("lostpointercapture", end);
}
