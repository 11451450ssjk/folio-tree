const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const TAU = Math.PI * 2;
const CARD_ASPECT = 0.845;

const ui = {
  app: $("#app"),
  stage: $("#stage"),
  fileInput: $("#fileInput"),
  editLayer: $("#editLayer"),
  profileButton: $("#profileButton"),
  cardShell: $("#cardShell"),
  photoCanvas: $("#photoCanvas"),
  paperBack: $("#paperBack"),
  toInput: $("#toInput"),
  messageInput: $("#messageInput"),
  fromInput: $("#fromInput"),
  underCard: $("#underCard"),
  turnButton: $("#turnButton"),
  breakButton: $("#breakButton"),
  doneButton: $("#doneButton"),
  toolsDock: $("#toolsDock"),
  ownPhotoButton: $("#ownPhotoButton"),
  ownPhotoThumb: $("#ownPhotoThumb"),
  ownPhotoAdd: $("#ownPhotoAdd"),
  editCredit: $("#editCredit"),
  resultLayer: $("#resultLayer"),
  resultActions: $("#resultActions"),
  manualLinkWrap: $("#manualLinkWrap"),
  manualLink: $("#manualLink"),
  noteMessage: $("#noteMessage"),
  errorMessage: $("#errorMessage"),
  waiting: $("#waiting"),
  missingPanel: $("#missingPanel"),
  missingText: $("#missingText"),
};

const SAMPLE_DEFS = [
  {
    id: "leaves",
    name: "绿叶",
    front: "./assets/samples/leaves-front.png",
    back: "./assets/leaves-back.png",
    paper: "leaves",
    palette: ["#214734", "#326347", "#4f8057", "#78a36e", "#a5c18d", "#d9e2c4", "#8caf73"],
  },
  {
    id: "petals",
    name: "粉樱",
    front: "./assets/samples/petals-front.png",
    back: "./assets/petals-back.png",
    paper: "petals",
    palette: ["#7c2442", "#a43157", "#c84f73", "#e27b95", "#efadbd", "#f7d9dc", "#dc6687"],
  },
  {
    id: "ginkgo",
    name: "银杏",
    front: "./assets/samples/ginkgo-front.png",
    back: "./assets/ginkgo-back.png",
    paper: "ginkgo",
    palette: ["#8a431e", "#b56823", "#d28a2a", "#e7ad3e", "#f3c95d", "#f7e49a", "#d49839"],
  },
  {
    id: "maple",
    name: "枫红",
    front: "./assets/samples/maple-front.png",
    back: "./assets/maple-back.png",
    paper: "maple",
    palette: ["#88271d", "#b13224", "#d34a2e", "#e96b35", "#f29743", "#f5c25c", "#dc5d34"],
  },
  {
    id: "snow",
    name: "雪林",
    front: "./assets/samples/snow.png",
    back: "",
    paper: "plain",
    palette: ["#29495b", "#416e83", "#5f91aa", "#82b0c2", "#b1ced7", "#e1e7e5", "#6f9db1"],
  },
  {
    id: "wave",
    name: "海浪",
    front: "./assets/samples/wave.png",
    back: "",
    paper: "plain",
    palette: ["#17465f", "#246c89", "#368fae", "#59adc7", "#8bc9da", "#d6e7e8", "#4b9fbe"],
  },
];

const state = {
  phase: "loading",
  role: "sender",
  cardId: "",
  sample: "leaves",
  side: "front",
  writing: false,
  photoCanvas: null,
  photoDataUrl: "",
  photoThumb: "",
  grid: null,
  palette: SAMPLE_DEFS[0].palette.slice(),
  paper: "leaves",
  paperBack: "",
  to: "",
  from: "",
  message: "",
  seed: 1,
  sentUrl: "",
  shareState: "idle",
  sharePromise: null,
  sessionId: 0,
  solved: false,
};

const domPhotoContext = ui.photoCanvas.getContext("2d");
ui.photoCanvas.width = 420;
ui.photoCanvas.height = 500;

