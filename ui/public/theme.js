// Light or dark as the system says, before the page is drawn, and again when
// the system changes its mind. The sheet's media query already paints the
// right one; this sets the class lofisounds' parts and the canvas read.
(function () {
  var q = matchMedia("(prefers-color-scheme: dark)");
  var root = document.documentElement;
  function set() {
    root.classList.toggle("dark", q.matches);
    root.classList.toggle("light", !q.matches);
  }
  set();
  q.addEventListener("change", set);
})();
