/*
 * Vestel & Toshiba TV remote card.
 *
 * layout: remote (default)  round d-pad, volume slider and live TV state.
 *         The layout follows the universal-remote-card setup shared by
 *         @Dieghito72, built into this card so nothing else is needed.
 * layout: keyboard          the remote plus a text box: types on the TV, opens
 *         links and searches. Only for TVs that accept text over the network.
 * layout: classic           the 3-column button grid of earlier versions.
 */

const DOMAIN = "vestel_toshiba_tv";
const REPEAT_DELAY = 400; // ms a key is held before it starts repeating
const REPEAT_EVERY = 200; // ms between repeats while held
const OFF_STATES = ["off", "standby", "unavailable", "unknown"];

// Remote layout, row by row; "text" is only shown with layout: keyboard. "dpad", "text" and "slider" are drawn separately.
const REMOTE_ROWS = [
  [
    { power: true, icon: "mdi:power", label: "Power" },
    { key: "internet", icon: "mdi:web", label: "Internet" },
    { key: "source", icon: "mdi:video-input-hdmi", label: "Source" },
  ],
  [
    { key: "back", icon: "mdi:arrow-u-left-top", label: "Back" },
    { key: "home", icon: "mdi:home", label: "Home" },
    { key: "menu", icon: "mdi:menu", label: "Menu" },
  ],
  "dpad",
  "text",
  [
    { key: "volume_down", icon: "mdi:volume-minus", label: "Volume down", repeat: true },
    { key: "mute", icon: "mdi:volume-mute", label: "Mute" },
    { key: "volume_up", icon: "mdi:volume-plus", label: "Volume up", repeat: true },
  ],
  "slider",
  [
    { key: "channel_down", icon: "mdi:chevron-down-box-outline", label: "Previous channel", repeat: true },
    { key: "channel_list", icon: "mdi:format-list-numbered", label: "Channel list" },
    { key: "channel_up", icon: "mdi:chevron-up-box-outline", label: "Next channel", repeat: true },
  ],
  [
    { source: "TV", icon: "mdi:television", name: "TV" },
    { source: "YouTube", icon: "mdi:youtube", name: "YouTube" },
    { source: "Netflix", icon: "mdi:netflix", name: "Netflix" },
  ],
  ...[1, 4, 7].map((n) => [n, n + 1, n + 2].map((d) => ({
    key: String(d), name: String(d),
  }))),
  [
    { key: "exit", icon: "mdi:exit-to-app", label: "Exit" },
    { key: "0", name: "0" },
    { key: "favorites", icon: "mdi:star-outline", label: "Favorites" },
  ],
];

const DPAD = [
  { key: "up", icon: "mdi:chevron-up", label: "Up", cls: "up" },
  { key: "left", icon: "mdi:chevron-left", label: "Left", cls: "left" },
  { key: "right", icon: "mdi:chevron-right", label: "Right", cls: "right" },
  { key: "down", icon: "mdi:chevron-down", label: "Down", cls: "down" },
];