function randomSeed() {
  if (globalThis.crypto?.getRandomValues) {
    return crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0 || 1;
}

function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hexToRgb(hex) {
  const normalized = hex.replace("#", "");
  const value = parseInt(
    normalized.length === 3
      ? normalized
          .split("")
          .map((part) => part + part)
          .join("")
      : normalized,
    16,
  );
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHex(red, green, blue) {
  return (
    "#" +
    [red, green, blue]
      .map((part) => Math.round(clamp(part, 0, 255)).toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixColor(from, to, amount) {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return rgbToHex(
    lerp(a[0], b[0], amount),
    lerp(a[1], b[1], amount),
    lerp(a[2], b[2], amount),
  );
}

function hslToHex(hue, saturation, lightness) {
  const h = ((hue % 360) + 360) % 360;
  const s = clamp(saturation, 0, 100) / 100;
  const l = clamp(lightness, 0, 100) / 100;
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const part = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const match = l - chroma / 2;
  let red = 0;
  let green = 0;
  let blue = 0;
  if (h < 60) [red, green, blue] = [chroma, part, 0];
  else if (h < 120) [red, green, blue] = [part, chroma, 0];
  else if (h < 180) [red, green, blue] = [0, chroma, part];
  else if (h < 240) [red, green, blue] = [0, part, chroma];
  else if (h < 300) [red, green, blue] = [part, 0, chroma];
  else [red, green, blue] = [chroma, 0, part];
  return rgbToHex((red + match) * 255, (green + match) * 255, (blue + match) * 255);
}

function rgbToHsl(red, green, blue) {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const maximum = Math.max(r, g, b);
  const minimum = Math.min(r, g, b);
  const delta = maximum - minimum;
  let hue = 0;
  if (delta !== 0) {
    if (maximum === r) hue = ((g - b) / delta) % 6;
    else if (maximum === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  const lightness = (maximum + minimum) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  return { hue, saturation: saturation * 100, lightness: lightness * 100 };
}

function paletteFromPixels(pixels) {
  let colorWeight = 0;
  let saturationWeight = 0;
  let hueX = 0;
  let hueY = 0;
  let validCount = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    if (pixels[index + 3] < 128) continue;
    const { hue, saturation, lightness } = rgbToHsl(
      pixels[index],
      pixels[index + 1],
      pixels[index + 2],
    );
    const lightFactor = lightness > 5 && lightness < 96 ? 1 : 0.25;
    const weight = Math.pow(saturation / 100, 1.9) * lightFactor;
    colorWeight += weight;
    validCount += 1;
    if (saturation > 9) {
      saturationWeight += saturation * weight;
      hueX += Math.cos((hue * Math.PI) / 180) * weight;
      hueY += Math.sin((hue * Math.PI) / 180) * weight;
    }
  }
  const colorful = colorWeight / Math.max(1, validCount);
  let hue = ((Math.atan2(hueY, hueX) * 180) / Math.PI + 360) % 360;
  if (colorful < 0.1) hue = 207;
  const saturation =
    colorful < 0.1 ? 28 : clamp(Math.max(48, saturationWeight / Math.max(0.001, colorWeight) + 10), 48, 84);
  return [
    hslToHex(hue, saturation, 28),
    hslToHex(hue + 6, saturation - 3, 39),
    hslToHex(hue - 7, saturation - 4, 50),
    hslToHex(hue + 14, saturation + 2, 61),
    hslToHex(hue - 17, saturation - 4, 72),
    hslToHex(hue + 8, saturation - 12, 82),
    hslToHex(hue - 28, saturation + 4, 67),
  ];
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image-load-failed"));
    image.src = source;
  });
}

function drawCover(context, image, width, height, smoothing = true) {
  const sourceWidth = image.width || image.naturalWidth;
  const sourceHeight = image.height || image.naturalHeight;
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = width / height;
  let sx = 0;
  let sy = 0;
  let sw = sourceWidth;
  let sh = sourceHeight;
  if (sourceRatio > targetRatio) {
    sw = sourceHeight * targetRatio;
    sx = (sourceWidth - sw) / 2;
  } else {
    sh = sourceWidth / targetRatio;
    sy = (sourceHeight - sh) / 2;
  }
  context.imageSmoothingEnabled = smoothing;
  context.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
}

function sampleGridFromCanvas(canvas, columns = 64, rows = 76) {
  const sample = document.createElement("canvas");
  sample.width = columns;
  sample.height = rows;
  const context = sample.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingEnabled = true;
  context.drawImage(canvas, 0, 0, columns, rows);
  return { columns, rows, data: context.getImageData(0, 0, columns, rows).data };
}

async function processSample(def) {
  const image = await loadImage(def.front);
  const canvas = document.createElement("canvas");
  canvas.width = 420;
  canvas.height = 500;
  const context = canvas.getContext("2d");
  context.fillStyle = "#e5e5e2";
  context.fillRect(0, 0, canvas.width, canvas.height);
  drawCover(context, image, canvas.width, canvas.height, false);
  return {
    canvas,
    dataUrl: canvas.toDataURL("image/jpeg", 0.88),
    thumb: def.front,
    grid: sampleGridFromCanvas(canvas),
    palette: def.palette.slice(),
  };
}

async function processUploadedImage(file) {
  const objectUrl = URL.createObjectURL(file);
  let image;
  try {
    image = await loadImage(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const columns = 64;
  const rows = 76;
  const sourceGrid = document.createElement("canvas");
  sourceGrid.width = columns;
  sourceGrid.height = rows;
  const sourceContext = sourceGrid.getContext("2d", { willReadFrequently: true });
  sourceContext.imageSmoothingEnabled = true;
  drawCover(sourceContext, image, columns, rows, true);
  const gridData = sourceContext.getImageData(0, 0, columns, rows).data;

  const canvas = document.createElement("canvas");
  canvas.width = 420;
  canvas.height = 500;
  const context = canvas.getContext("2d");
  context.fillStyle = "#e5e5e2";
  context.fillRect(0, 0, canvas.width, canvas.height);

  const averageRegion = (x, y, width, height) => {
    let red = 0;
    let green = 0;
    let blue = 0;
    let redSq = 0;
    let greenSq = 0;
    let blueSq = 0;
    let count = 0;
    for (let row = y; row < y + height; row += 1) {
      for (let column = x; column < x + width; column += 1) {
        const offset = (row * columns + column) * 4;
        const r = gridData[offset];
        const g = gridData[offset + 1];
        const b = gridData[offset + 2];
        red += r;
        green += g;
        blue += b;
        redSq += r * r;
        greenSq += g * g;
        blueSq += b * b;
        count += 1;
      }
    }
    red /= count;
    green /= count;
    blue /= count;
    const variance =
      (redSq / count - red * red + greenSq / count - green * green + blueSq / count - blue * blue) / 3;
    return { red, green, blue, variance };
  };

  const paintRegion = (x, y, width, height, depth = 0) => {
    const region = averageRegion(x, y, width, height);
    const smallEnough = width <= 2 && height <= 2;
    const shouldStop = smallEnough || (depth >= 1 && region.variance < 520) || depth >= 5;
    if (shouldStop) {
      const x0 = Math.floor((x / columns) * canvas.width);
      const y0 = Math.floor((y / rows) * canvas.height);
      const x1 = Math.ceil(((x + width) / columns) * canvas.width);
      const y1 = Math.ceil(((y + height) / rows) * canvas.height);
      context.fillStyle = rgbToHex(region.red, region.green, region.blue);
      context.fillRect(x0, y0, x1 - x0, y1 - y0);
      return;
    }
    const halfWidth = Math.ceil(width / 2);
    const halfHeight = Math.ceil(height / 2);
    paintRegion(x, y, halfWidth, halfHeight, depth + 1);
    if (halfWidth < width) paintRegion(x + halfWidth, y, width - halfWidth, halfHeight, depth + 1);
    if (halfHeight < height) {
      paintRegion(x, y + halfHeight, halfWidth, height - halfHeight, depth + 1);
      if (halfWidth < width) {
        paintRegion(
          x + halfWidth,
          y + halfHeight,
          width - halfWidth,
          height - halfHeight,
          depth + 1,
        );
      }
    }
  };
  paintRegion(0, 0, columns, rows);

  const palette = paletteFromPixels(gridData);
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = 90;
  thumbCanvas.height = 104;
  const thumbContext = thumbCanvas.getContext("2d");
  thumbContext.imageSmoothingEnabled = true;
  drawCover(thumbContext, canvas, 90, 104, true);
  return {
    canvas,
    dataUrl: canvas.toDataURL("image/jpeg", 0.88),
    thumb: thumbCanvas.toDataURL("image/jpeg", 0.82),
    grid: { columns, rows, data: gridData },
    palette,
  };
}

function showFloating(kind, text, duration = 2600) {
  const target = kind === "error" ? ui.errorMessage : ui.noteMessage;
  const other = kind === "error" ? ui.noteMessage : ui.errorMessage;
  other.hidden = true;
  target.textContent = text;
  target.hidden = false;
  clearTimeout(showFloating[`${kind}Timer`]);
  showFloating[`${kind}Timer`] = setTimeout(() => {
    target.hidden = true;
  }, duration);
}

function clearMessages() {
  ui.noteMessage.hidden = true;
  ui.errorMessage.hidden = true;
  ui.manualLinkWrap.hidden = true;
}

function updatePaperBack(animate = false) {
  const def = SAMPLE_DEFS.find((item) => item.id === state.sample);
  const hasTexture = Boolean(def?.back) && state.sample !== "own";
  ui.paperBack.classList.toggle("has-texture", hasTexture);
  if (hasTexture) {
    ui.paperBack.style.backgroundImage = `url("${def.back}")`;
    if (animate) {
      ui.paperBack.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 280, easing: "ease-out" });
    }
  } else {
    ui.paperBack.style.backgroundImage = "none";
  }
}

function updateLetterUI() {
  ui.toInput.value = state.to;
  ui.fromInput.value = state.from;
  ui.messageInput.value = state.message;
  resizeLetterInputs();
}

function resizeLetterInputs() {
  const samples = [ui.toInput.value || ui.toInput.placeholder, ui.fromInput.value || ui.fromInput.placeholder];
  [ui.toInput, ui.fromInput].forEach((input, index) => {
    const length = Math.max(2, Array.from(samples[index]).length);
    input.style.width = `${Math.min(9, length * 1.08 + 0.5)}em`;
  });

  const editor = $(".letter-editor");
  const maxHeight = editor.clientHeight - 58;
  let size = ui.paperBack.classList.contains("has-texture") ? 16 : 17;
  ui.messageInput.style.fontSize = "";
  while (ui.messageInput.scrollHeight > maxHeight && size > 11) {
    size -= 1;
    ui.messageInput.style.fontSize = `${size}px`;
  }
}

function drawDomPhoto() {
  domPhotoContext.clearRect(0, 0, ui.photoCanvas.width, ui.photoCanvas.height);
  if (state.photoCanvas) {
    domPhotoContext.imageSmoothingEnabled = false;
    domPhotoContext.drawImage(
      state.photoCanvas,
      0,
      0,
      ui.photoCanvas.width,
      ui.photoCanvas.height,
    );
  }
}

function setSelectedThumbnail(selected) {
  $$(".front").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.sample === selected));
  });
  ui.ownPhotoButton.setAttribute("aria-pressed", String(selected === "own"));
}

function applyProcessedPhoto(processed, sampleId, paper, backUrl) {
  state.sample = sampleId;
  state.photoCanvas = processed.canvas;
  state.photoDataUrl = processed.dataUrl;
  state.photoThumb = processed.thumb;
  state.grid = processed.grid;
  state.palette = processed.palette.slice();
  state.paper = paper;
  state.paperBack = backUrl || "";
  setSelectedThumbnail(sampleId);
  drawDomPhoto();
  updatePaperBack(true);
  resizeLetterInputs();
}

async function selectSample(id) {
  if (state.phase !== "edit") return;
  const def = SAMPLE_DEFS.find((item) => item.id === id) || SAMPLE_DEFS[0];
  clearMessages();
  try {
    const processed = await processSample(def);
    if (state.phase !== "edit") return;
    applyProcessedPhoto(processed, def.id, def.paper, def.back);
  } catch (error) {
    showFloating("error", "这张图没加载出来，再点一次");
  }
}

async function chooseOwnPhoto() {
  if (state.sample === "own" && state.photoCanvas) {
    ui.fileInput.click();
    return;
  }
  ui.fileInput.click();
}

async function readOwnPhoto(file) {
  if (!file) return;
  clearMessages();
  try {
    const processed = await processUploadedImage(file);
    state.sample = "own";
    ui.ownPhotoThumb.src = processed.thumb;
    ui.ownPhotoThumb.hidden = false;
    ui.ownPhotoAdd.textContent = "×";
    applyProcessedPhoto(processed, "own", "plain", "");
  } catch (error) {
    console.error("could not read the photo", error);
    showFloating("error", "这张照片打不开，换一张试试");
  } finally {
    ui.fileInput.value = "";
  }
}

function getLayout() {
  const width = innerWidth;
  const height = (window.visualViewport?.height || innerHeight) - 4;
  const wideTools = width >= 1000 && width / height >= 1.1;
  const cardWidth = Math.round(Math.min(400, Math.max(250, width - 48), Math.max(300, height * 0.56)));
  const cardHeight = Math.round(cardWidth / CARD_ASPECT);
  const cardX = wideTools ? Math.round(width * 0.4) : width / 2;
  const safeBottom = Math.max(70, 12 + 18);
  const toolsTop = height - safeBottom - (height >= 700 ? 54 : 44);
  const cardGroupHeight = cardHeight + 56;
  const cardY = Math.round(
    wideTools
      ? Math.max(46, (height - cardHeight) / 2 - 26)
      : clamp((toolsTop - cardGroupHeight) / 2, 34, Math.max(34, height - cardGroupHeight - 80)),
  );
  return {
    width,
    height,
    wideTools,
    cardX,
    cardY,
    cardWidth,
    cardHeight,
    buttonY: cardY + cardHeight + 11,
  };
}

function positionCardDom() {
  const layout = getLayout();
  ui.cardShell.style.setProperty("--card-x", `${layout.cardX}px`);
  ui.cardShell.style.setProperty("--card-y", `${layout.cardY}px`);
  ui.cardShell.style.setProperty("--card-w", `${layout.cardWidth}px`);
  ui.cardShell.style.setProperty("--card-h", `${layout.cardHeight}px`);
  ui.cardShell.style.setProperty("--card-center-x", `${layout.cardX}px`);
  ui.underCard.style.setProperty("--buttons-y", `${layout.buttonY}px`);
  ui.underCard.style.setProperty("--card-center-x", `${layout.cardX}px`);
  resizeLetterInputs();
}

