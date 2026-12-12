/* ------------------------------------------------------------------
   site-extras.js — optional robustness layer.

   The original page only adds .in-view through an IntersectionObserver.
   A fast jump (keyboard End, browser scroll restoration, or a programmatic
   scrollTo) can skip an element entirely, leaving that section permanently
   invisible. This listener marks anything that has already scrolled past
   the viewport as seen, so content can never stay blank.

   It changes nothing during normal scrolling. Delete the <script> tag in
   index.html/template.html to get an exact 1:1 copy of the original.
   ------------------------------------------------------------------ */
(() => {
  let queued = false;
  const sweep = () => {
    queued = false;
    for (const el of document.querySelectorAll(".reveal:not(.in-view)")) {
      if (el.getBoundingClientRect().bottom < 0) el.classList.add("in-view");
    }
  };
  addEventListener(
    "scroll",
    () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(sweep);
    },
    { passive: true },
  );
})();

/* "Visit live site" links sit inside clickable cards; keep a click on the
   link from also opening the project modal. */
for (const link of document.querySelectorAll(".m-link")) {
  link.addEventListener("click", (e) => e.stopPropagation());
}
