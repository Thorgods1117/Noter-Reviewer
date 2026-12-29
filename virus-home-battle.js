(() => {
  "use strict";
  const cfg = window.SUPABASE_CONFIG || {};
  if (!window.supabase || !cfg.url || !cfg.anonKey) return;
  const client = window.supabase.createClient(cfg.url, cfg.anonKey);
  let userId = null, activeRequest = null, battle = null, busy = false;

  const style = document.createElement("style");
  style.textContent = `
    #arcade-forced-virus-fight{position:fixed;inset:0;z-index:100200;background:#080b12ed;display:grid;place-items:center;padding:16px;font-family:system-ui,sans-serif;color:#f4f6fa}
    #arcade-forced-virus-fight[hidden]{display:none}
    .avf-card{width:min(620px,100%);max-height:92vh;overflow:auto;padding:clamp(18px,4vw,30px);border:1px solid #9b314b;border-radius:16px;background:linear-gradient(145deg,#1b1722,#0c111c 70%);box-shadow:0 0 0 1px #ff365322,0 20px 80px #000b}
    .avf-kicker{color:#ff687f;font:800 10px/1.4 monospace;letter-spacing:1.6px}
    .avf-card h2{margin:8px 0;color:#fff;font-size:clamp(24px,5vw,34px)}
    .avf-card p{color:#c9ced8;line-height:1.5}
    .avf-health{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:20px 0}
    .avf-health strong{display:block;font:800 11px monospace;letter-spacing:1px;margin-bottom:7px}
    .avf-track{height:13px;border-radius:20px;background:#303442;overflow:hidden}
    .avf-track span{display:block;height:100%;width:100%;transition:width .25s;background:linear-gradient(90deg,#36c6a0,#8af0d1)}
    .avf-health>div:last-child .avf-track span{background:linear-gradient(90deg,#e52d55,#ff8291)}
    .avf-health small{display:block;margin-top:5px;color:#aeb5c2;font:700 11px monospace}
    .avf-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:18px}
    .avf-actions button,.avf-retry{min-height:46px;border:1px solid #854052;border-radius:8px;background:#281923;color:#fff;font:800 11px monospace;letter-spacing:.5px;cursor:pointer}
    .avf-actions button:hover,.avf-retry:hover{background:#492032}
    .avf-actions button:disabled{opacity:.5;cursor:wait}
    #avf-log{min-height:48px;padding:12px;border:1px solid #ffffff18;border-radius:8px;background:#ffffff08;font-size:13px}
    @media(max-width:430px){.avf-health{gap:9px}.avf-actions{grid-template-columns:1fr 1fr}.avf-card{padding:16px}}
  `;
  document.head.append(style);

  const modal = document.createElement("section");
  modal.id = "arcade-forced-virus-fight";
  modal.hidden = true;
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "avf-title");
  modal.innerHTML = `
    <div class="avf-card">
      <div class="avf-kicker">ARCADE SECURITY ENCOUNTER · STAFF RESTART</div>
      <h2 id="avf-title">Alfred vs. the Virus</h2>
      <p>The Virus has returned with <strong>150 health</strong>. Help Alfred contain it. Winning removes the Virus Effect; losing leaves it active.</p>
      <div class="avf-health">
        <div><strong>ALFRED</strong><div class="avf-track"><span id="avf-alfred-bar"></span></div><small id="avf-alfred-text">100 / 100</small></div>
        <div><strong>VIRUS</strong><div class="avf-track"><span id="avf-virus-bar"></span></div><small id="avf-virus-text">150 / 150</small></div>
      </div>
      <p id="avf-log" aria-live="polite">Choose a script to begin the fight.</p>
      <div class="avf-actions" id="avf-actions">
        <button type="button" data-avf="scan">SCAN SCRIPT</button>
        <button type="button" data-avf="clean">CLEAN SCRIPT</button>
        <button type="button" data-avf="repair">REPAIR SCRIPT</button>
        <button type="button" data-avf="firewall">FIREWALL SCRIPT</button>
      </div>
    </div>`;
  document.body.append(modal);

  const $ = id => document.getElementById(id);
  function render() {
    if (!battle) return;
    $("avf-alfred-bar").style.width = battle.alfred + "%";
    $("avf-virus-bar").style.width = (battle.virus / 1.5) + "%";
    $("avf-alfred-text").textContent = battle.alfred + " / 100";
    $("avf-virus-text").textContent = battle.virus + " / 150";
  }
  function lockButtons(value) {
    modal.querySelectorAll("[data-avf]").forEach(button => button.disabled = value);
  }
  async function resolveBattle(won) {
    $("avf-log").textContent = won
      ? "Alfred contained the Virus. Saving your account status..."
      : "The Virus overwhelmed Alfred. The effect will remain active.";
    lockButtons(true);
    const { error } = await client.from("arcade_virus_effects")
      .update({ enabled: !won, fight_requested_at: null, updated_at: new Date().toISOString() })
      .eq("user_id", userId).not("fight_requested_at", "is", null);
    if (error) {
      $("avf-log").textContent = "The result could not be saved: " + error.message + " Tap retry to save again.";
      const retry = document.createElement("button");
      retry.type = "button"; retry.className = "avf-retry"; retry.textContent = "RETRY SAVE";
      retry.addEventListener("click", () => resolveBattle(won));
      $("avf-actions").replaceChildren(retry);
      return;
    }
    $("avf-log").textContent = won
      ? "Victory. The Virus Effect has been removed from your account."
      : "The Virus won this round. Your Virus Effect remains active.";
    $("avf-actions").replaceChildren();
    const done = document.createElement("button");
    done.type = "button"; done.className = "avf-retry"; done.textContent = "CONTINUE";
    done.addEventListener("click", async () => {
      modal.hidden = true; battle = null; activeRequest = null;
      await window.ArcadeVirus?.refresh?.();
    });
    $("avf-actions").append(done);
    await window.ArcadeVirus?.refresh?.();
  }
  async function takeTurn(script) {
    if (!battle || busy || battle.finished) return;
    if (script === "repair" && battle.repairs >= 2) {
      $("avf-log").textContent = "Repair Script has reached its two-use limit.";
      return;
    }
    busy = true; lockButtons(true);
    let message = "";
    if (script === "scan") {
      battle.virus = Math.max(0, battle.virus - 12);
      battle.scanned = true;
      message = "Scan Script dealt 12 damage and marked the Virus for the next Clean Script.";
    } else if (script === "clean") {
      battle.cleanUses++;
      const base = Math.max(7, Math.round(40 * Math.pow(.78, battle.cleanUses - 1)));
      const damage = battle.scanned ? Math.round(base * 1.35) : base;
      battle.virus = Math.max(0, battle.virus - damage);
      battle.scanned = false;
      message = "Clean Script dealt " + damage + " damage. Its damage decreases with each use.";
    } else if (script === "repair") {
      const before = battle.alfred;
      battle.alfred = Math.min(100, battle.alfred + 23);
      battle.repairs++;
      message = "Repair Script restored " + (battle.alfred - before) + " Alfred health.";
    } else if (script === "firewall") {
      battle.firewall = true;
      battle.virus = Math.max(0, battle.virus - 9);
      message = "Firewall Script dealt 9 damage and reduced the next counterattack.";
    }
    render();
    if (battle.virus <= 0) {
      battle.finished = true; busy = false;
      await resolveBattle(true); return;
    }
    const raw = 11 + Math.floor(Math.random() * 13);
    const hit = battle.firewall ? Math.max(3, Math.round(raw * .3)) : raw;
    battle.firewall = false;
    battle.alfred = Math.max(0, battle.alfred - hit);
    render();
    if (battle.alfred <= 0) {
      battle.finished = true; busy = false;
      $("avf-log").textContent = message + " The Virus counterattacked for " + hit + " damage.";
      await resolveBattle(false); return;
    }
    $("avf-log").textContent = message + " The Virus counterattacked for " + hit + " damage.";
    busy = false; lockButtons(false);
    if (battle.repairs >= 2) modal.querySelector('[data-avf="repair"]').disabled = true;
  }
  modal.addEventListener("click", event => {
    const button = event.target.closest("[data-avf]");
    if (button && !button.disabled) takeTurn(button.dataset.avf);
  });
  function startFight(timestamp) {
    if (modal.hidden === false || activeRequest === timestamp) return;
    activeRequest = timestamp;
    battle = { alfred: 100, virus: 150, scanned: false, firewall: false, repairs: 0, cleanUses: 0, finished: false };
    $("avf-actions").innerHTML = '<button type="button" data-avf="scan">SCAN SCRIPT</button><button type="button" data-avf="clean">CLEAN SCRIPT</button><button type="button" data-avf="repair">REPAIR SCRIPT</button><button type="button" data-avf="firewall">FIREWALL SCRIPT</button>';
    $("avf-log").textContent = "A staff member has restarted the encounter. Choose a script category.";
    render(); lockButtons(false); modal.hidden = false;
  }
  async function checkRequest() {
    if (!userId || !modal.hidden) return;
    const { data, error } = await client.from("arcade_virus_effects")
      .select("enabled,fight_requested_at").eq("user_id", userId).maybeSingle();
    if (error || !data?.enabled || !data.fight_requested_at) return;
    const stamp = String(data.fight_requested_at);
    if (stamp !== activeRequest) startFight(stamp);
  }
  client.auth.getSession().then(async ({ data }) => {
    userId = data?.session?.user?.id || null;
    if (!userId) return;
    await checkRequest();
    window.setInterval(checkRequest, 3500);
  });
  client.auth.onAuthStateChange((_event, session) => {
    userId = session?.user?.id || null;
    if (!userId) { modal.hidden = true; activeRequest = null; battle = null; }
    else checkRequest();
  });
})();