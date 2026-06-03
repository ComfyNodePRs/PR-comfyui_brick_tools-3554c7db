import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { ComfyWidgets } from "../../scripts/widgets.js";

const IMAGE_NODE = "SaveArchVizImage";
const SEQUENCE_NODE = "SaveArchVizSequence";
const VIDEO_NODE = "SaveArchVizVideo";
const SHORT_SIDE_NODE = "BrickImageShortSide";
const PROMPT_BUILDER_NODE = "ArchVizCameraPromptBuilder";
const TARGETS = new Set([IMAGE_NODE, SEQUENCE_NODE, VIDEO_NODE]);
const DEFAULT_PROJECT = "0000_base";
const PROJECT_NAME_EXAMPLE = "1234_Client Name_Project_Name";
const PROJECT_NAME_RE = /^\d{4}_[A-Za-z0-9][A-Za-z0-9 .,&()+\-']*_[A-Za-z0-9][A-Za-z0-9 _.,&()+\-']*$/;
const PROJECT_NAME_HINT = "Project name must be copied from the project folder name.";
const PROJECT_NAME_RULE = `Use company format: ${PROJECT_NAME_EXAMPLE}`;
const NODE_MIN_WIDTH = 340;
const PROMPT_BUILDER_ACTIONS = {
  Linear: [
    "Push In",
    "Push Out",
    "Track Left-to-Right",
    "Track Right-to-Left",
    "Pan Left",
    "Pan Right",
    "Tilt Up",
    "Tilt Down",
    "Boom Up",
    "Boom Down",
  ],
  Orbit: [
    "90-Degree Arc",
    "180-Degree Semi-Circle",
    "360-Degree Full Orbit",
    "Spiral In",
    "Spiral Out",
    "Continuous Orbit (Loop)",
  ],
  Combined: [
    "Spiral Reveal",
    "Crane Orbit Reveal",
    "Parallax Push-In",
    "Diagonal Track and Pan",
    "Dolly Zoom",
  ],
  Static: [
    "One-Point Perspective",
    "Macro Close-up",
    "Locked-Off Wide Shot",
    "Detail Framing",
  ],
};
const PROMPT_BUILDER_STYLE_ALIASES = {
  "Linear (Dolly/Track)": "Linear",
  "Rotational (Pan/Tilt/Orbit)": "Orbit",
  "Combined (Cinematic)": "Combined",
  "Static (Framing)": "Static",
};
const PROMPT_BUILDER_WIDGET_ORDER = [
  "movement_style",
  "action_type",
  "speed_modifier",
  "lock_target_subject",
  "target_subject_preset",
  "target_subject",
  "stability_reinforcement",
];

function applyNodeLook(node) {
  node.color = "#364152";
  node.bgcolor = "#1c222b";
  node.boxcolor = "#0f141a";
  node.round_radius = 10;
  node.size = [Math.max(node.size?.[0] || 0, NODE_MIN_WIDTH), Math.max(node.size?.[1] || 0, 220)];
}

function stylePanel(element) {
  element.style.width = "100%";
  element.style.boxSizing = "border-box";
  element.style.display = "flex";
  element.style.flexDirection = "column";
  element.style.gap = "8px";
  element.style.padding = "8px";
  element.style.borderRadius = "10px";
  element.style.background = "#222b36";
  element.style.border = "1px solid rgba(255,255,255,0.08)";
}

function styleLabel(element) {
  element.style.fontSize = "12px";
  element.style.fontWeight = "600";
  element.style.letterSpacing = "0.02em";
  element.style.opacity = "0.92";
}

function styleInput(element) {
  element.style.width = "100%";
  element.style.boxSizing = "border-box";
  element.style.padding = "8px 10px";
  element.style.borderRadius = "8px";
  element.style.border = "1px solid rgba(255,255,255,0.12)";
  element.style.background = "#151b22";
  element.style.color = "inherit";
  element.style.outline = "none";
}

function styleButton(element) {
  element.style.width = "100%";
  element.style.boxSizing = "border-box";
  element.style.padding = "8px 10px";
  element.style.borderRadius = "8px";
  element.style.border = "1px solid rgba(255,255,255,0.12)";
  element.style.background = "#2a3340";
  element.style.color = "inherit";
  element.style.fontWeight = "600";
  element.style.cursor = "pointer";
}

function setDomWidgetHeight(widget, height) {
  if (!widget) return;
  widget.computeSize = (width) => [Math.max(width || NODE_MIN_WIDTH, NODE_MIN_WIDTH) - 24, height];
}

