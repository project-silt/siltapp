// Runs before the page's CSS, so the first paint already has the right colours. Keep in step with src/palette.js.
(function () {
	var c = null
	try { c = localStorage.getItem("silt-theme") } catch (e) {}
	var m = c === "light" || c === "dark" ? c : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"
	var r = document.documentElement
	r.dataset.mode = m
	r.style.colorScheme = m
})()
