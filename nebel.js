// Nebel über der Kartenvorschau: startet als Wolkendecke, deckt sich von selbst entlang der Wege auf
// und lässt sich mit Maus oder Finger weiter aufdecken. Reine Optik, keine Daten verlassen das Gerät.
(function () {
  var box = document.getElementById("nebel");
  if (!box) return;
  var cv = box.querySelector("canvas"), ctx = cv.getContext("2d"), hint = box.querySelector(".nebel-hinweis");
  var W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function nebel() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(33,58,64,.93)";
    ctx.fillRect(0, 0, W, H);
    // Wabenmuster im Nebel, wie in der App
    ctx.strokeStyle = "rgba(91,166,185,.28)"; ctx.lineWidth = 1;
    var r = Math.max(14, W / 24), dx = r * Math.sqrt(3), dy = r * 1.5;
    for (var row = -1, y = 0; y < H + r; row++, y = row * dy) {
      for (var x = (row % 2 ? dx / 2 : 0); x < W + dx; x += dx) {
        ctx.beginPath();
        for (var i = 0; i < 6; i++) { var a = Math.PI / 6 + i * Math.PI / 3; ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); }
        ctx.closePath(); ctx.stroke();
      }
    }
  }
  function loch(x, y, rad) {
    ctx.globalCompositeOperation = "destination-out";
    var g = ctx.createRadialGradient(x, y, rad * .35, x, y, rad);
    g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill();
  }
  function groesse() {
    var b = box.getBoundingClientRect(); W = b.width; H = b.height;
    cv.width = W * dpr; cv.height = H * dpr; nebel();
  }
  groesse();

  // Aufdeck-Weg (Anteile der Kartenbreite/-höhe), grob von Westen über das Ruhrgebiet nach Osten
  var weg = [[.12,.62],[.2,.58],[.28,.55],[.36,.46],[.45,.42],[.52,.36],[.6,.34],[.68,.3],[.74,.4],[.7,.52],[.6,.6],[.5,.66],[.4,.72],[.3,.8],[.46,.52],[.58,.5],[.66,.62],[.54,.24],[.4,.3]];
  function sofort() { for (var i = 0; i < weg.length; i++) loch(weg[i][0] * W, weg[i][1] * H, W * .17); }
  if (reduce) { sofort(); hint.style.display = "none"; return; }

  var t0 = null, n = 0;
  function schritt(ts) {
    if (t0 === null) t0 = ts;
    var soll = Math.min(weg.length, Math.floor((ts - t0) / 130));
    while (n < soll) { loch(weg[n][0] * W, weg[n][1] * H, W * .17); n++; }
    if (n < weg.length) requestAnimationFrame(schritt);
  }
  setTimeout(function () { requestAnimationFrame(schritt); }, 500);

  var last = null;
  function bewege(e) {
    var b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    if (last) {
      var d = Math.hypot(x - last[0], y - last[1]), st = Math.max(1, Math.ceil(d / 12));
      for (var i = 1; i <= st; i++) loch(last[0] + (x - last[0]) * i / st, last[1] + (y - last[1]) * i / st, W * .13);
    } else loch(x, y, W * .13);
    last = [x, y]; hint.style.opacity = 0;
  }
  box.addEventListener("pointermove", bewege);
  box.addEventListener("pointerdown", function (e) { last = null; bewege(e); });
  box.addEventListener("pointerleave", function () { last = null; });
  var rt; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { var w0 = W; groesse(); if (Math.abs(w0 - W) > 1) { sofort(); } }, 200); });
})();