function ensureShortSideDisplayWidget(node, value = "Run to calculate") {
  if ((node.comfyClass || node.constructor?.comfyClass) !== SHORT_SIDE_NODE) return;
  if (!node.__brickShortSideDisplayWidget) {
    const widget = ComfyWidgets["STRING"](node, "short_size_value", ["STRING", { multiline: false }], app).widget;
    widget.inputEl.readOnly = true;
    widget.inputEl.style.border = "1px solid rgba(255,255,255,0.10)";
    widget.inputEl.style.background = "#151b22";
    widget.inputEl.style.fontFamily = "monospace";
    widget.inputEl.style.fontWeight = "700";
    widget.inputEl.style.textAlign = "center";
    widget.serialize = false;
    node.__brickShortSideDisplayWidget = widget;
  }
  node.__brickShortSideDisplayWidget.value = `Short size: ${value}`;
}

async function fetchProjects() {
  const resp = await api.fetchApi("/archviz_saver/projects", { method: "GET" });
  if (!resp.ok) {
    throw new Error(`Failed to fetch projects: ${resp.status}`);
  }
  const data = await resp.json();
  return data.projects || [DEFAULT_PROJECT];
}

async function createProject(projectName) {
  const body = new FormData();
  body.append("project_name", projectName);
  const resp = await api.fetchApi("/archviz_saver/projects", { method: "POST", body });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || "Failed to create project.");
  }
  return data;
}

function getWidget(node, name) {
  return node.widgets?.find((w) => w.name === name);
}

function cachePromptBuilderWidgets(node) {
  if ((node.comfyClass || node.constructor?.comfyClass) !== PROMPT_BUILDER_NODE) return;

  node.__brickPromptBuilderWidgetCache = node.__brickPromptBuilderWidgetCache || {};
  for (const name of PROMPT_BUILDER_WIDGET_ORDER) {
    const widget = getWidget(node, name);
    if (widget) {
      node.__brickPromptBuilderWidgetCache[name] = widget;
    }
  }
}

function getPromptBuilderWidget(node, name) {
  return getWidget(node, name) || node.__brickPromptBuilderWidgetCache?.[name];
}

function setWidgetVisible(widget, visible) {
  if (!widget) return;

  const currentlyHidden =
    widget.hidden === true ||
    widget.options?.hidden === true ||
    widget.__archvizHidden === true;
  const changed = currentlyHidden === visible;

  widget.options = widget.options || {};
  widget.options.hidden = !visible;
  widget.hidden = !visible;

  if (!widget.__archvizOriginalType) {
    widget.__archvizOriginalType = widget.type;
  }
  if (!widget.__archvizOriginalComputeSize) {
    widget.__archvizOriginalComputeSize = widget.computeSize;
  }

  if (visible) {
    widget.type = widget.__archvizOriginalType || widget.type;
    widget.computeSize = widget.__archvizOriginalComputeSize || widget.computeSize;
    delete widget.__archvizHidden;
  } else {
    widget.type = widget.__archvizOriginalType || widget.type;
    widget.computeSize = () => [0, -4];
    widget.__archvizHidden = true;
  }

  for (const linked of widget.linkedWidgets || []) {
    linked.options = linked.options || {};
    linked.options.hidden = !visible;
    linked.hidden = !visible;
  }

  return changed;
}

function refreshNodeLayout(node) {
  if (typeof node.computeSize === "function") {
    const size = node.computeSize();
    node.size = [Math.max(size[0], NODE_MIN_WIDTH), size[1]];
  }
  node.setDirtyCanvas?.(true, true);
  app.graph.setDirtyCanvas(true, true);
}

function wrapWidgetCallback(widget, callback) {
  if (!widget || widget.__brickPromptBuilderWrapped) return;

  const originalCallback = widget.callback;
  widget.callback = function (...args) {
    const result =
      typeof originalCallback === "function"
        ? originalCallback.apply(this, args)
        : undefined;
    queueMicrotask(callback);
    requestAnimationFrame(callback);
    setTimeout(callback, 50);
    return result;
  };
  widget.__brickPromptBuilderWrapped = true;
}

function getPromptBuilderActions(movementStyle) {
  return PROMPT_BUILDER_ACTIONS[movementStyle] || PROMPT_BUILDER_ACTIONS.Linear;
}

