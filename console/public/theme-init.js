// Runs before the app (a blocking script in <head>): apply the saved colour scheme so the first paint is
// already in the right mode. Same keys and classes as MUI's colour-scheme manager.
(function () {
  var mode = "system";
  try {
    mode = localStorage.getItem("mui-mode") || "system";
  } catch (e) {}
  var dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.add(dark ? "dark" : "light");
})();