function turnToWrite() {
  if (state.phase !== "edit" || state.writing) return;
  state.writing = true;
  state.side = "back";
  ui.cardShell.classList.add("flipped", "writing");
  ui.underCard.hidden = true;
  ui.doneButton.hidden = false;
  setTimeout(() => {
    if (state.writing) ui.toInput.focus({ preventScroll: true });
  }, 430);
}

function finishWriting() {
  if (!state.writing) return;
  state.writing = false;
  state.side = "front";
  ui.cardShell.classList.remove("flipped", "writing");
  ui.doneButton.hidden = true;
  ui.underCard.hidden = false;
  document.activeElement?.blur();
}

function toggleWholeCard() {
  if (state.phase !== "whole") return;
  ui.cardShell.classList.remove("peek");
  ui.cardShell.classList.toggle("flipped");
  if (ui.cardShell.classList.contains("flipped")) {
    state.side = "back";
  } else {
    state.side = "front";
  }
}

function resetToEditor(loadFirstSample = false) {
  state.sessionId += 1;
  state.phase = "edit";
  state.role = "sender";
  state.cardId = "";
  state.sentUrl = "";
  state.shareState = "idle";
  state.sharePromise = null;
  state.solved = false;
  state.writing = false;
  state.side = "front";
  state.to = "";
  state.from = "";
  state.message = "";
  state.seed = randomSeed();
  ui.app.dataset.phase = "edit";
  ui.editLayer.hidden = false;
  ui.resultLayer.hidden = true;
  ui.manualLinkWrap.hidden = true;
  ui.cardShell.classList.remove("flipped", "writing", "peek");
  ui.cardShell.style.opacity = "1";
  ui.underCard.hidden = false;
  ui.doneButton.hidden = true;
  ui.waiting.hidden = true;
  ui.missingPanel.hidden = true;
  clearMessages();
  updateLetterUI();
  stage.restoreEditChrome();
  positionCardDom();
  stage.clearEffects();
  if (loadFirstSample || !state.photoCanvas) {
    selectSample("leaves");
  } else {
    drawDomPhoto();
  }
}

function createActionButton(label, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function showResultActions(kind) {
  ui.resultActions.replaceChildren();
  ui.resultLayer.hidden = false;
  if (kind === "sender") {
    const ready = Boolean(state.sentUrl);
    const shareButton = createActionButton(
      ready ? "Share" : "正在准备…",
      "pill strong",
      shareCard,
    );
    shareButton.disabled = !ready;
    const againButton = createActionButton("↻", "pill round", () => resetToEditor(true));
    againButton.setAttribute("aria-label", "再写一封");
    const shakeButton = createActionButton("摇一摇", "pill", shakeLeaves);
    ui.resultActions.append(shareButton, shakeButton, againButton);
    if (!ready && state.shareState === "idle") queueMicrotask(prepareShareLink);
  } else {
    const shakeButton = createActionButton("摇一摇", "pill", shakeLeaves);
    const regrowButton = createActionButton("Regrow", "pill", regrowTree);
    const writeButton = document.createElement("a");
    writeButton.className = "pill";
    writeButton.href = "/";
    writeButton.target = "_top";
    writeButton.textContent = "Write";
    ui.resultActions.append(shakeButton, regrowButton, writeButton);
  }
}

async function shakeLeaves() {
  clearMessages();
  await stage.requestMotionOnGesture();
  stage.triggerShake();
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("read-failed"));
    reader.readAsDataURL(file);
  });
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value) {
  let base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) base64 += "=";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function cardPayload() {
  return {
    v: 1,
    photo: state.photoDataUrl,
    aspect: CARD_ASPECT,
    paper: state.paper,
    palette: state.palette,
    sample: state.sample,
    letter: state.message.trimEnd(),
    to: state.to.trim(),
    from: state.from.trim(),
    seed: state.seed,
  };
}

function readUint32LittleEndian(bytes, offset) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function writeUint32LittleEndian(target, offset, value) {
  target[offset] = value & 255;
  target[offset + 1] = (value >>> 8) & 255;
  target[offset + 2] = (value >>> 16) & 255;
  target[offset + 3] = (value >>> 24) & 255;
}

function buildCompactCardBytes() {
  const encoder = new TextEncoder();
  const palette = (state.palette.length ? state.palette : SAMPLE_DEFS[0].palette).slice(0, 12);
  const bytes = [0x46, 0x32, 1];
  const aspect = Math.round(CARD_ASPECT * 10000);
  bytes.push(aspect & 255, (aspect >>> 8) & 255);
  const seedOffset = bytes.length;
  bytes.push(0, 0, 0, 0);
  writeUint32LittleEndian(bytes, seedOffset, state.seed >>> 0);
  bytes.push(palette.length);
  for (const color of palette) {
    const [red, green, blue] = hexToRgb(color);
    bytes.push(red, green, blue);
  }

  const appendText = (text, lengthBytes) => {
    const encoded = encoder.encode(String(text || ""));
    const length = Math.min(encoded.length, lengthBytes === 1 ? 255 : 65535);
    if (lengthBytes === 1) bytes.push(length);
    else bytes.push(length & 255, (length >>> 8) & 255);
    for (let index = 0; index < length; index += 1) bytes.push(encoded[index]);
  };
  appendText(state.sample || "own", 1);
  appendText(state.paper || "plain", 1);
  appendText(state.to.trim().slice(0, 10), 1);
  appendText(state.from.trim().slice(0, 10), 1);
  appendText(state.message.trimEnd().slice(0, 200), 2);

  // A 32 x 38 RGB565 thumbnail keeps the distinctive mosaic look while making
  // the complete card only a few kilobytes instead of a multi-hundred-KB JPEG.
  const width = 32;
  const height = 38;
  const thumbnail = document.createElement("canvas");
  thumbnail.width = width;
  thumbnail.height = height;
  const context = thumbnail.getContext("2d");
  context.imageSmoothingEnabled = true;
  if (state.photoCanvas) context.drawImage(state.photoCanvas, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  bytes.push(width, height);
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const red = pixels[offset] >>> 3;
    const green = pixels[offset + 1] >>> 2;
    const blue = pixels[offset + 2] >>> 3;
    const packed = (red << 11) | (green << 5) | blue;
    bytes.push(packed & 255, (packed >>> 8) & 255);
  }
  return new Uint8Array(bytes);
}

function decodeCompactCard(bytes) {
  let offset = 3;
  const aspectRaw = bytes[offset] | (bytes[offset + 1] << 8);
  offset += 2;
  const seed = readUint32LittleEndian(bytes, offset);
  offset += 4;
  const paletteCount = bytes[offset];
  offset += 1;
  const palette = [];
  for (let index = 0; index < paletteCount; index += 1) {
    palette.push(rgbToHex(bytes[offset], bytes[offset + 1], bytes[offset + 2]));
    offset += 3;
  }
  const decoder = new TextDecoder();
  const readText = (lengthBytes) => {
    let length;
    if (lengthBytes === 1) {
      length = bytes[offset];
      offset += 1;
    } else {
      length = bytes[offset] | (bytes[offset + 1] << 8);
      offset += 2;
    }
    const value = decoder.decode(bytes.subarray(offset, offset + length));
    offset += length;
    return value;
  };
  const sample = readText(1);
  const paper = readText(1);
  const to = readText(1);
  const from = readText(1);
  const letter = readText(2);
  const width = bytes[offset];
  const height = bytes[offset + 1];
  offset += 2;
  const thumbnail = document.createElement("canvas");
  thumbnail.width = width;
  thumbnail.height = height;
  const context = thumbnail.getContext("2d");
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const packed = bytes[offset] | (bytes[offset + 1] << 8);
      offset += 2;
      const red = Math.round((((packed >>> 11) & 31) * 255) / 31);
      const green = Math.round((((packed >>> 5) & 63) * 255) / 63);
      const blue = Math.round(((packed & 31) * 255) / 31);
      context.fillStyle = rgbToHex(red, green, blue);
      context.fillRect(column, row, 1, 1);
    }
  }
  return {
    v: 1,
    photo: thumbnail.toDataURL("image/png"),
    aspect: aspectRaw / 10000,
    paper,
    palette,
    sample,
    letter,
    to,
    from,
    seed,
  };
}

async function encryptPayload(payload, keyBytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return { iv: bytesToBase64Url(iv), data: bytesToBase64Url(new Uint8Array(ciphertext)) };
}

async function decryptPayload(envelope, keyBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlToBytes(envelope.iv) },
    key,
    base64UrlToBytes(envelope.data),
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}

async function buildShortLink() {
  if (!crypto?.subtle || location.protocol === "file:") return "";
  const keyBytes = crypto.getRandomValues(new Uint8Array(16));
  const keyHex = bytesToHex(keyBytes);
  const envelope = await encryptPayload(cardPayload(), keyBytes);
  const response = await fetch("/api/cards", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(envelope),
  });
  if (!response.ok) throw new Error("server-unavailable");
  const result = await response.json();
  if (!result.id) throw new Error("bad-server-response");
  state.cardId = result.id;
  return `${location.origin}/c/${result.id}#${keyHex}`;
}

async function buildDpasteLink() {
  if (!crypto?.subtle) throw new Error("web-crypto-unavailable");
  const keyBytes = crypto.getRandomValues(new Uint8Array(16));
  const keyHex = bytesToHex(keyBytes);
  const compact = bytesToBase64Url(buildCompactCardBytes());
  const encrypted = await encryptPayload({ v: 2, compact }, keyBytes);
  const form = new URLSearchParams({
    content: JSON.stringify(encrypted),
    expiry_days: "365",
  });
  const response = await fetch("https://dpaste.com/api/v2/", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!response.ok) throw new Error(`paste-service-${response.status}`);
  const shortUrl = (await response.text()).trim();
  const pasteId = shortUrl.match(/\/([A-Za-z0-9]+)$/)?.[1];
  if (!pasteId) throw new Error("bad-paste-response");
  return `${location.origin}${location.pathname}#d=${pasteId}.${keyHex}`;
}