function updatePromptBuilderActionOptions(node) {
  cachePromptBuilderWidgets(node);

  const movementWidget = getPromptBuilderWidget(node, "movement_style");
  const actionWidget = getPromptBuilderWidget(node, "action_type");
  if (!movementWidget || !actionWidget) return;

  const normalizedStyle =
    PROMPT_BUILDER_STYLE_ALIASES[movementWidget.value] || movementWidget.value;
  if (normalizedStyle !== movementWidget.value) {
    movementWidget.value = normalizedStyle;
  }

  const actions = getPromptBuilderActions(normalizedStyle);
  actionWidget.options = actionWidget.options || {};
  actionWidget.options.values = actions;

  if (!actions.includes(actionWidget.value)) {
    actionWidget.value = actions[0];
  }
}

function restoreNativeWidgetState(widget) {
  if (!widget) return;

  widget.options = widget.options || {};
  widget.options.hidden = false;
  widget.hidden = false;
  widget.type = widget.__archvizOriginalType || widget.type;
  widget.computeSize = widget.__archvizOriginalComputeSize || widget.computeSize;
  delete widget.__archvizHidden;

  for (const linked of widget.linkedWidgets || []) {
    linked.options = linked.options || {};
    linked.options.hidden = false;
    linked.hidden = false;
  }
}

function removePromptBuilderWidget(node, widget) {
  if (!widget || !Array.isArray(node.widgets)) return false;

  const index = node.widgets.indexOf(widget);
  if (index === -1) return false;

  node.widgets.splice(index, 1);
  return true;
}

function insertPromptBuilderWidget(node, widget, afterName) {
  if (!widget || !Array.isArray(node.widgets)) return false;
  if (node.widgets.includes(widget)) return false;

  restoreNativeWidgetState(widget);

  const anchor = getPromptBuilderWidget(node, afterName);
  const anchorIndex = anchor ? node.widgets.indexOf(anchor) : -1;
  const insertIndex = anchorIndex >= 0 ? anchorIndex + 1 : node.widgets.length;
  node.widgets.splice(insertIndex, 0, widget);
  return true;
}

function setPromptBuilderWidgetInList(node, name, visible, afterName) {
  const widget = getPromptBuilderWidget(node, name);
  return visible
    ? insertPromptBuilderWidget(node, widget, afterName)
    : removePromptBuilderWidget(node, widget);
}

function updatePromptBuilderSubjectWidgets(node) {
  cachePromptBuilderWidgets(node);

  const lockWidget = getPromptBuilderWidget(node, "lock_target_subject");
  const presetWidget = getPromptBuilderWidget(node, "target_subject_preset");
  const lockValue = String(lockWidget?.value ?? "true").toLowerCase();
  const locked = !["false", "0", "off", "no", "disabled"].includes(lockValue);
  const customSubject = presetWidget?.value === "Custom";

  const presetChanged = setPromptBuilderWidgetInList(
    node,
    "target_subject_preset",
    locked,
    "lock_target_subject",
  );
  const subjectChanged = setPromptBuilderWidgetInList(
    node,
    "target_subject",
    locked && customSubject,
    "target_subject_preset",
  );

  return Boolean(presetChanged || subjectChanged);
}

function updatePromptBuilderWidgets(node) {
  updatePromptBuilderActionOptions(node);
  const subjectVisibilityChanged = updatePromptBuilderSubjectWidgets(node);
  if (subjectVisibilityChanged || !node.__brickPromptBuilderLaidOut) {
    node.__brickPromptBuilderLaidOut = true;
    refreshNodeLayout(node);
  }
}

function reorderPromptBuilderWidgets(node) {
  if ((node.comfyClass || node.constructor?.comfyClass) !== PROMPT_BUILDER_NODE) return;
  if (!Array.isArray(node.widgets) || !node.widgets.length) return;

  cachePromptBuilderWidgets(node);

  const preferred = PROMPT_BUILDER_WIDGET_ORDER
    .map((name) => getWidget(node, name))
    .filter(Boolean);
  const preferredSet = new Set(preferred);
  const remaining = node.widgets.filter((widget) => !preferredSet.has(widget));
  node.widgets = [...preferred, ...remaining];
  refreshNodeLayout(node);
}

