// Menüs, HUD, Minikarte, Aufgabenbuch.
import { PLAYABLE, PALETTES, QUESTS, BIOMES, BOSSES, SPECIES_UNLOCK, xpForLevel, kidSlotsForLevel, PARTNER_LEVEL } from './data.js';
import { families, deleteFamily, familyMembers, MAX_NAME_LENGTH } from './families.js';
import { escapeText } from './util.js';
import { paletteOf } from './game.js';
import { VALLEY, PASS_X } from './valley.js';
import { WORLD_R, INNER_R, forestRadius, ringRadius } from './world.js';
import { storage } from './storage.js';
import { IS_TOUCH, IS_IOS, IS_STANDALONE } from './device.js';
import { GFX_LEVELS, GFX_LEVEL, DEFAULT_GFX, setGfxLevel, fpsLimit, nextFpsLimit } from './gfx.js';
import { K, keys } from './keys.js';
import { BUILD } from './version.js';
import { getPublishedVersion, checkForUpdate, applyUpdate } from './update.js';
import { EMOTES, MAX_PLAYERS } from './coop.js';
import { familyCount } from './coop-family.js';
import { normalizeCode, isValidCode } from './net.js';

const $ = (id) => document.getElementById(id);
const ICON = { fox: '🦊', lynx: '🐱', wolf: '🐺' };
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const furGradient = p => p.c.shine ? `linear-gradient(135deg, ${hex(p.c.main)} 0 18%, #ffffff 30%, ${hex(p.c.main)} 42%, #7e8798 60%, #f4f8ff 72%, ${hex(p.c.dark)} 88%)` : `linear-gradient(135deg, ${hex(p.c.main)} 0 55%, ${hex(p.c.belly)} 55% 75%, ${hex(p.c.dark)} 75%)`;
function furSwatch(palette) {
  const swatch = document.createElement('span');
  swatch.className = 'family-swatch';
  swatch.style.background = furGradient(palette);
  return swatch;
}