async function prepareShareLink() {
  if (state.sentUrl) return state.sentUrl;
  if (state.sharePromise) return state.sharePromise;
  const sessionId = state.sessionId;
  state.shareState = "sending";
  showResultActions("sender");
  state.sharePromise = (async () => {
    let url = "";
    try {
      if (location.hostname.endsWith("github.io")) {
        url = await buildDpasteLink();
      } else {
        try {
          url = await buildShortLink();
        } catch (error) {
          console.warn("local short link unavailable, using encrypted paste", error);
          url = await buildDpasteLink();
        }
      }
    } catch (error) {
      console.warn("short sharing unavailable, falling back to compact URL", error);
      url = buildPortableLink();
    }
    if (sessionId !== state.sessionId) return url;
    state.sentUrl = url;
    state.shareState = "sent";
    showResultActions("sender");
    return url;
  })();
  try {
    return await state.sharePromise;
  } finally {
    state.sharePromise = null;
  }
}

function buildPortableLink() {
  const bytes = buildCompactCardBytes();
  return `${location.href.split("#")[0]}#card=${bytesToBase64Url(bytes)}`;
}

async function copyLink(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch (error) {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.style.cssText = "position:fixed;opacity:0";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}

function isMobileDevice() {
  return (
    navigator.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0)
  );
}

async function openNativeShare(url) {
  if (typeof navigator.share !== "function") return false;
  const data = {
    title: "Folio · 有一棵树替我想你",
    text: `给${state.to.trim() || "你"}：有一棵藏了话的树，想请你点开看看。`,
    url,
  };
  if (typeof navigator.canShare === "function" && !navigator.canShare(data)) return false;
  try {
    await navigator.share(data);
    showFloating("note", "已经打开分享，选择一个应用发给朋友吧", 2200);
    return true;
  } catch (error) {
    if (error?.name === "AbortError") return true;
    console.warn("native share failed", error);
    return false;
  }
}

async function shareCard() {
  if (!state.sentUrl) return;
  const mobile = isMobileDevice();
  const url = state.sentUrl;

  // The short URL is prepared before the button becomes active, so this call
  // reaches navigator.share() synchronously within the mobile tap gesture.
  if (mobile) {
    const shared = await openNativeShare(url);
    if (shared) return;
    const copied = await copyLink(url);
    if (copied) showFloating("note", "链接已复制，发给朋友吧");
    else showManualLink(url);
    return;
  }

  const copied = await copyLink(url);
  if (copied) showFloating("note", "链接已复制，发给朋友吧");
  else showManualLink(url);
}

function showManualLink(url) {
  ui.manualLink.value = url;
  ui.manualLinkWrap.hidden = false;
  setTimeout(() => {
    ui.manualLink.focus();
    ui.manualLink.select();
  }, 50);
  showFloating("note", "寄出了，再点一次 Share 复制链接");
}