function setupPromptBuilderUi(node) {
  if ((node.comfyClass || node.constructor?.comfyClass) !== PROMPT_BUILDER_NODE) return;

  cachePromptBuilderWidgets(node);

  const movementWidget = getPromptBuilderWidget(node, "movement_style");
  const lockWidget = getPromptBuilderWidget(node, "lock_target_subject");
  const presetWidget = getPromptBuilderWidget(node, "target_subject_preset");

  wrapWidgetCallback(movementWidget, () => updatePromptBuilderWidgets(node));
  wrapWidgetCallback(lockWidget, () => updatePromptBuilderWidgets(node));
  wrapWidgetCallback(presetWidget, () => updatePromptBuilderWidgets(node));

  const originalOnConfigure = node.onConfigure;
  node.onConfigure = function (...args) {
    const result =
      typeof originalOnConfigure === "function"
        ? originalOnConfigure.apply(this, args)
        : undefined;
    queueMicrotask(() => updatePromptBuilderWidgets(this));
    return result;
  };

  const originalOnDrawForeground = node.onDrawForeground;
  node.onDrawForeground = function (...args) {
    originalOnDrawForeground?.apply(this, args);
    if (updatePromptBuilderSubjectWidgets(this) && !this.__brickPromptBuilderPendingLayout) {
      this.__brickPromptBuilderPendingLayout = true;
      requestAnimationFrame(() => {
        this.__brickPromptBuilderPendingLayout = false;
        refreshNodeLayout(this);
      });
    }
  };

  reorderPromptBuilderWidgets(node);
  updatePromptBuilderWidgets(node);
}

function ensureCameraInputWidget(node) {
  if ((node.comfyClass || node.constructor?.comfyClass) !== IMAGE_NODE) return;
  if (node.__archvizCameraDomWidget) return node.__archvizCameraDomWidget;

  const wrap = document.createElement("div");
  stylePanel(wrap);
  wrap.style.marginBottom = "6px";

  const label = document.createElement("label");
  label.textContent = "Camera Number";
  styleLabel(label);

  const input = document.createElement("input");
  input.type = "number";
  input.step = "1";
  input.min = "0";
  input.placeholder = "0";
  styleInput(input);

  wrap.appendChild(label);
  wrap.appendChild(input);

  const domWidget = node.addDOMWidget("camera_value", "camera_value", wrap);
  setDomWidgetHeight(domWidget, 86);
  node.__archvizCameraDomWidget = domWidget;
  node.__archvizCameraDomLabel = label;
  node.__archvizCameraDomInput = input;

  input.addEventListener("input", () => {
    syncCameraDomToHiddenWidgets(node);
  });
  input.addEventListener("change", () => {
    syncCameraDomToHiddenWidgets(node);
  });

  return domWidget;
}

function syncCameraDomToHiddenWidgets(node) {
  const modeWidget = getWidget(node, "camera_mode");
  const numberWidget = getWidget(node, "camera_number");
  const nameWidget = getWidget(node, "camera_name");
  const input = node.__archvizCameraDomInput;
  if (!modeWidget || !numberWidget || !nameWidget || !input) return;

  if (modeWidget.value === "camera_name") {
    const value = String(input.value ?? "");
    nameWidget.value = value;
    if (typeof nameWidget.callback === "function") nameWidget.callback(value, app.canvas, node, null, nameWidget);
  } else {
    const parsed = Number.parseInt(input.value, 10);
    const value = Number.isFinite(parsed) ? parsed : 0;
    numberWidget.value = value;
    if (typeof numberWidget.callback === "function") numberWidget.callback(value, app.canvas, node, null, numberWidget);
  }
}

function updateCameraWidgets(node) {
  if ((node.comfyClass || node.constructor?.comfyClass) !== IMAGE_NODE) return;

  const modeWidget = getWidget(node, "camera_mode");
  const numberWidget = getWidget(node, "camera_number");
  const nameWidget = getWidget(node, "camera_name");
  if (!modeWidget || !numberWidget || !nameWidget) return;

  setWidgetVisible(numberWidget, false);
  setWidgetVisible(nameWidget, false);
  ensureCameraInputWidget(node);

  const input = node.__archvizCameraDomInput;
  const label = node.__archvizCameraDomLabel;
  if (!input || !label) return;

  if (modeWidget.value === "camera_name") {
    label.textContent = "Camera Name";
    input.type = "text";
    input.step = "";
    input.min = "";
    input.placeholder = "name";
    input.value = nameWidget.value ?? "";
  } else {
    label.textContent = "Camera Number";
    input.type = "number";
    input.step = "1";
    input.min = "0";
    input.placeholder = "0";
    const value = Number.isFinite(Number(numberWidget.value)) ? String(numberWidget.value) : "0";
    input.value = value;
  }

  reorderImageNodeWidgets(node);

  if (typeof node.computeSize === "function") {
    node.size = [Math.max(node.computeSize()[0], NODE_MIN_WIDTH), node.computeSize()[1]];
  }
  node.setDirtyCanvas?.(true, true);
  app.graph.setDirtyCanvas(true, true);
}


