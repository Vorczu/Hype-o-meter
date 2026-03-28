(() => {
  "use strict";

  const RANGE_MIN = 0;
  const DEFAULT_RANGE_MAX = 100;
  const ANGLE_MIN = -120;
  const ANGLE_MAX = 120;
  const WINDOW_MS = 60_000;
  const UI_REFRESH_MS = 250;

  const GAUGE_CENTER_X = 350;
  const GAUGE_CENTER_Y = 290;
  const ARC_RADIUS = 210;
  const BACKGROUND_RADIUS = ARC_RADIUS - 12;
  const DEFAULT_GAUGE_BAR_COLORS = ["#4fb8ff", "#ffd15a", "#ff5e6a"];
  const DEFAULT_GAUGE_BAR_BLUR_PX = 4;
  const MODE_MATCHES = "matches";
  const MODE_MESSAGES = "messages";
  const TOKEN_EDGE_REGEX = resolveTokenEdgeRegex();
  const hitEvents = [];

  let twitchClient = null;

  let targetGaugeAngle = ANGLE_MIN;
  let animatedGaugeAngle = targetGaugeAngle;

  let gaugeValue = 0;
  let gaugeNeedleValue = 0;

  const ui = {
    scaleLayer: document.getElementById("scaleLayer"),
    arcTrack: document.getElementById("arcTrack"),
    arcActive: document.getElementById("arcActive"),
    gaugeBackgroundImage: document.getElementById("gaugeBackgroundImage"),
    gaugeBackgroundShade: document.getElementById("gaugeBackgroundShade"),
    gaugeBackgroundClipPath: document.getElementById("gaugeBackgroundClipPath"),
    gaugeSvg: document.getElementById("gaugeSvg"),
    needleGroup: document.getElementById("needleGroup"),
  };

  const config = normalizeConfig(window.HYPE_CONFIG);
  const matchers = buildMatchers(config);

  initGaugeVisuals();
  renderStaticUI();
  startNeedleAnimation();
  startUIUpdateLoop();

  if (config.errors.length > 0) {
    showConfigNotice(config.errors.join(" "));
  }

  if (!config.channel) {
    showConfigNotice(
      "Brak poprawnego HYPE_CONFIG.channel. Nasłuch czatu jest wyłączony.",
    );
    return;
  }

  connectToTwitch();

  function normalizeConfig(rawConfig) {
    const safeConfig =
      rawConfig && typeof rawConfig === "object" ? rawConfig : {};

    const errors = [];

    const channelRaw =
      typeof safeConfig.channel === "string" ? safeConfig.channel.trim() : "";
    const channel = channelRaw.replace(/^#/, "");

    if (!channel) {
      errors.push("Brak poprawnego HYPE_CONFIG.channel w config.js.");
    }

    const emotes = Array.isArray(safeConfig.emotes)
      ? safeConfig.emotes
          .filter((item) => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
      : [];

    const keywords = Array.isArray(safeConfig.keywords)
      ? safeConfig.keywords
          .filter((item) => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
      : [];

    const hitMultiplierRaw = Number(safeConfig.hitMultiplier);
    const hitMultiplier =
      Number.isFinite(hitMultiplierRaw) && hitMultiplierRaw > 0
        ? hitMultiplierRaw
        : 1;

    const gaugeBackgroundImage =
      typeof safeConfig.gaugeBackgroundImage === "string"
        ? safeConfig.gaugeBackgroundImage.trim()
        : "";
    const gaugeBackgroundOpacityRaw = Number(safeConfig.gaugeBackgroundOpacity);
    const gaugeBackgroundOpacity = Number.isFinite(gaugeBackgroundOpacityRaw)
      ? clamp(gaugeBackgroundOpacityRaw, 0, 1)
      : 0.35;
    const gaugeBarColors = normalizeGaugeBarColors(
      safeConfig.gaugeBarColors,
      errors,
    );
    const gaugeBarBlurPxRaw = Number(safeConfig.gaugeBarBlurPx);
    const gaugeBarBlurPx =
      Number.isFinite(gaugeBarBlurPxRaw) && gaugeBarBlurPxRaw >= 0
        ? clamp(gaugeBarBlurPxRaw, 0, 40)
        : DEFAULT_GAUGE_BAR_BLUR_PX;
    const gaugeMaxValueRaw = Number(safeConfig.gaugeMaxValue);
    const flooredGaugeMaxValue = Number.isFinite(gaugeMaxValueRaw)
      ? Math.floor(gaugeMaxValueRaw)
      : NaN;
    const gaugeMaxValue =
      Number.isFinite(flooredGaugeMaxValue) && flooredGaugeMaxValue >= 1
        ? flooredGaugeMaxValue
        : DEFAULT_RANGE_MAX;
    const modeRaw =
      typeof safeConfig.hypeMode === "string"
        ? safeConfig.hypeMode.trim().toLowerCase()
        : MODE_MATCHES;
    const hypeMode = modeRaw === MODE_MESSAGES ? MODE_MESSAGES : MODE_MATCHES;

    if (hypeMode === MODE_MATCHES && !Array.isArray(safeConfig.emotes)) {
      errors.push("HYPE_CONFIG.emotes nie jest tablicą. Używam pustej listy.");
    }

    if (hypeMode === MODE_MATCHES && !Array.isArray(safeConfig.keywords)) {
      errors.push(
        "HYPE_CONFIG.keywords nie jest tablicą. Używam pustej listy.",
      );
    }

    if (
      safeConfig.hitMultiplier !== undefined &&
      (!Number.isFinite(hitMultiplierRaw) || hitMultiplierRaw <= 0)
    ) {
      errors.push("HYPE_CONFIG.hitMultiplier musi być liczbą > 0. Używam 1.");
    }

    if (
      safeConfig.gaugeBackgroundImage !== undefined &&
      typeof safeConfig.gaugeBackgroundImage !== "string"
    ) {
      errors.push(
        "HYPE_CONFIG.gaugeBackgroundImage musi być stringiem. Pomijam tło.",
      );
    }

    if (
      safeConfig.gaugeBackgroundOpacity !== undefined &&
      !Number.isFinite(gaugeBackgroundOpacityRaw)
    ) {
      errors.push(
        "HYPE_CONFIG.gaugeBackgroundOpacity musi być liczbą 0..1. Używam 0.35.",
      );
    }

    if (
      safeConfig.gaugeBarBlurPx !== undefined &&
      (!Number.isFinite(gaugeBarBlurPxRaw) || gaugeBarBlurPxRaw < 0)
    ) {
      errors.push(
        `HYPE_CONFIG.gaugeBarBlurPx musi być liczbą >= 0. Używam ${DEFAULT_GAUGE_BAR_BLUR_PX}.`,
      );
    }

    if (
      safeConfig.gaugeMaxValue !== undefined &&
      (!Number.isFinite(flooredGaugeMaxValue) ||
        flooredGaugeMaxValue < 1 ||
        !Number.isInteger(gaugeMaxValueRaw))
    ) {
      errors.push(
        `HYPE_CONFIG.gaugeMaxValue musi być liczbą całkowitą > 0. Używam ${DEFAULT_RANGE_MAX}.`,
      );
    }

    if (
      safeConfig.hypeMode !== undefined &&
      modeRaw !== MODE_MATCHES &&
      modeRaw !== MODE_MESSAGES
    ) {
      errors.push(
        `HYPE_CONFIG.hypeMode musi być "${MODE_MATCHES}" albo "${MODE_MESSAGES}". Używam "${MODE_MATCHES}".`,
      );
    }

    return {
      channel,
      hypeMode,
      emotes,
      keywords,
      hitMultiplier,
      gaugeBackgroundImage,
      gaugeBackgroundOpacity,
      gaugeBarColors,
      gaugeBarBlurPx,
      gaugeMaxValue,
      errors,
    };
  }

  function buildMatchers(validConfig) {
    const emoteMatchers = validConfig.emotes.map((emote) => ({
      original: emote,
      lower: emote.toLowerCase(),
    }));

    const keywordMatchers = validConfig.keywords.map((keyword) => {
      const normalized = keyword.toLowerCase();
      const isPhrase = /\s/.test(normalized);

      return {
        original: keyword,
        lower: normalized,
        isPhrase,
      };
    });

    return {
      emoteMatchers,
      keywordMatchers,
    };
  }

  function connectToTwitch() {
    if (!window.tmi || !window.tmi.Client) {
      showConfigNotice(
        "Nie znaleziono biblioteki tmi.js. Sprawdź tag <script> w index.html.",
      );
      return;
    }

    const channelWithHash = `#${config.channel}`;

    twitchClient = new window.tmi.Client({
      connection: {
        secure: true,
        reconnect: true,
      },
      channels: [channelWithHash],
    });

    twitchClient.on("message", (_channel, _tags, message, self) => {
      if (self || typeof message !== "string") {
        return;
      }

      if (config.hypeMode === MODE_MESSAGES) {
        registerHits(1);
        return;
      }

      const matchResult = extractMatches(message);

      if (matchResult.count > 0) {
        registerHits(matchResult.count);
      }
    });

    twitchClient.connect().catch((error) => {
      showConfigNotice(`Błąd połączenia z czatem Twitch: ${String(error)}`);
    });
  }

  function extractMatches(message) {
    const lowerMessage = message.toLowerCase();
    const tokens = tokenizeMessage(lowerMessage);

    let count = 0;
    const detected = [];

    for (const emote of matchers.emoteMatchers) {
      let localCount = 0;

      for (const token of tokens) {
        if (token === emote.lower) {
          localCount += 1;
        }
      }

      if (localCount > 0) {
        count += localCount;
        detected.push(`${emote.original} x${localCount}`);
      }
    }

    for (const keyword of matchers.keywordMatchers) {
      const localCount = keyword.isPhrase
        ? countLiteralOccurrences(lowerMessage, keyword.lower)
        : countTokenOccurrences(tokens, keyword.lower);

      if (localCount > 0) {
        count += localCount;
        detected.push(`${keyword.original} x${localCount}`);
      }
    }

    return {
      count,
      tokens: detected,
    };
  }

  function registerHits(matchesCount) {
    const now = Date.now();
    const weightedHits = Math.max(0, matchesCount * config.hitMultiplier);

    if (weightedHits > 0) {
      hitEvents.push({
        timestamp: now,
        weight: weightedHits,
      });
    }
  }

  function pruneOldHits(now = Date.now()) {
    const cutoff = now - WINDOW_MS;

    while (hitEvents.length > 0 && hitEvents[0].timestamp < cutoff) {
      hitEvents.shift();
    }
  }

  function getHitsPerMinute() {
    pruneOldHits();

    let total = 0;
    for (const event of hitEvents) {
      total += event.weight;
    }

    return total;
  }

  function updateGauge(value) {
    const clamped = clamp(value, RANGE_MIN, config.gaugeMaxValue);

    gaugeValue = clamped;
  }

  function renderStaticUI() {
    updateGauge(0);
  }

  function startUIUpdateLoop() {
    window.setInterval(() => {
      const hitsPerMinute = getHitsPerMinute();
      updateGauge(hitsPerMinute);
      updateArcProgress(gaugeValue);
    }, UI_REFRESH_MS);
  }

  function startNeedleAnimation() {
    const animate = (timeMs) => {
      const smoothing = 0.15;
      const jitterAmplitude = getNeedleJitterAmplitude(gaugeValue);
      const jitterOffset = getNeedleJitterOffset(timeMs, jitterAmplitude);

      gaugeNeedleValue = clamp(
        gaugeValue + jitterOffset,
        RANGE_MIN,
        config.gaugeMaxValue,
      );
      targetGaugeAngle = valueToAngle(gaugeNeedleValue);
      animatedGaugeAngle += (targetGaugeAngle - animatedGaugeAngle) * smoothing;

      ui.needleGroup.setAttribute(
        "transform",
        `rotate(${animatedGaugeAngle} ${GAUGE_CENTER_X} ${GAUGE_CENTER_Y})`,
      );

      requestAnimationFrame(animate);
    };

    requestAnimationFrame(animate);
  }

  function initGaugeVisuals() {
    const defs = document.querySelector("#gaugeSvg defs");
    if (defs) {
      applyGaugeBarVisualConfig(defs);
    }

    const arcPath = describeArc(
      GAUGE_CENTER_X,
      GAUGE_CENTER_Y,
      ARC_RADIUS,
      ANGLE_MIN,
      ANGLE_MAX,
    );
    ui.arcTrack.setAttribute("d", arcPath);
    ui.arcActive.setAttribute("d", arcPath);
    applyGaugeBackground();

    ui.scaleLayer.innerHTML = "";

    const majorScaleValues = buildMajorScaleValues(config.gaugeMaxValue);
    const minorScaleValues = buildMinorScaleValues(majorScaleValues);

    for (const value of minorScaleValues) {
      const angle = valueToAngle(value);
      const lineStart = pointOnCircle(
        GAUGE_CENTER_X,
        GAUGE_CENTER_Y,
        ARC_RADIUS - 18,
        angle,
      );
      const lineEnd = pointOnCircle(
        GAUGE_CENTER_X,
        GAUGE_CENTER_Y,
        ARC_RADIUS + 4,
        angle,
      );
      const tick = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line",
      );
      tick.setAttribute("x1", lineStart.x.toFixed(2));
      tick.setAttribute("y1", lineStart.y.toFixed(2));
      tick.setAttribute("x2", lineEnd.x.toFixed(2));
      tick.setAttribute("y2", lineEnd.y.toFixed(2));
      tick.setAttribute("class", "scale-tick minor");
      ui.scaleLayer.appendChild(tick);
    }

    for (const value of majorScaleValues) {
      const angle = valueToAngle(value);
      const lineStart = pointOnCircle(
        GAUGE_CENTER_X,
        GAUGE_CENTER_Y,
        ARC_RADIUS - 26,
        angle,
      );
      const lineEnd = pointOnCircle(
        GAUGE_CENTER_X,
        GAUGE_CENTER_Y,
        ARC_RADIUS + 4,
        angle,
      );

      const tick = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "line",
      );
      tick.setAttribute("x1", lineStart.x.toFixed(2));
      tick.setAttribute("y1", lineStart.y.toFixed(2));
      tick.setAttribute("x2", lineEnd.x.toFixed(2));
      tick.setAttribute("y2", lineEnd.y.toFixed(2));
      tick.setAttribute("class", "scale-tick");
      ui.scaleLayer.appendChild(tick);

      const labelPoint = pointOnCircle(
        GAUGE_CENTER_X,
        GAUGE_CENTER_Y,
        ARC_RADIUS + 34,
        angle,
      );
      const label = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "text",
      );
      label.setAttribute("x", labelPoint.x.toFixed(2));
      label.setAttribute("y", labelPoint.y.toFixed(2));
      label.setAttribute("class", "scale-label");
      label.textContent = formatScaleLabel(value);
      ui.scaleLayer.appendChild(label);
    }

    updateArcProgress(0);
  }

  function applyGaugeBackground() {
    const clipPath = describeCirclePath(
      GAUGE_CENTER_X,
      GAUGE_CENTER_Y,
      BACKGROUND_RADIUS,
    );

    ui.gaugeBackgroundClipPath.setAttribute("d", clipPath);
    ui.gaugeBackgroundShade.setAttribute("d", clipPath);

    if (!config.gaugeBackgroundImage) {
      ui.gaugeBackgroundImage.classList.add("hidden");
      ui.gaugeBackgroundShade.classList.add("hidden");
      return;
    }

    const imageBoxSize = BACKGROUND_RADIUS * 2;
    const imageBoxX = GAUGE_CENTER_X - BACKGROUND_RADIUS;
    const imageBoxY = GAUGE_CENTER_Y - BACKGROUND_RADIUS;

    ui.gaugeBackgroundImage.setAttribute("href", config.gaugeBackgroundImage);
    ui.gaugeBackgroundImage.setAttribute("x", imageBoxX.toFixed(2));
    ui.gaugeBackgroundImage.setAttribute("y", imageBoxY.toFixed(2));
    ui.gaugeBackgroundImage.setAttribute("width", imageBoxSize.toFixed(2));
    ui.gaugeBackgroundImage.setAttribute("height", imageBoxSize.toFixed(2));
    ui.gaugeBackgroundImage.onerror = () => {
      showConfigNotice(
        `Nie udało się wczytać obrazu tła: ${config.gaugeBackgroundImage}`,
      );
      ui.gaugeBackgroundImage.classList.add("hidden");
      ui.gaugeBackgroundShade.classList.add("hidden");
    };
    ui.gaugeBackgroundImage.style.opacity = String(
      config.gaugeBackgroundOpacity,
    );
    ui.gaugeBackgroundImage.classList.remove("hidden");

    const shadeOpacity = clamp(
      0.22 - config.gaugeBackgroundOpacity * 0.12,
      0.08,
      0.22,
    );
    ui.gaugeBackgroundShade.style.opacity = String(shadeOpacity);
    ui.gaugeBackgroundShade.classList.remove("hidden");
  }

  function updateArcProgress(value) {
    const fraction =
      (clamp(value, RANGE_MIN, config.gaugeMaxValue) - RANGE_MIN) /
      (config.gaugeMaxValue - RANGE_MIN);
    const clampedFraction = clamp(fraction, 0, 1);

    const trackLength = ui.arcActive.getTotalLength();
    ui.arcActive.style.strokeDasharray = `${trackLength.toFixed(2)} ${trackLength.toFixed(2)}`;
    ui.arcActive.style.strokeDashoffset = (
      trackLength *
      (1 - clampedFraction)
    ).toFixed(2);
  }

  function showConfigNotice(message) {
    console.warn(`[Hype Meter] ${message}`);
  }

  function applyGaugeBarVisualConfig(defsElement) {
    upsertGaugeGradient(defsElement, config.gaugeBarColors);

    const blurNode = defsElement.querySelector("#softGlow feGaussianBlur");
    if (blurNode) {
      blurNode.setAttribute("stdDeviation", String(config.gaugeBarBlurPx));
    }
  }

  function upsertGaugeGradient(defsElement, colors) {
    let gradient = defsElement.querySelector("#accentGradient");

    if (!gradient) {
      gradient = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "linearGradient",
      );
      gradient.setAttribute("id", "accentGradient");
      gradient.setAttribute("x1", "0%");
      gradient.setAttribute("y1", "0%");
      gradient.setAttribute("x2", "100%");
      gradient.setAttribute("y2", "0%");
      defsElement.appendChild(gradient);
    }

    gradient.innerHTML = "";

    colors.forEach((color, index) => {
      const stop = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "stop",
      );
      const offset =
        colors.length === 1 ? 0 : (index / (colors.length - 1)) * 100;
      stop.setAttribute("offset", `${offset}%`);
      stop.setAttribute("stop-color", color);
      gradient.appendChild(stop);
    });
  }

  function valueToAngle(value) {
    const normalized = (value - RANGE_MIN) / (config.gaugeMaxValue - RANGE_MIN);
    return ANGLE_MIN + normalized * (ANGLE_MAX - ANGLE_MIN);
  }

  function pointOnCircle(centerX, centerY, radius, angleDeg) {
    const angleRad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: centerX + radius * Math.cos(angleRad),
      y: centerY + radius * Math.sin(angleRad),
    };
  }

  function describeArc(centerX, centerY, radius, startAngle, endAngle) {
    const start = pointOnCircle(centerX, centerY, radius, startAngle);
    const end = pointOnCircle(centerX, centerY, radius, endAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";

    return [
      "M",
      start.x.toFixed(2),
      start.y.toFixed(2),
      "A",
      radius,
      radius,
      0,
      largeArcFlag,
      1,
      end.x.toFixed(2),
      end.y.toFixed(2),
    ].join(" ");
  }

  function describeCirclePath(centerX, centerY, radius) {
    const leftX = (centerX - radius).toFixed(2);
    const rightX = (centerX + radius).toFixed(2);
    const centerYText = centerY.toFixed(2);

    return [
      "M",
      leftX,
      centerYText,
      "A",
      radius,
      radius,
      0,
      1,
      0,
      rightX,
      centerYText,
      "A",
      radius,
      radius,
      0,
      1,
      0,
      leftX,
      centerYText,
      "Z",
    ].join(" ");
  }

  function tokenizeMessage(message) {
    return message
      .split(/\s+/)
      .map((token) => token.replace(TOKEN_EDGE_REGEX, ""))
      .filter(Boolean)
      .map((token) => token.toLowerCase());
  }

  function resolveTokenEdgeRegex() {
    try {
      return /^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu;
    } catch {
      return /^[^\w]+|[^\w]+$/g;
    }
  }

  function countTokenOccurrences(tokens, target) {
    let hits = 0;

    for (const token of tokens) {
      if (token === target) {
        hits += 1;
      }
    }

    return hits;
  }

  function countLiteralOccurrences(haystack, needle) {
    if (!needle) {
      return 0;
    }

    let count = 0;
    let startIndex = 0;

    while (startIndex < haystack.length) {
      const foundIndex = haystack.indexOf(needle, startIndex);

      if (foundIndex === -1) {
        break;
      }

      count += 1;
      startIndex = foundIndex + needle.length;
    }

    return count;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normalizeGaugeBarColors(rawColors, errors) {
    if (rawColors === undefined) {
      return [...DEFAULT_GAUGE_BAR_COLORS];
    }

    if (!Array.isArray(rawColors)) {
      errors.push(
        "HYPE_CONFIG.gaugeBarColors musi być tablicą kolorów CSS. Używam domyślnych.",
      );
      return [...DEFAULT_GAUGE_BAR_COLORS];
    }

    const parsedColors = rawColors
      .filter((color) => typeof color === "string")
      .map((color) => color.trim())
      .filter(Boolean);

    if (parsedColors.length < 2) {
      errors.push(
        "HYPE_CONFIG.gaugeBarColors wymaga co najmniej 2 kolorów. Używam domyślnych.",
      );
      return [...DEFAULT_GAUGE_BAR_COLORS];
    }

    return parsedColors.slice(0, 8);
  }

  function getNeedleJitterAmplitude(value) {
    const threshold20 = config.gaugeMaxValue * 0.2;
    const threshold40 = config.gaugeMaxValue * 0.4;
    const threshold80 = config.gaugeMaxValue * 0.8;

    if (value > threshold80) {
      return 6;
    }

    if (value > threshold40) {
      return 3;
    }

    if (value > threshold20) {
      return 1;
    }

    return 0;
  }

  function getNeedleJitterOffset(timeMs, amplitude) {
    if (amplitude <= 0) {
      return 0;
    }

    const time = timeMs / 1000;
    const waveA = Math.sin(time * 15);
    const waveB = Math.sin(time * 27 + 1.4) * 0.55;
    const normalized = (waveA + waveB) / 1.55;

    return normalized * amplitude;
  }

  function buildMajorScaleValues(maxValue) {
    const majorValues = [RANGE_MIN];

    if (maxValue <= RANGE_MIN) {
      return majorValues;
    }

    const targetSegments = 6;
    const rawStep = maxValue / targetSegments;
    const step = getNiceStep(rawStep);

    let current = step;
    while (current < maxValue) {
      majorValues.push(roundScaleValue(current));
      current += step;
    }

    if (majorValues[majorValues.length - 1] !== maxValue) {
      majorValues.push(maxValue);
    }

    return deduplicateSortedValues(majorValues);
  }

  function buildMinorScaleValues(majorValues) {
    const minorValues = [];

    for (let index = 0; index < majorValues.length - 1; index += 1) {
      const start = majorValues[index];
      const end = majorValues[index + 1];
      const middle = roundScaleValue(start + (end - start) / 2);

      if (middle > start && middle < end) {
        minorValues.push(middle);
      }
    }

    return deduplicateSortedValues(minorValues);
  }

  function getNiceStep(rawStep) {
    if (rawStep <= 0) {
      return 1;
    }

    const power = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const normalized = rawStep / power;

    if (normalized <= 1) {
      return 1 * power;
    }

    if (normalized <= 2) {
      return 2 * power;
    }

    if (normalized <= 5) {
      return 5 * power;
    }

    return 10 * power;
  }

  function roundScaleValue(value) {
    return Number(value.toFixed(4));
  }

  function deduplicateSortedValues(values) {
    const unique = [];

    for (const value of values) {
      if (
        unique.length === 0 ||
        Math.abs(unique[unique.length - 1] - value) > 0.0001
      ) {
        unique.push(value);
      }
    }

    return unique;
  }

  function formatScaleLabel(value) {
    if (Number.isInteger(value)) {
      return String(value);
    }

    return String(value).replace(/\.?0+$/, "");
  }
})();