/* Canvas stage: paper shredding, pixels, tree, wind and photo return. */
class FolioStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.phase = "idle";
    this.effects = null;
    this.raf = 0;
    this.lastTime = performance.now();
    this.lastRenderTime = 0;
    this.pointer = { active: false, x: 0, y: 0, previousX: 0, previousY: 0, energy: 0 };
    this.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.motionBound = false;
    this.lastShake = 0;
    this.ambient = [];
    this.nextIntersection = 0;
    this.resize();
    this.bind();
    this.frame = this.frame.bind(this);
    this.raf = requestAnimationFrame(this.frame);
  }

  resize() {
    this.width = innerWidth;
    this.height = window.visualViewport?.height || innerHeight;
    // Phones often report DPR 3. Rendering millions of backing pixels every
    // frame made the opening animation stutter, while 1.35 still looks crisp.
    this.dpr = Math.min(1.35, devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.effects && ["tree", "whole", "scatter"].includes(this.phase)) {
      this.rebuildTreeTargets();
    }
  }

  clearEffects() {
    this.phase = "idle";
    this.effects = null;
    this.ambient = [];
    this.context.clearRect(0, 0, this.width, this.height);
    this.drawBackground();
  }

  drawBackground() {
    const context = this.context;
    context.save();
    context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // The radial background now lives in CSS and is painted once by the
    // browser. Each animation frame only clears the transparent canvas.
    context.clearRect(0, 0, this.width, this.height);
    context.restore();
  }

  bind() {
    this.canvas.addEventListener("pointerdown", (event) => this.onPointerDown(event));
    this.canvas.addEventListener("pointermove", (event) => this.onPointerMove(event));
    this.canvas.addEventListener("pointerup", (event) => this.onPointerUp(event));
    this.canvas.addEventListener("pointercancel", (event) => this.onPointerUp(event));
    window.addEventListener(
      "devicemotion",
      (event) => {
        if (!["tree", "scatter"].includes(this.phase)) return;
        const acceleration = event.accelerationIncludingGravity;
        if (!acceleration) return;
        const magnitude = Math.hypot(
          acceleration.x || 0,
          acceleration.y || 0,
          acceleration.z || 0,
        );
        const now = performance.now();
        const difference = Math.abs(magnitude - (this.lastMagnitude || magnitude));
        this.lastMagnitude = magnitude;
        if ((magnitude > 20 || difference > 8.5) && now - this.lastShake > 1300) {
          this.lastShake = now;
          this.scatterAll("shake");
        }
      },
      { passive: true },
    );
  }

  async requestMotionOnGesture() {
    if (
      typeof DeviceMotionEvent !== "undefined" &&
      typeof DeviceMotionEvent.requestPermission === "function" &&
      !this.motionBound
    ) {
      try {
        const permission = await DeviceMotionEvent.requestPermission();
        if (permission === "granted") this.motionBound = true;
      } catch (error) {
        // Wind gestures continue to work without the motion sensor.
      }
    }
  }

  pointerPosition(event) {
    return { x: event.clientX, y: event.clientY };
  }

  onPointerDown(event) {
    if (!["tree", "scatter"].includes(this.phase)) return;
    if (this.phase === "tree") this.requestMotionOnGesture();
    const position = this.pointerPosition(event);
    this.pointer.active = true;
    this.pointer.x = position.x;
    this.pointer.y = position.y;
    this.pointer.previousX = position.x;
    this.pointer.previousY = position.y;
    this.pointer.energy = 0;
    this.pointer.started = performance.now();
    this.gustAt(position.x, position.y, 0, 0, 1);
  }

  onPointerMove(event) {
    if (!this.pointer.active) return;
    const position = this.pointerPosition(event);
    const dx = position.x - this.pointer.previousX;
    const dy = position.y - this.pointer.previousY;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.8) return;
    this.pointer.previousX = position.x;
    this.pointer.previousY = position.y;
    this.pointer.x = position.x;
    this.pointer.y = position.y;
    this.pointer.energy += distance;
    this.gustAt(position.x, position.y, dx, dy, clamp(distance / 9, 0.35, 2.4));
  }

  onPointerUp() {
    if (!this.pointer.active) return;
    const elapsed = performance.now() - (this.pointer.started || performance.now());
    const energy = this.pointer.energy;
    this.pointer.active = false;
    if (this.phase === "tree" && (energy > 560 || (energy > 300 && elapsed < 420))) {
      this.scatterAll("gesture");
    }
  }

  gustAt(x, y, dx, dy, strength) {
    if (!this.effects || !["tree", "scatter"].includes(this.phase)) return;
    const radius = clamp(Math.min(this.width, 600) * 0.15, 48, 82);
    const directionLength = Math.max(1, Math.hypot(dx, dy));
    const pushX = (dx / directionLength) * Math.min(18, Math.hypot(dx, dy) * 0.45);
    const pushY = (dy / directionLength) * Math.min(14, Math.hypot(dx, dy) * 0.34) - 2.1;
    for (const particle of this.effects.particles) {
      const ox = particle.x - x;
      const oy = particle.y - y;
      const distance = Math.hypot(ox, oy);
      if (distance > radius) continue;
      const falloff = Math.pow(1 - distance / radius, 1.45) * strength;
      const inverse = 1 / Math.max(6, distance);
      particle.vx += ((ox * inverse * 13 + pushX) * falloff) / particle.mass;
      particle.vy += ((oy * inverse * 9 + pushY) * falloff) / particle.mass;
    }
    this.effects.gusts.push({
      x,
      y,
      dx,
      dy,
      radius,
      strength,
      createdAt: performance.now(),
    });
    if (this.effects.gusts.length > 18) this.effects.gusts.shift();
    this.checkTreeDisturbance();
  }

  checkTreeDisturbance() {
    if (!this.effects || this.phase !== "tree") return;
    let moved = 0;
    for (const particle of this.effects.particles) {
      const dx = particle.x - particle.targetX;
      const dy = particle.y - particle.targetY;
      if (dx * dx + dy * dy > 850) moved += 1;
    }
    if (moved > this.effects.particles.length * 0.17) {
      this.scatterAll("wind");
    }
  }

  getTreeGeometry() {
    const width = this.width;
    const height = this.height;
    const column = Math.min(width, 560);
    const cx = width * 0.5;
    const yScale = clamp(height / 844, 0.66, 1.15);
    const rootY = height * (height < 700 ? 0.75 : 0.79);
    const topY = Math.max(74, rootY - 565 * yScale);
    const span = rootY - topY;
    const canopyWidth = column * 0.94;
    return { cx, rootY, topY, span, canopyWidth, groundY: rootY + 22 * yScale, yScale, column };
  }

  prepareEffects() {
    const seed = state.seed || randomSeed();
    state.seed = seed;
    const random = mulberry32(seed ^ 0x85ebca6b);
    const geometry = this.getTreeGeometry();
    const layout = getLayout();
    const particleCount = Math.round(clamp((geometry.canopyWidth * geometry.span) / 165, 980, 1550));
    const particles = [];
    const branches = [];
    const palette = state.palette.length ? state.palette : SAMPLE_DEFS[0].palette;

    const branch = (x, y, angle, length, width, depth) => {
      const bend = (random() - 0.5) * 0.14;
      const endX = x + Math.cos(angle + bend) * length;
      const endY = y + Math.sin(angle + bend) * length;
      branches.push({
        x1: x,
        y1: y,
        x2: endX,
        y2: endY,
        width,
        depth,
        progress: branches.length,
      });
      if (depth <= 0) return;
      const spread = 0.35 + random() * 0.24;
      const lengthScale = 0.69 + random() * 0.08;
      branch(
        endX,
        endY,
        angle - spread,
        length * lengthScale,
        Math.max(1.1, width * 0.67),
        depth - 1,
      );
      if (random() > 0.25 || depth < 3) {
        branch(
          endX,
          endY,
          angle + spread * (0.82 + random() * 0.28),
          length * lengthScale * (0.9 + random() * 0.08),
          Math.max(1.1, width * 0.67),
          depth - 1,
        );
      }
      if (depth >= 3 && random() > 0.56) {
        branch(
          endX,
          endY,
          angle + (random() - 0.5) * 0.2,
          length * 0.66,
          Math.max(1, width * 0.52),
          depth - 2,
        );
      }
    };
    branch(
      geometry.cx,
      geometry.rootY,
      -Math.PI / 2 - 0.02,
      geometry.span * 0.19,
      Math.max(7, geometry.column * 0.022),
      8,
    );
    branches.forEach((item, index) => {
      item.progress = index / Math.max(1, branches.length);
    });

    const left = geometry.cx - geometry.canopyWidth / 2;
    // Separate overlapping lobes give the silhouette the stepped, open-bottom
    // crown from the reference. A single large oval made the foliage look like
    // a round particle blob and buried almost every branch behind the leaves.
    const lobes = [
      [0.5, 0.19, 0.205, 0.135],
      [0.325, 0.31, 0.205, 0.145],
      [0.675, 0.31, 0.205, 0.145],
      [0.5, 0.35, 0.235, 0.17],
      [0.225, 0.45, 0.18, 0.12],
      [0.775, 0.45, 0.18, 0.12],
      [0.34, 0.535, 0.165, 0.095],
      [0.66, 0.535, 0.165, 0.095],
    ];
    const photoWidth = layout.cardWidth - 18;
    const photoHeight = (layout.cardWidth - 18) / CARD_ASPECT - 18;
    const photoLeft = layout.cardX - photoWidth / 2;
    const photoTop = layout.cardY + 9;
    const photoCols = Math.ceil(Math.sqrt(particleCount * CARD_ASPECT));
    const photoRows = Math.ceil(particleCount / photoCols);
    const grid = state.grid;
    const groundEvery = 11;

    let attempts = 0;
    while (particles.length < particleCount && attempts < particleCount * 7) {
      attempts += 1;
      const index = particles.length;
      const isGround = index % groundEvery === 0;
      let targetX;
      let targetY;
      let verticalPosition;
      if (isGround) {
        const spread = Math.pow(random(), 0.78);
        const sign = random() > 0.5 ? 1 : -1;
        targetX = geometry.cx + sign * spread * geometry.canopyWidth * 0.49;
        targetY = geometry.groundY + (random() - 0.5) * 11 * geometry.yScale;
        verticalPosition = 0.88;
      } else {
        const lobe = lobes[Math.floor(random() * lobes.length)];
        const angle = random() * TAU;
        const radius = Math.pow(random(), 0.68);
        const nx = lobe[0] + Math.cos(angle) * radius * lobe[2];
        const ny = lobe[1] + Math.sin(angle) * radius * lobe[3];
        if (nx < 0.025 || nx > 0.975 || ny < 0.015 || ny > 0.66) continue;
        // Keep a real opening around the lower trunk instead of filling the
        // whole bottom centre into a ball.
        if (ny > 0.45 && Math.abs(nx - 0.5) < 0.105 && random() > 0.08) continue;
        targetX = left + nx * geometry.canopyWidth;
        targetY = geometry.topY + ny * geometry.span;
        verticalPosition = ny;
      }

      let colorIndex;
      if (verticalPosition < 0.24) colorIndex = 4 + Math.floor(random() * 3);
      else if (verticalPosition < 0.48) colorIndex = 2 + Math.floor(random() * 4);
      else colorIndex = Math.floor(random() * 5);
      if (random() > 0.7) colorIndex = Math.floor(random() * palette.length);
      const treeColor = palette[clamp(colorIndex, 0, palette.length - 1)];

      const column = index % photoCols;
      const row = Math.floor(index / photoCols);
      const u = (column + 0.5) / photoCols;
      const v = (row + 0.5) / photoRows;
      const photoTargetX = photoLeft + clamp(u, 0, 1) * photoWidth;
      const photoTargetY = photoTop + clamp(v, 0, 1) * photoHeight;
      let photoColor = treeColor;
      if (grid) {
        const gridX = clamp(Math.floor(u * grid.columns), 0, grid.columns - 1);
        const gridY = clamp(Math.floor(v * grid.rows), 0, grid.rows - 1);
        const offset = (gridY * grid.columns + gridX) * 4;
        photoColor = rgbToHex(grid.data[offset], grid.data[offset + 1], grid.data[offset + 2]);
      }

      const size = isGround
        ? clamp(geometry.column * 0.011 * (0.58 + random() * 0.84), 2.7, 7.2)
        : clamp(geometry.column * 0.0152 * (0.56 + random() * 0.85), 3.8, 9.2);
      const moundX = geometry.cx + (random() - 0.5) * geometry.canopyWidth * 0.76;
      const moundEdge = Math.abs((moundX - geometry.cx) / (geometry.canopyWidth * 0.38));
      const heapY =
        this.height * 0.72 -
        Math.max(0, 1 - moundEdge) * 38 * geometry.yScale +
        (random() - 0.5) * 34 * geometry.yScale;
      particles.push({
        index,
        targetX,
        targetY,
        photoTargetX,
        photoTargetY,
        x: moundX,
        y: heapY,
        vx: 0,
        vy: 0,
        size,
        stretch: 0.72 + random() * 0.76,
        treeColor,
        photoColor,
        color: treeColor,
        phase: random() * TAU,
        mass: 0.72 + random() * 0.56,
        delay: random() * 0.3,
        spawn: random(),
        kind: isGround ? "ground" : "canopy",
        heapX: moundX,
        heapY,
      });
    }

    const leafGroups = [];
    const groupMap = new Map();
    for (const particle of particles) {
      let group = groupMap.get(particle.treeColor);
      if (!group) {
        group = { color: particle.treeColor, particles: [] };
        groupMap.set(particle.treeColor, group);
        leafGroups.push(group);
      }
      group.particles.push(particle);
    }

    this.effects = {
      seed,
      random,
      geometry,
      particles,
      leafGroups,
      branches,
      gusts: [],
      machine: null,
      startedAt: performance.now(),
      feedProgress: 0,
      dissolve: 1,
      originX: geometry.cx,
      originY: geometry.topY + geometry.span * 0.38,
      photoRect: { x: photoLeft, y: photoTop, width: photoWidth, height: photoHeight },
    };
  }

  rebuildTreeTargets() {
    if (!this.effects) return;
    const oldEffects = this.effects;
    const oldPositions = oldEffects.particles.map((particle) => ({
      x: particle.x / this.width,
      y: particle.y / this.height,
    }));
    this.prepareEffects();
    this.effects.particles.forEach((particle, index) => {
      const old = oldPositions[index];
      if (old && this.phase !== "scatter") {
        particle.x = clamp(particle.targetX, 0, this.width);
        particle.y = clamp(particle.targetY, 0, this.height);
      }
    });
  }

  startShredding() {
    const layout = getLayout();
    this.prepareEffects();
    this.phase = "cutting";
    this.effects.startedAt = performance.now();
    const machineWidth = Math.min(this.width * 0.6, 360);
    const machineHeight = machineWidth * 0.22;
    this.effects.machine = {
      width: machineWidth,
      height: machineHeight,
      x: this.width / 2 - machineWidth / 2,
      restingY: this.height * 0.5,
      hiddenY: this.height + machineHeight * 0.2,
      y: this.height + machineHeight * 0.2,
    };
    const photoWidth = layout.cardWidth - 18;
    const photoHeight = photoWidth / CARD_ASPECT - 18;
    this.effects.initialCard = { x: layout.cardX - photoWidth / 2, y: layout.cardY + 9 };
  }

  startGrowth() {
    if (!this.effects) this.prepareEffects();
    for (const particle of this.effects.particles) {
      particle.x = particle.heapX;
      particle.y = particle.heapY;
      particle.vx = 0;
      particle.vy = 0;
      particle.color = particle.treeColor;
      particle.delay = this.effects.random() * 0.31;
    }
    this.phase = "growing";
    state.phase = "growing";
    this.effects.startedAt = performance.now();
    ui.resultLayer.hidden = true;
  }

  regrow() {
    if (!this.effects) this.prepareEffects();
    ui.editLayer.hidden = true;
    ui.resultLayer.hidden = true;
    this.startGrowth();
  }

  scatterAll(reason = "wind") {
    if (!this.effects || !["tree", "scatter"].includes(this.phase)) return;
    this.phase = "scatter";
    state.phase = "scatter";
    ui.resultLayer.hidden = true;
    this.effects.scatterStartedAt = performance.now();
    this.effects.scatterOriginX = this.pointer.x || this.width / 2;
    this.effects.scatterOriginY = this.pointer.y || this.height * 0.4;
    this.effects.scatterPower = reason === "shake" ? 1.35 : 1;
    for (const particle of this.effects.particles) {
      const dx = particle.x - this.width / 2;
      const dy = particle.y - this.height * 0.45;
      const distance = Math.max(25, Math.hypot(dx, dy));
      const boost = (5.5 + this.effects.random() * 7.5) * this.effects.scatterPower;
      particle.vx +=
        (dx / distance) * boost +
        (this.effects.random() - 0.5) * 8 * this.effects.scatterPower;
      particle.vy = -4 - this.effects.random() * 8 * this.effects.scatterPower;
    }
  }

  triggerShake() {
    if (this.phase === "whole") {
      ui.editLayer.hidden = true;
      ui.resultLayer.hidden = true;
      ui.cardShell.classList.remove("flipped", "peek", "writing");
      this.prepareEffects();
      for (const particle of this.effects.particles) {
        particle.x = particle.targetX;
        particle.y = particle.targetY;
        particle.color = particle.treeColor;
      }
      this.phase = "tree";
      state.phase = "tree";
    }
    if (this.phase === "tree") this.scatterAll("shake");
  }

  startPhotoReturn() {
    if (!this.effects) return;
    this.phase = "formingPhoto";
    state.phase = "formingPhoto";
    this.effects.photoStartedAt = performance.now();
    for (const particle of this.effects.particles) {
      particle.fromX = particle.x;
      particle.fromY = particle.y;
      particle.vx = 0;
      particle.vy = 0;
    }
  }

  completePhoto() {
    this.phase = "whole";
    state.phase = "whole";
    ui.editLayer.hidden = false;
    ui.profileButton.style.display = "none";
    ui.toolsDock.style.display = "none";
    ui.underCard.style.display = "none";
    ui.doneButton.hidden = true;
    ui.editCredit.hidden = true;
    ui.cardShell.style.cssText += "";
    positionCardDom();
    const layout = getLayout();
    ui.cardShell.style.setProperty("--card-x", `${layout.width / 2}px`);
    ui.cardShell.style.setProperty("--card-y", `${layout.cardY}px`);
    ui.cardShell.style.setProperty("--card-w", `${layout.cardWidth}px`);
    ui.cardShell.style.setProperty("--card-h", `${layout.cardHeight}px`);
    ui.cardShell.classList.remove("flipped", "writing", "peek");
    state.side = "front";
    showResultActions(state.role);
    if (state.role === "receiver") state.solved = true;
    setTimeout(() => {
      if (this.phase === "whole") ui.cardShell.classList.add("peek");
    }, 320);
    setTimeout(() => {
      if (this.phase === "whole") {
        ui.cardShell.classList.remove("peek");
        ui.cardShell.classList.add("flipped");
        state.side = "back";
      }
    }, 1450);
  }

  restoreEditChrome() {
    ui.profileButton.style.display = "";
    ui.toolsDock.style.display = "";
    ui.underCard.style.display = "";
    ui.editCredit.hidden = false;
  }

  onTreeGrown() {
    this.phase = "tree";
    state.phase = "tree";
    this.needsReveal = true;
    this.nextIntersection = performance.now() + 800;
    if (state.role === "sender") showResultActions("sender");
  }

  drawTreeBranches(context, progress = 1) {
    const effects = this.effects;
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#282a2e";
    context.globalAlpha *= 0.94;
    for (const item of effects.branches) {
      if (item.progress > progress) break;
      const local = clamp((progress - item.progress) * 10, 0, 1);
      context.lineWidth = item.width;
      context.beginPath();
      context.moveTo(item.x1, item.y1);
      context.lineTo(lerp(item.x1, item.x2, local), lerp(item.y1, item.y2, local));
      context.stroke();
    }
    context.restore();
  }

  drawLeaves(context, now, photoColors = false) {
    const effects = this.effects;
    if (this.phase === "tree") {
      // Group rectangles by palette color, reducing thousands of fill-style
      // changes per frame to roughly one per shade.
      for (const group of effects.leafGroups) {
        context.fillStyle = group.color;
        for (const particle of group.particles) {
          const flutter = Math.sin(now * 0.0018 + particle.phase) * 0.1;
          const width = particle.size * (0.9 + flutter);
          const height = particle.size * particle.stretch * (0.9 - flutter * 0.3);
          context.fillRect(
            particle.x - width / 2,
            particle.y - height / 2,
            width,
            height,
          );
        }
      }
      return;
    }
    for (const particle of effects.particles) {
      if (particle.visible === false) continue;
      context.fillStyle = particle.color;
      const flutter = this.phase === "tree" ? Math.sin(now * 0.0018 + particle.phase) * 0.11 : 0;
      const width = particle.size * (0.9 + flutter);
      const height = particle.size * particle.stretch * (0.88 - flutter * 0.35);
      context.fillRect(particle.x - width / 2, particle.y - height / 2, width, height);
    }
  }

  drawGusts(context, now) {
    if (!this.effects) return;
    context.save();
    context.lineCap = "round";
    this.effects.gusts = this.effects.gusts.filter((gust) => now - gust.createdAt < 460);
    for (const gust of this.effects.gusts) {
      const age = clamp((now - gust.createdAt) / 460, 0, 1);
      const alpha = (1 - age) * 0.18 * Math.min(1.4, gust.strength);
      context.strokeStyle = `rgba(87, 108, 91, ${alpha})`;
      context.lineWidth = 1.2;
      const sweep = gust.radius * (0.62 + age * 0.25);
      const x = gust.x + (gust.dx || 1) * age * 12;
      const y = gust.y + (gust.dy || -1) * age * 8;
      context.beginPath();
      context.moveTo(x - sweep, y + sweep * 0.12);
      context.bezierCurveTo(
        x - sweep * 0.4,
        y - sweep * 0.3,
        x + sweep * 0.32,
        y + sweep * 0.24,
        x + sweep,
        y - sweep * 0.1,
      );
      context.stroke();
    }
    context.restore();
  }

  drawMachine(context, x, y, width, height, alpha = 1) {
    context.save();
    context.globalAlpha = alpha;
    context.shadowColor = "rgba(22, 24, 27, .25)";
    context.shadowBlur = 22;
    context.shadowOffsetY = 9;
    const body = context.createLinearGradient(0, y, 0, y + height);
    body.addColorStop(0, "#4d4f53");
    body.addColorStop(0.16, "#333539");
    body.addColorStop(0.72, "#25272a");
    body.addColorStop(1, "#181a1c");
    context.fillStyle = body;
    this.roundRect(context, x, y, width, height, height * 0.2);
    context.fill();
    context.shadowColor = "transparent";
    const topWidth = width * 0.88;
    const topX = x + (width - topWidth) / 2;
    const top = context.createLinearGradient(0, y - height * 0.15, 0, y + height * 0.25);
    top.addColorStop(0, "#85878a");
    top.addColorStop(0.55, "#55575a");
    top.addColorStop(1, "#333538");
    context.fillStyle = top;
    context.beginPath();
    context.moveTo(topX + width * 0.035, y + height * 0.25);
    context.lineTo(topX + width * 0.075, y - height * 0.08);
    context.quadraticCurveTo(topX + width * 0.09, y - height * 0.15, topX + width * 0.13, y - height * 0.15);
    context.lineTo(topX + topWidth - width * 0.13, y - height * 0.15);
    context.quadraticCurveTo(
      topX + topWidth - width * 0.09,
      y - height * 0.15,
      topX + topWidth - width * 0.075,
      y - height * 0.08,
    );
    context.lineTo(topX + topWidth - width * 0.035, y + height * 0.25);
    context.closePath();
    context.fill();
    const slotWidth = width * 0.74;
    const slotHeight = Math.max(5, height * 0.1);
    context.fillStyle = "#0d0e10";
    this.roundRect(
      context,
      x + (width - slotWidth) / 2,
      y - height * 0.065,
      slotWidth,
      slotHeight,
      slotHeight / 2,
    );
    context.fill();
    context.fillStyle = "#d2c343";
    context.shadowColor = "#d2c343";
    context.shadowBlur = 7;
    context.beginPath();
    context.arc(x + width * 0.92, y + height * 0.7, Math.max(2.5, height * 0.045), 0, TAU);
    context.fill();
    context.restore();
  }

  roundRect(context, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
  }

  drawPaperCard(context, x, y, width, height, alpha = 1, clipSlot = null) {
    context.save();
    if (clipSlot !== null) {
      context.beginPath();
      context.rect(0, 0, this.width, clipSlot);
      context.clip();
    }
    context.globalAlpha = alpha;
    context.shadowColor = "rgba(28, 31, 35, .23)";
    context.shadowBlur = 24;
    context.shadowOffsetY = 12;
    const border = Math.max(5, width * 0.025);
    context.fillStyle = "#fff";
    context.fillRect(x, y, width, height);
    context.shadowColor = "transparent";
    if (state.photoCanvas) {
      context.imageSmoothingEnabled = false;
      context.drawImage(state.photoCanvas, x + border, y + border, width - border * 2, height - border * 2);
    }
    context.restore();
  }

  updateCutting(now, delta) {
    const effects = this.effects;
    const machine = effects.machine;
    const duration = 3600;
    const t = clamp((now - effects.startedAt) / duration, 0, 1);
    const rise = easeOut(clamp((t - 0.12) / 0.28, 0, 1));
    machine.y = lerp(machine.hiddenY, machine.restingY, rise);
    const slotY = machine.y - machine.height * 0.06;
    const feedProgress = easeInOut(clamp((t - 0.38) / 0.42, 0, 1));
    effects.feedProgress = feedProgress;
    for (const particle of effects.particles) {
      particle.visible = feedProgress > particle.spawn * 0.92;
      if (!particle.visible) continue;
      const local = clamp((feedProgress - particle.spawn * 0.92) * 3.8, 0, 1);
      const eased = easeInOut(local);
      const sheetWidth = Math.min(this.width * 0.5, 290);
      const spawnX = this.width / 2 + (particle.spawn - 0.5) * sheetWidth;
      particle.x = lerp(spawnX, particle.heapX, eased);
      particle.y = lerp(slotY, particle.heapY, Math.pow(local, 1.72));
      particle.color = particle.photoColor;
    }
    if (t >= 1) {
      this.phase = "heap";
      effects.startedAt = now;
      setTimeout(() => {
        if (this.phase === "heap") this.startGrowth();
      }, 720);
    }
  }

  updateGrowing(now, delta) {
    const effects = this.effects;
    const duration = this.reducedMotion ? 80 : 3600;
    const t = clamp((now - effects.startedAt) / duration, 0, 1);
    for (const particle of effects.particles) {
      const delay = particle.kind === "ground" ? 0.28 + particle.delay * 0.4 : particle.delay;
      const local = easeInOut(clamp((t - delay) / 0.56, 0, 1));
      const arc = Math.sin(Math.PI * local);
      const swirl = Math.sin(particle.phase + local * 4.2);
      particle.x =
        lerp(particle.heapX, particle.targetX, local) +
        swirl * arc * (particle.kind === "ground" ? 8 : 28);
      particle.y =
        lerp(particle.heapY, particle.targetY, local) -
        Math.sin(local * Math.PI) * (particle.kind === "ground" ? 35 : 75);
      particle.color = mixColor(particle.photoColor, particle.treeColor, clamp(local * 1.35, 0, 1));
    }
    if (t >= 1) this.onTreeGrown();
  }

  updateTree(now, delta) {
    const effects = this.effects;
    for (const particle of effects.particles) {
      const restX = Math.abs(particle.targetX - particle.x);
      const restY = Math.abs(particle.targetY - particle.y);
      if (
        restX < 0.08 &&
        restY < 0.08 &&
        Math.abs(particle.vx) < 0.002 &&
        Math.abs(particle.vy) < 0.002
      ) {
        particle.x = particle.targetX;
        particle.y = particle.targetY;
        particle.vx = 0;
        particle.vy = 0;
        continue;
      }
      const spring = 0.018 * delta;
      const damping = Math.pow(0.925, delta);
      particle.vx += (particle.targetX - particle.x) * spring;
      particle.vy += (particle.targetY - particle.y) * spring;
      particle.vx *= damping;
      particle.vy *= damping;
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
    }
    if (now > this.nextIntersection) {
      this.nextIntersection = now + 1100 + effects.random() * 1800;
      const candidates = effects.particles.filter((particle) => particle.kind === "canopy");
      if (candidates.length) {
        const source = candidates[Math.floor(effects.random() * candidates.length)];
        this.ambient.push({
          x: source.targetX,
          y: source.targetY,
          vx: (effects.random() - 0.5) * 0.5,
          vy: 0.25 + effects.random() * 0.5,
          size: source.size * 0.82,
          stretch: source.stretch,
          color: source.treeColor,
          rotation: effects.random() * TAU,
          vr: (effects.random() - 0.5) * 0.1,
          life: 0,
        });
      }
    }
    for (const leaf of this.ambient) {
      leaf.life += delta;
      leaf.vy += 0.035 * delta;
      leaf.x += (leaf.vx + Math.sin(leaf.life * 0.08) * 0.65) * delta;
      leaf.y += leaf.vy * delta;
      leaf.rotation += leaf.vr * delta;
    }
    this.ambient = this.ambient.filter((leaf) => leaf.y < this.height + 30 && leaf.life < 420);
  }

  updateScatter(now, delta) {
    const effects = this.effects;
    for (const particle of effects.particles) {
      particle.vy += 0.085 * delta * effects.scatterPower;
      particle.vx *= Math.pow(0.992, delta);
      particle.vy *= Math.pow(0.996, delta);
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
    }
    if (now - effects.scatterStartedAt > 1120) this.startPhotoReturn();
  }

  updateFormingPhoto(now, delta) {
    const effects = this.effects;
    const duration = this.reducedMotion ? 80 : 2350;
    const t = clamp((now - effects.photoStartedAt) / duration, 0, 1);
    const eased = easeInOut(t);
    for (const particle of effects.particles) {
      const spiral = Math.sin(Math.PI * t) * Math.sin(particle.phase + t * 7) * 28;
      const rise = Math.sin(Math.PI * t) * 42;
      particle.x = lerp(particle.fromX, particle.photoTargetX, eased) + spiral;
      particle.y = lerp(particle.fromY, particle.photoTargetY, eased) - rise;
      particle.color = particle.photoColor;
    }
    effects.dissolve = easeInOut(clamp((t - 0.64) / 0.36, 0, 1));
    if (t >= 1) this.completePhoto();
  }

  frame(now) {
    if (now - this.lastRenderTime < 30) {
      this.raf = requestAnimationFrame(this.frame);
      return;
    }
    this.lastRenderTime = now;
    const delta = clamp((now - this.lastTime) / 16.667, 0.25, 2.5);
    this.lastTime = now;
    this.drawBackground();
    const context = this.context;

    if (this.phase === "cutting" || this.phase === "heap") {
      if (this.phase === "cutting") this.updateCutting(now, delta);
      const effects = this.effects;
      const machine = effects.machine;
      context.save();
      this.drawLeaves(context, now);
      context.restore();

      const card = effects.initialCard;
      const t =
        this.phase === "heap"
          ? 1
          : clamp((now - effects.startedAt) / 3600, 0, 1);
      const shrink = easeInOut(clamp((t - 0.08) / 0.3, 0, 1));
      const feed = easeInOut(clamp((t - 0.38) / 0.42, 0, 1));
      const cardW = lerp(getLayout().cardWidth - 18, Math.min(this.width * 0.5, 290), shrink);
      const ratio = cardW / (getLayout().cardWidth - 18);
      const cardH = (getLayout().cardHeight - 18) * ratio;
      const startY = lerp(card.y, machine.y - cardH * 0.92, shrink);
      const cardX = this.width / 2 - cardW / 2;
      const cardY = lerp(startY, machine.y + 3, feed);
      const flipPhase = clamp(t / 0.18, 0, 1);
      const scaleX = feed > 0 ? 1 : Math.max(0.08, Math.abs(Math.cos(flipPhase * Math.PI)));
      context.save();
      context.translate(this.width / 2, cardY + cardH / 2);
      context.scale(scaleX, 1);
      context.translate(-this.width / 2, -(cardY + cardH / 2));
      this.drawPaperCard(
        context,
        cardX,
        cardY,
        cardW,
        cardH,
        clamp((1 - feed) / 0.08, 0, 1),
        feed > 0 ? machine.y - machine.height * 0.05 : null,
      );
      context.restore();
      this.drawMachine(
        context,
        machine.x,
        machine.y,
        machine.width,
        machine.height,
        this.phase === "heap" ? clamp(1 - (now - effects.startedAt) / 900, 0, 1) : 1,
      );
    } else if (this.phase === "growing") {
      this.updateGrowing(now, delta);
      const effects = this.effects;
      if (effects) {
        const t = clamp((now - effects.startedAt) / (this.reducedMotion ? 80 : 3600), 0, 1);
        this.drawTreeBranches(context, easeInOut(clamp(t / 0.58, 0, 1)));
        this.drawLeaves(context, now);
      }
    } else if (this.phase === "tree") {
      this.updateTree(now, delta);
      this.drawLeaves(context, now);
      // Branches sit above the foliage in the finished illustration so the
      // trunk, forks and fine twigs remain readable through dense clusters.
      this.drawTreeBranches(context, 1);
      this.drawGusts(context, now);
      for (const leaf of this.ambient) {
        context.save();
        context.translate(leaf.x, leaf.y);
        context.rotate(leaf.rotation);
        context.fillStyle = leaf.color;
        context.fillRect(-leaf.size / 2, (-leaf.size * leaf.stretch) / 2, leaf.size, leaf.size * leaf.stretch);
        context.restore();
      }
    } else if (this.phase === "scatter") {
      this.updateScatter(now, delta);
      this.drawLeaves(context, now);
      this.drawTreeBranches(context, 1);
      this.drawGusts(context, now);
    } else if (this.phase === "formingPhoto") {
      this.updateFormingPhoto(now, delta);
      if (this.effects) {
        const rect = this.effects.photoRect;
        const alpha = this.effects.dissolve;
        if (alpha > 0) {
          context.save();
          context.globalAlpha = alpha;
          context.shadowColor = `rgba(32, 35, 39, ${0.2 * alpha})`;
          context.shadowBlur = 28;
          context.shadowOffsetY = 12;
          context.fillStyle = "#fff";
          context.fillRect(
            rect.x - 9,
            rect.y - 9,
            rect.width + 18,
            rect.height + 18,
          );
          context.restore();
        }
        this.drawLeaves(context, now);
      }
    }
    this.raf = requestAnimationFrame(this.frame);
  }
}

