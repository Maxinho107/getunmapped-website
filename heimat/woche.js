// "Diese Woche": Ausblick auf die Folgen der Woche aus woche.json (wird sonntags mit dem Spielstand aktualisiert).
fetch("woche.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (d) {
  var box = document.getElementById("woche-liste");
  d.tage.forEach(function (t) {
    var li = document.createElement("li");
    var tag = document.createElement("b");
    tag.textContent = t.tag + " " + t.datum;
    var reihe = document.createElement("span");
    reihe.textContent = t.reihe;
    var titel = document.createElement("em");
    titel.textContent = t.titel;
    li.appendChild(tag); li.appendChild(reihe); li.appendChild(titel);
    box.appendChild(li);
  });
  document.getElementById("woche-uhr").textContent = "Jeden Tag um " + d.uhr + " auf YouTube, Instagram und Facebook.";
  document.getElementById("woche").hidden = false;
}).catch(function () {});