function reorderImageNodeWidgets(node) {
  if ((node.comfyClass || node.constructor?.comfyClass) !== IMAGE_NODE) return;
  if (!Array.isArray(node.widgets) || !node.widgets.length) return;

  const get = (name) => node.widgets.find((w) => w?.name === name);
  const projectWidget = get("project_name");
  const modelPrefixWidget = get("model_prefix");
  const modeWidget = get("camera_mode");
  const cameraDomWidget = get("camera_value");
  const createDomWidget = get("create_project_dom");
  const numberWidget = get("camera_number");
  const nameWidget = get("camera_name");

  const preferred = [projectWidget, modelPrefixWidget, modeWidget, cameraDomWidget, createDomWidget, numberWidget, nameWidget].filter(Boolean);
  const preferredSet = new Set(preferred);
  const remaining = node.widgets.filter((w) => !preferredSet.has(w));
  node.widgets = [...preferred, ...remaining];

  if (typeof node.computeSize === "function") {
    node.size = [Math.max(node.computeSize()[0], NODE_MIN_WIDTH), node.computeSize()[1]];
  }
  node.setDirtyCanvas?.(true, true);
  app.graph.setDirtyCanvas(true, true);
}

function getProjectWidget(node) {
  return getWidget(node, "project_name");
}

function setProjectOptions(node, projects, selected = null) {
  const projectWidget = getProjectWidget(node);
  if (!projectWidget) return;

  const values = Array.from(new Set([DEFAULT_PROJECT, ...(projects || [])]));
  projectWidget.options = projectWidget.options || {};
  projectWidget.options.values = values;

  if (selected && values.includes(selected)) {
    projectWidget.value = selected;
  } else if (!values.includes(projectWidget.value)) {
    projectWidget.value = DEFAULT_PROJECT;
  } else if (!projectWidget.value) {
    projectWidget.value = DEFAULT_PROJECT;
  }

  node.setDirtyCanvas?.(true, true);
  app.graph.setDirtyCanvas(true, true);
}

async function refreshProjects(node, selected = null) {
  const projects = await fetchProjects();
  const projectWidget = getProjectWidget(node);
  const preferredSelection =
    selected !== null && selected !== undefined ? selected : projectWidget?.value ?? null;
  setProjectOptions(node, projects, preferredSelection);
}

function toast(severity, detail) {
  app.extensionManager.toast?.add?.({
    severity,
    summary: "Brick Tools",
    detail,
    life: 4000,
  });
}