// So viele Millisekunden braucht man, um eine Meldung zu lesen
const readTime = (text) => Math.min(5500, 1300 + 32 * text.length);
// Helligkeit einer Farbe (0 = schwarz, 1 = weiß)
const lum = (n) => (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;

export class UI {
  constructor(game, input, audio, onPixelChange) {
    this.game = game;
    this.input = input;
    this.audio = audio;
    this.onPixelChange = onPixelChange;
    this.open = null; // aktuell geöffnetes Overlay-Fenster
    this.sel = { species: 'fox', palette: 'red', name: '' };
    this.mapT = 0;
    this.toastQueue = [];
    this.toastNow = null;
    this.bindButtons();
    this.bindCoop();
    this.setupTouch();
    this.adaptTexts();
    this.setupVersion();
    this.showScreen('title');
  }

  // -------------------------------------------------------------------------
  // Bildschirme
  // -------------------------------------------------------------------------
  showScreen(name) {
    for (const el of document.querySelectorAll('.screen')) el.classList.add('hidden');
    if (name) $('screen-' + name).classList.remove('hidden');
    this.open = name;
    if (name === 'title') {
      this.game.mode = 'title';
      $('btn-continue').classList.toggle('hidden', !this.game.hasSave());
      this.refreshVersion();
      this.showHUD(false);
    }
    if (name === 'pause') this.refreshCoop();
  }

  isBlocking() {
    return ['pause', 'families', 'quests', 'map', 'help', 'victory'].includes(this.open) && this.game.mode !== 'title' && this.game.mode !== 'create';
  }

  click() {
    this.audio.unlock();
    this.audio.play('click');
  }

  bindButtons() {
    const g = this.game;
    $('inp-name').maxLength = MAX_NAME_LENGTH;
    $('names-hint').textContent = `1 bis ${MAX_NAME_LENGTH} Zeichen pro Name`;
    $('names-cancel').onclick = () => { this.click(); $('family-names').close(); };
    $('btn-continue').onclick = () => {
      this.click();
      this.withUpdateCheck('continue', () => this.openFamilies('title'));
    };
    $('btn-family-switch').onclick = () => { this.click(); this.openFamilies('pause'); };
    $('btn-coop-family').onclick = () => { this.click(); this.openFamilies('coop'); };
    $('btn-new').onclick = () => {
      this.click();
      this.withUpdateCheck('new', () => this.openCreate());
    };
    $('btn-help-title').onclick = () => { this.click(); this.helpReturn = 'title'; this.showScreen('help'); };
    $('btn-help-close').onclick = () => { this.click(); this.showScreen(this.helpReturn || 'pause'); };
    $('btn-create-back').onclick = () => {
      this.click();
      if (g.preview) { g.preview.remove(); g.preview = null; }
      this.showScreen('title');
    };
    $('btn-start').onclick = () => {
      this.click();
      const name = $('inp-name').value.trim() || PLAYABLE[this.sel.species].name;
      this.showScreen(null);
      g.newGame({ species: this.sel.species, palette: this.sel.palette, name });
    };
    $('btn-resume').onclick = () => { this.click(); this.showScreen(null); };
    $('btn-help').onclick = () => { this.click(); this.helpReturn = 'pause'; this.showScreen('help'); };
    $('btn-quit').onclick = () => {
      this.click();
      g.save();
      g.coop.leave();
      g.clearSession();
      this.showScreen('title');
    };
    $('btn-sound').onclick = () => { this.audio.setMuted(!this.audio.muted); this.click(); this.refreshSettings(); };
    $('btn-sound-title').onclick = () => { this.audio.setMuted(!this.audio.muted); this.click(); this.refreshSettings(); };
    $('btn-gfx').onclick = () => { this.click(); this.openGfx(); };
    $('btn-gfx-title').onclick = () => { this.click(); this.openGfx(); };
    $('gfx-close').onclick = () => { this.click(); $('gfx-modal').classList.add('hidden'); };
    $('btn-shadows').onclick = () => {
      const on = storage.get('top_shadows') !== 'off';
      storage.set('top_shadows', on ? 'off' : 'on');
      this.onPixelChange();
      this.click();
      this.refreshSettings();
    };
    $('btn-fps').onclick = () => {
      storage.set('top_fps', storage.get('top_fps') === 'on' ? 'off' : 'on');
      this.click();
      this.refreshSettings();
    };
    $('btn-fps-limit').onclick = () => { nextFpsLimit(); this.click(); this.refreshSettings(); };
    $('btn-quests-close').onclick = () => { this.click(); this.showScreen(null); };
    $('btn-map-close').onclick = () => { this.click(); this.showScreen(null); };
    $('btn-menu').onclick = () => { this.click(); this.togglePause(); };
    $('btn-victory').onclick = () => { this.click(); this.showScreen(null); };
    $('dialog').onclick = () => $('dialog').classList.add('hidden');
    this.refreshSettings();
  }

  resetSession() {
    this.bossBar(null);
    this.holdRing(null);
    this.fade(false);
    this.showHUD(false);
    $('dialog').classList.add('hidden');
    $('banner').classList.remove('show');
  }

  familyMember(species, member, role, crowns) {
    const palette = paletteOf(species, member.palette);
    const row = document.createElement('span');
    row.className = 'family-member';
    const label = document.createElement('span');
    label.textContent = member.name;
    if (crowns != null) {
      const progress = document.createElement('span');
      progress.className = 'family-crowns';
      progress.textContent = ` · 👑 ${crowns}/${BOSSES.length}`;
      label.append(progress);
    }
    const detail = document.createElement('small');
    detail.textContent = `${role} · ${palette.name}`;
    const need = xpForLevel(member.level);
    const level = document.createElement('small');
    level.className = 'family-level';
    level.textContent = `Level ${member.level} · ${member.xp}/${need} EP`;
    const bar = document.createElement('span');
    bar.className = 'family-xp';
    bar.style.setProperty('--progress', Math.min(100, 100 * member.xp / need) + '%');
    label.append(detail, level, bar);
    row.append(furSwatch(palette), label);
    return row;
  }

  familyCard(s, selected) {
    const btn = document.createElement('button');
    btn.className = 'family-option' + (selected ? ' current' : '');
    btn.append(this.familyMember(s.species, s, PLAYABLE[s.species].name, s.bosses.filter(Boolean).length));
    if (s.partner || s.kids.length) {
      const pack = document.createElement('span');
      pack.className = 'family-pack';
      if (s.partner) pack.append(this.familyMember(s.species, s.partner, '💕 Partner'));
      for (const kid of s.kids) {
        const role = kid.stage === 'baby' ? `🍼 Baby ${kid.fed}/3` : '🐾 Jungtier';
        pack.append(this.familyMember(s.species, kid, role));
      }
      btn.append(pack);
    }
    return btn;
  }

  editNames(s, from) {
    const dialog = $('family-names'), fields = $('name-fields'), error = $('names-error');
    fields.replaceChildren();
    error.classList.add('hidden');
    const inputs = familyMembers(s).map(member => {
      const palette = paletteOf(s.species, member.palette);
      const row = document.createElement('label');
      const role = document.createElement('span');
      role.textContent = member === s ? 'Dein Tier' : member === s.partner ? 'Partner'
        : `${member.stage === 'baby' ? 'Baby' : 'Jungtier'} ${s.kids.indexOf(member) + 1}`;
      const color = document.createElement('small');
      color.textContent = palette.name;
      role.append(color);
      const input = document.createElement('input');
      input.value = member.name;
      input.maxLength = MAX_NAME_LENGTH;
      input.required = true;
      input.oninput = () => input.setCustomValidity(input.value.trim() ? '' : 'Bitte gib einen Namen ein.');
      row.append(furSwatch(palette), role, input);
      fields.append(row);
      return input;
    });
    $('names-form').onsubmit = e => {
      e.preventDefault();
      this.click();
      const names = inputs.map(input => input.value.trim());
      if (!this.game.renameFamily(s.id, names)) {
        error.textContent = 'Die Namen konnten nicht gespeichert werden. Öffne die Familie erneut.';
        error.classList.remove('hidden');
        return;
      }
      dialog.close();
      if (from === 'coop' && s.id === this.coopFamily) this.selectCoopFamily({ ...s, name: names[0] });
      const scroll = $('family-list').scrollTop;
      this.openFamilies(from);
      $('family-list').scrollTop = scroll;
    };
    dialog.showModal();
    fields.scrollTop = 0;
    if (!IS_TOUCH) inputs[0].select();
  }

  confirmDelete(s, from) {
    const name = `${s.name} (${paletteOf(s.species, s.palette).name}, Level ${s.level})`;
    const members = [s.partner, ...s.kids].filter(Boolean).map(m => m.name);
    const pack = members.length ? ` Das betrifft auch ${new Intl.ListFormat('de').format(members)}.` : '';
    const text = `Den Spielstand von ${name} endgültig löschen?${pack} Freigeschaltete Tiere und Farben bleiben erhalten.`;
    this.ask('Familie löschen?', text, 'Familie löschen', () => {
      if (!deleteFamily(s.id)) {
        this.toast('Familie konnte nicht gelöscht werden.', 'warn');
        return;
      }
      this.game.roomFamilies?.delete(s.id);
      const all = families();
      if (!all.length) {
        if (from === 'coop') this.openCoop();
        else this.showScreen('title');
        return;
      }
      if (from === 'coop' && s.id === this.coopFamily) this.selectCoopFamily(all[0]);
      this.openFamilies(from);
    });
  }

  openFamilies(from) {
    const g = this.game;
    const all = families();
    const current = from === 'pause' ? g.s.id : from === 'coop' ? this.coopFamily : all[0]?.id;
    const box = $('family-list');
    box.replaceChildren();
    $('family-hint').textContent = from === 'title' ? 'Mit wem möchtest du weiterspielen?'
      : from === 'coop' ? 'Wer kommt mit in den Raum?'
      : g.coop.active ? 'Du bleibst am selben Ort im Raum. Der Kampf läuft weiter.' : 'Dein bisheriges Abenteuer wird gespeichert.';
    for (const s of all) {
      const card = document.createElement('div');
      card.className = 'family-card';
      const active = from === 'pause' && s.id === current;
      const btn = this.familyCard(active ? g.s : s, s.id === current);
      const actions = document.createElement('div');
      actions.className = 'family-actions';
      const edit = document.createElement('button');
      edit.className = 'family-edit';
      edit.textContent = 'Namen ändern';
      edit.setAttribute('aria-label', `Namen ändern – Familie von ${s.name}`);
      edit.onclick = () => { this.click(); this.editNames(s, from); };
      actions.append(edit);
      card.append(btn, actions);
      if (active) {
        const badge = document.createElement('span');
        badge.className = 'family-active';
        badge.textContent = 'Aktiv';
        actions.append(badge);
      } else {
        const remove = document.createElement('button');
        remove.className = 'family-delete';
        remove.textContent = 'Löschen';
        remove.setAttribute('aria-label', `Familie von ${s.name} löschen`);
        remove.onclick = () => { this.click(); this.confirmDelete(s, from); };
        actions.append(remove);
      }
      btn.onclick = () => {
        this.click();
        if (from === 'coop') {
          this.selectCoopFamily(s);
          this.showScreen('coop');
          return;
        }
        const ok = from === 'pause' ? g.switchFamily(s.id) : g.continueGame(s.id);
        if (ok) this.showScreen(null);
        else this.toast('Familienwechsel gerade nicht möglich.', 'warn');
      };
      box.append(card);
    }
    $('btn-family-back').onclick = () => { this.click(); this.showScreen(from); };
    this.showScreen('families');
    box.scrollTop = 0;
  }

  selectCoopFamily(s) {
    this.coopFamily = s.id;
    $('btn-coop-family').textContent = `${ICON[s.species]} ${s.name} · Lv. ${s.level} · Familie wählen`;
  }

  // Feste Texte passend zum Gerät (auf Touch-Geräten keine Tastennamen)
  adaptTexts() {
    $('btn-quests-close').textContent = IS_TOUCH ? 'Schließen' : 'Schließen (Q)';
    $('btn-map-close').textContent = IS_TOUCH ? 'Schließen' : 'Schließen (M)';
    $('create-hint').textContent = IS_TOUCH ? 'Wische über das Bild, um dein Tier zu drehen.' : 'Ziehe mit der Maus, um dein Tier zu drehen.';
    if (IS_TOUCH) {
      for (const id of ['btn-menu', 'btn-quests-m', 'minimap-wrap']) $(id).title = $(id).title.replace(/ \(.*\)$/, '');
      $('hud-food').title = 'Futter in den Pfoten';
    }
  }

  setupVersion() {
    // stamp_version.py schreibt den Erstellungszeitpunkt in UTC (JJJJMMTT-HHMMSS).
    const iso = BUILD.replace(/(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/, '$1-$2-$3T$4:$5:$6Z');
    const time = $('version-time');
    time.dateTime = iso;
    time.textContent = new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'medium' });
    time.title = `Versionskennung ${BUILD} (UTC)`;
    const refresh = () => {
      if (this.open === 'title' && !document.hidden) this.refreshVersion();
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
  }

  async refreshVersion() {
    const status = $('version-status');
    status.dataset.state = '';
    status.textContent = 'Wird geprüft …';
    const info = navigator.onLine ? await getPublishedVersion() : null;
    if (!navigator.onLine) status.textContent = 'Offline';
    else if (!info) status.textContent = 'Prüfung nicht möglich';
    else if (info.version === BUILD) {
      status.dataset.state = 'current';
      status.textContent = '✓ Aktuell';
    } else if (info.version > BUILD) {
      status.dataset.state = 'update';
      status.textContent = 'Update verfügbar';
    } else status.textContent = 'Lokale Version neuer';
  }

  // Vor dem Spielstart nach einer neuen Version suchen und sie gegebenenfalls laden
  async withUpdateCheck(kind, go) {
    if (this.checking) return;
    this.checking = true;
    const btn = $(kind === 'new' ? 'btn-new' : kind === 'continue' ? 'btn-continue' : 'btn-coop');
    const old = btn.textContent;
    btn.textContent = '⏳ Suche nach Updates …';
    const info = await checkForUpdate();
    btn.textContent = old;
    this.checking = false;
    if (!info) { go(); return; }
    storage.set('top_after_update', kind);
    $('loading-text').textContent = 'Neue Version wird geladen …';
    $('loading').classList.remove('hidden');
    applyUpdate(info, (p) => { $('loading-text').textContent = `Neue Version wird geladen … ${Math.round(p * 100)} %`; });
  }

  // Eigener Bestätigungsdialog (confirm() ist nicht überall erlaubt)
  ask(title, text, yesLabel, onYes) {
    $('ask-title').textContent = title;
    $('ask-text').textContent = text;
    $('ask-yes').textContent = yesLabel;
    $('ask').showModal();
    $('ask-yes').onclick = () => { this.click(); $('ask').close(); onYes(); };
    $('ask-no').onclick = () => { this.click(); $('ask').close(); };
  }

  // Auswahl der Grafikstufe (1 = pixelig … 5 = realistisch)
  openGfx() {
    const box = $('gfx-options');
    box.innerHTML = '';
    for (let l = 1; l <= 5; l++) {
      const L = GFX_LEVELS[l];
      const b = document.createElement('button');
      b.className = 'gfx-opt' + (l === GFX_LEVEL ? ' current' : '');
      b.innerHTML = `<span class="n">${l}</span><span><span class="t">${L.name}</span><br><span class="d">${L.desc}</span></span>` +
        (l === DEFAULT_GFX ? '<span class="badge">Standard</span>' : '') + (l === GFX_LEVEL ? '<span class="badge">Aktiv</span>' : '');
      b.onclick = () => {
        this.click();
        if (l === GFX_LEVEL) { $('gfx-modal').classList.add('hidden'); return; }
        setGfxLevel(l);
        const g = this.game;
        if (g.mode === 'play' || g.mode === 'sleeping') { g.save(); storage.set('top_resume', '1'); }
        $('loading-text').textContent = 'Die Grafik wird umgebaut …';
        $('loading').classList.remove('hidden');
        setTimeout(() => window.location.reload(), 60);
      };
      box.appendChild(b);
    }
    $('gfx-modal').classList.remove('hidden');
  }

  refreshSettings() {
    const gfxLabel = `🎨 Grafik: ${GFX_LEVELS[GFX_LEVEL].name} (${GFX_LEVEL}/5)`;
    $('btn-gfx').textContent = gfxLabel;
    $('btn-gfx-title').textContent = gfxLabel;
    $('btn-shadows').textContent = 'Schatten: ' + (storage.get('top_shadows') === 'off' ? 'Aus' : 'An');
    $('btn-fps').textContent = '📈 Bildrate: ' + (storage.get('top_fps') === 'on' ? 'An' : 'Aus');
    $('btn-fps-limit').textContent = '🌡️ ' + (fpsLimit() ? `Max. ${fpsLimit()} Bilder/s` : 'Ohne Grenze');
    const snd = 'Ton: ' + (this.audio.muted ? 'Aus' : 'An');
    $('btn-sound').textContent = snd;
    $('btn-sound-title').textContent = '🔊 ' + snd;
  }

  handleInput() {
    const inp = this.input, g = this.game;
    if (g.mode !== 'play' && g.mode !== 'sleeping') return;
    if (inp.take('pause')) {
      if (this.open) this.showScreen(null);
      else this.togglePause();
    }
    if (inp.take('quests')) {
      if (this.open === 'quests') this.showScreen(null);
      else if (!this.open) this.openQuests();
    }
    if (inp.take('map')) {
      if (this.open === 'map') this.showScreen(null);
      else if (!this.open) this.openMap();
    }
    for (let i = 0; i < EMOTES.length; i++) if (inp.take('emote' + i) && g.coop.active) g.coop.emote(i);
  }

  // -------------------------------------------------------------------------
  // Zusammen spielen
  // -------------------------------------------------------------------------
  bindCoop() {
    const g = this.game, coop = g.coop;
    coop.onChange = () => this.refreshCoop();
    const err = (t) => { $('coop-error').textContent = t || ''; };
    $('btn-coop').onclick = () => { this.click(); this.openCoop(); };
    $('btn-coop-back').onclick = () => { this.click(); this.showScreen('title'); };
    $('inp-code').oninput = () => {
      const el = $('inp-code');
      const v = normalizeCode(el.value);
      if (el.value !== v) el.value = v;
      err('');
    };
    $('inp-code').onkeydown = (e) => { if (e.key === 'Enter') $('btn-coop-join').click(); };
    // Spielstand laden und dann den Raum öffnen bzw. betreten
    const enter = (fn) => {
      this.withUpdateCheck('coop', () => {
        this.showScreen(null);
        if (!g.continueGame(this.coopFamily)) { this.toast('Spielstand konnte nicht geladen werden.', 'warn'); this.showScreen('title'); return; }
        fn();
      });
    };
    $('btn-coop-host').onclick = () => {
      this.click();
      enter(async () => {
        await coop.host();
        if (coop.active) this.openInvite();
      });
    };
    $('btn-coop-join').onclick = () => {
      this.click();
      const code = normalizeCode($('inp-code').value);
      if (!isValidCode(code)) { err('Der Code hat 4 Zeichen, z. B. K7PM.'); return; }
      enter(async () => {
        this.toast(`Verbinde mit Raum ${code} …`, 'tip');
        await coop.join(code);
      });
    };
    $('btn-coop-pause').onclick = async () => {
      this.click();
      if (coop.active) {
        this.ask('Raum verlassen?', 'Den gemeinsamen Raum verlassen? Du spielst dann allein in deiner Welt weiter.', 'Verlassen', () => {
          coop.leave();
          this.toast('Du spielst jetzt wieder allein.', 'tip');
        });
        return;
      }
      await coop.host();
      if (coop.active) this.openInvite();
    };
    $('coop-badge').onclick = () => { this.click(); this.openInvite(); };
    $('btn-invite-close').onclick = () => { this.click(); this.showScreen(null); };
    $('btn-invite-share').onclick = async () => {
      this.click();
      const url = coop.shareLink();
      const text = `Spiel mit mir Tehrian on Paws! Raum-Code: ${coop.code}`;
      try {
        if (navigator.share) { await navigator.share({ title: 'Tehrian on Paws', text, url }); return; }
        await navigator.clipboard.writeText(url);
        this.toast('🔗 Link kopiert!', 'tip');
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        this.toast(url, 'tip');
      }
    };
    const box = $('emotes');
    EMOTES.forEach((e, i) => {
      const b = document.createElement('button');
      b.textContent = e;
      b.title = IS_TOUCH ? e : `${e} (${i + 1})`;
      b.onclick = () => { this.audio.unlock(); coop.emote(i); };
      box.appendChild(b);
    });
    this.refreshCoop();
  }

  openCoop(code) {
    const [first] = families();
    const has = !!first;
    if (has) this.selectCoopFamily(first);
    $('coop-nosave').classList.toggle('hidden', has);
    $('coop-choices').classList.toggle('hidden', !has);
    $('coop-error').textContent = '';
    if (code !== undefined) $('inp-code').value = normalizeCode(code);
    this.showScreen('coop');
  }

  openInvite() {
    this.refreshCoop();
    this.showScreen('invite');
  }

  refreshCoop() {
    const coop = this.game.coop;
    $('coop-hud').classList.toggle('hidden', !coop.active);
    $('btn-coop-pause').textContent = coop.active ? `🚪 Raum ${coop.code} verlassen` : '🐾 Freunde einladen';
    if (!coop.active) {
      if (this.open === 'invite') this.showScreen(null);
      return;
    }
    $('coop-code').textContent = coop.code;
    $('coop-count').textContent = `${coop.count}/${MAX_PLAYERS}`;
    $('invite-code').textContent = coop.code;
    const names = [...coop.peers.values()].map((p) => {
      const n = familyCount(p.info.family);
      return `${p.info.name} (🐾 ${n.fit}/${n.all}${n.babies ? `, 🍼 ${n.babies}` : ''})`;
    });
    $('invite-players').textContent = names.length ? `Dabei: ${names.join(', ')}` : 'Warte auf Mitspieler …';
  }

  togglePause() {
    if (this.open === 'pause') this.showScreen(null);
    else { this.game.save(); this.showScreen('pause'); }
  }

  // -------------------------------------------------------------------------
  // Charakter erstellen
  // -------------------------------------------------------------------------
  openCreate() {
    const g = this.game;
    this.showScreen('create');
    $('inp-name').value = '';
    g.mode = 'create';
    g.camYaw = 0.5;
    if (!g.isSpeciesUnlocked(this.sel.species)) this.sel.species = 'fox';
    this.renderCreate();
  }

  renderCreate() {
    const g = this.game;
    const sp = this.sel.species;
    const box = $('species-list');
    box.innerHTML = '';
    for (const key of Object.keys(PLAYABLE)) {
      const def = PLAYABLE[key];
      const unlocked = g.isSpeciesUnlocked(key);
      const el = document.createElement('button');
      el.className = 'species-card' + (key === sp ? ' selected' : '') + (unlocked ? '' : ' locked');
      el.innerHTML = `<div class="sc-icon">${unlocked ? ICON[key] : '🔒'}</div><div class="sc-name">${def.name}</div>` +
        (unlocked ? `<div class="sc-perk">${def.perk}</div>` : `<div class="sc-perk">${SPECIES_UNLOCK[key].text}</div>`);
      el.onclick = () => {
        if (!unlocked) { this.audio.unlock(); this.audio.play('hurt'); return; }
        this.click();
        this.sel.species = key;
        const firstPal = PALETTES[key][0].id;
        this.sel.palette = firstPal;
        $('inp-name').value = '';
        $('inp-name').placeholder = def.name;
        this.renderCreate();
      };
      box.appendChild(el);
    }
    const pbox = $('palette-list');
    pbox.innerHTML = '';
    let selPal = paletteOf(sp, this.sel.palette);
    if (!g.isPaletteUnlocked(sp, selPal.id)) { this.sel.palette = PALETTES[sp][0].id; selPal = PALETTES[sp][0]; }
    for (const p of PALETTES[sp]) {
      const unlocked = g.isPaletteUnlocked(sp, p.id);
      const el = document.createElement('button');
      el.className = 'swatch' + (p.id === this.sel.palette ? ' selected' : '') + (unlocked ? '' : ' locked');
      el.style.background = furGradient(p);
      const q = QUESTS.find((qq) => qq.id === p.unlock);
      el.title = unlocked ? p.name : `${p.name} – freischalten durch Aufgabe „${q ? q.title : p.unlock}“`;
      if (!unlocked) el.innerHTML = '<span>🔒</span>';
      el.onclick = () => {
        if (!unlocked) {
          this.audio.unlock();
          this.audio.play('hurt');
          $('palette-name').textContent = `🔒 ${p.name}: Aufgabe „${q ? q.title : '?'}“ erfüllen`;
          return;
        }
        this.click();
        this.sel.palette = p.id;
        this.renderCreate();
      };
      pbox.appendChild(el);
    }
    $('palette-name').textContent = selPal.name;
    const def = PLAYABLE[sp];
    $('species-desc').textContent = def.desc;
    $('species-stats').innerHTML = `❤️ ${def.stats.hp} &nbsp; 🦷 ${def.stats.dmg} &nbsp; 🏃 ${def.stats.run}`;
    $('inp-name').placeholder = def.name;
    g.setPreview(sp, this.sel.palette);
  }

  // -------------------------------------------------------------------------
  // HUD
  // -------------------------------------------------------------------------
  showHUD(on) {
    $('hud').classList.toggle('hidden', !on);
    if (!on) { this.prompt(null); this.clearToasts(); }
  }

  refreshAll() {
    const s = this.game.s;
    $('hud-portrait').textContent = ICON[s.species];
    $('hud-portrait').style.background = hex(paletteOf(s.species, s.palette).c.main);
    $('hud-name').textContent = s.name;
    this.refreshQuests();
    this.updateHUD();
  }

  updateHUD() {
    const g = this.game, s = g.s, p = g.player;
    if (!s || !p) return;
    $('hud-level').textContent = s.level;
    $('hud-left').classList.toggle('low', p.hp < p.maxHp * 0.3);
    $('bar-hp').style.width = (100 * p.hp / p.maxHp) + '%';
    $('txt-hp').textContent = `${Math.ceil(p.hp)}/${p.maxHp}`;
    $('bar-energy').style.width = p.energy + '%';
    $('bar-energy').parentElement.classList.toggle('low', !!p.exhausted);
    const need = xpForLevel(s.level);
    $('bar-xp').style.width = (100 * s.xp / need) + '%';
    $('bar-xp').parentElement.title = `Level ${s.level}: ${s.xp}/${need} EP`;
    $('food-count').textContent = s.food;
    $('food-cap').textContent = g.foodCap();
    $('clock').textContent = (g.dayF > 0.5 ? '☀️ ' : '🌙 ') + g.clockText() + ' · Tag ' + s.day;
    this.renderPack();
    this.mapT -= 0.1;
    if (this.mapT <= 0) {
      this.mapT = 0.2;
      const cv = $('minimap');
      this.drawMap(cv.getContext('2d'), cv.width, p.pos.x, p.pos.z, 55, false);
    }
  }

  // Nur wer wirklich dabei ist, plus höchstens ein Feld für den nächsten freien Platz
  renderPack() {
    const g = this.game, s = g.s;
    const free = kidSlotsForLevel(s.level) - s.kids.length;
    const html = [];
    const pk = (cls, style, inner, label, sub = '') => `<div class="pk ${cls}"><div class="pk-dot" ${style}>${inner}</div><div class="pk-name">${escapeText(label)}</div>${sub}</div>`;
    const member = (data, m, icon) => {
      const fur = `style="background:${hex(paletteOf(s.species, data.palette).c.main)}"`;
      if (data.stage === 'baby') return pk('baby', fur, '🍼', data.name, `<div class="pk-sub">🍖 ${data.fed}/3</div>`);
      if (!m) return pk('', fur, icon, data.name);
      const up = m.levelT > g.time ? `<b class="pk-up">⭐${data.level}</b>` : '';
      if (m.resting) return pk('rest', fur, '💤' + up, data.name);
      const part = m.hp / m.maxHp;
      return pk(part < 0.5 ? 'weak' : '', fur, icon + up, data.name, `<div class="mini-hp"><div style="width:${Math.round(100 * part)}%"></div></div>`);
    };
    if (s.partner) html.push(member(s.partner, g.pack.find((x) => x.kind === 'partner'), '💕'));
    else if (s.level >= PARTNER_LEVEL) html.push(pk('empty', '', '💕', 'Partner'));
    for (const k of s.kids) html.push(member(k, g.pack.find((x) => x.data === k), '🐾'));
    if (s.partner && free > 0) html.push(pk('empty', '', '＋', `${free} frei`));
    const out = html.join('');
    if (out === this.lastPackHTML) return;
    this.lastPackHTML = out;
    $('pack-panel').innerHTML = out;
    $('pack-panel').classList.toggle('hidden', !out);
  }

  // Ausführlich steht nur eine Aufgabe da: die, bei der sich zuletzt etwas getan hat
  refreshQuests() {
    const g = this.game, s = g.s;
    if (!s) return;
    const now = new Map(QUESTS.map((q) => [q.id, Math.min(q.n, g.questProgress(q))]));
    if (this.questSeen?.id !== s.id) this.questSeen = { id: s.id, now, focus: null };
    let moved = false;
    const open = QUESTS.filter((q) => !s.done.includes(q.id));
    for (const q of open) if (now.get(q.id) > this.questSeen.now.get(q.id)) { this.questSeen.focus = q.id; moved = true; }
    this.questSeen.now = now;
    const first = open.find((q) => q.id === this.questSeen.focus);
    const list = [...new Set(first ? [first, ...open] : open)].slice(0, 3);
    const html = list.map((q, i) => {
      const p = now.get(q.id);
      return `<div class="qt"><div class="qt-name"><span>${q.title}</span>${q.n > 1 ? `<b>${p}/${q.n}</b>` : ''}</div>` +
        (i ? '' : `<div class="qt-desc">${keys(q.desc)}</div>${q.n > 1 ? `<div class="qt-prog"><div style="width:${100 * p / q.n}%"></div></div>` : ''}`) + '</div>';
    }).join('');
    $('quest-tracker').innerHTML = html;
    $('quest-tracker').classList.toggle('hidden', !html);
    if (moved) this.pulse('quest-tracker');
  }

  openQuests() {
    const g = this.game, s = g.s;
    this.showScreen('quests');
    const list = $('quest-list');
    list.innerHTML = QUESTS.map((q) => {
      const done = s.done.includes(q.id);
      const p = Math.min(q.n, g.questProgress(q));
      return `<div class="ql ${done ? 'done' : ''}"><div class="ql-check">${done ? '✅' : '⬜'}</div><div class="ql-body"><div class="ql-title">${q.title}</div><div class="ql-desc">${keys(q.desc)}</div>` +
        `${!done && q.n > 1 ? `<div class="qt-prog"><div style="width:${100 * p / q.n}%"></div><span>${p}/${q.n}</span></div>` : ''}` +
        `<div class="ql-reward">${q.xp ? `+${q.xp} EP` : ''}${q.reward && g.questPersists(q) ? ` · 🎁 ${q.reward}` : ''}</div></div></div>`;
    }).join('');
    // Freischaltungen
    const sp = Object.keys(PLAYABLE).map((k) => `<span class="unl ${g.isSpeciesUnlocked(k) ? '' : 'no'}">${g.isSpeciesUnlocked(k) ? ICON[k] : '🔒'} ${PLAYABLE[k].name}</span>`).join('');
    const total = Object.values(PALETTES).reduce((a, l) => a + l.length, 0);
    const have = Object.entries(PALETTES).reduce((a, [k, l]) => a + l.filter((p) => g.isPaletteUnlocked(k, p.id)).length, 0);
    $('unlock-summary').innerHTML = `<b>Freigeschaltet:</b> ${sp} <span class="unl">🎨 ${have}/${total} Fellfarben</span> <span class="unl">✨ ${s.shrooms.length}/${g.world.shrooms.length} Glückspilze</span>`;
  }

  openMap() {
    this.showScreen('map');
    const cv = $('bigmap');
    const compact = document.body.classList.contains('compact');
    const size = Math.min(window.innerWidth * 0.8, window.innerHeight * (compact ? 0.66 : 0.72), 640);
    cv.width = Math.round(size);
    cv.height = Math.round(size);
    this.drawMap(cv.getContext('2d'), cv.width, -51, -2, WORLD_R + 58, true);
  }

  drawMap(ctx, size, cx, cz, R, full) {
    const g = this.game, w = g.world, s = g.s;
    const img = w.minimap;
    const scale = size / (2 * R);
    const ic = full ? Math.min(18, Math.max(10, size / 23)) : 13;
    const toC = (x, z) => [(x - cx) * scale + size / 2, (z - cz) * scale + size / 2];
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    const frame = (inset) => (full ? ctx.roundRect(inset, inset, size - inset * 2, size - inset * 2, 18) : ctx.arc(size / 2, size / 2, size / 2 - inset, 0, Math.PI * 2));
    frame(1);
    ctx.clip();
    ctx.fillStyle = '#2a3a4a';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, cx - R + w.mapWest, cz - R + w.mapNorth, 2 * R, 2 * R, 0, 0, size, size);
    // Hinter dem westlichen Felsrand liegt das Tal außerhalb der Ringsektoren.
    if (!g.isBiomeOpen(VALLEY)) {
      const [x, y] = toC(-262, 0);
      ctx.beginPath();
      ctx.ellipse(x, y, 50 * scale, 63 * scale, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(40,24,60,0.6)';
      ctx.fill();
      if (full || Math.abs(cx - PASS_X) < R) this.mapIcon(ctx, '🔒', ...toC(PASS_X, 0), full ? ic + 2 : 14);
    }
    // Gesperrte Gebiete abdunkeln
    const centers = [0, 0, -Math.PI / 2, Math.PI, Math.PI / 2, Math.PI / 2, 0, -Math.PI / 2, Math.PI];
    for (let b = 1; b < centers.length; b++) {
      if (g.isBiomeOpen(b)) continue;
      const c = centers[b], far = b > 4;
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        // außen hin, innen zurück
        const out = i <= 24, th = c - Math.PI / 4 + ((out ? i : 48 - i) / 24) * Math.PI / 2;
        const r = far ? (out ? WORLD_R + 5 : ringRadius(th)) : out ? INNER_R : forestRadius(th);
        const [x, y] = toC(Math.cos(th) * r, -Math.sin(th) * r);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(40,24,60,0.5)';
      ctx.fill();
      if (full) {
        const r = b === 7 ? 168 : far ? 190 : 100;
        const [lx, ly] = toC(Math.cos(c) * r, -Math.sin(c) * r);
        this.mapIcon(ctx, '🔒', lx, ly, ic + 3);
      }
    }
    if (full) {
      BIOMES.forEach((bi, i) => {
        const c = centers[i], r = i === 7 ? 195 : i > 4 ? 172 : 80; // Strand: im Wasser davor
        // Dschungel und Silberzinnen etwas versetzt beschriften, sonst stoßen sie an den Nachbarn
        const th = i === 6 ? 0.32 : i === 8 ? Math.PI + 0.36 : c; // am Berg bleibt der Spiralpfad frei
        let [lx, ly] = i === VALLEY ? toC(-265, -9) : i === 0 ? toC(0, -22) : toC(Math.cos(th) * r, -Math.sin(th) * r);
        // Auf kleinen Karten liegen die Kronen dicht an den Namen der inneren Gebiete.
        if (size < 400) {
          if (i === 0 || i === 5 || i === VALLEY) ly -= 6;
          if (i === 1 || i === 3) ly += 18;
          if (i === 7) ly += 9;
        }
        // Die Streifen am Ost- und Westrand sind zu schmal für eine Zeile
        const lines = i === VALLEY ? ['Glutherz-', 'Tal'] : i === 6 ? ['Lianen-', 'dschungel'] : i === 8 ? ['Silber-', 'zinnen'] : [bi.name];
        const fs = Math.max(10, Math.min(14, size / 26));
        ctx.font = `bold ${fs}px system-ui, sans-serif`;
        const half = Math.max(...lines.map((line) => ctx.measureText(line).width)) / 2 + 6;
        lx = Math.max(half, Math.min(size - half, lx));
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.fillStyle = '#fff';
        lines.forEach((line, k) => {
          ctx.strokeText(line, lx, ly + k * (fs + 2));
          ctx.fillText(line, lx, ly + k * (fs + 2));
        });
      });
    }
    for (const c of w.caves) {
      if (!s.caves.includes(c.id)) continue;
      const [x, y] = toC(c.x, c.z);
      const size = s.den === c.id ? ic + 4 : ic - 2;
      this.mapIcon(ctx, s.den === c.id ? '🏠' : '🕳️', x, y, size);
      // Goldener Bogen auf der Seite der Leuchtpilze.
      if (!full) {
        const a = Math.atan2(c.fwdZ, c.fwdX);
        ctx.beginPath();
        ctx.arc(x, y, size / 2 + 3, a - 0.62, a + 0.62);
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#502c19';
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffdc69';
        ctx.stroke();
      }
    }
    for (const b of g.bosses) {
      if (!g.isBiomeOpen(b.index)) continue;
      if (b.state === 'defeated') continue;
      const [x, y] = toC(b.pos.x, b.pos.z);
      this.mapIcon(ctx, '👑', x, y, ic + 2);
    }
    if (g.stranger) {
      const [x, y] = toC(g.stranger.pos.x, g.stranger.pos.z);
      this.mapIcon(ctx, '💕', x, y, ic);
    }
    for (const m of g.pack) {
      if (m.resting) continue;
      const [x, y] = toC(m.pos.x, m.pos.z);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x, y, full ? 3 : 2.5, 0, Math.PI * 2); ctx.fill();
    }
    // Mitspieler: rundes Abzeichen in der Fellfarbe mit dem Symbol der Tierart.
    // Auf der Minikarte bleiben Mitspieler außerhalb der Reichweite am Rand sichtbar (Richtung).
    for (const f of g.coop.foxes()) {
      let [x, y] = toC(f.pos.x, f.pos.z);
      const r = full ? 13 : 10;
      let edge = false;
      if (!full) {
        const dx = x - size / 2, dy = y - size / 2, d = Math.hypot(dx, dy), max = size / 2 - r - 2;
        if (d > max) { x = size / 2 + (dx / d) * max; y = size / 2 + (dy / d) * max; edge = true; }
      }
      this.mateBadge(ctx, f, x, y, r, edge);
      if (full) {
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText(f.name, x, y - r - 6);
        ctx.fillStyle = '#fff';
        ctx.fillText(f.name, x, y - r - 6);
      }
    }
    // Spieler-Pfeil
    const p = g.player;
    const [px, py] = toC(p.pos.x, p.pos.z);
    const h = p.heading;
    const fx = Math.sin(h), fy = Math.cos(h);
    const L = full ? 11 : 8;
    ctx.beginPath();
    ctx.moveTo(px + fx * L, py + fy * L);
    ctx.lineTo(px - fx * L * 0.6 + fy * L * 0.6, py - fy * L * 0.6 - fx * L * 0.6);
    ctx.lineTo(px - fx * L * 0.3, py - fy * L * 0.3);
    ctx.lineTo(px - fx * L * 0.6 - fy * L * 0.6, py - fy * L * 0.6 + fx * L * 0.6);
    ctx.closePath();
    ctx.fillStyle = '#ff6a3a';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    if (!full) {
      // Kamera-Blickrichtung
      const yaw = g.camYaw;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - Math.sin(yaw) * 24, py - Math.cos(yaw) * 24);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    frame(1.5);
    ctx.stroke();
    if (!full) {
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText('N', size / 2, 13);
    }
  }

  // Abzeichen eines Mitspielers: Tier-Silhouette in seiner Fellfarbe mit Rand in der dunklen Fellfarbe,
  // auf einem hellen oder dunklen Kreis (je nachdem, was sich besser abhebt)
  mateBadge(ctx, f, x, y, r, faded) {
    const c = f.colors;
    const light = lum(c.main) > 0.55;
    ctx.save();
    ctx.globalAlpha = faded ? 0.7 : 1;
    ctx.beginPath(); ctx.arc(x, y, r + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = light ? '#4a3d55' : '#fff4e0'; ctx.fill();
    const img = this.mateIcon(f.key, c);
    const s = r * 1.9;
    ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
    ctx.restore();
  }

  // Tier-Symbol in der Fellfarbe umgefärbt: dunkle Stellen (Augen, Nase, Linien) bleiben dunkel,
  // der Rest bekommt die Fellfarbe mit der Schattierung des Symbols (zwischengespeichert)
  mateIcon(species, c) {
    this.iconCache = this.iconCache || new Map();
    const key = species + c.main + ':' + c.dark;
    let cv = this.iconCache.get(key);
    if (cv) return cv;
    const N = 64;
    const src = document.createElement('canvas');
    src.width = src.height = N;
    const sx = src.getContext('2d', { willReadFrequently: true });
    this.mapIcon(sx, ICON[species] || '🐾', N / 2, N / 2 + 2, 40);
    const img = sx.getImageData(0, 0, N, N), d = img.data;
    const mr = (c.main >> 16) & 255, mg = (c.main >> 8) & 255, mb = c.main & 255;
    const dr = (c.dark >> 16) & 255, dg = (c.dark >> 8) & 255, db = c.dark & 255;
    const inkDark = lum(c.main) < 0.3; // bei dunklem Fell die Gesichtszüge hell zeichnen
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      if (l < 0.28) {
        const v = inkDark ? 235 : 40;
        d[i] = v; d[i + 1] = v; d[i + 2] = v;
      } else {
        const k = 0.72 + 0.4 * l;
        d[i] = Math.min(255, mr * k); d[i + 1] = Math.min(255, mg * k); d[i + 2] = Math.min(255, mb * k);
      }
    }
    sx.putImageData(img, 0, 0);
    // Rand in der dunklen Fellfarbe: Silhouette rundherum versetzt
    const rim = document.createElement('canvas');
    rim.width = rim.height = N;
    const rx = rim.getContext('2d');
    rx.drawImage(src, 0, 0);
    rx.globalCompositeOperation = 'source-in';
    rx.fillStyle = `rgb(${dr},${dg},${db})`;
    rx.fillRect(0, 0, N, N);
    cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const ctx = cv.getContext('2d');
    for (let a = 0; a < 8; a++) ctx.drawImage(rim, Math.cos(a * Math.PI / 4) * 2.5, Math.sin(a * Math.PI / 4) * 2.5);
    ctx.drawImage(src, 0, 0);
    this.iconCache.set(key, cv);
    return cv;
  }

  mapIcon(ctx, ch, x, y, s) {
    ctx.font = `${s}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, x, y);
    ctx.textBaseline = 'alphabetic';
  }

  // -------------------------------------------------------------------------
  // Meldungen
  // -------------------------------------------------------------------------
  prompt(html) {
    const el = $('prompt');
    if (html === this.lastPrompt) return;
    this.lastPrompt = html;
    if (!html) { el.classList.add('hidden'); return; }
    el.innerHTML = html;
    el.classList.toggle('actionable', html.includes('data-act'));
    el.classList.remove('hidden');
  }

  // Es steht immer nur eine Meldung da, weitere warten. Warnungen kommen sofort dran.
  toast(text, type = '') {
    const item = { text: keys(text), type }, now = this.toastNow;
    if (now?.text === item.text || this.toastQueue.some((q) => q.text === item.text)) return;
    if (type === 'level') this.toastQueue = this.toastQueue.filter((q) => q.type !== 'level');
    if (type === 'warn') {
      const at = this.toastQueue.findIndex((q) => q.type !== 'warn');
      this.toastQueue.splice(at < 0 ? this.toastQueue.length : at, 0, item);
      if (now && now.type !== 'warn') {
        // Wer noch nicht zu Ende gelesen werden konnte, kommt danach noch einmal
        if (performance.now() - now.since < readTime(now.text)) this.toastQueue.splice(at < 0 ? this.toastQueue.length : at + 1, 0, { text: now.text, type: now.type });
        this.dropToast();
      }
    } else this.toastQueue.push(item);
    // Bei großem Andrang fallen zuerst die ältesten Tipps weg
    while (this.toastQueue.length > 5) {
      const tip = this.toastQueue.findIndex((q) => q.type === 'tip');
      this.toastQueue.splice(Math.max(0, tip), 1);
    }
    this.nextToast();
  }

  nextToast() {
    clearTimeout(this.toastT);
    const now = this.toastNow;
    if (now) {
      const read = readTime(now.text);
      const left = (this.toastQueue.length ? read : Math.max(4000, read + 800)) - (performance.now() - now.since);
      if (left > 0) { this.toastT = setTimeout(() => this.nextToast(), left); return; }
      this.dropToast();
    }
    const item = this.toastQueue.shift();
    if (!item) return;
    const el = document.createElement('div');
    el.className = 'toast ' + item.type;
    el.textContent = item.text;
    $('toasts').replaceChildren(el);
    this.toastNow = { ...item, el, since: performance.now() };
    this.nextToast();
  }

  dropToast() {
    const { el } = this.toastNow;
    this.toastNow = null;
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }

  clearToasts() {
    clearTimeout(this.toastT);
    this.toastQueue = [];
    this.toastNow = null;
    $('toasts').replaceChildren();
  }

  // Kurz aufleuchten lassen, was sich gerade geändert hat
  pulse(id) {
    const el = $(id);
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }

  banner(title, sub) {
    const el = $('banner');
    el.innerHTML = `<div class="b-title">${title}</div><div class="b-sub">${sub || ''}</div>`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  levelUp(level) {
    this.toast(`⭐ Level ${level}! Du bist stärker geworden.`, 'level');
    this.pulse('hud-left');
  }

  questDone(q, newUnlock) {
    const reward = q.reward && this.game.questPersists(q) ? ` · 🎁 ${newUnlock ? 'Neu' : 'Belohnung'}: ${q.reward}` : '';
    this.toast(`✅ ${q.title} geschafft!${q.xp ? ` +${q.xp} EP` : ''}${reward}`, 'big');
  }

  bossBar(b) {
    const el = $('bossbar');
    $('hud').classList.toggle('boss', !!b);
    if (!b) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const status = b.teamBonus ? ' · 150 % Schaden' : b.def.regen && b.hp < b.maxHp ? ' · 💚 erholt sich' : '';
    el.querySelector('.title').textContent = `👑 ${b.def.title}${status}`;
    el.querySelector('.fill').style.width = (100 * Math.max(0, b.hp) / b.maxHp) + '%';
  }

  dialog(title, text) {
    const el = $('dialog');
    el.innerHTML = `<div class="d-title">${title}</div><div class="d-text">${text}</div><div class="d-hint">(${K.click} zum Schließen)</div>`;
    el.classList.remove('hidden');
    clearTimeout(this.dialogT);
    this.dialogT = setTimeout(() => el.classList.add('hidden'), 7000);
  }

  // Fortschrittsring beim Gedrückthalten der Aktionstaste (z. B. Schlafen)
  holdRing(frac, icon = '') {
    const el = $('hold');
    if (frac == null) { el.classList.add('hidden'); this.holdIcon = null; return; }
    el.classList.remove('hidden');
    el.style.setProperty('--p', Math.min(1, frac) * 360 + 'deg');
    if (this.holdIcon !== icon) { this.holdIcon = icon; el.querySelector('span').textContent = icon; }
  }

  // Der ✋-Knopf zeigt, was er gerade tut
  useIcon(icon) {
    if (icon === this.lastUseIcon) return;
    this.lastUseIcon = icon;
    $('t-use').textContent = icon;
    $('t-use').classList.toggle('idle', icon === '✋');
  }

  victory() {
    this.showScreen('victory');
  }

  fade(on, text = '') {
    $('fade').classList.toggle('on', on);
    $('fade-text').textContent = text;
  }

  hurtFlash() {
    const el = $('hurt');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  // -------------------------------------------------------------------------
  // Touch
  // -------------------------------------------------------------------------
  setupTouch() {
    // Kompakte Anzeige auf kleinen Bildschirmen (z. B. iPhone im Querformat)
    const compact = () => document.body.classList.toggle('compact', Math.min(window.innerWidth, window.innerHeight) < 540);
    compact();
    window.addEventListener('resize', compact);
    // Hinweis antippen = Aktion ausführen (gedrückt halten wie bei der Aktionstaste)
    let promptAct = null;
    $('prompt').addEventListener('pointerdown', (e) => {
      const el = e.target.closest('[data-act]') || $('prompt').querySelector('[data-act]');
      if (!el) return;
      e.preventDefault();
      this.audio.unlock();
      promptAct = el.dataset.act;
      this.input.pressed.add(promptAct);
      this.input.touchHold.add(promptAct);
    });
    const release = () => { if (promptAct) { this.input.touchHold.delete(promptAct); promptAct = null; } };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    $('btn-quests-m').onclick = () => { this.click(); if (this.game.mode === 'play') this.openQuests(); };
    $('minimap-wrap').onclick = () => { this.click(); if (this.game.mode === 'play' && !this.open) this.openMap(); };
    $('btn-rotate-ok').onclick = () => { this.click(); document.body.classList.add('allow-portrait'); };
    if (IS_IOS && !IS_STANDALONE) $('ios-hint').classList.remove('hidden');
    if (!IS_TOUCH) return;
    document.body.classList.add('touch');
    this.input.bindTouchControls($('t-zone'), $('t-stick'), $('t-knob'), [
      [$('t-bite'), 'bite', 'tap'],
      [$('t-jump'), 'jump', 'tap'],
      [$('t-use'), 'interact', 'press'],
      [$('t-sneak'), 'sneak', 'toggle'],
    ]);
  }
}
