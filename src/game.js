// Spiellogik: Zustand, Rudel, Höhle, Aufgaben, Level, Tag/Nacht, Speichern.
import * as THREE from '../vendor/three.module.js';
import { World, biomeAt, borders, edgeDist, WATER_Y } from './world.js';
import { GARDEN, JUNGLE, BEACH, MOUNTAIN } from './farlands.js';
import { VALLEY, PASS_X, onBridge } from './valley.js';
import { volcanicEffects } from './volcano.js';
import { Creature, Boss, isHurt, PACK_FOLLOW_RANGE } from './entities.js';
import { MOVES } from './moves.js';
import { Player } from './player.js';
import { Particles, Overlay, Telegraphs } from './fx.js';
import {
  PLAYABLE, PALETTES, WILD, BOSSES, BIOMES, QUESTS, SPECIES_UNLOCK, KID_NAMES, PARTNER_NAMES,
  areaOpen, foodCapacity, shareHeal, gainXp, healthForLevel, playerDamage, kidSlotsForLevel, PARTNER_LEVEL, biteDamage, packDamage,
} from './data.js';
import { createFood, animateFood } from './food.js';
import { focusUniform } from './models.js';
import { weightedPick, angleDiff, clamp, smoothstep, escapeText } from './util.js';
import { storage } from './storage.js';
import { LOW_DETAIL, IS_TOUCH } from './device.js';
import { GFX } from './gfx.js';
import { timeUniform } from './materials.js';
import { GrassField } from './grass.js';
import { RealGrass } from './realgrass.js';
import { K } from './keys.js';
import { SeeThrough, blocksView } from './seethrough.js';
import { RealSky } from './realism.js';
import { families, familyId, initProgress, saveFamily, saveFamilyNames, setFamilyNames } from './families.js';
import { Coop } from './coop.js';
import { startFlight, fleeStep, endFlight, placeOffscreen } from './flight.js';
import { nestRadius, sleepingPlaces, updateSleep, sleepCloseUp, SLEEP_DURATION } from './den.js';

const WORLD_SEED = 4242;
const DEFAULT_PITCH = LOW_DETAIL ? 0.6 : 0.42;
const META_KEY = 'tehrian_meta_v1';
const DAY_LEN = 480; // Sekunden pro Tag
const SLEEP_HOLD = 3; // Sekunden Aktionstaste halten zum Schlafen
const GIVE_HOLD = 0.45; // Sekunden halten, bis das erste (und jedes weitere) Futter abgegeben wird
const GIVE_BLOCK = 5; // Sekunden, bis man abgegebenes Futter selbst wieder einsammeln kann
const REST_TIME = 12; // Sekunden, bis das nächste erschöpfte Familienmitglied zurückkommt
const GATHER_TIME = 7; // so lange wartet die Familie vor dem Schlafen höchstens auf Nachzügler
const REST_HEALTH = 0.49; // mit so viel Gesundheit, also noch verletzt

const SLOTS = [[-1.8, -0.4], [1.8, -0.4], [-1.4, -2.3], [1.4, -2.3], [-3.0, -1.3], [3.0, -1.3], [0, -3.4]];

const viewMatrix = new THREE.Matrix4();
const viewSphere = new THREE.Sphere();
const C = (hex) => new THREE.Color(hex);
const hasFireflies = (b) => b <= 2 || b === GARDEN || b === JUNGLE;
const SKY = { day: C(0x8fd4ff), night: C(0x1c2550), dusk: C(0xffa47a) };

// Neben oder hinter dem Höhleneingang
const isBehind = (m, cave) => (m.pos.x - cave.x) * cave.fwdX + (m.pos.z - cave.z) * cave.fwdZ < 1;

export function loadMeta() {
  try {
    const m = JSON.parse(storage.get(META_KEY) || 'null');
    if (m && Array.isArray(m.done)) return m;
  } catch (e) { /* ignorieren */ }
  return { done: [] };
}

export function paletteOf(species, id) {
  const list = PALETTES[species];
  return (list.find((p) => p.id === id) || list[0]);
}

export class Game {
  constructor(renderer, audio, input) {
    this.renderer = renderer;
    this.audio = audio;
    this.input = input;
    this.scene = new THREE.Scene();
    // Auf dem Handy etwas kürzere Sichtweite (Nebel verdeckt den Rand)
    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, LOW_DETAIL ? 108 : 140);
    this.scene.background = SKY.day.clone();
    this.scene.fog = LOW_DETAIL ? new THREE.Fog(0xbfe3c8, 32, 98) : new THREE.Fog(0xbfe3c8, 40, 125);
    this.viewR = LOW_DETAIL ? 60 : 78;