function promptProjectName() {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "100000",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "24px",
      background: "rgba(0,0,0,0.56)",
    });

    const card = document.createElement("div");
    Object.assign(card.style, {
      width: "min(420px, calc(100vw - 32px))",
      boxSizing: "border-box",
      padding: "22px",
      borderRadius: "12px",
      border: "1px solid rgba(255,255,255,0.14)",
      background: "#181b20",
      color: "#f3f5f7",
      boxShadow: "0 18px 60px rgba(0,0,0,0.42)",
      fontFamily: "inherit",
    });

    const titleRow = document.createElement("div");
    Object.assign(titleRow.style, {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: "12px",
      marginBottom: "18px",
    });

    const title = document.createElement("div");
    title.textContent = "Create Brick Project";
    Object.assign(title.style, { fontSize: "18px", fontWeight: "700" });

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.textContent = "x";
    Object.assign(closeButton.style, {
      border: "0",
      background: "transparent",
      color: "inherit",
      fontSize: "20px",
      cursor: "pointer",
      opacity: "0.75",
    });

    const hint = document.createElement("div");
    hint.textContent = "Copy exact project folder name.";
    Object.assign(hint.style, {
      fontSize: "13px",
      lineHeight: "1.45",
      color: "#dbe6ff",
      marginBottom: "8px",
    });

    const example = document.createElement("div");
    example.textContent = `Example: ${PROJECT_NAME_EXAMPLE}`;
    Object.assign(example.style, {
      padding: "9px 10px",
      borderRadius: "8px",
      background: "#11161d",
      border: "1px solid rgba(255,255,255,0.1)",
      color: "#8bb7ff",
      fontSize: "12px",
      lineHeight: "1.45",
      wordBreak: "break-word",
      marginBottom: "14px",
    });

    const input = document.createElement("input");
    input.type = "text";
    input.value = "";
    input.placeholder = "";
    Object.assign(input.style, {
      width: "100%",
      boxSizing: "border-box",
      minHeight: "40px",
      padding: "9px 10px",
      borderRadius: "8px",
      border: "1px solid #4f8cff",
      background: "#10141a",
      color: "inherit",
      outline: "none",
      font: "inherit",
    });

    const actions = document.createElement("div");
    Object.assign(actions.style, {
      display: "flex",
      gap: "10px",
      marginTop: "16px",
    });

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.textContent = "Cancel";
    const confirmButton = document.createElement("button");
    confirmButton.type = "button";
    confirmButton.textContent = "Confirm";

    for (const button of [cancelButton, confirmButton]) {
      Object.assign(button.style, {
        flex: "1",
        minHeight: "38px",
        border: "1px solid rgba(255,255,255,0.12)",
        borderRadius: "8px",
        background: "#2a2d33",
        color: "inherit",
        fontWeight: "700",
        cursor: "pointer",
      });
    }
    confirmButton.style.background = "#345fdd";
    confirmButton.style.borderColor = "#4f8cff";

    let finished = false;
    const finish = (value) => {
      if (finished) return;
      finished = true;
      document.removeEventListener("keydown", onKeyDown);
      overlay.remove();
      resolve(value);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") finish(null);
      if (event.key === "Enter" && document.activeElement === input) finish(input.value);
    };

    closeButton.addEventListener("click", () => finish(null));
    cancelButton.addEventListener("click", () => finish(null));
    confirmButton.addEventListener("click", () => finish(input.value));
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(null);
    });
    document.addEventListener("keydown", onKeyDown);

    titleRow.append(title, closeButton);
    actions.append(cancelButton, confirmButton);
    card.append(titleRow, hint, example, input, actions);
    overlay.append(card);
    document.body.appendChild(overlay);
    window.setTimeout(() => input.focus(), 0);
  });
}

function isValidProjectName(value) {
  const clean = String(value ?? "").trim();
  return clean !== DEFAULT_PROJECT && PROJECT_NAME_RE.test(clean);
}

function isInvalidProjectName(value) {
  return !isValidProjectName(value);
}

function findInvalidSaverProjectNodes(prompt) {
  const output = prompt?.output || {};
  const invalid = [];

  for (const [nodeId, nodeData] of Object.entries(output)) {
    if (!TARGETS.has(nodeData?.class_type)) continue;

    const graphNode = app.graph?.getNodeById?.(Number(nodeId));
    const widgetValue = graphNode ? getProjectWidget(graphNode)?.value : undefined;
    const promptValue = nodeData?.inputs?.project_name;
    const projectName = typeof promptValue === "string" ? promptValue : widgetValue;

    if (isInvalidProjectName(projectName)) {
      invalid.push({
        id: nodeId,
        title: graphNode?.title || nodeData.class_type,
        projectName: String(projectName ?? "").trim(),
      });
    }
  }

  return invalid;
}

