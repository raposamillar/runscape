(() => {
  "use strict";

  // "Share with the group" posts here when set (e.g. a Formspree form URL); otherwise it opens an email.
  const SUBMIT_ENDPOINT = "";
  const SUBMIT_EMAIL = "lisa.raposamillar@gmail.com";

  const COMMUNITY = window.ROUTES || [];
  const ROUTES = [];
  const byId = {};

  const view = document.getElementById("view");
  const titleEl = document.getElementById("screen-title");
  const app = document.getElementById("app");
  const toastEl = document.getElementById("toast");
  const runPill = document.getElementById("run-pill");

  /* ---------- Helpers ---------- */

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const icon = (name, cls = "") => `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  const store = {
    get(key, fallback) {
      try {
        const v = JSON.parse(localStorage.getItem("runscape:" + key));
        return v ?? fallback;
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem("runscape:" + key, JSON.stringify(value));
      } catch {
        /* storage full or disabled */
      }
    },
  };

  let customRoutes = store.get("custom", []);

  function refreshRoutes() {
    ROUTES.length = 0;
    ROUTES.push(...COMMUNITY, ...customRoutes);
    Object.keys(byId).forEach((k) => delete byId[k]);
    ROUTES.forEach((r) => (byId[r.id] = r));
  }

  refreshRoutes();

  const isLong = (r) => r.km >= 9.95;
  const kmText = (km) => `${km.toFixed(2)} km`;

  function formatClock(ms) {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${String(m).padStart(2, "0")}:${sec}`;
  }

  function formatPace(ms, km) {
    if (!km || ms < 60000) return "–";
    const secPerKm = ms / 1000 / km;
    return `${Math.floor(secPerKm / 60)}:${String(Math.round(secPerKm % 60)).padStart(2, "0")}`;
  }

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => toastEl.classList.remove("is-visible"), 2200);
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 12) return "Good morning!";
    if (h < 17) return "Good afternoon!";
    return "Good evening!";
  }

  const FEATURES = {
    safe: ["Safe route", "shield"],
    water: ["Water", "droplet"],
    washrooms: ["Washrooms", "washroom"],
    dog: ["Dog-friendly", "paw"],
    sidewalks: ["Sidewalks", "footprints"],
    trails: ["Trails", "tree"],
    hills: ["Hills", "mountain"],
    flat: ["Flat", "flat"],
  };

  const QUOTES = [
    ["As a #runner great things happen when you surround yourself with positive, like-minded people.", "John Stanton"],
    ["Mental will is a muscle that needs exercise just like the muscles of the body.", "Lynn Jennings"],
  ];

  /* ---------- Saved routes ---------- */

  const saved = new Set(store.get("saved", []));

  function toggleSaved(id) {
    if (saved.has(id)) saved.delete(id);
    else saved.add(id);
    store.set("saved", [...saved]);
    document.querySelectorAll(`[data-save="${id}"]`).forEach((btn) => {
      btn.setAttribute("aria-pressed", saved.has(id));
      btn.setAttribute("aria-label", `${saved.has(id) ? "Remove" : "Save"} ${byId[id].name}`);
    });
    toast(saved.has(id) ? "Saved to your routes" : "Removed from saved");
    if (currentPath() === "/saved") renderList();
  }

  const saveButton = (r) =>
    `<button class="icon-btn" type="button" data-save="${r.id}" aria-pressed="${saved.has(r.id)}" aria-label="${saved.has(r.id) ? "Remove" : "Save"} ${esc(r.name)}">${icon("heart")}</button>`;

  /* ---------- Weather (Open-Meteo, no key needed) ---------- */

  const WEATHER_CODES = [
    [[0], "Clear", "☀️"],
    [[1, 2], "Partly cloudy", "⛅"],
    [[3], "Cloudy", "☁️"],
    [[45, 48], "Fog", "🌫️"],
    [[51, 53, 55, 56, 57], "Drizzle", "🌦️"],
    [[61, 63, 65, 66, 67, 80, 81, 82], "Rain", "🌧️"],
    [[71, 73, 75, 77, 85, 86], "Snow", "❄️"],
    [[95, 96, 99], "Thunderstorms", "⛈️"],
  ];

  function describeWeather(code) {
    const match = WEATHER_CODES.find(([codes]) => codes.includes(code));
    return match ? [match[1], match[2]] : ["", "🌡️"];
  }

  let weatherPromise;
  function loadWeather() {
    if (weatherPromise) return weatherPromise;
    const cached = JSON.parse(sessionStorage.getItem("runscape:weather3") || "null");
    if (cached && Date.now() - cached.at < 30 * 60 * 1000) return (weatherPromise = Promise.resolve(cached));
    const url =
      "https://api.open-meteo.com/v1/forecast?latitude=43.6466&longitude=-79.5141" +
      "&current=temperature_2m,apparent_temperature,weather_code" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
      "&hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m" +
      "&forecast_days=3&timezone=America%2FToronto";
    weatherPromise = fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => {
        const [label, emoji] = describeWeather(d.current.weather_code);
        const w = {
          at: Date.now(),
          temp: Math.round(d.current.temperature_2m),
          feels: Math.round(d.current.apparent_temperature),
          label,
          emoji,
          days: d.daily.time.map((date, i) => {
            const [dayLabel, dayEmoji] = describeWeather(d.daily.weather_code[i]);
            return {
              date,
              label: dayLabel,
              emoji: dayEmoji,
              high: Math.round(d.daily.temperature_2m_max[i]),
              low: Math.round(d.daily.temperature_2m_min[i]),
              rain: d.daily.precipitation_probability_max[i],
            };
          }),
          hours: d.hourly.time.map((time, i) => {
            const [hourLabel, hourEmoji] = describeWeather(d.hourly.weather_code[i]);
            return {
              time,
              label: hourLabel,
              emoji: hourEmoji,
              temp: Math.round(d.hourly.temperature_2m[i]),
              feels: Math.round(d.hourly.apparent_temperature[i]),
              rain: d.hourly.precipitation_probability[i] ?? 0,
              wind: Math.round(d.hourly.wind_speed_10m[i]),
            };
          }),
        };
        sessionStorage.setItem("runscape:weather3", JSON.stringify(w));
        return w;
      })
      .catch(() => null);
    return weatherPromise;
  }

  function fillWeather() {
    const slots = view.querySelectorAll("[data-weather]");
    if (!view.querySelector("[data-weather], [data-forecast], [data-hourly]")) return;
    loadWeather().then((w) => {
      slots.forEach((el) => {
        el.innerHTML = w
          ? `${esc(el.dataset.weather)}<strong>${w.temp}°C ${w.emoji}</strong>${esc(w.label)}`
          : `${esc(el.dataset.weather)}<strong>–</strong>Unavailable`;
      });
      view.querySelectorAll("[data-forecast]").forEach((el) => {
        if (!w?.days?.length) {
          el.remove();
          return;
        }
        el.innerHTML = w.days
          .map((day, i) => {
            const name = dayName(day.date, i, "short");
            return `<li>
              <a href="#/weather/${day.date}" aria-label="${esc(`${name}: ${day.label}, high ${day.high}°, low ${day.low}°, ${day.rain ?? 0}% chance of rain. See hourly forecast`)}">
                <span class="forecast__day">${esc(name)}</span>
                <span class="forecast__emoji" aria-hidden="true">${day.emoji}</span>
                <span class="forecast__temps" aria-hidden="true"><strong>${day.high}°</strong> ${day.low}°</span>
                <span class="forecast__rain" aria-hidden="true">💧 ${day.rain ?? 0}%</span>
              </a>
            </li>`;
          })
          .join("");
      });
      view.querySelectorAll("[data-hourly]").forEach((el) => fillHourly(el, w));
    });
  }

  const dayName = (date, i, style = "long") =>
    i === 0 ? "Today" : new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: style });

  function weatherScreen(date) {
    return `
      <section class="card">
        <h1 class="section-title" tabindex="-1">Hourly forecast</h1>
        <p class="muted small">Etobicoke, Ontario</p>
        <div class="chips" role="group" aria-label="Choose a day" data-weather-days style="margin-top:14px"></div>
      </section>
      <section class="card card--flush">
        <ol class="hourly" data-hourly="${esc(date || "")}" aria-live="polite">
          <li class="muted small">Loading forecast…</li>
        </ol>
      </section>`;
  }

  function fillHourly(el, w) {
    if (!w?.days?.length) {
      el.innerHTML = `<li class="muted small">The forecast isn't available right now. Please try again later.</li>`;
      return;
    }
    const date = w.days.some((d) => d.date === el.dataset.hourly) ? el.dataset.hourly : w.days[0].date;
    const daysEl = view.querySelector("[data-weather-days]");
    if (daysEl) {
      daysEl.innerHTML = w.days
        .map((d, i) => `<a class="chip" href="#/weather/${d.date}" aria-pressed="${d.date === date}">${esc(dayName(d.date, i))}</a>`)
        .join("");
    }
    const nowHour = new Date().toLocaleString("sv-SE", { timeZone: "America/Toronto" }).slice(0, 13).replace(" ", "T");
    const hours = w.hours.filter((h) => h.time.startsWith(date) && h.time.slice(0, 13) >= nowHour);
    if (!hours.length) {
      el.innerHTML = `<li class="muted small">No more hours left in this day.</li>`;
      return;
    }
    el.innerHTML = hours
      .map((h) => {
        const isNow = h.time.slice(0, 13) === nowHour;
        const time = isNow
          ? "Now"
          : new Date(`${h.time}:00`).toLocaleTimeString(undefined, { hour: "numeric" });
        return `<li class="${isNow ? "is-now" : ""}">
          <span class="hourly__time">${esc(time)}</span>
          <span class="hourly__emoji" aria-hidden="true">${h.emoji}</span>
          <span class="hourly__main"><strong>${h.temp}°C</strong><span class="muted small">${esc(h.label)} · feels ${h.feels}°</span></span>
          <span class="hourly__extra small"><span>💧 ${h.rain}%</span><span class="muted">${h.wind} km/h</span></span>
        </li>`;
      })
      .join("");
  }

  const weatherSlot = (label) => `<div class="weather" data-weather="${label}" aria-live="polite">${label}<strong>…</strong></div>`;

  /* ---------- Run timer ---------- */

  let run = store.get("run", null);
  if (run && !byId[run.routeId]) run = null;
  const runHistory = store.get("history", []);

  const runElapsed = () => (run ? run.elapsed + (run.paused ? 0 : Date.now() - run.startedAt) : 0);

  function saveRun() {
    store.set("run", run);
    updateRunUI();
  }

  function startRun(id) {
    if (run && run.routeId !== id && !confirm(`You already have a run in progress on ${byId[run.routeId].name}. Start a new one?`)) {
      location.hash = "#/run";
      return;
    }
    if (!run || run.routeId !== id) run = { routeId: id, startedAt: Date.now(), elapsed: 0, paused: false };
    saveRun();
    location.hash = "#/run";
  }

  function togglePause() {
    if (!run) return;
    if (run.paused) {
      run.startedAt = Date.now();
      run.paused = false;
    } else {
      run.elapsed = runElapsed();
      run.paused = true;
    }
    saveRun();
    render();
  }

  function finishRun() {
    if (!run) return;
    const r = byId[run.routeId];
    const ms = runElapsed();
    runHistory.unshift({ routeId: run.routeId, ms, km: r.km, date: new Date().toISOString() });
    runHistory.length = Math.min(runHistory.length, 20);
    store.set("history", runHistory);
    run = null;
    saveRun();
    location.hash = "#/run/done";
  }

  function cancelRun() {
    if (!run || !confirm("Cancel this run? Your time won't be saved.")) return;
    run = null;
    saveRun();
    toast("Run cancelled");
    location.hash = "#/";
  }

  function updateRunUI() {
    const onRunScreen = currentPath().startsWith("/run");
    runPill.hidden = !run || onRunScreen;
    app.classList.toggle("has-run", !runPill.hidden);
    if (run) {
      const t = formatClock(runElapsed());
      runPill.querySelector("time").textContent = t;
      runPill.querySelector("[data-pill-route]").textContent = `${run.paused ? "Paused · " : ""}${byId[run.routeId].name}`;
      document.querySelectorAll("[data-run-clock]").forEach((el) => (el.textContent = t));
      document.querySelectorAll("[data-run-pace]").forEach((el) => (el.textContent = formatPace(runElapsed(), byId[run.routeId].km)));
    }
  }

  setInterval(() => run && !run.paused && updateRunUI(), 1000);

  /* ---------- Shared pieces ---------- */

  const badge = (r) => `<span class="badge ${isLong(r) ? "badge--long" : ""}" aria-hidden="true">${esc(r.label)}</span>`;

  function routeCard(r) {
    const feats = (r.features || [])
      .slice(0, 4)
      .map((f) => FEATURES[f] && `<span title="${FEATURES[f][0]}">${icon(FEATURES[f][1])}</span>`)
      .join("");
    return `
      <li class="route-card">
        ${badge(r)}
        <span class="route-card__body">
          <a class="route-card__name" href="#/route/${r.id}">${esc(r.name)}</a>
          <span class="route-card__meta">${r.custom ? `<span class="tag">Yours</span>` : ""}${kmText(r.km)}${feats ? " · " + feats : ""}</span>
        </span>
        ${saveButton(r)}
      </li>`;
  }

  const mapFrame = (r, extra = "") =>
    `<iframe src="${esc(r.map)}" title="Map of the ${esc(r.name)} route" loading="lazy" allowfullscreen ${extra}></iframe>`;

  function directionsList(r) {
    if (!r.directions || !r.directions.length) return `<p class="muted">Directions for this route are coming soon.</p>`;
    const items = r.directions
      .map((step) => {
        const m = step.match(/^(.*?)\s*\(([^)]+)\)$/);
        return m
          ? `<li><span>${esc(m[1])}</span><span class="step-dist">${esc(m[2])}</span></li>`
          : `<li><span>${esc(step)}</span></li>`;
      })
      .join("");
    return `<ol class="directions">${items}</ol>`;
  }

  /* ---------- Screens ---------- */

  function homeScreen() {
    const featured = COMMUNITY[Math.floor(Date.now() / 86400000) % COMMUNITY.length];
    const [quote, author] = QUOTES[new Date().getDate() % QUOTES.length];

    return `
      <section class="card">
        <div class="row row--between" style="align-items:flex-start">
          <div>
            <h1 class="greeting" tabindex="-1">${greeting()}</h1>
            <p class="muted small">Etobicoke, Ontario</p>
          </div>
          ${weatherSlot("Current")}
        </div>
        <h2 class="visually-hidden">3-day forecast</h2>
        <ul class="forecast" data-forecast><li class="muted small">Loading forecast…</li></ul>
      </section>

      ${
        run
          ? `<section class="card">
              <p class="eyebrow">Run in progress</p>
              <div class="row row--between">
                <div>
                  <p class="section-title" style="margin:0">${esc(byId[run.routeId].name)}</p>
                  <p class="muted small" data-run-clock>${formatClock(runElapsed())}</p>
                </div>
                <a class="btn btn--primary" href="#/run">Back to My Run</a>
              </div>
            </section>`
          : ""
      }

      <section class="card">
        <h2 class="section-title">What would you like to do?</h2>
        <div class="actions">
          <a class="action" href="#/routes">
            <span class="action__icon">${icon("route")}</span>
            <span>Go to My Routes<small>${COMMUNITY.length} community routes, 7K to 23K</small></span>
            ${icon("chevron-right", "chev")}
          </a>
          <a class="action" href="#/add">
            <span class="action__icon">${icon("plus")}</span>
            <span>Create a Custom Route<small>Add a route from On The Go Map</small></span>
            ${icon("chevron-right", "chev")}
          </a>
          <a class="action" href="#/map">
            <span class="action__icon">${icon("map")}</span>
            <span>Map View<small>Explore every route on the map</small></span>
            ${icon("chevron-right", "chev")}
          </a>
          <a class="action" href="#/saved">
            <span class="action__icon">${icon("heart")}</span>
            <span>Saved Routes<small>${saved.size ? `${saved.size} saved` : "Tap the heart on any route"}</small></span>
            ${icon("chevron-right", "chev")}
          </a>
        </div>
      </section>

      <section class="card">
        <div class="row row--between" style="margin-bottom:12px">
          <div>
            <p class="eyebrow" style="margin:0">Today's featured route</p>
            <h2 class="route-title">${esc(featured.name)} · ${esc(featured.label)}</h2>
          </div>
        </div>
        <div class="map-frame">
          ${mapFrame(featured)}
        </div>
        <div class="btn-row">
          <a class="btn btn--primary" href="#/route/${featured.id}">View Route</a>
          <button class="btn btn--secondary" type="button" data-start-run="${featured.id}">Start Run</button>
        </div>
      </section>

      ${recentRunsSection()}

      <blockquote class="quote quote--hero">
        “${esc(quote)}”
        <cite>–${esc(author)}</cite>
      </blockquote>`;
  }

  function recentRunsSection() {
    const recent = runHistory.slice(0, 3);
    if (!recent.length) return "";
    return `<section class="card" data-recent-runs>
      <div class="section-head">
        <h2 class="section-title" tabindex="-1">Your recent runs</h2>
        <button class="text-btn" type="button" data-clear-runs>Clear all</button>
      </div>
      <ul class="history">
        ${recent
          .map((h, i) => {
            const name = byId[h.routeId]?.name || "Route";
            const day = new Date(h.date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
            return `<li>
              <span><strong>${esc(name)}</strong><br><span class="muted small">${day}</span></span>
              <span class="history__time">${formatClock(h.ms)}<br><span class="muted small">${formatPace(h.ms, h.km)} /km</span></span>
              <button class="icon-btn" type="button" data-remove-run="${i}" aria-label="${esc(`Remove ${name} run on ${day}`)}">
                ${icon("close")}
              </button>
            </li>`;
          })
          .join("")}
      </ul>
    </section>`;
  }

  function updateRecentRuns(message) {
    store.set("history", runHistory);
    const section = view.querySelector("[data-recent-runs]");
    if (section) {
      section.outerHTML = recentRunsSection();
      view.querySelector("[data-recent-runs] h2")?.focus({ preventScroll: true });
    }
    toast(message);
  }

  function removeRun(index) {
    runHistory.splice(index, 1);
    updateRecentRuns("Run removed");
  }

  function clearRuns() {
    if (!confirm("Clear all of your recent runs? This can't be undone.")) return;
    runHistory.length = 0;
    updateRecentRuns("Recent runs cleared");
  }

  let listFilter = "all";
  let listQuery = "";

  function listScreen(onlySaved) {
    if (onlySaved) listFilter = "saved";
    else if (listFilter === "saved") listFilter = "all";
    const chips = [
      ["all", "All routes"],
      ["under", "Under 10K"],
      ["over", "10K & over"],
      ["saved", "Saved"],
    ];
    return `
      <section class="card">
        <h1 class="visually-hidden" tabindex="-1">${onlySaved ? "Saved routes" : "My routes"}</h1>
        <div class="row" style="gap:10px;margin-bottom:12px">
          <label class="search" style="flex:1;margin:0">
            ${icon("search")}
            <span class="visually-hidden">Search routes</span>
            <input type="search" id="route-search" placeholder="Search routes or streets" value="${esc(listQuery)}" autocomplete="off">
          </label>
          <a class="icon-btn icon-btn--solid" href="#/add" aria-label="Add a route">${icon("plus")}</a>
        </div>
        <div class="chips" role="group" aria-label="Filter routes">
          ${chips.map(([k, l]) => `<button class="chip" type="button" data-filter="${k}" aria-pressed="${listFilter === k}">${l}</button>`).join("")}
        </div>
      </section>
      <div id="route-list"></div>`;
  }

  function renderList() {
    const host = document.getElementById("route-list");
    if (!host) return;
    const q = listQuery.trim().toLowerCase();
    let items = ROUTES.filter((r) => {
      if (listFilter === "under" && isLong(r)) return false;
      if (listFilter === "over" && !isLong(r)) return false;
      if (listFilter === "saved" && !saved.has(r.id)) return false;
      if (!q) return true;
      return [r.name, r.label, r.notes, r.description, ...(r.directions || [])].join(" ").toLowerCase().includes(q);
    });

    if (!items.length) {
      host.innerHTML = `
        <div class="empty">
          <span class="logo" aria-hidden="true"></span>
          <p>${listFilter === "saved" && !q ? "No saved routes yet. Tap the heart on a route to keep it here." : "No routes match your search."}</p>
        </div>`;
      return;
    }

    const community = items.filter((r) => !r.custom);
    const groups =
      listFilter === "all" && !q
        ? [
            ["Your Routes", items.filter((r) => r.custom)],
            ["Under 10K", community.filter((r) => !isLong(r))],
            ["Over 10K", community.filter(isLong)],
          ]
        : [[null, items]];

    const plural = (n) => `${n} ${n === 1 ? "route" : "routes"}`;
    host.innerHTML =
      groups
        .filter(([, list]) => list.length)
        .map(
          ([label, list]) => `
            ${label ? `<h2 class="group-label">${label} <span>${plural(list.length)}</span></h2>` : `<h2 class="group-label">${plural(list.length)}</h2>`}
            <ul class="route-list" role="list" style="list-style:none">${list.map(routeCard).join("")}</ul>`
        )
        .join("") +
      `<a class="add-route" href="#/add">${icon("plus")}<span>Add a Route<small>Paste a link from On The Go Map</small></span></a>`;
  }

  function detailScreen(id) {
    const r = byId[id];
    if (!r) return notFound();
    const feats = (r.features || []).filter((f) => FEATURES[f]);
    return `
      <article class="card">
        <div class="detail-head">
          <div>
            ${r.custom ? `<p class="eyebrow" style="margin-bottom:4px">Your route</p>` : ""}
            <h1 class="route-title" tabindex="-1">${esc(r.name)} · ${esc(r.label)}</h1>
            <p class="muted">${kmText(r.km)} · ${isLong(r) ? "Over 10K" : "Under 10K"}</p>
          </div>
          ${weatherSlot("Forecast")}
        </div>

        <div class="map-frame">
          ${mapFrame(r)}
        </div>

        <div class="detail-tools">
          ${saveButton(r)}
          <button class="icon-btn" type="button" data-share="${r.id}" aria-label="Share ${esc(r.name)}">${icon("share")}</button>
          <a class="icon-btn" href="${esc(r.map)}" target="_blank" rel="noopener" aria-label="Open larger map in a new tab">${icon("expand")}</a>
          ${
            r.custom
              ? `<a class="icon-btn" href="#/add/${r.id}" aria-label="Edit ${esc(r.name)}">${icon("edit")}</a>
                 <button class="icon-btn" type="button" data-delete="${r.id}" aria-label="Delete ${esc(r.name)}">${icon("trash")}</button>`
              : ""
          }
        </div>

        ${
          feats.length
            ? `<section class="detail-section">
                <h3>Description</h3>
                <ul class="features">
                  ${feats.map((f) => `<li>${icon(FEATURES[f][1])}${FEATURES[f][0]}</li>`).join("")}
                </ul>
              </section>`
            : ""
        }

        ${r.description ? `<section class="detail-section"><h3>Route Description</h3><p>${esc(r.description)}</p></section>` : ""}
        ${r.surfaces ? `<section class="detail-section"><h3>Surfaces</h3><p>${esc(r.surfaces)}</p></section>` : ""}
        ${r.notes ? `<section class="detail-section"><h3>${r.custom ? "Tips for runners" : "From the group"}</h3><p class="quote">“${esc(r.notes)}”</p></section>` : ""}

        <div class="detail-cta">
          <p class="muted small">Ready to go? Keep time while you follow the route.</p>
          <button class="start-run" type="button" data-start-run="${r.id}">Start<br>Run</button>
        </div>
      </article>

      ${
        r.custom
          ? `<section class="card">
              <h2 class="section-title">Share with the group</h2>
              <p class="muted small">Send this route to RunScape for review. Approved routes are added for everyone, with written directions.</p>
              ${r.submittedAt ? `<p class="note">Sent for review on ${new Date(r.submittedAt).toLocaleDateString(undefined, { month: "long", day: "numeric" })}.</p>` : ""}
              <div class="btn-row">
                <button class="btn btn--primary" type="button" data-submit="${r.id}">${icon("send")}${r.submittedAt ? "Send Again" : "Share with the Group"}</button>
              </div>
            </section>`
          : `<section class="card">
              <details class="disclosure" open>
                <summary>Directions <span class="row small muted" style="gap:6px">${r.directions?.length || 0} steps ${icon("chevron-down")}</span></summary>
                ${directionsList(r)}
                <p class="note">Directions are generated from the route map and OpenStreetMap street names. Use the map as your guide where they differ.</p>
              </details>
            </section>`
      }

      ${r.gpx ? watchCard(r) : ""}

      <div class="btn-row" style="margin-top:0">
        <button class="btn btn--primary" type="button" data-back>Back</button>
        <a class="btn btn--secondary" href="#/map/${r.id}">Map View</a>
      </div>`;
  }

  function watchCard(r) {
    return `<section class="card">
      <h2 class="section-title">Take it on your watch</h2>
      <p class="muted small">Download the route as a GPX file and load it onto your watch for turn-by-turn guidance while you run.</p>
      <a class="btn btn--secondary btn--block" href="${esc(r.gpx)}" download="${esc(r.id)}.gpx">${icon("download")} Download route (GPX)</a>
      <details class="disclosure disclosure--plain">
        <summary>How to add it to your watch ${icon("chevron-down")}</summary>
        <h3 class="small-heading">Garmin</h3>
        <ol class="steps small">
          <li>Open <a href="https://connect.garmin.com/modern/courses" target="_blank" rel="noopener">Garmin Connect</a> on a computer and go to Training &amp; Planning, then Courses.</li>
          <li>Choose Import, pick the GPX file and save it as a running course.</li>
          <li>Tap Send to Device, then sync your watch. Find it under Navigation, then Courses.</li>
        </ol>
        <h3 class="small-heading">Apple Watch</h3>
        <p class="small">The built-in Workout app can't load route files. Open the GPX file in a watch app that supports routes, such as WorkOutDoors or Footpath, then start the route from your watch.</p>
      </details>
    </section>`;
  }

  let mapRouteId = null;

  function mapScreen(id) {
    const r = byId[id] || byId[mapRouteId] || ROUTES[0];
    mapRouteId = r.id;
    return `
      <h1 class="visually-hidden" tabindex="-1">Map view: ${esc(r.name)}</h1>
      <div class="chips chips--on-sky" role="group" aria-label="Choose a route">
        ${ROUTES.map((x) => `<a class="chip" href="#/map/${x.id}" aria-pressed="${x.id === r.id}">${esc(x.label)} · ${esc(x.name)}</a>`).join("")}
      </div>
      <div class="map-full">
        ${mapFrame(r, 'loading="eager"')}
      </div>
      <div class="map-full__bar">
        <div>
          <strong>${esc(r.name)}</strong>
          <span class="muted small">${kmText(r.km)}</span>
        </div>
        <a class="btn btn--primary" href="#/route/${r.id}">Details</a>
      </div>`;
  }

  function runScreen() {
    if (!run) {
      return `
        <section class="card" style="text-align:center">
          <h1 class="section-title" tabindex="-1">No run in progress</h1>
          <p class="muted">Pick a route and tap <strong>Start Run</strong> to keep time.</p>
          <div class="btn-row"><a class="btn btn--primary" href="#/routes">Choose a Route</a></div>
        </section>`;
    }
    const r = byId[run.routeId];
    return `
      <section class="card">
        <p class="eyebrow">${run.paused ? "Paused" : "Running now"}</p>
        <h1 class="route-title" tabindex="-1">${esc(r.name)} · ${esc(r.label)}</h1>
        <p class="run-clock" data-run-clock aria-live="off">${formatClock(runElapsed())}</p>
        <div class="run-stats">
          <div><strong>${kmText(r.km)}</strong><span>Route distance</span></div>
          <div><strong data-run-pace>${formatPace(runElapsed(), r.km)}</strong><span>Pace if you finish now</span></div>
          <div><strong>${run.paused ? "Paused" : "Live"}</strong><span>Status</span></div>
        </div>
        <div class="btn-row">
          <button class="btn btn--secondary" type="button" data-run="pause">${run.paused ? "Resume" : "Pause"}</button>
          <button class="btn btn--primary" type="button" data-run="finish">Finish Run</button>
        </div>
      </section>

      <section class="card card--flush">
        <div class="map-frame" style="border-radius:0">${mapFrame(r)}</div>
      </section>

      <section class="card">
        <details class="disclosure">
          <summary>Directions ${icon("chevron-down")}</summary>
          ${directionsList(r)}
        </details>
      </section>

      <div class="btn-row" style="margin-top:0">
        <button class="btn btn--sun" type="button" data-run="cancel">Cancel My Run</button>
        <a class="btn btn--secondary" href="#/route/${r.id}">Route Details</a>
      </div>`;
  }

  function runDoneScreen() {
    const last = runHistory[0];
    if (!last) return runScreen();
    const r = byId[last.routeId];
    return `
      <section class="card" style="text-align:center">
        <h1 class="greeting" tabindex="-1">Nice run!</h1>
        <div class="check" aria-hidden="true">${icon("check")}</div>
        <p class="section-title">${esc(r?.name || "Route")} · ${esc(r?.label || "")}</p>
        <div class="run-stats">
          <div><strong>${formatClock(last.ms)}</strong><span>Time</span></div>
          <div><strong>${kmText(last.km)}</strong><span>Distance</span></div>
          <div><strong>${formatPace(last.ms, last.km)}</strong><span>Min / km</span></div>
        </div>
        <div class="btn-row">
          <a class="btn btn--primary" href="#/">Home</a>
          <a class="btn btn--secondary" href="#/routes">More Routes</a>
        </div>
      </section>`;
  }

  /* ---------- Custom routes ---------- */

  function parseMapLink(raw) {
    let url;
    try {
      url = new URL(String(raw).trim());
    } catch {
      return null;
    }
    if (url.protocol !== "https:" || !/(^|\.)onthegomap\.com$/.test(url.hostname)) return null;
    if (url.searchParams.has("r2") && !url.searchParams.has("context")) {
      url.searchParams.set("n", "1");
      url.searchParams.set("dm", "1");
      url.searchParams.set("context", "share");
    }
    url.hash = "";
    const metres = Number(url.searchParams.get("d"));
    return { url: url.href, km: metres > 0 ? Math.round(metres / 10) / 100 : null };
  }

  const slugify = (s) =>
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .slice(0, 40) || "route";

  function addScreen(id) {
    const r = id ? byId[id] : null;
    if (id && (!r || !r.custom)) return notFound();
    const v = r || { features: [] };
    return `
      <form class="card form" id="route-form" novalidate>
        <h1 class="section-title" tabindex="-1">${r ? "Edit your route" : "Create a custom route"}</h1>
        <p class="muted small">Plan your route on <a href="https://onthegomap.com" target="_blank" rel="noopener">On The Go Map</a>, tap the share icon, and paste the link here.</p>
        <input type="hidden" name="routeId" value="${esc(v.id || "")}">

        <label class="field">
          <span>On The Go Map link <em>Required</em></span>
          <input type="url" name="map" inputmode="url" placeholder="https://onthegomap.com/…" value="${esc(v.map || "")}" required>
        </label>
        <div class="map-frame" id="add-preview" ${v.map ? "" : "hidden"}>${v.map ? mapFrame(v) : ""}</div>

        <label class="field">
          <span>Route name <em>Required</em></span>
          <input type="text" name="name" maxlength="60" placeholder="e.g. Lambton Park Loop" value="${esc(v.name || "")}" required>
        </label>

        <label class="field">
          <span>Distance in km <em>Required</em></span>
          <input type="number" name="km" min="0.5" max="100" step="0.01" inputmode="decimal" value="${v.km ?? ""}" required>
        </label>

        <fieldset class="field">
          <legend>Features</legend>
          <div class="chips chips--wrap">
            ${Object.entries(FEATURES)
              .map(
                ([key, [label, ic]]) =>
                  `<label class="chip check-chip"><input type="checkbox" name="features" value="${key}" ${v.features?.includes(key) ? "checked" : ""}>${icon(ic)}${label}</label>`
              )
              .join("")}
          </div>
        </fieldset>

        <label class="field">
          <span>Route description</span>
          <textarea name="description" rows="3" maxlength="500" placeholder="Where does it start and end? Any landmarks?">${esc(v.description || "")}</textarea>
        </label>

        <label class="field">
          <span>Surfaces</span>
          <input type="text" name="surfaces" maxlength="200" placeholder="e.g. Paved trail and quiet streets" value="${esc(v.surfaces || "")}">
        </label>

        <label class="field">
          <span>Tips for runners</span>
          <textarea name="notes" rows="2" maxlength="300" placeholder="Hills, water fountains, places to meet…">${esc(v.notes || "")}</textarea>
        </label>

        <label class="field">
          <span>Your name</span>
          <input type="text" name="submittedBy" maxlength="60" autocomplete="name" placeholder="Shown to RunScape if you share this route" value="${esc(v.submittedBy || "")}">
        </label>

        <p class="form-error" id="form-error" role="alert" hidden></p>

        <div class="btn-row">
          <button class="btn btn--secondary" type="button" data-back>Cancel</button>
          <button class="btn btn--primary" type="submit">${r ? "Save Changes" : "Save Route"}</button>
        </div>
        <p class="muted small" style="margin-top:14px">Your route is saved on this device. You can share it with the group from the route page.</p>
      </form>`;
  }

  function onMapLinkInput(input) {
    const form = input.form;
    const parsed = parseMapLink(input.value);
    const preview = document.getElementById("add-preview");
    if (!parsed) {
      preview.hidden = true;
      preview.innerHTML = "";
      return;
    }
    if (preview.dataset.src !== parsed.url) {
      preview.dataset.src = parsed.url;
      preview.innerHTML = mapFrame({ map: parsed.url, name: form.elements.name.value || "new" });
      preview.hidden = false;
    }
    if (parsed.km && (!form.elements.km.value || form.elements.km.dataset.auto)) {
      form.elements.km.value = parsed.km;
      form.elements.km.dataset.auto = "1";
    }
  }

  function saveCustomRoute(form) {
    const data = new FormData(form);
    const errorEl = document.getElementById("form-error");
    const parsed = parseMapLink(data.get("map"));
    const name = String(data.get("name") || "").trim();
    const km = Math.round(Number(data.get("km")) * 100) / 100;

    let error = "";
    let field = null;
    if (!parsed) [error, field] = ["Paste a share link from onthegomap.com.", form.elements.map];
    else if (!name) [error, field] = ["Give your route a name.", form.elements.name];
    else if (!(km >= 0.5 && km <= 100)) [error, field] = ["Enter the distance in kilometres.", form.elements.km];
    if (error) {
      errorEl.textContent = error;
      errorEl.hidden = false;
      field.focus();
      return;
    }

    const existing = byId[data.get("routeId")];
    const route = {
      id: existing?.id || `custom-${slugify(name)}-${Date.now().toString(36)}`,
      name,
      label: `${Math.max(1, Math.round(km))}K`,
      km,
      description: String(data.get("description") || "").trim(),
      surfaces: String(data.get("surfaces") || "").trim(),
      notes: String(data.get("notes") || "").trim(),
      features: data.getAll("features"),
      submittedBy: String(data.get("submittedBy") || "").trim(),
      map: parsed.url,
      custom: true,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    customRoutes = existing ? customRoutes.map((c) => (c.id === route.id ? route : c)) : [...customRoutes, route];
    store.set("custom", customRoutes);
    refreshRoutes();
    toast(existing ? "Route updated" : "Route added");
    location.replace(`#/route/${route.id}`);
  }

  function deleteCustomRoute(id) {
    const r = byId[id];
    if (!r?.custom || !confirm(`Delete “${r.name}” from your routes?`)) return;
    customRoutes = customRoutes.filter((c) => c.id !== id);
    store.set("custom", customRoutes);
    if (saved.delete(id)) store.set("saved", [...saved]);
    if (run?.routeId === id) {
      run = null;
      saveRun();
    }
    refreshRoutes();
    toast("Route deleted");
    location.hash = "#/routes";
  }

  async function submitCustomRoute(id) {
    const r = byId[id];
    if (!r?.custom) return;
    const entry = {
      id: r.id.replace(/^custom-/, "").replace(/-[a-z0-9]+$/, ""),
      name: r.name,
      label: r.label,
      km: r.km,
      ...(r.description && { description: r.description }),
      ...(r.surfaces && { surfaces: r.surfaces }),
      ...(r.notes && { notes: r.notes }),
      ...(r.features.length && { features: r.features }),
      directions: [],
      map: r.map,
    };
    const message = [
      `New route suggestion: ${r.name} (${kmText(r.km)})`,
      `Submitted by: ${r.submittedBy || "not given"}`,
      "",
      "Add this to routes.js:",
      "",
      JSON.stringify(entry, null, 2),
    ].join("\n");

    const markSent = () => {
      customRoutes = customRoutes.map((c) => (c.id === id ? { ...c, submittedAt: new Date().toISOString() } : c));
      store.set("custom", customRoutes);
      refreshRoutes();
      render();
    };

    if (SUBMIT_ENDPOINT) {
      try {
        const res = await fetch(SUBMIT_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ _subject: `RunScape route: ${r.name}`, name: r.submittedBy, route: r.name, message }),
        });
        if (!res.ok) throw new Error(res.status);
        markSent();
        toast("Sent for review. Thank you!");
        return;
      } catch {
        toast("Couldn't send. Opening email instead…");
      }
    }
    location.href = `mailto:${SUBMIT_EMAIL}?subject=${encodeURIComponent(`RunScape route: ${r.name}`)}&body=${encodeURIComponent(message)}`;
    markSent();
  }

  function aboutScreen() {
    return `
      <section class="card" style="text-align:center">
        <span class="logo" style="width:150px;color:var(--ink)" aria-hidden="true"></span>
        <h1 class="greeting" tabindex="-1" style="color:var(--teal);font-weight:600">RunScape</h1>
        <p class="muted">Discover. Connect. Run.</p>
      </section>
      <section class="card prose">
        <h2 class="section-title">About</h2>
        <p>A collection of routes used by a local group of runners in Etobicoke, Ontario, Canada.</p>
        <p>Maps were created by community members using <a href="https://onthegomap.com" target="_blank" rel="noopener">onthegomap.com</a>, which uses data from <a href="https://www.openstreetmap.org/about" target="_blank" rel="noopener">OpenStreetMap</a>. Distances are approximate, and routes may not be suitable for public use.</p>
        <p>Weather from <a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a>.</p>
      </section>
      <section class="card prose small">
        <p>Created by Lisa Raposa Millar with contributions from the Kingsway Running Group 👟</p>
        <p><a href="https://onthegomap.com/terms/#permitted-and-prohibited-uses" target="_blank" rel="noopener">Terms of Service – On The Go Map</a><br>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap copyright</a></p>
        <p class="muted">© 2024–2026 Lisa Raposa Millar. All rights reserved.</p>
      </section>`;
  }

  function notFound() {
    return `
      <section class="card" style="text-align:center">
        <h1 class="section-title" tabindex="-1">Route not found</h1>
        <p class="muted">That route may have moved.</p>
        <div class="btn-row"><a class="btn btn--primary" href="#/routes">See All Routes</a></div>
      </section>`;
  }

  /* ---------- Router ---------- */

  const SCREENS = [
    [/^\/$/, "Home", "home", homeScreen],
    [/^\/routes$/, "My Routes", "routes", () => listScreen(false)],
    [/^\/saved$/, "Saved Routes", "saved", () => listScreen(true)],
    [/^\/route\/([\w-]+)$/, "Route Details", "routes", detailScreen],
    [/^\/map(?:\/([\w-]+))?$/, "Map View", "map", mapScreen],
    [/^\/run\/done$/, "Run Complete", null, runDoneScreen],
    [/^\/run$/, "My Run", null, runScreen],
    [/^\/add$/, "Add a Route", "routes", () => addScreen()],
    [/^\/add\/([\w-]+)$/, "Edit Route", "routes", addScreen],
    [/^\/weather(?:\/(\d{4}-\d{2}-\d{2}))?$/, "Weather", "home", weatherScreen],
    [/^\/about$/, "About", null, aboutScreen],
  ];

  const FOOTER = `<footer class="app-footer">App design by Lisa Raposa Millar © 2026<br>All rights reserved.</footer>`;

  const currentPath = () => location.hash.replace(/^#/, "") || "/";
  let depth = 0;

  function render() {
    const path = currentPath();
    let match = null;
    const screen = SCREENS.find(([re]) => (match = path.match(re))) || null;
    if (!screen) {
      location.replace("#/");
      return;
    }
    const [, title, tab, fn] = screen;

    const update = () => {
      view.classList.toggle("view--map", tab === "map");
      view.innerHTML = fn(...match.slice(1)) + (tab === "map" ? "" : FOOTER);
      titleEl.textContent = title;
      document.title = title === "Home" ? "RunScape" : `${title} · RunScape`;
      document.querySelectorAll("[data-tab]").forEach((a) => {
        if (a.dataset.tab === tab) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      });
      document.querySelectorAll(".drawer nav a").forEach((a) => {
        if (a.getAttribute("href") === "#" + path) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      });
      view.scrollTop = 0;
      view.querySelector('.chips a[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
      renderList();
      fillWeather();
      updateRunUI();
    };

    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.startViewTransition(update);
    } else {
      update();
    }
  }

  window.addEventListener("hashchange", () => {
    depth++;
    closeMenu();
    render();
    const heading = view.querySelector("h1[tabindex]");
    if (heading) heading.focus({ preventScroll: true });
  });

  /* ---------- Events ---------- */

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button, a");
    if (!t) return;

    if (t.dataset.save) {
      e.preventDefault();
      e.stopPropagation();
      toggleSaved(t.dataset.save);
    } else if (t.dataset.filter) {
      listFilter = t.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((c) => c.setAttribute("aria-pressed", c === t));
      renderList();
    } else if (t.dataset.delete) {
      deleteCustomRoute(t.dataset.delete);
    } else if (t.dataset.submit) {
      submitCustomRoute(t.dataset.submit);
    } else if (t.dataset.removeRun) {
      removeRun(Number(t.dataset.removeRun));
    } else if ("clearRuns" in t.dataset) {
      clearRuns();
    } else if (t.dataset.share) {
      shareRoute(byId[t.dataset.share]);
    } else if (t.dataset.startRun) {
      startRun(t.dataset.startRun);
    } else if (t.dataset.run === "pause") {
      togglePause();
    } else if (t.dataset.run === "finish") {
      finishRun();
    } else if (t.dataset.run === "cancel") {
      cancelRun();
    } else if ("back" in t.dataset) {
      if (depth > 0) history.back();
      else location.hash = "#/routes";
    } else if ("menuOpen" in t.dataset) {
      openMenu();
    } else if ("menuClose" in t.dataset) {
      closeMenu();
    }
  });

  document.addEventListener("input", (e) => {
    if (e.target.id === "route-search") {
      listQuery = e.target.value;
      renderList();
    } else if (e.target.form?.id === "route-form") {
      if (e.target.name === "map") onMapLinkInput(e.target);
      if (e.target.name === "km") delete e.target.dataset.auto;
      document.getElementById("form-error").hidden = true;
    }
  });

  document.addEventListener("submit", (e) => {
    if (e.target.id === "route-form") {
      e.preventDefault();
      saveCustomRoute(e.target);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && app.classList.contains("menu-open")) closeMenu();
  });

  async function shareRoute(r) {
    const url = `${location.origin}${location.pathname}#/route/${r.id}`;
    const data = { title: `${r.name} · ${r.label} | RunScape`, text: `Run the ${r.name} (${kmText(r.km)}) with me!`, url };
    if (navigator.share) {
      try {
        await navigator.share(data);
      } catch {
        /* user dismissed the share sheet */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      prompt("Copy this link:", url);
    }
  }

  /* ---------- Menu drawer ---------- */

  const drawer = document.getElementById("drawer");
  const menuButton = document.querySelector("[data-menu-open]");

  function openMenu() {
    app.classList.add("menu-open");
    drawer.removeAttribute("inert");
    menuButton.setAttribute("aria-expanded", "true");
    drawer.querySelector("nav a").focus();
  }

  function closeMenu() {
    if (!app.classList.contains("menu-open")) return;
    app.classList.remove("menu-open");
    drawer.setAttribute("inert", "");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.focus({ preventScroll: true });
  }

  /* ---------- Splash ---------- */

  function splash() {
    const el = document.getElementById("splash");
    if (sessionStorage.getItem("runscape:splash")) {
      el.remove();
      return;
    }
    sessionStorage.setItem("runscape:splash", "1");
    const word = el.querySelector(".splash__word");
    const pauseBtn = el.querySelector('[data-splash="pause"]');
    const frames = ["Discover.", "Discover..", "Discover...", "Connect.", "Connect..", "Connect...", "Run.", "Run..", "Run..."];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behind = [...el.parentElement.children].filter((c) => c !== el && c !== toastEl && !c.inert);
    behind.forEach((c) => (c.inert = true));
    let i = 0;
    let timer = null;
    let paused = false;

    const play = () => {
      timer = reduced
        ? setTimeout(done, 1500)
        : setInterval(() => {
            i++;
            if (i > frames.length) return done();
            if (i < frames.length) word.textContent = frames[i];
          }, 750);
    };
    const stop = () => {
      clearInterval(timer);
      clearTimeout(timer);
    };
    const togglePause = () => {
      paused = !paused;
      if (paused) stop();
      else play();
      el.classList.toggle("is-paused", paused);
      pauseBtn.querySelector("use").setAttribute("href", paused ? "#i-play" : "#i-pause");
      pauseBtn.querySelector("span").textContent = paused ? "Play" : "Pause";
    };
    const onKey = (e) => {
      if (e.key === "Escape") done();
    };
    function done() {
      stop();
      document.removeEventListener("keydown", onKey);
      const hadFocus = el.contains(document.activeElement);
      behind.forEach((c) => (c.inert = false));
      el.classList.add("is-done");
      if (hadFocus) view.querySelector("h1")?.focus({ preventScroll: true });
      setTimeout(() => el.remove(), 600);
    }

    el.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-splash]");
      if (btn?.dataset.splash === "pause") togglePause();
      else if (!paused || btn) done();
    });
    document.addEventListener("keydown", onKey);
    play();
  }

  splash();
  render();
})();