    this.hemi = new THREE.HemisphereLight(0xd8f0ff, 0x6a8050, 1.6);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2d6, 2.6);
    this.sun.castShadow = true;
    const sm = LOW_DETAIL ? Math.min(1024, GFX.shadowSize) : GFX.shadowSize, sr = LOW_DETAIL ? 26 : 34;
    this.sun.shadow.mapSize.set(sm, sm);
    this.sun.shadow.radius = GFX.shadowRadius;
    const sc = this.sun.shadow.camera;
    sc.left = -sr; sc.right = sr; sc.top = sr; sc.bottom = -sr; sc.near = 1; sc.far = 180;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.world = new World(this.scene, WORLD_SEED, { low: LOW_DETAIL });
    if (GFX.real) {
      // Realistisch: physikalischer Himmel mit Wolken und Umgebungslicht aus dem Himmel
      this.realSky = new RealSky(renderer, this.scene, this.camera);
      this.scene.background = null;
      for (const c of this.world.clouds) c.visible = false;
    } else if (GFX.sky) this._buildSky();
    const GrassCls = GFX.real ? RealGrass : GrassField;
    this.grass = GFX.grass > 0 ? new GrassCls(this.scene, this.world, GFX.grass, GFX.grassR) : null;
    this.seeThrough = new SeeThrough(this.scene, this.world.occ);
    this.frustum = new THREE.Frustum();
    this.fx = new Particles(this.scene);
    this.overlay = new Overlay(document.getElementById('overlay'), this.camera);
    this.telegraphs = new Telegraphs(this.scene, this.world);

    this.meta = loadMeta();
    this.mode = 'title';
    this.time = 0;
    this.wild = [];
    this.bosses = [];
    this.pack = [];
    this.babies = [];
    this.foods = [];
    this.threats = [];
    this.timers = [];
    this.player = null;
    this.stranger = null;
    this.packTarget = null;
    this.track = []; // letzte Schritte des Spielers am Berg
    this.s = null;
    this.camYaw = 0.7;
    this.camPitch = DEFAULT_PITCH;
    this.camDist = LOW_DETAIL ? 10 : 8.5;
    this.camTarget = new THREE.Vector3(0, 1.5, 0);
    this.camFree = 1; // Anteil der Entfernung, den die Kamera gerade nutzt
    this.shakeT = 0;
    this.respawnT = 0;
    this.saveT = 0;
    this.hudT = 0;
    this.titleTime = 0.3;
    this.currentBiome = -1;
    this.engagedBoss = null;
    this.ui = null;
    this.dayLen = DAY_LEN;
    this.coop = new Coop(this);
    this.restNo = 0; // Reihenfolge, in der sich Erschöpfte erholen

    for (let b = 0; b < BIOMES.length; b++) for (let i = 0; i < BIOMES[b].pop; i++) this.spawnWild(b);
    this.updateDayNight(0, 0.33);
  }

  // -------------------------------------------------------------------------
  // Freischaltungen
  // -------------------------------------------------------------------------
  paletteColors(species, id) {
    return paletteOf(species, id).c;
  }

  saveMeta() {
    storage.set(META_KEY, JSON.stringify(this.meta));
  }
  isUnlockedQuest(id) {
    return !id || this.meta.done.includes(id);
  }
  isSpeciesUnlocked(sp) {
    const u = SPECIES_UNLOCK[sp];
    return !u || this.meta.done.includes(u.quest);
  }
  isPaletteUnlocked(sp, id) {
    const p = paletteOf(sp, id);
    return this.isUnlockedQuest(p.unlock);
  }
  hasSave() {
    return families().length > 0;
  }

  // -------------------------------------------------------------------------
  // Spielstart
  // -------------------------------------------------------------------------
  newGame(cfg) {
    this.clearSession();
    this.s = {
      id: familyId(), v: 1, species: cfg.species, palette: cfg.palette, name: cfg.name || PLAYABLE[cfg.species].name,
      level: 1, xp: 0, hp: 0, food: 0,
      x: 0, z: 3, heading: Math.PI,
      time: 0.3, day: 1,
      den: null, partner: null, kids: [],
      bosses: BOSSES.map(() => false),
      done: [], caves: [], shrooms: [],
      stats: { caught: {}, berries: 0, pounce: 0, raised: 0 },
      seenTips: {},
    };
    this.startSession();
    this.s.hp = this.player.maxHp;
    this.player.hp = this.player.maxHp;
    this.ui.toast(`Willkommen auf der ${BIOMES[0].name}, ${this.s.name}!`, 'big');
    this.timers.push({ t: 3, fn: () => this.ui.toast('Suche dir eine Höhle als Zuhause. Folge den Pfaden!', 'tip') });
    this.timers.push({ t: 8, fn: () => this.ui.toast('Schleiche dich an ([sneak]) und schnapp zu ([bite]) – oder spring aus dem Schleichen ([jump])!', 'tip') });
    this.save({ create: true });
  }

  continueGame(id) {
    const all = families();
    const s = id ? all.find(f => f.id === id) : all[0];
    if (!s) return false;
    this.loadFamily(s);
    this.save();
    this.ui.toast(`Willkommen zurück, ${s.name}!`, 'big');
    return true;
  }

  loadFamily(s, keepRoom = false) {
    this.clearSession(keepRoom);
    // Ältere Spielstände kennen die später hinzugekommenen Könige noch nicht
    while (s.bosses.length < BOSSES.length) s.bosses.push(false);
    delete s.hunger; // Hunger gab es nur in älteren Versionen
    this.s = s;
    this.startSession(keepRoom);
    this.player.hp = clamp(s.hp, 1, this.player.maxHp);
  }

  // Jeder Raum hat alle Könige. Offene Gebiete gibt der Gastgeber vor: seine eigenen und alles, was im Raum
  // dazukommt. Besiegte Könige zählen für jede beteiligte Familie, auch im Einzelspiel.
  // Das Einzelspiel bleibt am Ausgangsort gespeichert.
  enterRoom() {
    this.save();
    this.roomFamilies = new Map();
    this.solo = this.s;
    this.room = { beaten: BOSSES.map((_, i) => this.coop.isHost && !!this.s.bosses[i]), bossRespawnAt: this.coop.isHost ? [...(this.s.bossRespawnAt || [])] : [] };
    const s = this.roomFamily(this.solo);
    Object.assign(s, { x: 0, z: 3, heading: Math.PI });
    this.loadFamily(s);
  }

  roomFamily(solo) {
    if (!this.roomFamilies.has(solo.id)) {
      const s = structuredClone(solo);
      // Bei gesperrtem Heimatgebiet liegt das vorläufige Nest auf der Sonnenwiese.
      if (s.den != null && !this.isBiomeOpen(this.world.caves[s.den].biome)) s.den = 0;
      this.roomFamilies.set(s.id, s);
    }
    return this.roomFamilies.get(solo.id);
  }

  renameFamily(id, names) {
    if (!saveFamilyNames(id, names)) return false;
    // Im Raum bleiben auch die bereits gespielten Familien im Speicher.
    const room = this.roomFamilies?.get(id);
    if (room) setFamilyNames(room, names);
    if (this.player && this.s.id === id) {
      setFamilyNames(this.solo || this.s, names);
      this.player.name = this.s.name;
      for (const m of [...this.pack, ...this.babies]) m.name = m.data.name;
      this.player.applyLevel(this.s.level); // der Testname ändert den Schaden
      for (const m of this.pack) m.dmg = this.packStats(m.kind, m.data.level).dmg;
      this.ui.refreshAll();
      this.coop.sendHello();
    }
    return true;
  }

  switchFamily(id) {
    if (this.mode !== 'play' || !this.player || this.player.down) return false;
    if (id === this.s.id) return true;
    this.save();
    if (!this.solo) return this.continueGame(id);
    const solo = families().find(f => f.id === id);
    if (!solo) return false;
    const { x, y, z, heading, time, day } = this.s;
    this.solo = solo;
    // Wege, die im Raum einmal offen sind, bleiben es. Eine erfahrenere Familie des Gastgebers bringt neue mit.
    if (this.coop.isHost) solo.bosses.forEach((won, i) => { if (won) this.room.beaten[i] = true; });
    const s = this.roomFamily(solo);
    Object.assign(s, { x, y, z, heading, time, day });
    this.loadFamily(s, true);
    this.save();
    this.coop.familyChanged();
    this.ui.toast(`🐾 Du spielst jetzt mit ${s.name}.`, 'big');
    return true;
  }

  exitRoom() {
    if (!this.solo) return;
    this.save();
    const s = this.solo;
    this.solo = null;
    this.room = null; // Koop: offene Wege und Respawn-Zeiten
    this.roomFamilies = null;
    this.loadFamily(s);
  }

  clearSession(keepRoom = false) {
    if (this.player) this.player.remove();
    for (const m of this.pack) m.remove();
    for (const b of this.babies) b.remove();
    if (!keepRoom) {
      for (const b of this.bosses) b.remove();
      this.bosses = [];
      this.telegraphs.clear();
      for (const f of this.foods) this.scene.remove(f.mesh);
      this.foods = [];
    }
    if (this.stranger) this.stranger.remove();
    if (this.preview) { this.preview.remove(); this.preview = null; }
    this.pack = []; this.babies = []; this.timers = [];
    this.stranger = null; this.player = null; this.packTarget = null; this.engagedBoss = null;
    this.audio.waterfall(0);
    this.useHold = null;
    this.threats = [];
    this.bedtime = null;
    this.gathering = null;
    this.ui.resetSession();
  }

  startSession(keepRoom = false) {
    const s = this.s;
    this.player = new Player(this, { name: s.name, species: s.species, colors: paletteOf(s.species, s.palette).c, x: s.x, y: s.y, z: s.z, heading: s.heading });
    this.player.applyLevel(s.level);
    this.camYaw = s.heading + Math.PI;
    this.camTarget.set(s.x, this.player.pos.y + 1, s.z);
    // Bosse
    s.bossRespawnAt ??= [];
    if (!keepRoom) BOSSES.forEach((_, i) => {
      if (!((this.room || s).bossRespawnAt[i] > Date.now())) this.spawnBoss(i);
    });
    // Höhle und Rudel
    if (s.partner) this.addPartnerCreature();
    for (const k of s.kids) this.addKidCreature(k);
    this.refreshNest();
    // Glückspilze
    for (const sh of this.world.shrooms) {
      sh.taken = s.shrooms.includes(sh.id);
      sh.mesh.visible = !sh.taken;
    }
    // Kein grummeliges Tier direkt am Start
    for (const c of this.wild) {
      if (c.def.behavior === 'grumpy' && Math.hypot(c.pos.x - s.x, c.pos.z - s.z) < 22) {
        const p = this.world.randomPointInBiome(c.home, Math.random, { awayX: s.x, awayZ: s.z, awayR: 30 });
        if (p) { c.pos.set(p.x, this.world.groundAt(p.x, p.z), p.z); c.homeX = p.x; c.homeZ = p.z; }
      }
    }
    this.currentBiome = -1;
    this.mode = 'play';
    this.ui.showHUD(true);
    this.ui.refreshAll();
  }

  // -------------------------------------------------------------------------
  // Vorschau im Charakter-Menü
  // -------------------------------------------------------------------------
  setPreview(species, paletteId) {
    if (this.preview) this.preview.remove();
    const def = PLAYABLE[species];
    this.preview = new Creature(this, { kind: 'preview', key: species, def, colors: paletteOf(species, paletteId).c, x: 0, z: 2.5, heading: 0.5 });
    this.preview.happy = 1.2;
  }

  // -------------------------------------------------------------------------
  // Tiere erzeugen
  // -------------------------------------------------------------------------
  spawnWild(b) {
    const bi = BIOMES[b];
    const key = weightedPick(bi.spawns);
    const def = WILD[key];
    const opts = { water: !!def.swim, fish: !!def.aquatic };
    if (this.player) { opts.awayX = this.player.pos.x; opts.awayZ = this.player.pos.z; opts.awayR = 32; }
    const p = this.world.randomPointInBiome(b, Math.random, opts);
    if (!p) return;
    const c = new Creature(this, { kind: 'wild', key, def, colors: def.c, x: p.x, z: p.z, hp: def.hp, home: b, dmg: def.dmg });
    this.wild.push(c);
  }

  packStats(kind, level) {
    const { stats, name } = this.player, partner = kind === 'partner';
    const hp = Math.round(healthForLevel(stats, level) * (partner ? 0.8 : 0.5));
    const dmg = packDamage(playerDamage(stats, level, name), stats.packBonus, partner);
    return { hp, dmg };
  }

  addPartnerCreature(at) {
    const s = this.s;
    const def = PLAYABLE[s.species];
    initProgress(s.partner);
    const st = this.packStats('partner', s.partner.level);
    const pos = at || this.behindPlayer(2);
    const m = new Creature(this, { kind: 'partner', key: s.species, def, colors: paletteOf(s.species, s.partner.palette).c, x: pos.x, y: this.player.pos.y, z: pos.z, hp: st.hp, dmg: st.dmg, size: def.size * 0.94, name: s.partner.name, chaseSpeed: this.player.runSpeed * 1.05 });
    m.data = s.partner;
    m.slot = 0;
    this.pack.push(m);
    return m;
  }

  addKidCreature(k, at) {
    const s = this.s;
    const def = PLAYABLE[s.species];
    initProgress(k);
    if (k.stage === 'baby') {
      const nest = this.nestPos();
      if (!nest) return null;
      const b = new Creature(this, { kind: 'baby', key: s.species, def, colors: paletteOf(s.species, k.palette).c, x: nest.x + (Math.random() - 0.5), z: nest.z + (Math.random() - 0.5), size: def.size * 0.45, name: k.name, home: biomeAt(nest.x, nest.z) });
      b.data = k;
      b.marker = this.overlay.marker('🍖', 'hungry');
      b.marker.target = b;
      this.babies.push(b);
      return b;
    }
    const st = this.packStats('kid', k.level);
    const pos = at || this.behindPlayer(3);
    const m = new Creature(this, { kind: 'kid', key: s.species, def, colors: paletteOf(s.species, k.palette).c, x: pos.x, y: this.player.pos.y, z: pos.z, hp: st.hp, dmg: st.dmg, size: def.size * 0.66, name: k.name, chaseSpeed: this.player.runSpeed * 1.02 });
    m.data = k;
    this.pack.push(m);
    this.reassignSlots();
    return m;
  }

  reassignSlots() {
    let i = 1;
    for (const m of this.pack) {
      if (m.kind === 'partner') m.slot = 0;
      else m.slot = i++;
    }
  }

  behindPlayer(dist) {
    const p = this.player;
    for (let i = 0; i < 12; i++) {
      const a = p.heading + Math.PI + (Math.random() - 0.5) * 2.4;
      const x = p.pos.x + Math.sin(a) * dist, z = p.pos.z + Math.cos(a) * dist;
      const biome = biomeAt(x, z), rise = this.world.heightAt(x, z, p.pos.y) - p.pos.y;
      if (biome === VALLEY && !this.world.canStand(x, z)) continue;
      if (this.isBiomeOpen(biome) && rise < 1 && (biome < MOUNTAIN || rise > -1)) return { x, z };
    }
    return { x: p.pos.x, z: p.pos.z };
  }

  onScreen(x, y, z, r) {
    return this.frustum.intersectsSphere(viewSphere.set(viewSphere.center.set(x, y, z), r));
  }

  // Abgehängte Tiere zum Spieler holen. Wer gerade zurückkehrt, läuft lieber noch einmal ins Bild.
  fetch(m) {
    if (m.returning && m.tries-- > 0 && placeOffscreen(this, m, this.player.pos)) return;
    this.teleportNearPlayer(m);
  }

  teleportNearPlayer(m) {
    m.returning = false;
    const pos = this.behindPlayer(2.5);
    m.pos.set(pos.x, this.world.groundAt(pos.x, pos.z, this.player.pos.y), pos.z);
    m.vel.set(0, 0, 0);
    this.fx.poof(pos.x, m.pos.y + 0.5, pos.z, 0.6);
  }

  // Spur des Spielers am Berg, damit das Rudel dem Pfad folgt
  recordTrack() {
    const p = this.player, t = this.track, last = t.at(-1);
    if (biomeAt(p.pos.x, p.pos.z) < MOUNTAIN) { t.length = 0; return; }
    if (last && Math.hypot(p.pos.x - last.x, p.pos.z - last.z) > 12) t.length = 0; // woanders aufgewacht
    if (p.air || (last && Math.hypot(p.pos.x - last.x, p.pos.y - last.y, p.pos.z - last.z) < 0.8)) return;
    t.push({ x: p.pos.x, y: p.pos.y, z: p.pos.z });
    if (t.length > 90) t.shift();
  }

  // Nächster Punkt der Spur für ein Tier, zu dem kein gerader Weg führt. null = geradeaus laufen
  trackStep(m) {
    const p = this.player.pos, t = this.track;
    if (t.length < 3 || (Math.abs(p.y - m.pos.y) < 1.4 && !(m.wallT > 0 && m.dist(this.player) > 3))) return null;
    let best = -1, bd = Infinity;
    t.forEach((o, i) => {
      const d = Math.hypot(o.x - m.pos.x, (o.y - m.pos.y) * 2.5, o.z - m.pos.z);
      if (d <= bd) { bd = d; best = i; }
    });
    if (bd > 14) return null;
    // Ist der Spieler hier hinuntergesprungen, führt der Weg über die Kante
    const jumped = t.findIndex((o, i) => i >= best && i <= best + 3 && t[i + 1] && o.y - t[i + 1].y > 1.5);
    // Schon auf der Spur (auch im Sprung oder leicht daneben): ein Stück vorausschauen, sonst erst einmal hin
    const near = Math.hypot(t[best].x - m.pos.x, t[best].z - m.pos.z) < 4 && Math.abs(t[best].y - m.pos.y) < 2.5;
    const o = t[jumped >= 0 && bd < 5 ? jumped + 1 : Math.min(t.length - 1, best + (near ? 4 : 0))];
    return [o.x, o.z];
  }

  slotPosition(m, p = this.player) {
    const [ox, oz] = SLOTS[Math.min(m.slot || 0, SLOTS.length - 1)];
    const h = p.heading;
    const rx = -Math.cos(h), rz = Math.sin(h);
    const fx = Math.sin(h), fz = Math.cos(h);
    return { x: p.pos.x + rx * ox + fx * oz, z: p.pos.z + rz * ox + fz * oz };
  }

  refreshNest() {
    this.world.showNest(this.world.caves[this.s.den], nestRadius([this.player, ...this.pack, ...this.babies]));
  }

  nestPos() {
    if (!this.s || this.s.den == null) return null;
    const c = this.world.caves[this.s.den];
    return { x: c.denX, z: c.denZ };
  }

  packSize() {
    if (!this.s) return 1;
    return 1 + (this.s.partner ? 1 : 0) + this.s.kids.length;
  }

  isBiomeOpen(b) {
    if (b === 0) return true;
    const beaten = this.room ? this.room.beaten : this.s?.bosses;
    return !!beaten && areaOpen(beaten, b);
  }

  // -------------------------------------------------------------------------
  // Kampf
  // -------------------------------------------------------------------------
  playerBite() {
    const p = this.player;
    this.audio.play('bite');
    let best = null, bd = Infinity;
    const consider = (c) => {
      if (!c.alive || c.down || c.aboveReach(p) || (c.kind === 'boss' && c.state === 'defeated')) return;
      const d = p.dist(c);
      const reach = p.radius + c.radius + 0.95;
      if (d > reach) return;
      const ang = Math.abs(angleDiff(p.heading, Math.atan2(c.pos.x - p.pos.x, c.pos.z - p.pos.z)));
      if (ang > 1.15 && d > p.radius + c.radius + 0.2) return;
      const score = d + ang * 0.8;
      if (score < bd) { bd = score; best = c; }
    };
    for (const c of this.wild) consider(c);
    for (const c of this.bosses) consider(c);
    if (best) {
      best.takeHit(biteDamage(p.dmg, p.pouncing), p);
    }
  }

  findPounceTarget(p, range) {
    let best = null, bd = Infinity;
    for (const c of [...this.wild, ...this.bosses]) {
      if (!c.alive || c.down || c.aboveReach(p) || (c.kind === 'boss' && c.state === 'defeated')) continue;
      const d = p.dist(c);
      if (d > range) continue;
      const ang = Math.abs(angleDiff(p.heading, Math.atan2(c.pos.x - p.pos.x, c.pos.z - p.pos.z)));
      if (ang > 0.75) continue;
      const score = d + ang * 4;
      if (score < bd) { bd = score; best = c; }
    }
    return best;
  }

  playerPounceLand(direct) {
    const p = this.player;
    let hit = false, said = false;
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    const cx = p.pos.x + fx * 0.6, cz = p.pos.z + fz * 0.6;
    const targets = [...this.wild, ...this.bosses];
    for (const c of targets) {
      if (!c.alive || c.down || c.aboveReach(p) || (c.kind === 'boss' && c.state === 'defeated')) continue;
      if (c === direct || Math.hypot(c.pos.x - cx, c.pos.z - cz) < c.radius + 1.0) {
        this.pounceHit = true;
        // Angeschlichen und unbemerkt: Überraschungsbonus
        const surprise = p.sneakPounce && c.kind === 'wild' && c.state !== 'flee' && c.state !== 'fight';
        const at = c.pos.y + c.rig.height + 0.9;
        this.surprise = surprise;
        c.takeHit(Math.round(p.dmg * p.stats.pounce * (surprise ? 1.5 : 1)), p);
        this.pounceHit = this.surprise = false;
        hit = true;
        // Beim Fang steht schon alles in einer Zeile
        if (!c.alive) said = true;
        else if (surprise) { said = true; this.overlay.float('Überraschung!', c.pos.x, at, c.pos.z, 'combo'); }
      }
    }
    if (hit) {
      this.fx.burst(cx, p.pos.y + 0.2, cz, 10, { colors: [0xffffff, 0xfff3a0], spread: 4, up: 3, size: 0.16 });
      if (!said) this.overlay.float('Sprung!', p.pos.x, p.pos.y + 1.6, p.pos.z, 'combo');
    }
  }

  onHit(target, amount, from) {
    if (target.kind === 'boss' && from?.kind === 'remote' && target.dist(this.player) > 30) return;
    const isFriend = (c) => c && (c.kind === 'player' || c.kind === 'partner' || c.kind === 'kid');
    const y = target.pos.y + target.rig.height;
    // Schnell aufeinanderfolgende Treffer am selben Tier ergeben eine Zahl
    const number = (text, cls) => this.overlay.tally(target, amount, text, target.pos.x, y, target.pos.z, cls, 0.45);
    const loss = (sum) => '-' + Math.round(sum), damage = (sum) => String(Math.round(sum));
    if (target === this.player) {
      number(loss, 'hurt');
      this.audio.play('hurt');
      this.ui.hurtFlash();
      this.shake(0.15);
    } else if (isFriend(target)) {
      number(loss, 'hurt small');
    } else {
      number(damage, from === this.player ? 'dmg' : 'dmg small');
      this.audio.play('hit');
    }
    this.fx.burst(target.pos.x, target.pos.y + target.rig.height * 0.5, target.pos.z, 5, { colors: [0xffffff, 0xfff6c0], spread: 3, up: 2, size: 0.1, life: 0.4 });
    if ((target.kind === 'wild' || target.kind === 'boss') && isFriend(from)) {
      target.onHurt(from);
      if (from === this.player || !this.packTarget) this.packTarget = target;
    }
    if (isFriend(target) && from && (from.kind === 'wild' || from.kind === 'boss')) {
      if (!this.packTarget || !this.packTarget.alive) this.packTarget = from;
    }
  }

  onDefeated(c, from) {
    if (c.kind === 'wild') this.caught(c, from);
    else if (c.kind === 'boss') this.bossDefeated(c);
    else if (c.kind === 'player') this.playerFaint();
    else if (c.kind === 'partner' || c.kind === 'kid') this.packDown(c);
  }

  caught(c, from) {
    const s = this.s;
    const def = c.def;
    const y = c.pos.y + c.rig.height * 0.5;
    this.fx.poof(c.pos.x, y, c.pos.z, Math.max(0.7, c.size));
    this.audio.play('poof');
    // Eine Zeile für den ganzen Fang statt einzelner Texte für Treffer, Überraschung, Fang und EP
    this.overlay.clear(c);
    const cry = this.surprise ? 'Überraschung!' : 'Gefangen!';
    this.overlay.tally('catch', def.xp, (xp, n) => `${n > 1 ? `${n}× gefangen!` : cry} +${xp} EP`, c.pos.x, y + 0.6, c.pos.z, 'caught', 1.6);
    for (let i = 0; i < (def.food || 1); i++) this.spawnFood(c.pos.x, c.pos.z, c.pos.y);
    this.addXp(def.xp);
    s.stats.caught[c.key] = (s.stats.caught[c.key] || 0) + 1;
    if (from === this.player && (this.pounceHit || this.player.pouncing)) s.stats.pounce++;
    if (this.packTarget === c) this.packTarget = null;
    c.remove();
    this.wild.splice(this.wild.indexOf(c), 1);
    this.checkQuests();
  }

  bossDefeated(b) {
    if (b.state === 'defeated') return;
    if (this.room) this.room.beaten[b.index] = true;
    (this.room || this.s).bossRespawnAt[b.index] = Date.now() + 60000;
    b.state = 'defeated';
    b.engaged = false;
    b.defeatT = 4;
    b.clearWarning();
    b.hp = 0;
    b.crouch = true;
    b.vel.set(0, 0, 0);
    b.alive = true;
    if (this.packTarget === b) this.packTarget = null;
    this.onBossDisengage(b);
    b.setTeamBonus(false);
    b.marker = this.overlay.marker('💫', 'dizzy');
    b.marker.target = b;
    let shares = 1;
    if (this.coop.active) {
      this.ui.toast(`👑 ${b.def.title} ist besiegt! Die Beute liegt für alle in der Arena.`, 'big');
      if (!this.coop.isHost) return;
      const { me, guests } = this.coop.bossSync.victory(b);
      shares = Math.max(1, guests + me);
      if (me) this.rewardBoss(b.index, b.pos);
    } else this.rewardBoss(b.index, b.pos);
    for (let i = 0; i < b.def.food * shares; i++) this.spawnFood(b.pos.x + (Math.random() - 0.5) * 3, b.pos.z + (Math.random() - 0.5) * 3);
  }

  // Der Sieg zählt für die Familie, die gerade spielt
  rewardBoss(index, pos) {
    const def = BOSSES[index];
    this.s.bosses[index] = true;
    if (this.room) this.s.bossRespawnAt[index] = this.room.bossRespawnAt[index];
    this.audio.play('victory');
    const next = BIOMES[index + 1];
    const line = index === MOUNTAIN ? '„Der Weg nach Westen ist frei! Über die Brücke gelangt ihr ins Glutherz-Tal.“'
      : next ? `„Du bist wirklich stark! Der Weg zum Gebiet ${next.name} ist jetzt frei.“` : '„Du bist der wahre Hüter der Lande! Alle Tiere verneigen sich vor dir.“';
    this.ui.dialog(`👑 ${def.title}`, line);
    this.addXp(def.xp, pos);
    this.checkQuests();
    if (index === BOSSES.length - 1) this.timers.push({ t: 5, fn: () => this.ui.victory() });
    this.save();
  }

  playerFaint() {
    const p = this.player;
    p.down = true;
    p.vel.set(0, 0, 0);
    this.packTarget = null;
    this.ui.toast('Du bist erschöpft …', 'warn');
    this.ui.fade(true);
    this.timers.push({ t: 1.8, fn: () => {
      const s = this.s;
      let x = 0, z = 3;
      if (s.den != null && this.isBiomeOpen(this.world.caves[s.den].biome)) { const c = this.world.caves[s.den]; x = c.denX; z = c.denZ; }
      p.pos.set(x, this.world.groundAt(x, z), z);
      p.down = false;
      p.hp = Math.round(p.maxHp * 0.6);
      p.invuln = 2;
      s.food = Math.floor(s.food / 2);
      for (const m of this.pack) {
        // Hinter der Abblende ist die Flucht zu Ende
        if (m.flight) this.restMember(m);
        if (!m.resting) this.teleportNearPlayer(m);
      }
      this.engagedBoss = null;
      this.ui.bossBar(null);
      this.camTarget.copy(p.pos);
      this.ui.fade(false);
      this.ui.toast(s.den != null ? 'Du bist in deiner Höhle wieder aufgewacht.' : 'Du bist auf der Lichtung wieder aufgewacht.', 'tip');
    } });
  }

  packDown(m) {
    m.restNo = ++this.restNo;
    m.down = true;
    startFlight(m, m.lastHitBy || this.engagedBoss);
    this.ui.toast(`${m.name} ist erschöpft und flieht aus dem Kampf!`, 'warn');
  }

  // Außer Sicht: ausruhen, bis das Tier an der Reihe ist
  restMember(m) {
    endFlight(m);
    m.vel.set(0, 0, 0);
    m.resting = REST_TIME;
    m.root.visible = false;
  }

  // -------------------------------------------------------------------------
  // Futter, Beeren, Pilze
  // -------------------------------------------------------------------------
  spawnFood(x, z, y) {
    const a = Math.random() * Math.PI * 2;
    const f = this.addFood({ id: this.coop.loot.newId(), x, y, z, vx: Math.cos(a) * 2, vz: Math.sin(a) * 2, t: 0 });
    this.coop.loot.announce([f]);
  }

  addFood({ id, x, y, z, vx, vz, t }) {
    const mesh = createFood(id);
    const f = { id, mesh, x, z, vx, vz, y: this.world.groundAt(x, z, y) + 0.6, vy: 4, t };
    mesh.position.set(x, f.y, z);
    this.scene.add(mesh);
    this.foods.push(f);
    return f;
  }

  // Futter an Mitspieler abgeben: nur im gemeinsamen Spiel und nicht im Kampf gegen einen König
  canGive() {
    return this.s.food > 0 && this.coop.active && this.coop.count > 1 && !this.engagedBoss && !this.player.down;
  }

  // Wirft ein Bündel nach vorn. Mitspieler können es gleich nehmen, man selbst erst nach fünf Sekunden.
  giveFood() {
    const p = this.player, dx = Math.sin(p.heading), dz = Math.cos(p.heading);
    this.s.food--;
    let x = p.pos.x + dx * 0.6, z = p.pos.z + dz * 0.6;
    const y = p.pos.y;
    // Der Abwurf beginnt auch am Geländer und am Lavaufer auf festem Boden.
    if (this.world.isLava(x, z) || (onBridge(p.pos.x, p.pos.z, y) && !onBridge(x, z, y))) {
      x = p.pos.x;
      z = p.pos.z;
    }
    const f = this.addFood({ id: this.coop.loot.newId(), x, y, z, vx: dx * 5, vz: dz * 5, t: 0 });
    f.given = true;
    this.coop.loot.announce([f]);
    this.s.seenTips.give = 1;
    this.audio.play('jump');
    this.overlay.tally('give', 1, (n) => `-${n} 🍖`, p.pos.x, p.pos.y + p.rig.height + 0.5, p.pos.z, 'pickup', 3);
    this.ui.pulse('hud-food');
  }

  dropFood(f) {
    this.scene.remove(f.mesh);
    const i = this.foods.indexOf(f);
    if (i >= 0) this.foods.splice(i, 1);
  }

  collectFood(f) {
    this.dropFood(f);
    this.fx.burst(f.x, f.y + 0.6, f.z, 7, { colors: [0xffe08a, 0xffffff, 0xffb85c], spread: 2.4, up: 3, size: 0.09 });
    this.s.food++;
    this.audio.play('pickup');
    this.overlay.tally('food', 1, (n) => `+${n} 🍖`, f.x, f.y + 0.8, f.z, 'pickup', 3);
    this.ui.pulse('hud-food');
    if (this.s.seenTips.eat && !this.s.seenTips.give && this.canGive()) { this.s.seenTips.give = 1; this.ui.toast('Halte [use] gedrückt, um Futter für deine Mitspieler abzugeben.', 'tip'); }
    if (!this.s.seenTips.eat) { this.s.seenTips.eat = 1; this.ui.toast('Futter eingesammelt! Mit [use] frisst du es und heilst dich und dein Rudel. Bring auch deinen Jungen Futter in die Höhle.', 'tip'); }
  }

  foodCap() {
    return foodCapacity(this.s.level);
  }

  updateFoods(dt) {
    const p = this.player;
    for (let i = this.foods.length - 1; i >= 0; i--) {
      const f = this.foods[i];
      f.t += dt;
      if (f.vy !== 0 || f.y > this.world.groundAt(f.x, f.z, f.y) + 0.01) {
        f.vy -= 18 * dt;
        // Beute darf nicht ins tiefe Wasser oder in den Fels rollen, dort käme niemand mehr heran
        const wall = biomeAt(f.x, f.z) === MOUNTAIN && Math.abs(this.world.heightAt(f.x + f.vx * dt, f.z + f.vz * dt, f.y) - this.world.heightAt(f.x, f.z, f.y)) > 1.01;
        if (!wall && !this.world.isLava(f.x + f.vx * dt, f.z + f.vz * dt) && edgeDist(f.x + f.vx * dt, f.z + f.vz * dt) > 2.8) { f.x += f.vx * dt; f.z += f.vz * dt; }
        f.vx *= 1 - dt * 2; f.vz *= 1 - dt * 2;
        f.y += f.vy * dt;
        const g = Math.max(this.world.groundAt(f.x, f.z, f.y), WATER_Y - 0.1);
        if (f.y < g) { f.y = g; f.vy = 0; f.vx = 0; f.vz = 0; }
      }
      animateFood(f, this.time, dt);
      const d = Math.hypot(p.pos.x - f.x, p.pos.z - f.z);
      if (d < 1.3 && Math.abs(p.pos.y - f.y) < 5 && f.t > (f.given ? GIVE_BLOCK : 0.4) && !p.down) {
        if (this.s.food < this.foodCap()) {
          this.coop.loot.take(f);
          if (!this.foods.includes(f)) continue;
        } else if (!this.fullWarnT || this.time - this.fullWarnT > 4) {
          this.fullWarnT = this.time;
          this.overlay.float('Pfoten voll!', p.pos.x, p.pos.y + 1.8, p.pos.z, 'warn');
        }
      }
      if (f.t > 120) this.dropFood(f);
    }
  }

  eat() {
    const s = this.s, p = this.player;
    if (s.food <= 0) { this.ui.toast('Du hast kein Futter dabei. Geh jagen!', 'warn'); return; }
    if (this.time < this.eatT) return; // erst fertig kauen
    if (!this.wantsToEat()) { this.overlay.float('Alle fit!', p.pos.x, p.pos.y + 1.8, p.pos.z, 'pickup'); return; }
    s.food--;
    p.restoreEnergy();
    this.eatT = this.time + 0.4;
    const healed = shareHeal(p, this.pack);
    p.happy = 1;
    this.audio.play('munch');
    for (const { c, amount } of healed) {
      if (amount < 1) continue;
      c.happy = 1;
      this.fx.burst(c.pos.x, c.pos.y + 1, c.pos.z, 6, { colors: [0xff8fb8, 0xffc0d8], spread: 2, up: 3, size: 0.14 });
      this.overlay.float(`+${Math.round(amount)} ❤️`, c.pos.x, c.pos.y + c.rig.height + 0.5, c.pos.z, 'pickup');
    }
    if (!healed.length) this.overlay.float('Mampf!', p.pos.x, p.pos.y + 1.6, p.pos.z, 'pickup');
  }

  // -------------------------------------------------------------------------
  // Aktionstaste (E bzw. ✋): macht je nach Ort das Passende
  // -------------------------------------------------------------------------
  findInteraction() {
    const p = this.player, s = this.s;
    if (this.stranger && p.dist(this.stranger) < 2.8) return { type: 'befriend' };
    for (const c of this.world.caves) {
      if (!this.isBiomeOpen(c.biome)) continue;
      const d = Math.hypot(p.pos.x - c.denX, p.pos.z - c.denZ);
      if (d < 3.4) return { type: s.den === c.id ? 'den' : 'claim', cave: c };
    }
    for (const b of this.world.berryBushes) {
      if (!b.has) continue;
      if (Math.hypot(p.pos.x - b.x, p.pos.z - b.z) < 1.9) return { type: 'berry', bush: b };
    }
    return null;
  }

  hungryBaby() {
    return this.babies.find((b) => b.data.fed < 3) || null;
  }

  wantsToEat() {
    const s = this.s, p = this.player;
    return s.food > 0 && (p.energy < 100 || p.hp < p.maxHp || this.pack.some((m) => !m.down && !m.resting && m.hp < m.maxHp));
  }

  // Symbol für den ✋-Knopf (Touch)
  useIcon(it) {
    if (it) {
      if (it.type === 'befriend') return '💕';
      if (it.type === 'claim') return '🏠';
      if (it.type === 'berry') return '🫐';
      if (it.type === 'den') return this.hungryBaby() && this.s.food > 0 ? '🍼' : '💤';
    }
    return this.s.food > 0 ? '🍖' : '✋';
  }

  interactionPrompt(it) {
    const s = this.s, p = this.player;
    // Aktion als antippbares Feld mit Taste (Tastatur) bzw. Knopf (Touch)
    const act = (label, key = K.use) => `<span class="act" data-act="interact"><b>${key}</b> ${label}</span>`;
    if (!it) {
      // Dornenhecke voraus?
      const ax = p.pos.x + Math.sin(p.heading) * 2.5, az = p.pos.z + Math.cos(p.heading) * 2.5;
      const b = biomeAt(ax, az);
      if (!this.isBiomeOpen(b)) {
        const need = BOSSES[b - 1];
        const who = this.coop.active && !this.coop.isHost ? 'Hier zählt der Fortschritt des Gastgebers: Besiegt gemeinsam' : 'Besiege zuerst';
        return `🌿 Eine Dornenhecke versperrt den Weg ins Gebiet ${BIOMES[b].name}. ${who} ${need.title} (${BIOMES[b - 1].name}).`;
      }
      const hurt = this.pack.filter(isHurt).length;
      if (s.food > 0 && hurt && p.hp >= p.maxHp * 0.6) return act(`💔 Rudel heilen (${hurt} verletzt, 🍖 ${s.food})`);
      if (s.food > 0 && p.exhausted) return act(`Fressen und Puste auffüllen (🍖 ${s.food})`);
      if (s.food > 0 && p.hp < p.maxHp * 0.6) return act(`Fressen und heilen (🍖 ${s.food})`);
      // Nur wenn man bei einem Mitspieler stehen bleibt, sonst stört der Hinweis beim gemeinsamen Laufen
      if (this.canGive() && Math.hypot(p.vel.x, p.vel.z) < 0.5) {
        const mate = this.coop.foxes().find((c) => c.dist(p) < 5);
        if (mate) return act(`Futter für ${escapeText(mate.name)} abgeben (🍖 ${s.food})`, K.hold);
      }
      return null;
    }
    switch (it.type) {
      case 'befriend':
        if (!this.stranger) return null;
        return s.food >= 2 ? act(`${this.stranger.name} 2 🍖 schenken und Freundschaft schließen`) : `💕 ${this.stranger.name} möchte gern 2 🍖 Futter. Geh jagen und komm zurück!`;
      case 'claim':
        return s.den == null ? act('Höhle beziehen (euer Zuhause & Schlafplatz)') : act('In diese Höhle umziehen');
      case 'den': {
        const hungry = this.hungryBaby();
        const parts = [];
        if (hungry) {
          const name = escapeText(hungry.name);
          parts.push(s.food > 0 ? act(`${name} füttern (${hungry.data.fed}/3)`) : `${name} hat Hunger – bring Futter!`);
        }
        else if (this.wantsToEat()) parts.push(act('Futter fressen'));
        parts.push(act('Schlafen 💤', K.hold));
        return '🏠 ' + parts.join(' · ');
      }
      case 'berry':
        return act(it.bush.ember ? 'Glutbeeren naschen' : 'Beeren naschen');
      default: return null;
    }
  }

  // Aktionstaste: kurz drücken = Aktion, in der eigenen Höhle 3 s halten = schlafen,
  // im gemeinsamen Spiel halten = Futter abgeben
  updateUse(dt, it) {
    const input = this.input;
    const pressed = input.take('interact');
    if (this.useHold?.give != null) { this.updateGive(); return; }
    if (this.useHold) {
      if (!it || it.type !== 'den') {
        this.useHold = null;
        this.ui.holdRing(null);
      } else if (input.held('interact')) {
        // echte Zeit, damit es auch bei ruckelnder Grafik genau 3 Sekunden sind
        this.useHold.t = (performance.now() - this.useHold.t0) / 1000;
        if (this.useHold.t > 0.25) this.ui.holdRing(this.useHold.t / SLEEP_HOLD, '💤');
        if (this.useHold.t >= SLEEP_HOLD) {
          this.useHold = null;
          this.ui.holdRing(null);
          this.sleep();
        }
      } else {
        const short = this.useHold.t < 0.45;
        this.useHold = null;
        this.ui.holdRing(null);
        if (short) this.denTap();
      }
      return;
    }
    if (!pressed) return;
    if (it && it.type === 'den') { this.useHold = { t: 0, t0: performance.now() }; return; }
    if (!it && this.canGive()) { this.useHold = { give: 0, t0: performance.now() }; return; }
    this.doInteract(it);
  }

  // Loslassen vor dem ersten Bündel = fressen. Wer weiter hält, gibt eines nach dem anderen ab.
  updateGive() {
    const h = this.useHold, t = (performance.now() - h.t0) / 1000;
    const held = this.input.held('interact');
    if (held && this.canGive()) {
      if (t > 0.15) this.ui.holdRing(t / GIVE_HOLD, '🍖');
      if (t < GIVE_HOLD) return;
      this.giveFood();
      h.give++;
      h.t0 = performance.now();
      return;
    }
    // Beginnt gerade ein Königskampf oder ist nichts mehr da, passiert bis zum Loslassen nichts weiter
    this.ui.holdRing(null);
    if (held) return;
    this.useHold = null;
    if (!h.give && t < GIVE_HOLD) this.eat();
  }

  // Kurzer Druck in der eigenen Höhle
  denTap() {
    const s = this.s;
    const hungry = this.hungryBaby();
    if (hungry && s.food > 0) this.feedBaby(hungry);
    else if (this.wantsToEat()) this.eat();
    else this.ui.toast(`Halte [use] gedrückt, um bis zum Morgen zu schlafen.`, 'tip');
  }

  doInteract(it) {
    const s = this.s, p = this.player;
    if (!it) { this.eat(); return; }
    switch (it.type) {
      case 'befriend': {
        if (s.food < 2) { this.ui.toast(`${this.stranger.name} möchte 2 Futter.`, 'tip'); return; }
        s.food -= 2;
        const st = this.stranger;
        s.partner = { name: st.name, palette: st.paletteId };
        this.fx.burst(st.pos.x, st.pos.y + 1, st.pos.z, 20, { colors: [0xff7eb6, 0xffc0d8, 0xffffff], spread: 4, up: 4, size: 0.18 });
        this.audio.play('heart');
        const at = { x: st.pos.x, z: st.pos.z };
        st.remove();
        this.stranger = null;
        this.addPartnerCreature(at);
        this.refreshNest();
        this.ui.toast(`💕 ${s.partner.name} gehört jetzt zu deinem Rudel!`, 'big');
        if (s.den == null) this.timers.push({ t: 3, fn: () => this.ui.toast('Mit einer Höhle könnt ihr Junge bekommen. Schlaft dort gemeinsam!', 'tip') });
        else this.timers.push({ t: 3, fn: () => this.ui.toast('Schlaft gemeinsam in eurer Höhle ([hold]), dann kommt vielleicht ein Junges zur Welt!', 'tip') });
        this.checkQuests();
        this.save();
        break;
      }
      case 'claim': {
        s.den = it.cave.id;
        this.refreshNest();
        for (const b of this.babies) { const n = this.nestPos(); b.pos.set(n.x, this.world.groundAt(n.x, n.z), n.z); b.home = biomeAt(n.x, n.z); }
        this.audio.play('quest');
        this.fx.burst(it.cave.denX, this.world.groundAt(it.cave.denX, it.cave.denZ) + 0.5, it.cave.denZ, 16, { colors: [0xffe14a, 0xffffff], spread: 4, up: 4, size: 0.16 });
        this.ui.toast('🏠 Das ist jetzt euer Zuhause! Zum Schlafen hier [use] 3 Sekunden gedrückt halten.', 'big');
        this.checkQuests();
        this.save();
        break;
      }
      case 'den':
        this.denTap();
        break;
      case 'berry': {
        this.world.setBerries(it.bush, false);
        it.bush.regrow = 150;
        p.restoreEnergy();
        p.hp = Math.min(p.maxHp, p.hp + 4);
        s.stats.berries++;
        p.happy = 0.8;
        this.audio.play('munch');
        this.overlay.float(it.bush.ember ? 'Wohlig warm!' : 'Lecker!', p.pos.x, p.pos.y + 1.6, p.pos.z, 'pickup');
        this.checkQuests();
        break;
      }
      default: break;
    }
  }

  feedBaby(b) {
    const s = this.s;
    s.food--;
    b.data.fed++;
    b.happy = 1.5;
    this.audio.play('baby');
    this.fx.burst(b.pos.x, b.pos.y + 0.6, b.pos.z, 10, { colors: [0xff7eb6, 0xffc0d8], spread: 2, up: 3, size: 0.12 });
    this.overlay.float('❤', b.pos.x, b.pos.y + 0.9, b.pos.z, 'heart');
    if (b.data.fed >= 3) {
      b.data.stage = 'young';
      s.stats.raised++;
      const at = { x: b.pos.x, z: b.pos.z };
      this.fx.poof(at.x, b.pos.y + 0.5, at.z, 1);
      b.remove();
      this.babies.splice(this.babies.indexOf(b), 1);
      this.addKidCreature(b.data, at);
      this.refreshNest();
      this.ui.toast(`🐾 ${b.data.name} ist groß genug und jagt jetzt mit dem Rudel!`, 'big');
      this.checkQuests();
    } else {
      this.ui.toast(`${b.data.name} ist noch hungrig (${b.data.fed}/3)`, 'tip');
    }
    this.save();
  }

  sleep() {
    const s = this.s, p = this.player;
    if (this.engagedBoss) { this.ui.toast('Jetzt nicht schlafen – ein König ist in der Nähe!', 'warn'); return; }
    if (this.mode !== 'play' || p.down) return;
    this.mode = 'sleeping';
    p.vel.set(0, 0, 0);
    p.pouncing = false;
    this.packTarget = null;
    const cave = this.world.caves[s.den];
    if (!cave || !this.gather(cave)) this.lieDown(cave);
  }

  // Vor dem Schlafen kommen alle Fehlenden nach Hause gelaufen. Gibt false zurück, wenn niemand fehlt.
  gather(cave) {
    const runs = new Map(), missing = [];
    for (const { m, x, z } of sleepingPlaces([this.player, ...this.pack, ...this.babies], cave)) {
      if (!this.pack.includes(m)) continue;
      const to = { x: x + cave.fwdX * 1.6, z: z + cave.fwdZ * 1.6 };
      const away = m.resting || m.down;
      if (!away && !isBehind(m, cave) && Math.hypot(m.pos.x - x, m.pos.z - z) <= 7) continue;
      if (away) missing.push(m.name);
      // Wer noch zu sehen ist, dreht einfach um. Alle anderen kommen von außerhalb des Bildes.
      const seen = !m.resting && this.onScreen(m.pos.x, m.pos.y + 0.4, m.pos.z, m.rig.length);
      if (!seen && !placeOffscreen(this, m, to, cave)) continue;
      endFlight(m);
      m.resting = 0;
      m.down = false;
      m.hp = Math.max(m.hp, m.maxHp * REST_HEALTH);
      m.root.visible = true;
      runs.set(m, to);
    }
    if (!runs.size) return false;
    for (const m of this.pack) m.returning = true; // solange kann niemandem etwas passieren
    this.gathering = { cave, runs, t: 0 };
    if (missing.length) this.ui.toast(`🏠 ${missing.join(', ')} ${missing.length > 1 ? 'kommen' : 'kommt'} nach Hause.`, 'tip');
    return true;
  }

  updateGathering(dt) {
    const g = this.gathering;
    g.t += dt;
    this.player.invuln = 0.5;
    if (g.runs.size && g.t < GATHER_TIME) return;
    this.gathering = null;
    this.lieDown(g.cave);
  }

  gatherStep(m, dt) {
    const { runs } = this.gathering, to = runs.get(m);
    m.windup = 0;
    m.crouch = false;
    if (!to) { m.steer(0, 0, 0, dt); m.face(this.player, dt, 4); return; }
    const dx = to.x - m.pos.x, dz = to.z - m.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.7) { runs.delete(m); return; }
    m.leap(dx, dz);
    m.steer(dx, dz, Math.min(this.player.runSpeed * 1.08, 2.5 + d * 2.5), dt, 12);
  }

  lieDown(cave) {
    const s = this.s, p = this.player;
    p.down = true;
    if (cave) {
      const places = sleepingPlaces([p, ...this.pack, ...this.babies], cave);
      this.bedtime = { cave, places, elapsed: 0 };
      this.ui.showHUD(false);
      for (const { m, x, z } of places) {
        if (m === p) continue;
        endFlight(m);
        // Zurückgebliebene Tiere am Eingang abholen, statt sie durch Felsen zu ziehen.
        if (m.resting || m.down || isBehind(m, cave) || Math.hypot(m.pos.x - x, m.pos.z - z) > 7) {
          m.pos.set(x + cave.fwdX * 1.6, cave.h, z + cave.fwdZ * 1.6);
        }
      }
    }
    this.timers.push({ t: cave ? SLEEP_DURATION : 2.4, fn: () => {
      s.time = Math.floor(s.time) + 1 + 0.27;
      s.day++;
      p.hp = p.maxHp;
      for (const m of this.pack) {
        m.hp = m.maxHp;
        endFlight(m);
        m.returning = false;
        if (m.down && !cave) this.recoverMember(m);
        m.resting = 0;
        m.down = false;
      }
      let born = null;
      const slots = kidSlotsForLevel(s.level);
      if (s.partner && s.kids.length < slots) {
        const used = new Set([...s.kids.map((k) => k.name), s.name, s.partner.name]);
        const free = KID_NAMES.filter((n) => !used.has(n));
        const name = free[Math.floor(Math.random() * free.length)] || 'Tapsi';
        const palette = Math.random() < 0.5 ? s.palette : s.partner.palette;
        born = { name, palette, stage: 'baby', fed: 0 };
        s.kids.push(born);
        this.addKidCreature(born);
        this.refreshNest();
      }
      this.updateDayNight(0, s.time);
      this.save();
      if (this.bedtime) {
        for (const { m } of this.bedtime.places) m.sleepPose = null;
        this.bedtime = null;
        this.ui.showHUD(true);
      }
      p.down = false;
      this.mode = 'play';
      this.ui.toast(`☀️ Tag ${s.day} – ihr seid ausgeschlafen!`, 'big');
      if (born) {
        this.audio.play('baby');
        this.timers.push({ t: 1.5, fn: () => this.ui.toast(`🍼 Ein Junges ist geboren: ${born.name}! Füttere es 3x mit Futter ([use] in der Höhle).`, 'big') });
      } else if (s.partner && s.kids.length >= slots && s.kids.length < 6) {
        this.timers.push({ t: 1.5, fn: () => this.ui.toast(`Für mehr Junge braucht ihr Level ${s.level + 1}.`, 'tip') });
      }
      this.checkQuests();
    } });
  }

  recoverMember(m, health = 1) {
    m.resting = 0;
    m.down = false;
    m.hp = m.maxHp * health;
    m.root.visible = true;
    // Wer noch auf der Flucht ist, dreht um. Sonst kommt das Tier vom Bildrand gelaufen.
    const fleeing = m.flight;
    endFlight(m);
    m.returning = true;
    m.tries = 3;
    if (!fleeing) this.fetch(m);
  }

  // -------------------------------------------------------------------------
  // Erfahrung & Aufgaben
  // -------------------------------------------------------------------------
  addXp(n, pos) {
    if (!Number.isFinite(n) || n <= 0) return;
    if (pos) this.overlay.tally('xp', n, (sum) => `+${sum} EP`, pos.x, pos.y + 1.2, pos.z, 'xp');
    // Nur das anwesende Rudel erhält dieselbe Belohnung. Babys bleiben im Nest.
    for (const m of this.pack) {
      if (!m.alive || m.down || m.resting || m.flight || m.returning || m.dist(this.player) > PACK_FOLLOW_RANGE) continue;
      if (!gainXp(m.data, n)) continue;
      const st = this.packStats(m.kind, m.data.level);
      m.hp = m.maxHp = st.hp;
      m.dmg = st.dmg;
      // Das neue Level steht kurz in der Rudelleiste, am Tier selbst funkelt es nur
      m.levelT = this.time + 5;
      this.fx.burst(m.pos.x, m.pos.y + 0.8, m.pos.z, 12, { colors: [0xffe14a, 0xffffff], spread: 3, up: 5, size: 0.13 });
    }
    if (gainXp(this.s, n)) this.onLevelUp();
  }

  onLevelUp() {
    const s = this.s, p = this.player;
    p.applyLevel(s.level);
    p.hp = p.maxHp;
    // Das Rudel hält beim Laufen mit, unabhängig vom eigenen Kampflevel.
    for (const m of this.pack) m.chaseSpeed = p.runSpeed * (m.kind === 'partner' ? 1.05 : 1.02);
    this.audio.play('level');
    this.fx.burst(p.pos.x, p.pos.y + 1, p.pos.z, 30, { colors: [0xffe14a, 0xffffff, 0x8affc8], spread: 5, up: 6, size: 0.18 });
    this.ui.levelUp(s.level);
    const msgs = [];
    if (s.level === PARTNER_LEVEL) msgs.push(`💕 Ein einsamer ${PLAYABLE[s.species].name} streift über die ${BIOMES[0].name}!`);
    const slots = kidSlotsForLevel(s.level), prev = kidSlotsForLevel(s.level - 1);
    if (slots > prev) msgs.push(`🐾 Rudel erweitert: Platz für ${slots} Junge${s.partner ? '' : ' (du brauchst zuerst einen Partner)'}.`);
    msgs.forEach((m, i) => this.timers.push({ t: 1.5 + i * 2.5, fn: () => this.ui.toast(m, 'big') }));
    this.checkQuests();
  }

  questProgress(q) {
    const s = this.s, st = s.stats;
    switch (q.type) {
      case 'catch': return st.caught[q.target] || 0;
      case 'den': return s.den != null ? 1 : 0;
      case 'berries': return st.berries;
      case 'partner': return s.partner ? 1 : 0;
      case 'pounce': return st.pounce;
      case 'raise': return st.raised;
      case 'boss': return s.bosses[q.target] ? 1 : 0;
      case 'shroom': return s.shrooms.length;
      case 'pack': return this.packSize();
      case 'wolfcall': return s.bosses[2] && st.raised >= 3 ? 1 : 0;
      default: return 0;
    }
  }

  questPersists(q) {
    return !this.solo || ['partner', 'pack', 'raise', 'boss', 'wolfcall'].includes(q.type);
  }

  checkQuests() {
    const s = this.s;
    if (!s) return;
    let xp = 0;
    for (const q of QUESTS) {
      if (s.done.includes(q.id)) continue;
      if (this.questProgress(q) >= q.n) {
        s.done.push(q.id);
        const persistent = this.questPersists(q);
        if (persistent && this.solo) this.solo.done.push(q.id);
        const newUnlock = persistent && !this.meta.done.includes(q.id);
        if (newUnlock) { this.meta.done.push(q.id); this.saveMeta(); }
        this.audio.play('quest');
        this.ui.questDone(q, newUnlock);
        xp += q.xp || 0;
      }
    }
    // Vor einem möglichen Familienwechsel gutschreiben.
    if (xp) this.addXp(xp); // die EP stehen in der Meldung zur Aufgabe
    this.ui.refreshQuests();
  }

  // -------------------------------------------------------------------------
  // Bosse
  // -------------------------------------------------------------------------
  // Nur der Gastgeber simuliert die Könige. Das lokale HUD folgt der eigenen Arena.
  spawnBoss(i) {
    const def = BOSSES[i];
    const a = this.world.arenas[i];
    a.h = this.world.groundAt(a.x, a.z);
    const boss = new Boss(this, { index: i, arena: a, key: def.key, def, colors: def.c, x: a.x, z: a.z, hp: def.hp, home: i, dmg: def.dmg, heading: Math.random() * 6 });
    boss.passive = !!(this.room ? this.room.beaten : this.s.bosses)[i];
    (this.room || this.s).bossRespawnAt[i] = 0;
    this.bosses.push(boss);
    return boss;
  }

  updateBosses(dt, paused = false) {
    const guest = this.coop.active && !this.coop.isHost;
    if (!guest) {
      const now = Date.now();
      (this.room || this.s).bossRespawnAt.forEach((at, i) => {
        if (at && at <= now && !this.bosses.some(b => b.index === i)) this.spawnBoss(i);
      });
    }
    const players = paused ? [] : [this.player];
    const threats = paused ? [] : [...this.threats];
    const waiting = paused ? [this.player] : [];
    if (this.coop.active && !guest) this.coop.bossSync.addGuests(players, threats, waiting);
    for (let i = this.bosses.length - 1; i >= 0; i--) {
      const b = this.bosses[i];
      // Nur aktive Spieler in dieser Arena zählen. Das Rudel steht allein in threats.
      if (!guest && b.state !== 'defeated') {
        b.setTeamBonus(players.length >= 3 && players.filter(p => !p.down && b.inArena(p)).length >= 3);
      }
      if (b.state === 'defeated') {
        if (b.air) {
          b.air = false;
          b.pos.y = this.world.groundAt(b.pos.x, b.pos.z);
        }
        b.defeatT -= dt;
        if (b.defeatT <= 0) {
          this.fx.poof(b.pos.x, b.pos.y + 1, b.pos.z, 2.5);
          if (b.dist(this.player) < 30) this.audio.play('poof');
          b.remove();
          this.bosses.splice(i, 1);
          continue;
        }
      } else if (!guest && (b.engaged || b.hp < b.maxHp || players.some(p => b.dist(p) < 100))) {
        if (b.warning && (b.warning.remaining -= dt) <= 0) b.warning = null;
        // Während der Familienauswahl nicht heilen. Andere Spieler kämpfen weiter.
        b.think(dt, players, threats, waiting);
        b.physics(dt);
        // Wer mitgekämpft hat, bekommt den Sieg auch dann, wenn er kurz vorher erschöpft umfällt.
        if (b.engaged) this.coop.bossSync.witness(b, players);
      }
      if (guest && b.warning) b.warning.remaining = Math.max(0, b.warning.remaining - dt);
      this.bossTips(b, guest);
      if (guest && !b.passive && this.coop.bossSync.ready && !b.engaged && b.state !== 'defeated' && !this.player.down && b.inArena(this.player, 14)
        && !(this.time < this.hostHintT)) {
        this.hostHintT = this.time + 25;
        this.ui.toast(`Nur der Gastgeber kann den Kampf gegen ${b.def.title} beginnen. Sammelt erst Futter, dann ruft ihn her!`, 'tip');
      }
      b.root.visible = b.dist(this.player) < 90 && (!guest || this.coop.bossSync.ready);
      if (b.root.visible) b.updateVisual(dt, this.time);
      if (b.engaged && b.inArena(this.player) && !this.player.down) {
        if (this.engagedBoss !== b) this.onBossEngage(b);
        else this.ui.bossBar(b);
      } else this.onBossDisengage(b);
    }
  }

  bossTips(b, guest) {
    const s = this.s, p = this.player;
    if (p.down || b.state === 'defeated' || !b.inArena(p)) return;
    if (b.engaged) {
      const area = b.areaAttack();
      if (area && MOVES[b.warning.move]?.heavy) {
        if (s.seenTips.heavy) return;
        s.seenTips.heavy = 1;
        this.ui.toast('⚠️ Spezialangriff! Die leuchtende Fläche reicht über den Steinkreis hinaus. Bring dein Rudel in Sicherheit!', 'warn');
      } else if (area && !area.full && !s.seenTips.zone) {
        s.seenTips.zone = 1;
        this.ui.toast('⚠️ Dein Rudel sammelt sich bei dir. Weiche der leuchtenden Fläche aus und geh danach wieder nah an den König heran.', 'warn');
      } else if (area && area.full && !s.seenTips.area) {
        s.seenTips.area = 1;
        this.ui.toast('⚠️ Rundumangriff! Lauf weit weg vom König, dann bringt sich dein Rudel bei dir in Sicherheit.', 'warn');
      }
    } else if (!guest && !b.passive && !b.inArena(p, 14) && s.food < this.foodCap() / 2 && !(this.time < this.foodHintT)) {
      this.foodHintT = this.time + 60;
      this.ui.toast(`Gleich beginnt der Kampf gegen ${b.def.title}. Sammelt vorher Futter zum Heilen (🍖 ${s.food}/${this.foodCap()})!`, 'tip');
    }
  }

  onBossEngage(b) {
    this.engagedBoss = b;
    this.ui.bossBar(b);
    this.audio.play('boss');
    const tips = [];
    if (this.s.level < b.def.level) tips.push(`Level ${b.def.level}`);
    if (b.def.families) tips.push(`Koop mit ${b.def.families} Familien`);
    this.ui.banner(`👑 ${b.def.title}`, b.def.subtitle + (tips.length ? ` · Empfohlen: ${tips.join(', ')}` : ''));
    if (b.def.families && !b.teamBonus) this.ui.toast('Mit drei Spielern in der Arena macht ihr gemeinsam 150 % Schaden. Achtet auf die drei Ausrufezeichen!', 'tip');
  }
  onBossDisengage(b) {
    if (this.engagedBoss === b) {
      this.engagedBoss = null;
      this.ui.bossBar(null);
    }
  }

  shake(a) {
    this.shakeT = Math.max(this.shakeT, a);
  }

  // -------------------------------------------------------------------------
  // Hauptschleife
  // -------------------------------------------------------------------------
  update(dt) {
    this.time += dt;
    timeUniform.value = this.time;
    const input = this.input;
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i];
      t.t -= dt;
      if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); }
    }
    if (this.mode === 'play' || this.mode === 'sleeping') {
      this.updatePlay(dt);
      this.coop.update(dt);
    } else this.updateMenuScene(dt);
    this.fx.update(dt);
    this.overlay.update(dt);
    this.telegraphs.update(dt, this.time);
    this.world.update(dt, this.time, this.camera.position);
    this.updateCamera(dt);
    this.updateSeeThrough(dt);
    input.endFrame();
  }

  updateMenuScene(dt) {
    this.threats = [];
    this.titleTime += dt / DAY_LEN * 0.3;
    this.updateDayNight(dt, 0.33);
    const cx = this.camTarget.x, cz = this.camTarget.z;
    for (const c of this.wild) {
      const d = Math.hypot(c.pos.x - cx, c.pos.z - cz);
      c.root.visible = d < 70;
      if (d < 70) { c.think(dt, this.time); c.physics(dt); c.updateVisual(dt, this.time); }
    }
    if (this.preview) {
      this.preview.steer(0, 0, 0, dt);
      this.preview.happy = 1;
      this.preview.updateVisual(dt, this.time);
    }
  }

  updateFamily(dt) {
    const p = this.player;
    p.physics(dt);
    this.recordTrack();
    p.updateVisual(dt, this.time);

    // Bedrohungen = Spieler + Rudel
    this.threats = this.gathering ? [] : [p];
    for (const m of this.pack) if (!m.resting && !m.down && !m.returning) this.threats.push(m);

    // Rudel
    const recovering = this.pack.reduce((a, m) => (m.resting && (!a || m.restNo < a.restNo) ? m : a), null);
    for (const m of this.pack) {
      if (m.resting) {
        // Immer nur eines erholt sich, das nächste danach. In der Höhle macht Schlafen alle auf einmal fit.
        if (m !== recovering) continue;
        m.resting -= dt;
        if (m.resting <= 0) { this.recoverMember(m, REST_HEALTH); this.ui.toast(`${m.name} kommt zurück, ist aber noch verletzt. Gib ihm Futter!`, 'tip'); }
        continue;
      }
      if (this.gathering) { this.gatherStep(m, dt); m.physics(dt); }
      else if (!m.down) { m.think(dt, this.time); m.physics(dt); }
      else if (fleeStep(this, m, dt)) { this.restMember(m); continue; }
      m.updateVisual(dt, this.time);
    }
    for (const c of [p, ...this.pack]) c.showHurt(isHurt(c));
    for (const b of this.babies) {
      b.think(dt, this.time);
      b.physics(dt);
      b.updateVisual(dt, this.time);
      b.marker.visible = b.data.fed < 3 && b.dist(p) < 30;
    }
    if (this.packTarget && (!this.packTarget.alive || this.packTarget.dist(p) > 30 || (this.packTarget.kind === 'boss' && this.packTarget.state === 'defeated'))) this.packTarget = null;
  }

  updatePlay(dt) {
    const s = this.s, p = this.player, input = this.input;
    if (this.mode === 'play') {
      p.control(dt, input, this.camYaw);
      this.updateUse(dt, this.findInteraction());
      if (this.mode === 'play') {
        const it = this.findInteraction();
        this.ui.prompt(this.interactionPrompt(it));
        this.ui.useIcon(this.useIcon(it));
      } else this.ui.prompt(null);
    } else {
      this.ui.prompt(null);
      if (this.useHold) { this.useHold = null; this.ui.holdRing(null); }
    }
    if (this.bedtime) {
      this.threats = [];
      updateSleep(this.bedtime, dt);
    } else {
      this.updateFamily(dt);
      if (this.gathering) this.updateGathering(dt);
    }

    // Wilde Tiere
    for (const c of this.wild) {
      const d = Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z);
      if (d < 85) {
        c.think(dt, this.time);
        c.physics(dt);
        c.root.visible = d < this.viewR;
        c.nearShadow(d);
        if (c.root.visible) c.updateVisual(dt, this.time);
      } else c.root.visible = false;
    }
    this.updateBosses(dt);

    // Fremdes Tier (möglicher Partner)
    if (!s.partner && s.level >= PARTNER_LEVEL && !this.stranger) this.spawnStranger();
    if (this.stranger) {
      this.stranger.think(dt, this.time);
      this.stranger.physics(dt);
      this.stranger.updateVisual(dt, this.time);
    }

    // Nachwachsen, Respawn
    this.respawnT -= dt;
    if (this.respawnT <= 0) {
      this.respawnT = 2.5;
      for (let b = 0; b < BIOMES.length; b++) {
        const n = this.wild.reduce((a, c) => a + (c.home === b ? 1 : 0), 0);
        if (n < BIOMES[b].pop) this.spawnWild(b);
      }
    }
    for (const bb of this.world.berryBushes) {
      if (!bb.has) { bb.regrow -= dt; if (bb.regrow <= 0) this.world.setBerries(bb, true); }
    }
    this.updateFoods(dt);

    // Glückspilze
    for (const sh of this.world.shrooms) {
      if (sh.taken) continue;
      if (Math.hypot(p.pos.x - sh.x, p.pos.z - sh.z) < 1.4) {
        sh.taken = true;
        sh.mesh.visible = false;
        s.shrooms.push(sh.id);
        this.fx.burst(sh.x, sh.mesh.position.y + 0.6, sh.z, 24, { colors: [0xffe14a, 0xffffff, 0xfff3a0], spread: 4, up: 5, size: 0.16 });
        this.audio.play('shroom');
        this.ui.toast(`✨ Glückspilz gefunden! (${s.shrooms.length}/${this.world.shrooms.length})`, 'big');
        this.addXp(20, p.pos);
        this.checkQuests();
      } else if (Math.random() < dt * 3 && Math.hypot(p.pos.x - sh.x, p.pos.z - sh.z) < 40) {
        this.fx.spawn(sh.x + (Math.random() - 0.5), sh.mesh.position.y + 0.8, sh.z + (Math.random() - 0.5), { color: 0xfff3a0, spread: 0.5, up: 1, gravity: -0.5, size: 0.1, life: 1.2 });
      }
    }

    // Höhlen entdecken
    for (const c of this.world.caves) {
      if (!s.caves.includes(c.id) && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 22) {
        s.caves.push(c.id);
        if (s.den == null) this.ui.toast('🕳️ Eine Höhle! Geh zum Eingang und drücke [use].', 'tip');
      }
    }

    // Das Spielertier erholt sich langsam von selbst, Futter heilt sofort
    if (this.mode === 'play' && !p.down && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + dt * p.maxHp * 0.006);

    // Biomwechsel
    const b = biomeAt(p.pos.x, p.pos.z);
    if (b !== this.currentBiome) {
      this.ui.banner(`${BIOMES[b].icon} ${BIOMES[b].name}`, b === 0 ? 'Hier beginnt dein Abenteuer' : b === VALLEY ? 'Folge den Basaltpfaden zu den Kristallquellen' : `König: ${BOSSES[b].title}`);
      this.currentBiome = b;
    }

    // Dornenhecken
    this.world.updateGates((bi) => this.isBiomeOpen(bi), dt, (g) => {
      this.audio.play('poof');
      for (let i = 0; i < g.pts.length; i += 3) {
        const [x, z] = g.pts[i];
        if (Math.hypot(x - p.pos.x, z - p.pos.z) < 60) this.fx.burst(x, this.world.groundAt(x, z) + 1, z, 3, { colors: [0xc06aff, 0xffffff, 0x8affc8], spread: 3, up: 4, size: 0.2, life: 1.2 });
      }
    });

    this.updateDayNight(dt);
    this.updateScenery(dt, b);
    this.saveT += dt;
    if (this.saveT > 45) { this.saveT = 0; this.save(); }
    s.x = p.pos.x; s.y = p.pos.y; s.z = p.pos.z; s.heading = p.heading; s.hp = p.hp;
    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.1; this.ui.updateHUD(); }
  }

  // Fallende Kirschblüten, Gischt und Rauschen der Wasserfälle, Brandung und Spritzer am Strand
  updateScenery(dt, biome) {
    const p = this.player.pos;
    if (p.x < -194) volcanicEffects(this, dt, biome === VALLEY);
    if (biome === VALLEY && !this.s.seenTips.lava) {
      this.s.seenTips.lava = 1;
      this.ui.toast('🌋 Am Lavaufer bleibt ihr stehen. Auf den hellen Basaltwegen kommt ihr sicher hinüber.', 'tip');
    }
    if (biome === GARDEN && Math.random() < dt * (LOW_DETAIL ? 6 : 14)) {
      const x = p.x + (Math.random() - 0.5) * 26, z = p.z + (Math.random() - 0.5) * 26;
      this.fx.spawn(x, this.world.groundAt(x, z) + 3 + Math.random() * 4, z, { color: Math.random() < 0.5 ? 0xffc0d8 : 0xffe0ec, vx: 0.7, vy: -0.4, vz: 0.4, spread: 0.6, gravity: 0.35, size: 0.1, life: 4.5 });
    }
    let near = Infinity;
    for (const w of this.world.waterfalls) {
      const d = Math.hypot(w.x - p.x, w.z - p.z);
      near = Math.min(near, d);
      if (d < 50 && Math.random() < dt * (LOW_DETAIL ? 10 : 26)) {
        const u = (Math.random() - 0.5) * 7;
        this.fx.spawn(w.x + w.inX * 2.6 + w.inZ * u, WATER_Y + 0.2, w.z + w.inZ * 2.6 - w.inX * u, { color: 0xeaf8ff, vx: w.inX * 1.2, vz: w.inZ * 1.2, spread: 1.4, vy: 1.6 + Math.random() * 1.6, gravity: 3.5, size: 0.2, life: 1.1 });
      }
    }
    let noise = Math.max(0, 1 - near / 45);
    // Auf dem Berg weht der Wind, oben wirbelt Schnee
    const high = biome === MOUNTAIN ? smoothstep(8, 22, p.y) : 0;
    noise = Math.max(noise, high * (0.34 + 0.1 * Math.sin(this.time * 0.7) + 0.06 * Math.sin(this.time * 1.9)));
    if (Math.random() < high * dt * (LOW_DETAIL ? 9 : 22)) {
      this.fx.spawn(p.x + 8 + (Math.random() - 0.5) * 26, p.y + 2 + Math.random() * 6, p.z + (Math.random() - 0.5) * 26, { color: 0xffffff, vx: -2.6, vy: -0.6, vz: 0.8, spread: 0.6, gravity: 0.5, size: 0.08, life: 4 });
    }
    if (p.z > 100) noise = Math.max(noise, this.world.shore.surf(p.x, p.z, this.time) * 0.62);
    this.audio.waterfall(noise);
    for (const m of [this.player, ...this.pack]) {
      if (m.inWater && !m.air && m.speedNow > 2 && Math.random() < dt * (LOW_DETAIL ? 5 : 11)) {
        this.fx.spawn(m.pos.x, WATER_Y, m.pos.z, { color: 0xe6f8ff, spread: 1.6, vy: 1.4 + Math.random() * 1.4, gravity: 7, size: 0.1, life: 0.45 });
      }
    }
    // Beim ersten Anstoßen an einen Stein oder Baumstamm das Hinaufspringen erklären
    if (!this.s.seenTips.hop && this.player.bump?.prop) {
      this.s.seenTips.hop = 1;
      this.ui.toast('🪨 Auf Steine, Baumstämme und Baumstümpfe kannst du springen ([jump])! Im Rennen springst du darüber hinweg.', 'tip');
    }
    // Am Rand des Flachwassers einmal erklären, warum es nicht weitergeht
    if (biome === MOUNTAIN && !this.s.seenTips.climb && p.y < 9) {
      this.s.seenTips.climb = 1;
      this.ui.toast('⛰️ Der Pfad führt in einer Spirale hinauf zu Donnerhorn. Mit [jump] kannst du von einer Felskante hinunterspringen.', 'tip');
    }
    if (biome === BEACH && !this.s.seenTips.deep && this.player.inWater && borders(p.x, p.z).deep < 3.4) {
      this.s.seenTips.deep = 1;
      this.ui.toast('🌊 Hier wird das Meer zu tief. Im flachen Wasser kannst du nach Fischen jagen!', 'tip');
    }
  }

  spawnStranger() {
    const s = this.s, p = this.player;
    let pos = null;
    for (let i = 0; i < 40 && !pos; i++) {
      const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 16;
      const x = p.pos.x + Math.cos(a) * r, z = p.pos.z + Math.sin(a) * r;
      if (biomeAt(x, z) === 0 && this.world.heightAt(x, z) > WATER_Y) pos = { x, z };
    }
    if (!pos) pos = this.world.randomPointInBiome(0, Math.random) || { x: 10, z: 10 };
    const options = PALETTES[s.species].filter((pl) => this.isPaletteUnlocked(s.species, pl.id));
    const pal = options[Math.floor(Math.random() * options.length)];
    const def = PLAYABLE[s.species];
    const used = [s.name];
    const names = PARTNER_NAMES.filter((n) => !used.includes(n));
    const st = new Creature(this, { kind: 'stranger', key: s.species, def, colors: pal.c, x: pos.x, z: pos.z, size: def.size * 0.94, name: names[Math.floor(Math.random() * names.length)], home: 0 });
    st.paletteId = pal.id;
    st.marker = this.overlay.marker('💕', 'love');
    st.marker.target = st;
    this.stranger = st;
  }

  // -------------------------------------------------------------------------
  // Tag & Nacht
  // -------------------------------------------------------------------------
  updateDayNight(dt, fixed) {
    let t;
    if (fixed !== undefined) t = fixed;
    else {
      if (!this.bedtime) this.s.time += dt / DAY_LEN;
      if (Math.floor(this.s.time) + 1 > this.s.day) this.s.day = Math.floor(this.s.time) + 1;
      t = this.s.time % 1;
      if (this.bedtime) {
        // Das Morgenlicht langsam einfallen lassen, ohne die Spieluhr vorzeitig umzustellen.
        const dawn = smoothstep(SLEEP_DURATION - 2, SLEEP_DURATION, this.bedtime.elapsed);
        const morning = t > 0.7 ? 1.27 : 0.27;
        t += (morning - t) * dawn;
      }
    }
    this.dayT = t;
    const ang = (t - 0.25) * Math.PI * 2;
    const elev = Math.sin(ang);
    const dayF = smoothstep(-0.18, 0.22, elev);
    const dusk = Math.max(0, 1 - Math.abs(elev - 0.05) / 0.3);
    this.dayF = dayF;
    this.world.lightCaves(dayF, this.camera.position, this.bedtime ? sleepCloseUp(this.bedtime.elapsed) : 0);
    const heat = this.player ? smoothstep(PASS_X + 12, PASS_X - 9, this.player.pos.x) : 0;
    const glow = C(0x9b3930).lerp(C(0xff8a40), dayF);
    if (this.realSky) {
      this._realDayNight(dt, fixed, ang, elev, dayF, heat, glow);
      return;
    }
    const sky = SKY.night.clone().lerp(SKY.day, dayF).lerp(SKY.dusk, dusk * 0.45);
    sky.lerp(glow, heat);
    this.scene.background.copy(sky);
    const b = this.player ? biomeAt(this.player.pos.x, this.player.pos.z) : 0;
    const fogTarget = new THREE.Color(BIOMES[b].fog).lerp(SKY.night, 1 - dayF).lerp(SKY.dusk, dusk * 0.3);
    const fogCol = sky.clone().lerp(fogTarget, 0.55 * (1 - heat));
    this.scene.fog.color.lerp(fogCol, fixed !== undefined ? 1 : Math.min(1, dt * 2));
    this.scene.background.lerp(this.scene.fog.color, 0.25);
    this.sun.intensity = 0.55 + 2.2 * dayF;
    this.sun.color.setHex(0x9ab0ff).lerp(C(0xfff0d0), dayF).lerp(C(0xffb070), dusk * 0.5);
    this.hemi.intensity = 0.75 + 0.95 * dayF;
    this.hemi.color.setHex(0x7a8ad8).lerp(C(0xd8f0ff), dayF);
    this.hemi.groundColor.setHex(0x2a3040).lerp(C(0x6a8050), dayF);
    this.sun.color.lerp(C(0xffba82), heat * 0.48);
    this.hemi.groundColor.lerp(C(0xd65332), heat * 0.65);
    this.hemi.intensity += heat * (1 - dayF) * 0.68;
    // Licht kommt tagsüber von der Sonne, nachts vom Mond
    const sx = Math.cos(ang), sy = elev;
    const dir = dayF > 0.5 ? new THREE.Vector3(sx, Math.max(0.35, sy), 0.45) : new THREE.Vector3(-sx * 0.6, Math.max(0.45, -sy), -0.4);
    dir.normalize();
    const tgt = this.player ? this.player.pos : this.camTarget;
    this.sun.target.position.set(Math.round(tgt.x), Math.round(tgt.y / 5) * 5, Math.round(tgt.z)); // auch auf dem Berg
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 90);
    if (this.sky) {
      const u = this.sky.material.uniforms;
      u.top.value.copy(SKY.night).lerp(C(0x4a9ae8), dayF).lerp(C(0x7a8ad0), dusk * 0.3).lerp(C(0x542744), heat);
      u.horizon.value.copy(this.scene.fog.color);
      // sichtbare Sonne (tagsüber) bzw. Mond (nachts)
      if (dayF > 0.5) { u.sunDir.value.set(sx, sy, 0.45).normalize(); u.sunCol.value.setHex(0xfff1d0).lerp(C(0xffa060), dusk * 0.6); u.sunSize.value = 1; }
      else { u.sunDir.value.set(-sx * 0.6, -sy, -0.4).normalize(); u.sunCol.value.setHex(0xc8d8ff).multiplyScalar(0.6); u.sunSize.value = 0.55; }
    }
    this.world.cloudMaterial.emissiveIntensity = 0.1 + 0.3 * dayF;
    this.world.shroomMaterial.emissiveIntensity = 0.5 + (1 - dayF) * 1.2;
    // Glühwürmchen in der Nacht
    if (this.player && dayF < 0.4 && Math.random() < dt * 8 && hasFireflies(b)) {
      const p = this.player.pos;
      this.fx.spawn(p.x + (Math.random() - 0.5) * 24, p.y + 0.5 + Math.random() * 2, p.z + (Math.random() - 0.5) * 24, { color: 0xeaff7a, spread: 0.6, up: 0.4, gravity: -0.05, size: 0.09, life: 3 });
    }
  }

  // Tag und Nacht in der realistischen Darstellung
  _realDayNight(dt, fixed, ang, elev, dayF, heat, glow) {
    const sunDir = new THREE.Vector3(Math.cos(ang), elev, 0.42).normalize();
    const moonDir = new THREE.Vector3(-Math.cos(ang) * 0.6, Math.max(0.3, -elev), -0.45).normalize();
    const night = 1 - smoothstep(-0.22, 0.02, elev);
    this.realSky.update(fixed !== undefined ? 1 : dt, this.time, sunDir, moonDir, night);
    this.realSky.sky.material.uniforms.heat.value = heat;
    this.scene.fog.color.lerp(this.realSky.fogColor.clone().lerp(glow, heat), fixed !== undefined ? 1 : Math.min(1, dt * 1.5));
    // Sonnenlicht: mittags fast weiß, tief am Himmel warm; nachts kühles Mondlicht
    const sunUp = smoothstep(-0.04, 0.38, elev);
    const warm = 1 - smoothstep(0.04, 0.5, elev);
    const isDay = elev > -0.05;
    if (isDay) {
      this.sun.color.setRGB(1, 0.95 - warm * 0.3, 0.88 - warm * 0.5);
      this.sun.intensity = 6.5 * sunUp;
    } else {
      this.sun.color.setHex(0x9fb2e8);
      this.sun.intensity = 1.3 * night;
    }
    this.hemi.intensity = 0.08 + 0.1 * dayF + 0.5 * night;
    this.hemi.color.setHex(0x8899cc).lerp(C(0xcfe4ff), dayF);
    this.hemi.groundColor.setHex(0x1a1f2a).lerp(C(0x4a5a38), dayF);
    this.sun.color.lerp(C(0xffaa72), heat * 0.6);
    this.hemi.groundColor.lerp(C(0xe74a25), heat * 0.85);
    const dir = isDay ? new THREE.Vector3(sunDir.x, Math.max(0.12, sunDir.y), sunDir.z) : moonDir.clone();
    dir.normalize();
    const tgt = this.player ? this.player.pos : this.camTarget;
    this.sun.target.position.set(Math.round(tgt.x), Math.round(tgt.y / 5) * 5, Math.round(tgt.z)); // auch auf dem Berg
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 90);
    this.world.shroomMaterial.emissiveIntensity = 0.4 + (1 - dayF) * 1.4;
    if (this.player && dayF < 0.4 && Math.random() < dt * 8) {
      const b = biomeAt(this.player.pos.x, this.player.pos.z);
      if (hasFireflies(b)) {
        const p = this.player.pos;
        this.fx.spawn(p.x + (Math.random() - 0.5) * 24, p.y + 0.5 + Math.random() * 2, p.z + (Math.random() - 0.5) * 24, { color: 0xeaff7a, spread: 0.6, up: 0.4, gravity: -0.05, size: 0.09, life: 3 });
      }
    }
  }

  _buildSky() {
    const geo = new THREE.SphereGeometry(1, 32, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x4a9ae8) }, horizon: { value: new THREE.Color(0xbfe3c8) },
        sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(0xfff1d0) }, sunSize: { value: 1 },
      },
      vertexShader: `varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunSize; varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = mix(horizon, top, smoothstep(-0.02, 0.5, d.y));
  float sd = max(dot(d, sunDir), 0.0);
  c += sunCol * (smoothstep(0.9993 - 0.0012 * (1.0 - sunSize), 0.9997, sd) * 1.6 + pow(sd, 14.0) * 0.28 * sunSize);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.scale.setScalar(this.camera.far * 0.9);
    this.sky.renderOrder = -1000;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  clockText() {
    const t = (this.dayT ?? 0.3) * 24;
    const h = Math.floor(t), m = Math.floor((t - h) * 60 / 15) * 15;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  // -------------------------------------------------------------------------
  // Kamera
  // -------------------------------------------------------------------------
  // Wie weit ist die Sicht von der Spielfigur aus in diese Richtung frei? Mindestens 3
  clearView(dir, dist) {
    const t = this.camTarget;
    for (let d = 1.5; d < dist + 0.5; d += 0.5) {
      if (this.world.groundAt(t.x + dir.x * d, t.z + dir.z * d) > t.y + dir.y * d + 0.1) return Math.max(3, d - 0.9);
    }
    return dist;
  }

  updateCamera(dt) {
    const input = this.input, cam = this.camera;
    let target, yaw, pitch, dist;
    if (this.mode === 'title') {
      this.camYaw += dt * 0.05;
      target = new THREE.Vector3(0, 2.5, 0);
      yaw = this.camYaw; pitch = 0.62; dist = 30;
    } else if (this.mode === 'create') {
      target = new THREE.Vector3(0, this.world.groundAt(0, 2.5) + 0.75, 2.5);
      this.camYaw += input.dragX * -0.008;
      yaw = this.camYaw; pitch = 0.18; dist = 4.2;
      // Auf kleinen Bildschirmen das Tier nach rechts rücken (links liegt das Menü)
      if (document.body.classList.contains('compact')) {
        const k = 1.35 * Math.min(2.4, this.camera.aspect) / 2;
        target.x -= Math.cos(yaw) * k;
        target.z += Math.sin(yaw) * k;
        dist = 4.6;
      }
    } else if (this.bedtime) {
      const { cave, elapsed } = this.bedtime;
      const k = sleepCloseUp(elapsed);
      const radius = this.world.nestMesh.scale.x;
      target = this.player.pos.clone();
      target.y += 1;
      target.lerp(this.world.nestMesh.position, k);
      target.y += k * 0.47;
      yaw = this.camYaw + angleDiff(this.camYaw, cave.rot + 0.23) * k;
      pitch = this.camPitch + (0.49 - this.camPitch) * k;
      dist = this.camDist + (radius * 2.38 / Math.min(1, cam.aspect * 0.92) - this.camDist) * k;
    } else {
      this.camYaw -= input.dragX * 0.006;
      this.camPitch = clamp(this.camPitch + input.dragY * 0.004, 0.1, 1.25);
      this.camDist = clamp(this.camDist + input.wheel * 0.9, 3.5, 18);
      const p = this.player;
      // sanft hinter das Tier drehen, wenn es geradeaus läuft
      const ax = input.axes();
      if (performance.now() - input.lastDrag > 1500 && ax.y > 0.5 && Math.abs(ax.x) < 0.3 && p.speedNow > 1) {
        this.camYaw += angleDiff(this.camYaw, p.heading + Math.PI) * Math.min(1, dt * 0.9);
      }
      target = new THREE.Vector3(p.pos.x, p.pos.y + 1.0, p.pos.z);
      yaw = this.camYaw; pitch = this.camPitch; dist = this.camDist;
      // Am Sattel zeigt der Standardblick zum Krater. Die Kamera lässt sich
      // durchgehend bis zu beiden Anschlägen neigen, auch bei manueller Drehung.
      if (p.pos.x < -199 && p.pos.x > -246 && p.pos.y > 10) {
        const view = smoothstep(-199, -217, p.pos.x) * smoothstep(-246, -225, p.pos.x)
          * smoothstep(13, 5, Math.abs(p.pos.z)) * smoothstep(0.7, 0.96, Math.sin(yaw))
          * smoothstep(10, 15, p.pos.y);
        const lift = Math.min((pitch - 0.1) / (DEFAULT_PITCH - 0.1), (1.25 - pitch) / (1.25 - DEFAULT_PITCH));
        pitch -= view * lift * (DEFAULT_PITCH - 0.29);
      }
    }
    const k = this.mode === 'play' || this.mode === 'sleeping' ? 1 - Math.exp(-dt * 10) : 1 - Math.exp(-dt * 3);
    this.camTarget.lerp(target, k);
    const off = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // Steht am Berg eine Felswand im Weg, rückt die Kamera näher heran
    const free = this.mode === 'play' && this.currentBiome >= MOUNTAIN ? this.clearView(off, dist) : dist;
    this.camFree = free < dist ? Math.min(this.camFree, free / dist) : this.camFree + (1 - this.camFree) * Math.min(1, dt * 2);
    off.multiplyScalar(dist * this.camFree);
    cam.position.copy(this.camTarget).add(off);
    const gh = this.world.groundAt(cam.position.x, cam.position.z) + 0.7;
    if (cam.position.y < gh) cam.position.y = gh;
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const a = this.shakeT * 0.6;
      cam.position.x += (Math.random() - 0.5) * a;
      cam.position.y += (Math.random() - 0.5) * a;
    }
    cam.lookAt(this.camTarget);
    if (this.sky) this.sky.position.copy(cam.position);
    if (this.grass) this.grass.update(this.camTarget, this.player ? this.player.pos : this.camTarget, cam);
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const f = focusUniform.value;
    if (this.mode === 'title') f.set(0, 0, 1);
    else if (this.mode === 'create' && this.preview) f.copy(this.preview.pos).setY(this.preview.pos.y + 0.6).applyMatrix4(cam.matrixWorldInverse);
    else if (this.player) f.copy(this.player.pos).setY(this.player.pos.y + 0.7).applyMatrix4(cam.matrixWorldInverse);
  }

  // -------------------------------------------------------------------------
  // Durchsicht: Was die Sicht auf die Spielfigur versperrt, wird durchsichtig
  // -------------------------------------------------------------------------
  updateSeeThrough(dt) {
    const p = this.player;
    if (!p || (this.mode !== 'play' && this.mode !== 'sleeping')) {
      this.seeThrough.clear();
      return;
    }
    const c = this.camera.position;
    const fy = p.pos.y + 0.7;
    this.seeThrough.update(dt, c.x, c.y, c.z, p.pos.x, fy, p.pos.z);
    const test = (m) => {
      if (!m || !m.alive || !m.root.visible) return;
      const near = Math.abs(m.pos.x - p.pos.x) + Math.abs(m.pos.z - p.pos.z) < 30;
      const on = near && blocksView(c.x, c.y, c.z, p.pos.x, fy, p.pos.z, m.pos.x, m.pos.z, Math.max(m.radius, m.rig.length * 0.45), m.pos.y, m.pos.y + m.rig.height);
      m.setSeeThrough(on && m.sleepPose == null, dt);
    };
    for (const m of this.pack) test(m);
    for (const b of this.babies) test(b);
    for (const b of this.bosses) test(b);
    for (const w of this.wild) test(w);
    for (const m of this.coop.familyMembers()) test(m);
    test(this.stranger);
  }

  // -------------------------------------------------------------------------
  // Speichern
  // -------------------------------------------------------------------------
  save(options) {
    if (!this.s || !this.player) return;
    const s = this.s;
    s.x = this.player.pos.x; s.y = this.player.pos.y; s.z = this.player.pos.z; s.heading = this.player.heading; s.hp = this.player.hp;
    if (this.solo) {
      const solo = this.solo;
      Object.assign(solo, { xp: s.xp, level: s.level, food: s.food, partner: s.partner, kids: s.kids, bosses: [...s.bosses], bossRespawnAt: [...s.bossRespawnAt] });
      solo.stats.raised = s.stats.raised;
      // Im Raum geborene Junge brauchen auch im Einzelspiel ein erreichbares Nest.
      if (solo.den == null && s.kids.length && s.den != null) {
        const biome = this.world.caves[s.den].biome;
        solo.den = areaOpen(solo.bosses, biome) ? s.den : 0;
        if (!solo.caves.includes(solo.den)) solo.caves.push(solo.den);
        if (s.done.includes('den') && !solo.done.includes('den')) solo.done.push('den');
      }
    }
    saveFamily(this.solo || s, options);
  }
}
