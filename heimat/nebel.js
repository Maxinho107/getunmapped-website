// Nebel-Effekt auf der Heimat-Karte: Beim Laden liegt eine Wolkendecke über der Karte, die sich von selbst
// öffnet; mit Maus oder Finger kann man mitaufdecken. Danach löst sich der Rest auf. Reine Optik.
(function () {
  var box = document.querySelector(".karte-box"), karte = document.getElementById("karte");
  if (!box || !karte || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var cv = document.createElement("canvas");
  cv.setAttribute("aria-hidden", "true");
  cv.style.cssText = "position:absolute;left:0;top:0;width:100%;height:" + "100%;pointer-events:none;z-index:2;border-radius:18px;transition:opacity 1.4s ease";
  box.appendChild(cv);
  var ctx = cv.getContext("2d"), dpr = Math.min(window.devicePixelRatio || 1, 2), W = 0, H = 0;
  function nebel() {
    var b = karte.getBoundingClientRect(), bb = box.getBoundingClientRect();
    cv.style.top = (b.top - bb.top) + "px"; cv.style.height = b.height + "px"; cv.style.left = (b.left - bb.left) + "px"; cv.style.width = b.width + "px";
    W = b.width; H = b.height; cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(43,42,51,.94)"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(243,235,221,.22)"; ctx.lineWidth = 1;
    var r = Math.max(16, W / 22), dx = r * Math.sqrt(3), dy = r * 1.5;
    for (var row = -1, y = 0; y < H + r; row++, y = row * dy)
      for (var x = (row % 2 ? dx / 2 : 0); x < W + dx; x += dx) {
        ctx.beginPath();
        for (var i = 0; i < 6; i++) { var a = Math.PI / 6 + i * Math.PI / 3; ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); }
        ctx.closePath(); ctx.stroke();
      }
  }
  function loch(x, y, rad) {
    ctx.globalCompositeOperation = "destination-out";
    var g = ctx.createRadialGradient(x, y, rad * .3, x, y, rad);
    g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
  }
  nebel();
  var weg = [[.1,.6],[.2,.56],[.3,.52],[.4,.46],[.5,.4],[.6,.36],[.7,.32],[.8,.36],[.72,.48],[.62,.58],[.5,.64],[.38,.7],[.26,.78],[.45,.5],[.58,.48],[.68,.6],[.55,.26],[.4,.3],[.85,.5],[.2,.4]];
  var n = 0, t0 = null, fertig = false;
  function schritt(ts) {
    if (t0 === null) t0 = ts;
    var soll = Math.min(weg.length, Math.floor((ts - t0) / 150));
    while (n < soll) { loch(weg[n][0] * W, weg[n][1] * H, Math.max(W, H) * .2); n++; }
    if (n < weg.length) requestAnimationFrame(schritt); else ende();
  }
  function ende() {
    if (fertig) return; fertig = true;
    setTimeout(function () { cv.style.opacity = 0; setTimeout(function () { cv.remove(); }, 1500); }, 600);
  }
  // mitaufdecken mit Maus/Finger
  var last = null;
  box.addEventListener("pointermove", function (e) {
    if (fertig || !cv.parentNode) return;
    var b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    if (last) { var d = Math.hypot(x - last[0], y - last[1]), st = Math.max(1, Math.ceil(d / 12)); for (var i = 1; i <= st; i++) loch(last[0] + (x - last[0]) * i / st, last[1] + (y - last[1]) * i / st, W * .14); }
    else loch(x, y, W * .14);
    last = [x, y];
  });
  setTimeout(function () { requestAnimationFrame(schritt); }, 400);
  setTimeout(ende, 9000); // Sicherung: nach spätestens 9 s ist die Karte frei
})();