const stage = new FolioStage(ui.stage);

ui.turnButton.addEventListener("click", turnToWrite);
ui.doneButton.addEventListener("click", finishWriting);
ui.breakButton.addEventListener("click", () => {
  clearMessages();
  if (!state.photoCanvas) return;
  if (!state.message.trim()) {
    showFloating("error", "先写几句话");
    turnToWrite();
    return;
  }
  state.writing = false;
  state.side = "front";
  ui.cardShell.classList.remove("flipped", "writing");
  ui.editLayer.hidden = true;
  ui.resultLayer.hidden = true;
  state.phase = "cutting";
  ui.app.dataset.phase = "cutting";
  stage.startShredding();
});

$$(".front[data-sample]").forEach((button) => {
  button.addEventListener("click", () => selectSample(button.dataset.sample));
});
ui.ownPhotoButton.addEventListener("click", chooseOwnPhoto);
ui.fileInput.addEventListener("change", () => readOwnPhoto(ui.fileInput.files?.[0]));

ui.profileButton.addEventListener("click", () => {
  showFloating("note", "Leon@xiaohongshu · 把想念种成一棵树", 3200);
});

ui.cardShell.addEventListener("click", () => {
  if (state.phase === "whole") toggleWholeCard();
});
ui.cardShell.addEventListener("keydown", (event) => {
  if (state.phase !== "whole" || !["Enter", " "].includes(event.key)) return;
  event.preventDefault();
  toggleWholeCard();
});

