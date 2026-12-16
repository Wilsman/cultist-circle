/**
 * The site's background image as one fixed layer behind the page.
 *
 * `background-attachment: fixed` makes the browser repaint the whole
 * background on every scroll frame, which lags on weaker GPUs. A fixed layer
 * is painted once and only moved by the compositor. Put it inside a wrapper
 * with `isolate` so it sits behind that wrapper's content.
 */
export function PageBackground() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 bg-my_bg_image bg-cover bg-no-repeat"
    />
  );
}
