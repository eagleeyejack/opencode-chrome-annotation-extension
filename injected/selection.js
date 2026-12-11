// injected/selection.js - side-panel selection mode
(() => {
  if (globalThis.__opc_selection) {
    try {
      globalThis.__opc_selection.cleanup();
    } catch {}
  }
  const root = document.createElement("div");
  root.id = "__opc_selection_root";
  root.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:2147483647",
    "pointer-events:none"
  ].join(";");
  const box = document.createElement("div");
  box.style.cssText = [
    "position:fixed",
    "border:2px solid rgba(165,180,252,0.95)",
    "background:rgba(165,180,252,0.18)",
    "box-shadow:0 0 0 1px rgba(0,0,0,0.12)",
    "pointer-events:none",
    "display:none"
  ].join(";");
  root.appendChild(box);
  document.documentElement.appendChild(root);

  const ROLE_BY_TAG = {
    A: "link",
    BUTTON: "button",
    INPUT: "textbox",
    SELECT: "combobox",
    TEXTAREA: "textbox"
  };
  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function")
      return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }
  function inferRole(el) {
    return el.getAttribute("role") || ROLE_BY_TAG[el.tagName] || "";
  }
  function buildSelector(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE)
      return "";
    if (el.id)
      return `#${cssEscape(el.id)}`;
    const parts = [];
    let current = el;
    while (current && current.nodeType === Node.ELEMENT_NODE && parts.length < 5) {
      let part = current.tagName.toLowerCase();
      if (current.classList && current.classList.length) {
        part += "." + Array.from(current.classList).slice(0, 2).map(cssEscape).join(".");
      }
      const parent = current.parentElement;
      if (parent) {
        const currentTag = current.tagName;
        const siblings = Array.from(parent.children).filter((child) => child.tagName === currentTag);
        if (siblings.length > 1) {
          part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
        }
      }
      parts.unshift(part);
      if (current.parentElement?.id) {
        parts.unshift(`#${cssEscape(current.parentElement.id)}`);
        break;
      }
      current = current.parentElement;
    }
    return parts.join(" > ");
  }
  const LOCATOR_ATTRS = [
    "data-testid",
    "data-test",
    "data-cy",
    "data-slot",
    "data-component",
    "name",
    "type",
    "placeholder",
    "href",
    "src",
    "for"
  ];
  function describeAttributes(el) {
    const out = {};
    for (const name of LOCATOR_ATTRS) {
      const value = el.getAttribute(name);
      if (!value)
        continue;
      if ((name === "src" || name === "href") && /^data:/i.test(value))
        continue;
      out[name] = value.trim().replace(/\s+/g, " ").slice(0, 160);
    }
    return Object.keys(out).length ? out : null;
  }
  function describeSource(el) {
    let current = el;
    for (let depth = 0; current && depth < 6; depth++, current = current.parentElement) {
      const file = current.getAttribute?.("data-astro-source-file") || current.getAttribute?.("data-source-file");
      if (file) {
        const loc = current.getAttribute?.("data-astro-source-loc") || current.getAttribute?.("data-source-line") || "";
        return loc ? `${file}:${loc}` : file;
      }
    }
    return "";
  }
  function describeOpeningTag(el) {
    const tag = el.tagName.toLowerCase();
    const parts = [`<${tag}`];
    for (const attr of Array.from(el.attributes || [])) {
      const name = attr.name;
      if (name === "value")
        continue;
      let val = String(attr.value || "").replace(/\s+/g, " ").trim();
      if ((name === "src" || name === "href") && /^data:/i.test(val))
        continue;
      if (name === "style" && val.length > 80)
        continue;
      if (val.length > 80)
        val = `${val.slice(0, 77)}...`;
      const piece = val ? ` ${name}="${val.replace(/"/g, "&quot;")}"` : ` ${name}`;
      if (parts.join("").length + piece.length > 296) {
        parts.push(" ...");
        break;
      }
      parts.push(piece);
    }
    parts.push(">");
    return parts.join("");
  }
  function describeStyles(el) {
    let cs;
    try {
      cs = window.getComputedStyle(el);
    } catch {
      return null;
    }
    if (!cs)
      return null;
    const out = {};
    if (cs.display)
      out.display = cs.display;
    if (cs.position && cs.position !== "static")
      out.position = cs.position;
    if (cs.zIndex && cs.zIndex !== "auto")
      out.zIndex = cs.zIndex;
    const family = (cs.fontFamily || "").split(",")[0]?.trim().replace(/^["']|["']$/g, "") || "";
    const font = [cs.fontWeight, cs.fontSize, family].filter(Boolean).join(" ");
    if (font)
      out.font = font;
    if (cs.color)
      out.color = cs.color;
    if (cs.backgroundColor && cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent")
      out.background = cs.backgroundColor;
    if (cs.padding && cs.padding !== "0px")
      out.padding = cs.padding;
    if (cs.margin && cs.margin !== "0px")
      out.margin = cs.margin;
    if (cs.gap && cs.gap !== "normal" && cs.gap !== "0px")
      out.gap = cs.gap;
    if (cs.borderRadius && cs.borderRadius !== "0px")
      out.borderRadius = cs.borderRadius;
    return Object.keys(out).length ? out : null;
  }
  function describeState(el) {
    const out = [];
    if (el.disabled === true || el.getAttribute("aria-disabled") === "true")
      out.push("disabled");
    if (el.checked === true)
      out.push("checked");
    if (el.open === true)
      out.push("open");
    for (const attr of ["aria-expanded", "aria-selected", "aria-pressed", "aria-current", "aria-invalid"]) {
      const value = el.getAttribute(attr);
      if (value && value !== "false")
        out.push(`${attr}=${value}`);
    }
    return out.length ? out : null;
  }
  function describeElement(el) {
    const rect = el.getBoundingClientRect();
    const element = {
      selector: buildSelector(el),
      tag: el.tagName.toLowerCase(),
      role: inferRole(el),
      text: (el.innerText || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 500),
      ariaLabel: el.getAttribute("aria-label"),
      id: el.id || null,
      className: typeof el.className === "string" ? el.className.trim().replace(/\s+/g, " ") : "",
      html: describeOpeningTag(el),
      rect: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      }
    };
    const attributes = describeAttributes(el);
    if (attributes)
      element.attributes = attributes;
    const styles = describeStyles(el);
    if (styles)
      element.styles = styles;
    const state = describeState(el);
    if (state)
      element.state = state;
    const source = describeSource(el);
    if (source)
      element.source = source;
    return element;
  }
  function describeViewport() {
    let colorScheme = "";
    try {
      if (window.matchMedia)
        colorScheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch {}
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1,
      scrollX: Math.round(window.scrollX || 0),
      scrollY: Math.round(window.scrollY || 0),
      colorScheme
    };
  }

  let locked = false;
  let done = false;
  function send(payload) {
    try {
      chrome.runtime.sendMessage(payload);
    } catch {}
  }
  function updateHighlight(el) {
    if (!el) {
      box.style.display = "none";
      return;
    }
    const rect = el.getBoundingClientRect();
    box.style.display = "block";
    box.style.top = `${rect.top}px`;
    box.style.left = `${rect.left}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
  }
  function resetHighlightStyle() {
    box.style.borderColor = "rgba(165,180,252,0.95)";
    box.style.background = "rgba(165,180,252,0.18)";
  }
  function onMouseMove(event) {
    if (locked || done)
      return;
    const el = document.elementFromPoint(event.clientX, event.clientY);
    if (!el || root.contains(el))
      return;
    updateHighlight(el);
  }
  function onClick(event) {
    if (locked || done)
      return;
    const el = document.elementFromPoint(event.clientX, event.clientY);
    if (!el || root.contains(el))
      return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    locked = true;
    updateHighlight(el);
    box.style.borderColor = "rgba(74,222,128,0.95)";
    box.style.background = "rgba(74,222,128,0.15)";
    send({
      type: "selection_pick",
      element: describeElement(el),
      viewport: describeViewport()
    });
  }
  function onKeyDown(event) {
    if (event.key !== "Escape" || done)
      return;
    event.preventDefault();
    exit("cancel");
  }
  function onMessage(message, sender, sendResponse) {
    if (!message || typeof message !== "object")
      return;
    if (message.type === "opc_selection_reenter" && !done) {
      locked = false;
      resetHighlightStyle();
      updateHighlight(null);
      sendResponse({ ok: true });
      return;
    }
    if (message.type === "opc_selection_exit" && !done) {
      cleanup();
      sendResponse({ ok: true, exited: true });
    }
  }
  function cleanup() {
    if (done)
      return;
    done = true;
    document.removeEventListener("mousemove", onMouseMove, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pagehide", onPageHide);
    try {
      chrome.runtime.onMessage.removeListener(onMessage);
    } catch {}
    root.remove();
    if (globalThis.__opc_selection === api)
      globalThis.__opc_selection = null;
  }
  function exit(reason) {
    cleanup();
    send({ type: reason === "cancel" ? "selection_cancel" : "selection_exited" });
  }

  // The picked element belongs to this document. When the page navigates away
  // the selection is gone, so tell the background to drop its saved copy.
  function onPageHide() {
    if (!done)
      exit("exited");
  }

  chrome.runtime.onMessage.addListener(onMessage);
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("mousemove", onMouseMove, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKeyDown, true);
  const api = { cleanup };
  globalThis.__opc_selection = api;
})();