[ui.toInput, ui.messageInput, ui.fromInput].forEach((input) => {
  input.addEventListener("input", () => {
    clearMessages();
    if (input === ui.toInput) state.to = ui.toInput.value;
    else if (input === ui.fromInput) state.from = ui.fromInput.value;
    else state.message = ui.messageInput.value;
    resizeLetterInputs();
  });
  input.addEventListener("focus", () => {
    if (state.phase === "edit") ui.cardShell.classList.add("writing");
  });
});
ui.toInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    ui.messageInput.focus({ preventScroll: true });
  }
});
ui.fromInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    finishWriting();
  }
});

window.addEventListener("resize", () => {
  stage.resize();
  if (state.phase === "edit") positionCardDom();
  if (state.phase === "whole") positionCardDom();
});
window.visualViewport?.addEventListener("resize", () => {
  stage.resize();
  if (state.phase === "edit" || state.phase === "whole") positionCardDom();
});

function applyPayload(payload) {
  state.to = String(payload.to || "");
  state.from = String(payload.from || "");
  state.message = String(payload.letter || "");
  state.seed = Number(payload.seed) || randomSeed();
  state.sample = String(payload.sample || "own");
  state.paper = String(payload.paper || "plain");
  state.palette =
    Array.isArray(payload.palette) && payload.palette.length >= 4
      ? payload.palette.map(String)
      : paletteFromPixels(
          (() => {
            const canvas = document.createElement("canvas");
            canvas.width = 32;
            canvas.height = 38;
            return [];
          })(),
        );
  const definition = SAMPLE_DEFS.find((item) => item.id === state.sample);
  state.paperBack = state.sample === "own" ? "" : definition?.back || "";
  updateLetterUI();
  updatePaperBack(false);
}