function coerceIntInput(value, fallback = 0) {
  if (Array.isArray(value)) return value;
  if (value === null || value === undefined) return fallback;
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);

  const clean = String(value).trim();
  if (!clean) return fallback;

  const parsed = Number.parseInt(clean, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function sanitizeSaverPromptInputs(prompt) {
  const output = prompt?.output || {};

  for (const nodeData of Object.values(output)) {
    if (!TARGETS.has(nodeData?.class_type)) continue;
    const inputs = nodeData.inputs || {};

    if (nodeData.class_type === IMAGE_NODE && inputs.camera_mode !== "camera_name") {
      inputs.camera_number = coerceIntInput(inputs.camera_number, 1);
    }

    if (nodeData.class_type === SEQUENCE_NODE || nodeData.class_type === VIDEO_NODE) {
      inputs.shot_number = coerceIntInput(inputs.shot_number, 0);
    }
  }
}

function installProjectQueueGuard() {
  if (window.__brickSaverProjectQueueGuardInstalled) return;
  window.__brickSaverProjectQueueGuardInstalled = true;

  const originalQueuePrompt = api.queuePrompt;
  api.queuePrompt = async function (number, prompt, ...args) {
    sanitizeSaverPromptInputs(prompt);

    const invalid = findInvalidSaverProjectNodes(prompt);
    if (invalid.length) {
      const nodeList = invalid.map((node) => `${node.title} (#${node.id})`).join(", ");
      const message =
        `Brick Saver blocked this run. Choose or create the correct project before queueing. ` +
        `"${DEFAULT_PROJECT}" is only a placeholder. ${PROJECT_NAME_HINT} ${PROJECT_NAME_RULE}. Check: ${nodeList}`;

      toast("error", message);
      alert(message);
      throw new Error(message);
    }

    return originalQueuePrompt.call(this, number, prompt, ...args);
  };
}

installProjectQueueGuard();

async function promptAndCreateProject(node) {
  try {
    const name = await promptProjectName();

    if (name === null) return;
    const trimmed = String(name).trim();
    if (!trimmed) return;
    if (!isValidProjectName(trimmed)) {
      toast("error", PROJECT_NAME_RULE);
      return;
    }

    const data = await createProject(trimmed);
    setProjectOptions(node, data.projects || [], data.project_name);
    toast("success", `Project created: ${data.project_name}`);
  } catch (error) {
    console.error(error);
    toast("error", error.message || "Could not create project.");
  }
}

function reorderSequenceNodeWidgets(node) {
  if ((node.comfyClass || node.constructor?.comfyClass) !== SEQUENCE_NODE) return;
  if (!Array.isArray(node.widgets) || !node.widgets.length) return;

  const get = (name) => node.widgets.find((w) => w?.name === name);
  const projectWidget = get("project_name");
  const modelPrefixWidget = get("model_prefix");
  const shotWidget = get("shot_number");
  const createDomWidget = get("create_project_dom");
  const downloadDomWidget = get("download_zip_dom");

  const preferred = [projectWidget, modelPrefixWidget, shotWidget, createDomWidget, downloadDomWidget].filter(Boolean);
  const preferredSet = new Set(preferred);
  const remaining = node.widgets.filter((w) => !preferredSet.has(w));
  node.widgets = [...preferred, ...remaining];

  if (typeof node.computeSize === "function") {
    node.size = [Math.max(node.computeSize()[0], NODE_MIN_WIDTH), node.computeSize()[1]];
  }
  node.setDirtyCanvas?.(true, true);
  app.graph.setDirtyCanvas(true, true);
}

function reorderVideoNodeWidgets(node) {
  if ((node.comfyClass || node.constructor?.comfyClass) !== VIDEO_NODE) return;
  if (!Array.isArray(node.widgets) || !node.widgets.length) return;

  const get = (name) => node.widgets.find((w) => w?.name === name);
  const projectWidget = get("project_name");
  const modelPrefixWidget = get("model_prefix");
  const shotWidget = get("shot_number");
  const formatWidget = get("format");
  const codecWidget = get("codec");
  const createDomWidget = get("create_project_dom");

  const preferred = [projectWidget, modelPrefixWidget, shotWidget, formatWidget, codecWidget, createDomWidget].filter(Boolean);
  const preferredSet = new Set(preferred);
  const remaining = node.widgets.filter((w) => !preferredSet.has(w));
  node.widgets = [...preferred, ...remaining];

  if (typeof node.computeSize === "function") {
    node.size = [Math.max(node.computeSize()[0], NODE_MIN_WIDTH), node.computeSize()[1]];
  }
  node.setDirtyCanvas?.(true, true);
  app.graph.setDirtyCanvas(true, true);
}

function ensureCreateProjectDomButton(node) {
  const comfyClass = node.comfyClass || node.constructor?.comfyClass;
  if (!TARGETS.has(comfyClass)) return;
  if (node.__archvizCreateProjectDomWidget) return;

  const wrap = document.createElement("div");
  wrap.style.width = "100%";
  wrap.style.boxSizing = "border-box";
  wrap.style.paddingTop = comfyClass === SEQUENCE_NODE ? "6px" : "10px";
  wrap.style.marginBottom = comfyClass === SEQUENCE_NODE ? "2px" : "4px";

  const button = document.createElement("button");
  button.textContent = "Create Project";
  styleButton(button);
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await promptAndCreateProject(node);
  });

  wrap.appendChild(button);
  const domWidget = node.addDOMWidget("create_project_dom", "create_project_dom", wrap);
  setDomWidgetHeight(domWidget, 54);
  node.__archvizCreateProjectDomWidget = domWidget;

  if (comfyClass === IMAGE_NODE) {
    reorderImageNodeWidgets(node);
  } else if (comfyClass === SEQUENCE_NODE) {
    reorderSequenceNodeWidgets(node);
  } else if (comfyClass === VIDEO_NODE) {
    reorderVideoNodeWidgets(node);
  }
}