// A web address, with or without https:// (same rule as is_link in api.py)
const LINK_RE = /^(?:https?:\/\/\S+|(?:[\p{L}\p{N}_-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#]\S*)?|\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:\/\S*)?)$/iu;

// Classic layout (versions up to 1.2.1)
const CLASSIC = [
  { key: "power", icon: "mdi:power" },
  { key: "menu", icon: "mdi:cog-box", name: "Settings" },
  { key: "mute", icon: "mdi:volume-mute" },
  { key: "volume_up", icon: "mdi:volume-plus" },
  { key: "home", icon: "mdi:home" },
  { key: "channel_up", icon: "mdi:arrow-up-bold-box-outline", name: "P+" },
  { key: "volume_down", icon: "mdi:volume-minus" },
  { key: "up", icon: "mdi:menu-up" },
  { key: "channel_down", icon: "mdi:arrow-down-bold-box-outline", name: "P-" },
  { key: "left", icon: "mdi:menu-left" },
  { key: "ok", icon: "mdi:selection-ellipse", name: "OK" },
  { key: "right", icon: "mdi:menu-right" },
  { key: "back", icon: "mdi:backup-restore", name: "Back" },
  { key: "down", icon: "mdi:menu-down" },
  { key: "exit", icon: "mdi:close-box", name: "Exit" },
  { source: "Netflix", icon: "mdi:netflix", name: "Netflix" },
  { source: "YouTube", icon: "mdi:youtube", name: "YouTube" },
  { key: "internet", icon: "mdi:web", name: "Internet" },
  { key: "favorites", icon: "mdi:star" },
  { key: "stop", icon: "mdi:pause", name: "Stop" },
  { key: "play", icon: "mdi:play", name: "Play" },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => ({ key: String(d), icon: `mdi:numeric-${d}` })),
  { key: "channel_list", icon: "mdi:list-box", name: "Channel List" },
  { key: "0", icon: "mdi:numeric-0" },
  { key: "source", icon: "mdi:import", name: "Source" },
];

function buttonHtml(btn, cls = "btn") {
  if (btn.icon && btn.name) cls += " labelled";
  const action = btn.power
    ? `data-power="1"`
    : btn.source
      ? `data-source="${btn.source}"`
      : `data-key="${btn.key}"`;
  const label = btn.label || btn.name || btn.key;
  return `
    <button class="${cls}" ${action} ${btn.repeat ? "data-repeat" : ""}
            aria-label="${label}" title="${label}">
      ${btn.icon ? `<ha-icon icon="${btn.icon}"></ha-icon>` : ""}
      ${btn.name ? `<span class="name">${btn.name}</span>` : ""}
    </button>`;
}

class VestelToshibaTVCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._dragging = false;
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("Please set an entity (the TV's media_player).");
    }
    this._config = config;
    this._classic = config.layout === "classic";
    this._keyboard = config.layout === "keyboard";
    this._render();
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  // ── Actions ──────────────────────────────────────────────────────────

  _haptic() {
    window.dispatchEvent(new CustomEvent("haptic", { detail: "light" }));
  }

  _call(domain, service, data) {
    if (!this._hass) return;
    this._haptic();
    this._hass.callService(domain, service, {
      entity_id: this._config.entity,
      ...data,
    });
  }

  _send(key) {
    this._call(DOMAIN, "send_key", { key });
  }

  // TV / YouTube / Netflix: switch the TV to that input
  _selectSource(source) {
    this._call("media_player", "select_source", { source });
  }

  // Turn on/off through the integration, which checks the TV's answer
  _togglePower() {
    this._call("media_player", "toggle", {});
  }

  _setVolume(level) {
    this._call("media_player", "volume_set", { volume_level: level / 100 });
  }

  // ── Rendering ────────────────────────────────────────────────────────

  _render() {
    if (this._classic) {
      this._renderClassic();
    } else {
      this._renderRemote();
    }
    const root = this.shadowRoot;
    this._bindText(root.querySelector(".text"));
    root.querySelectorAll("button:not(.text button)").forEach((el) => {
      const fire = () => {
        if (el.dataset.power) this._togglePower();
        else if (el.dataset.source) this._selectSource(el.dataset.source);
        else this._send(el.dataset.key);
      };
      if (el.hasAttribute("data-repeat")) this._bindRepeat(el, fire);
      else el.addEventListener("click", fire);
    });
    const slider = root.querySelector(".slider");
    if (slider) {
      slider.addEventListener("pointerdown", () => { this._dragging = true; });
      ["pointerup", "pointercancel"].forEach((type) =>
        slider.addEventListener(type, () => { this._dragging = false; })
      );
      slider.addEventListener("input", () => {
        this._dragging = true;
        root.querySelector(".vol-value").textContent = slider.value;
      });
      slider.addEventListener("change", () => {
        this._dragging = false;
        this._setVolume(Number(slider.value));
      });
    }
  }

  // Text typed here goes to the field that has the focus on the TV
  _bindText(form) {
    if (!form) return;
    const input = form.querySelector(".text-input");
    const submit = form.querySelector("[data-submit]");
    // Keep Home Assistant's keyboard shortcuts away from the text
    input.addEventListener("keydown", (ev) => ev.stopPropagation());
    form.querySelector("[data-erase]").addEventListener("click", () => {
      this._sendText("\b").catch(() => {});
    });
    const search = form.querySelector("[data-search]");
    const run = async (service, data = {}) => {
      const text = input.value;
      if (!text || submit.disabled) return;
      submit.disabled = search.disabled = true;
      try {
        await this._sendText(text, service, data);
        // Keep anything typed while the text was being sent
        if (input.value === text) input.value = "";
      } catch (err) {
        // Home Assistant shows the error; the text stays for another try
      } finally {
        submit.disabled = search.disabled = false;
      }
    };
    search.addEventListener("click", () => run("open_web", { search: true }));
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      // A link is opened in the browser; other text goes to the selected field,
      // or into the browser when nothing on the TV can take it
      if (LINK_RE.test(input.value.trim())) run("open_web");
      else run("send_text", { open_browser: true });
    });
  }

  async _sendText(text, service = "send_text", data = {}) {
    if (!this._hass) throw new Error("Not connected");
    this._haptic();
    await this._hass.callService(DOMAIN, service, {
      entity_id: this._config.entity,
      text,
      ...data,
    });
  }

  // Tap: one key press on release. Hold: repeats until released.
  // A swipe that scrolls the page cancels the pointer and sends nothing.
  _bindRepeat(el, fire) {
    let delay = null;
    let timer = null;
    let held = false;
    const stop = () => {
      clearTimeout(delay);
      clearInterval(timer);
      delay = timer = null;
    };
    el.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      stop();
      held = false;
      delay = setTimeout(() => {
        held = true;
        fire();
        timer = setInterval(fire, REPEAT_EVERY);
      }, REPEAT_DELAY);
    });
    el.addEventListener("pointerup", () => {
      if (delay !== null && !held) fire();
      stop();
    });
    ["pointerleave", "pointercancel", "blur"].forEach((type) =>
      el.addEventListener(type, stop)
    );
    // Keyboard (Enter / Space) gives a click without a pointer
    el.addEventListener("click", (ev) => {
      if (ev.detail === 0) fire();
    });
    el.addEventListener("contextmenu", (ev) => ev.preventDefault());
  }

  _renderRemote() {
    let rows = "";
    const tr = (navigator.language || "").startsWith("tr");
    for (const row of REMOTE_ROWS) {
      if (row === "dpad") {
        rows += `
          <div class="dpad">
            ${DPAD.map((b) => buttonHtml({ ...b, repeat: true }, `pad ${b.cls}`)).join("")}
            <button class="ok" data-key="ok" aria-label="OK" title="OK">OK</button>
          </div>`;
      } else if (row === "text") {
        if (!this._keyboard) continue;
        rows += `
          <form class="text" autocomplete="off">
            <input class="text-input" type="text" maxlength="200" enterkeyhint="send"
                   autocapitalize="off" autocorrect="off" spellcheck="false"
                   placeholder="${tr ? "TV'ye yaz…" : "Type on the TV…"}"
                   aria-label="${tr ? "TV'ye yazı gönder" : "Send text to the TV"}">
            <button class="btn" type="button" data-erase
                    aria-label="${tr ? "TV'de sil" : "Delete on the TV"}" title="${tr ? "TV'de sil" : "Delete on the TV"}">
              <ha-icon icon="mdi:backspace-outline"></ha-icon>
            </button>
            <button class="btn" type="button" data-search
                    aria-label="${tr ? "TV'de Google'da ara" : "Search Google on the TV"}" title="${tr ? "TV'de Google'da ara" : "Search Google on the TV"}">
              <ha-icon icon="mdi:magnify"></ha-icon>
            </button>
            <button class="btn" type="submit" data-submit
                    aria-label="${tr ? "Linki aç ya da seçili kutuya yaz" : "Open the link, or type into the selected field"}" title="${tr ? "Linki aç ya da seçili kutuya yaz" : "Open the link, or type into the selected field"}">
              <ha-icon icon="mdi:send"></ha-icon>
            </button>
          </form>`;
      } else if (row === "slider") {
        rows += `
          <div class="volume">
            <ha-icon icon="mdi:volume-high"></ha-icon>
            <input class="slider" type="range" min="0" max="100" step="1"
                   value="0" aria-label="Volume" disabled>
            <span class="vol-value">–</span>
          </div>`;
      } else {
        rows += `<div class="row">${row.map((b) => buttonHtml(b)).join("")}</div>`;
      }
    }

    this.shadowRoot.innerHTML = `
    <style>
      :host { display: block; }
      ha-card { padding: 16px 16px 20px; }
      .remote {
        --rc-btn: var(--secondary-background-color, rgba(127, 127, 127, 0.15));
        max-width: 300px;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .header {
        font-size: var(--ha-card-header-font-size, 20px);
        color: var(--ha-card-header-color, var(--primary-text-color));
        line-height: 28px;
        text-align: center;
      }
      .header:empty { display: none; }
      .row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
      button {
        font: inherit;
        color: var(--primary-text-color);
        border: none;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        -webkit-tap-highlight-color: transparent;
        touch-action: manipulation;
        transition: transform 0.08s ease-out, background 0.15s, color 0.15s;
      }
      button:active { transform: scale(0.93); }
      button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
      .btn {
        height: 52px;
        border-radius: 26px;
        background: var(--rc-btn);
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        font-size: 13px;
        padding: 0 6px;
        min-width: 0;
      }
      ha-icon { --mdc-icon-size: 26px; pointer-events: none; }
      .name { pointer-events: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .remote { container-type: inline-size; }
      .labelled ha-icon { --mdc-icon-size: 22px; }
      @container (max-width: 270px) {
        ha-icon + .name { display: none; }
        .labelled ha-icon { --mdc-icon-size: 26px; }
      }
      .name:only-child { font-size: 20px; font-weight: 500; }
      .btn.active {
        background: var(--primary-color);
        color: var(--text-primary-color, #fff);
      }
      .btn[data-power].on ha-icon { color: var(--error-color, #db4437); }

      .dpad {
        position: relative;
        width: min(200px, 72%);
        aspect-ratio: 1;
        margin: 4px auto;
        border-radius: 50%;
        background: var(--rc-btn);
      }
      .pad {
        position: absolute;
        width: 32%;
        height: 32%;
        border-radius: 50%;
        background: transparent;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .pad ha-icon { --mdc-icon-size: 34px; }
      .pad:hover { background: rgba(127, 127, 127, 0.15); }
      .pad.up { top: 2%; left: 34%; }
      .pad.down { bottom: 2%; left: 34%; }
      .pad.left { left: 2%; top: 34%; }
      .pad.right { right: 2%; top: 34%; }
      .ok {
        position: absolute;
        width: 40%;
        height: 40%;
        top: 30%;
        left: 30%;
        border-radius: 50%;
        background: var(--card-background-color, var(--ha-card-background, #fff));
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
        font-size: 18px;
        font-weight: 500;
      }

      .text { display: grid; grid-template-columns: minmax(0, 1fr) repeat(3, 40px); gap: 6px; margin: 0; }
      .text .btn { height: 40px; border-radius: 20px; padding: 0; }
      .text .btn:disabled { opacity: 0.5; cursor: default; }
      .text ha-icon { --mdc-icon-size: 22px; }
      .text-input {
        font: inherit;
        font-size: 16px;
        min-width: 0;
        box-sizing: border-box;
        height: 40px;
        padding: 0 14px;
        border: none;
        border-radius: 20px;
        background: var(--rc-btn);
        color: var(--primary-text-color);
      }
      .text-input:focus-visible { outline: 2px solid var(--primary-color); }

      .volume {
        display: grid;
        grid-template-columns: 26px 1fr 30px;
        align-items: center;
        gap: 10px;
        color: var(--secondary-text-color);
      }
      .slider {
        width: 100%;
        margin: 0;
        accent-color: var(--primary-color);
        cursor: pointer;
      }
      .slider:disabled { cursor: default; opacity: 0.5; }
      .vol-value { text-align: right; font-variant-numeric: tabular-nums; }
    </style>
    <ha-card>
      <div class="remote">
        <div class="header"></div>
        ${rows}
      </div>
    </ha-card>`;
  }

  _renderClassic() {
    const grid = CLASSIC.map((btn) => {
      const action = btn.source ? `data-source="${btn.source}"` : `data-key="${btn.key}"`;
      return `
        <button class="btn" ${action}>
          <ha-icon icon="${btn.icon}"></ha-icon>
          ${btn.name ? `<div class="btn-name">${btn.name}</div>` : ""}
        </button>`;
    }).join("");

    this.shadowRoot.innerHTML = `
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      :host { display: block; font-family: var(--paper-font-body1_-_font-family, sans-serif); }
      .header {
        font-size: var(--ha-card-header-font-size, 24px);
        color: var(--ha-card-header-color, var(--primary-text-color));
        margin-bottom: 16px;
        font-weight: 400;
        line-height: 32px;
      }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .btn {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        background: var(--ha-card-background, var(--card-background-color, #1c1c1e));
        border-radius: var(--ha-card-border-radius, 12px);
        box-shadow: var(--ha-card-box-shadow, 0px 2px 1px -1px rgba(0, 0, 0, 0.2), 0px 1px 1px 0px rgba(0, 0, 0, 0.14), 0px 1px 3px 0px rgba(0, 0, 0, 0.12));
        border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, transparent);
        color: var(--primary-text-color, #fff);
        cursor: pointer;
        padding: 12px;
        min-height: 90px;
        transition: background .15s ease-out;
        -webkit-tap-highlight-color: transparent;
        outline: none;
      }
      .btn:hover { background: var(--secondary-background-color, #2c2c2e); }
      .btn:active { transform: scale(0.96); background: var(--divider-color, #3c3c3e); }
      ha-icon { --mdc-icon-size: 38px; color: var(--state-icon-active-color, #44739e); pointer-events: none; }
      .btn-name {
        font-size: 13px;
        font-weight: 500;
        text-align: center;
        pointer-events: none;
        margin-top: 8px;
        width: 100%;
        color: var(--primary-text-color, #e1e1e1);
      }
    </style>
    <div class="container">
      <div class="header"></div>
      <div class="grid">${grid}</div>
    </div>`;
  }

  // ── Live state (power, mute, input, volume) ──────────────────────────

  _update() {
    const root = this.shadowRoot;
    if (!this._config || !root.querySelector(".header")) return;
    const stateObj = this._hass && this._hass.states
      ? this._hass.states[this._config.entity]
      : undefined;

    // Set as text, so markup in the dashboard config is not rendered
    let title = this._config.title;
    if (title === undefined) {
      title = this._classic
        ? "SmartCenter TV Kumandası"
        : (stateObj && stateObj.attributes.friendly_name) || "";
    }
    const header = root.querySelector(".header");
    if (header.textContent !== String(title)) header.textContent = String(title);

    if (this._classic) return;

    const attrs = (stateObj && stateObj.attributes) || {};
    const on = !!stateObj && !OFF_STATES.includes(stateObj.state);

    const power = root.querySelector("[data-power]");
    power.classList.toggle("on", on);
    power.setAttribute("aria-pressed", String(on));

    const mute = root.querySelector('[data-key="mute"]');
    mute.classList.toggle("active", on && attrs.is_volume_muted === true);

    root.querySelectorAll("[data-source]").forEach((el) => {
      el.classList.toggle("active", on && attrs.source === el.dataset.source);
    });

    const slider = root.querySelector(".slider");
    const value = root.querySelector(".vol-value");
    const level = typeof attrs.volume_level === "number"
      ? Math.round(attrs.volume_level * 100)
      : null;
    slider.disabled = !on || level === null;
    if (!this._dragging) {
      if (level !== null) slider.value = String(level);
      value.textContent = on && level !== null ? String(level) : "–";
    }
  }

  // Card editor: pick the TV, a title and the remote style
  static getConfigForm() {
    const tr = (navigator.language || "").startsWith("tr");
    const labels = {
      entity: "TV",
      title: tr ? "Başlık" : "Title",
      layout: tr ? "Kumanda stili" : "Remote style",
    };
    return {
      schema: [
        {
          name: "entity",
          required: true,
          selector: { entity: { filter: { domain: "media_player", integration: DOMAIN } } },
        },
        { name: "title", selector: { text: {} } },
        {
          name: "layout",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "remote", label: tr ? "Kumanda" : "Remote" },
                {
                  value: "keyboard",
                  label: tr ? "Kumanda + yazı ve link kutusu" : "Remote + text and link box",
                },
                { value: "classic", label: tr ? "Klasik" : "Classic" },
              ],
            },
          },
        },
      ],
      computeLabel: (field) => labels[field.name] || field.name,
    };
  }

  static getStubConfig(hass) {
    const entities = (hass && hass.entities) || {};
    const entity = Object.keys(entities).find(
      (id) => id.startsWith("media_player.") && entities[id].platform === DOMAIN
    );
    return { entity: entity || "media_player.vestel_toshiba_tv" };
  }

  getCardSize() {
    return this._classic ? 10 : 14;
  }
}

if (!customElements.get("vestel-toshiba-tv-card")) {
  customElements.define("vestel-toshiba-tv-card", VestelToshibaTVCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "vestel-toshiba-tv-card",
    name: "Vestel & Toshiba TV Remote",
    description: "Remote control for Vestel & Toshiba TVs, with live volume and input.",
    preview: true,
  });
}