async function photoPayloadToCanvas(payload) {
  const image = await loadImage(payload.photo);
  const canvas = document.createElement("canvas");
  canvas.width = 420;
  canvas.height = 500;
  const context = canvas.getContext("2d");
  context.fillStyle = "#e5e5e2";
  context.fillRect(0, 0, canvas.width, canvas.height);
  drawCover(context, image, canvas.width, canvas.height, false);
  state.photoCanvas = canvas;
  state.photoDataUrl = payload.photo;
  state.photoThumb = payload.photo;
  state.grid = sampleGridFromCanvas(canvas);
  if (!state.palette?.length) state.palette = paletteFromPixels(state.grid.data);
}

async function loadPayload(payload, id = "") {
  state.cardId = id;
  state.role = "receiver";
  state.to = String(payload.to || "");
  state.from = String(payload.from || "");
  state.message = String(payload.letter || "");
  state.seed = Number(payload.seed) || randomSeed();
  state.sample = String(payload.sample || "own");
  state.paper = String(payload.paper || "plain");
  state.palette =
    Array.isArray(payload.palette) && payload.palette.length >= 4
      ? payload.palette.map(String)
      : SAMPLE_DEFS[0].palette.slice();
  await photoPayloadToCanvas(payload);
  const definition = SAMPLE_DEFS.find((item) => item.id === state.sample);
  state.paperBack = state.sample === "own" ? "" : definition?.back || "";
  ui.editLayer.hidden = true;
  ui.resultLayer.hidden = true;
  positionCardDom();
  drawDomPhoto();
  updateLetterUI();
  updatePaperBack(false);
  ui.waiting.hidden = true;
  ui.app.dataset.phase = "tree";
  stage.prepareEffects();
  try {
    state.solved = Boolean(localStorage.getItem(`shredded:solved:${id}`));
  } catch (error) {
    state.solved = false;
  }
  if (state.solved) {
    stage.completePhoto();
  } else {
    stage.startGrowth();
  }
}

async function bootReceiver() {
  ui.waiting.hidden = false;
  ui.missingPanel.hidden = true;
  state.role = "receiver";
  const pathMatch = location.pathname.match(/^\/c\/([A-Za-z0-9_-]+)\/?$/);
  if (pathMatch) {
    const id = pathMatch[1];
    const keyHex = location.hash.slice(1);
    if (!/^[0-9a-f]{32}$/i.test(keyHex)) {
      ui.waiting.hidden = true;
      ui.missingPanel.hidden = false;
      ui.missingText.textContent = "这封信找不到了";
      return;
    }
    try {
      const response = await fetch(`/api/cards/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("missing");
      const envelope = await response.json();
      const payload = await decryptPayload(envelope, hexToBytes(keyHex));
      await loadPayload(payload, id);
    } catch (error) {
      console.error("could not open the letter", error);
      ui.waiting.hidden = true;
      ui.missingPanel.hidden = false;
      ui.missingText.textContent =
        error instanceof TypeError ? "没打开，检查一下网络" : "这封信找不到了";
    }
    return;
  }

  const portable = location.hash.match(/^#card=(.+)$/);
  if (portable) {
    try {
      const bytes = base64UrlToBytes(portable[1]);
      const payload =
        bytes.length >= 2 && bytes[0] === 0x46 && bytes[1] === 0x32
          ? decodeCompactCard(bytes)
          : JSON.parse(new TextDecoder().decode(bytes));
      await loadPayload(payload, "portable");
    } catch (error) {
      ui.waiting.hidden = true;
      ui.missingPanel.hidden = false;
      ui.missingText.textContent = "这封信找不到了";
    }
    return;
  }

  const hosted = location.hash.match(/^#d=([A-Za-z0-9]+)\.([0-9a-f]{32})$/i);
  if (hosted) {
    try {
      const response = await fetch(`https://dpaste.com/${hosted[1]}.txt`, { cache: "no-store" });
      if (!response.ok) throw new Error("missing");
      const envelope = JSON.parse((await response.text()).trim());
      const decoded = await decryptPayload(envelope, hexToBytes(hosted[2]));
      const payload =
        decoded?.v === 2 && typeof decoded.compact === "string"
          ? decodeCompactCard(base64UrlToBytes(decoded.compact))
          : decoded;
      await loadPayload(payload, "portable");
    } catch (error) {
      console.error("could not open the hosted letter", error);
      ui.waiting.hidden = true;
      ui.missingPanel.hidden = false;
      ui.missingText.textContent =
        error instanceof TypeError ? "没打开，检查一下网络" : "这封信找不到了";
    }
    return;
  }

  resetToEditor(true);
}

function saveSolved() {
  if (state.role !== "receiver" || !state.cardId || state.cardId === "portable") return;
  try {
    localStorage.setItem(`shredded:solved:${state.cardId}`, "1");
  } catch (error) {
    // Private browsing can disable localStorage; the tree still works.
  }
}

const originalCompletePhoto = stage.completePhoto.bind(stage);
stage.completePhoto = function patchedCompletePhoto() {
  saveSolved();
  originalCompletePhoto();
};

const originalRegrow = stage.regrow.bind(stage);
stage.regrow = function patchedRegrow() {
  ui.editLayer.hidden = true;
  ui.resultLayer.hidden = true;
  stage.restoreEditChrome();
  originalRegrow();
};

function regrowTree() {
  clearMessages();
  ui.cardShell.classList.remove("flipped", "peek");
  stage.restoreEditChrome();
  stage.regrow();
}

window.addEventListener("hashchange", () => {
  if (/^\/c\//.test(location.pathname) || location.hash.startsWith("#card=")) {
    location.reload();
  }
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  // No service worker is required; keeping the app network-first avoids stale share data.
}

bootReceiver();