function getDownloadFilenameFromHeader(header) {
  if (!header) return null;
  const match = /filename="?([^";]+)"?/i.exec(header);
  return match?.[1] || null;
}

async function downloadLatestSequenceZip(node) {
  try {
    const resp = await api.fetchApi(`/archviz_saver/sequence/download?node_id=${encodeURIComponent(node.id)}`, { method: "GET" });
    if (!resp.ok) {
      let message = `Download failed: ${resp.status}`;
      try {
        const data = await resp.json();
        if (data?.error) message = data.error;
      } catch {}
      throw new Error(message);
    }

    const blob = await resp.blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = getDownloadFilenameFromHeader(resp.headers.get("Content-Disposition")) || "sequence.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
    toast("success", "Sequence ZIP downloaded.");
  } catch (error) {
    console.error(error);
    toast("error", error.message || "Could not download sequence ZIP.");
  }
}

function ensureSequenceDownloadDomButton(node) {
  if ((node.comfyClass || node.constructor?.comfyClass) !== SEQUENCE_NODE) return;
  if (node.__archvizSequenceDownloadDomWidget) return;

  const wrap = document.createElement("div");
  wrap.style.width = "100%";
  wrap.style.boxSizing = "border-box";
  wrap.style.paddingTop = "6px";
  wrap.style.marginBottom = "2px";

  const button = document.createElement("button");
  button.textContent = "Download ZIP";
  styleButton(button);
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await downloadLatestSequenceZip(node);
  });

  wrap.appendChild(button);
  const domWidget = node.addDOMWidget("download_zip_dom", "download_zip_dom", wrap);
  setDomWidgetHeight(domWidget, 50);
  node.__archvizSequenceDownloadDomWidget = domWidget;
  reorderSequenceNodeWidgets(node);
}

app.registerExtension({
  name: "archviz.saver.project-ui",
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== SHORT_SIDE_NODE) return;

    const onExecuted = nodeType.prototype.onExecuted;
    nodeType.prototype.onExecuted = function (message) {
      onExecuted?.apply(this, arguments);
      const value = message?.text?.[0] ?? "0";
      ensureShortSideDisplayWidget(this, value);

      requestAnimationFrame(() => {
        const size = this.computeSize?.() || this.size;
        if (size) {
          this.setSize?.([Math.max(size[0], NODE_MIN_WIDTH), Math.max(size[1], 120)]);
        }
        app.graph.setDirtyCanvas(true, false);
      });
    };
  },
  async nodeCreated(node) {
    const comfyClass = node.comfyClass || node.constructor?.comfyClass || node.constructor?.ComfyClass;
    if (comfyClass === SHORT_SIDE_NODE) {
      applyNodeLook(node);
      ensureShortSideDisplayWidget(node);
      if (typeof node.computeSize === "function") {
        node.size = [Math.max(node.computeSize()[0], NODE_MIN_WIDTH), node.computeSize()[1]];
      }
      return;
    }

    if (comfyClass === PROMPT_BUILDER_NODE) {
      setupPromptBuilderUi(node);
      return;
    }

    if (!TARGETS.has(comfyClass)) return;

    applyNodeLook(node);
    ensureCreateProjectDomButton(node);
    ensureSequenceDownloadDomButton(node);

    if (comfyClass === IMAGE_NODE) {
      const modeWidget = getWidget(node, "camera_mode");
      if (modeWidget) {
        const originalCallback = modeWidget.callback;
        modeWidget.callback = (...args) => {
          if (typeof originalCallback === "function") originalCallback(...args);
          updateCameraWidgets(node);
        };
      }

      const originalOnConfigure = node.onConfigure;
      node.onConfigure = function (...args) {
        const result = typeof originalOnConfigure === "function" ? originalOnConfigure.apply(this, args) : undefined;
        queueMicrotask(() => updateCameraWidgets(this));
        return result;
      };

      updateCameraWidgets(node);
      reorderImageNodeWidgets(node);
    }

    if (typeof node.computeSize === "function") {
      node.size = [Math.max(node.computeSize()[0], NODE_MIN_WIDTH), node.computeSize()[1]];
    }

    try {
      await refreshProjects(node);
    } catch (error) {
      console.warn("Brick Tools project refresh failed", error);
    }
  },
});
