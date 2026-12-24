import {
  LIDS_ASLEEP,
  LIDS_JOY,
  ashFaceMask,
  ashRate,
  blinkOpen,
  bodyOpacities,
  breath,
  cl,
  eyeShine,
  faceColour,
  fireAmount,
  glowLook,
  hopShape,
  hotWoodOpacity,
  lavaNoise,
  mix,
  mouthShape,
  shownHeat,
  sparkRate,
} from "./emberMotion";
import { getVoiceLevel } from "@/components/voice/voiceLevel";

/**
 * Ember's animation, ported from the user's ember-campfire.html: one step per frame moves the body, face, glow, logs,
 * sparks, ash and fire by writing straight to the DOM nodes, as the example does. The example's slider and buttons
 * are gone: the heat, the fire and the reactions come from the app. One engine per Ember on screen.
 */

export type EmberVariant = "campfire" | "button" | "still";
/** habit, done and tap are the app's reactions; hop is the small jump as Ember starts a new line in a tutorial. */
export type EmberReaction = "habit" | "done" | "tap" | "hop";

export interface EmberNodes {
  root: HTMLElement;
  glow: HTMLElement;
  body: HTMLElement;
  /** The four body drawings, sleepy first. */
  imgs: HTMLElement[];
  face: SVGGElement;
  eyes: [SVGGElement, SVGGElement];
  lids: SVGPathElement;
  mouth: SVGPathElement;
  fireBack?: HTMLCanvasElement | null;
  fireFront?: HTMLCanvasElement | null;
  /** The hot log drawings, which glow brighter with the heat. */
  hots: HTMLElement[];
  sparks?: HTMLCanvasElement | null;
  ash?: HTMLCanvasElement | null;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
  s: number;
  fly?: boolean;
}

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
  s: number;
  rot: number;
  vr: number;
  g: number;
  hot: boolean;
  k: number[];
}

/** The example's flame shader, unchanged. */
const FIRE_SHADER = `precision highp float;uniform float t,f,front;varying vec2 v;
float hs(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),q=fract(p);q=q*q*(3.-2.*q);return mix(mix(hs(i),hs(i+vec2(1,0)),q.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),q.x),q.y);}
float fb(vec2 p){return ns(p)*.55+ns(p*2.1+7.)*.28+ns(p*4.3+3.)*.17;}
void main(){vec2 q=v*1.5-.25;float h=q.y-.04,x=q.x-.498;
 float wob=(fb(vec2(x*3.+4.,h*2.5-t*1.3))-.5)*(.05+.34*max(h,0.));x+=wob;
 float n=fb(vec2(x*8.,h*2.9-t*2.1)),fl;
 if(front<.5){float tp=smoothstep(1.24,.5,h),w=(.27+.12*sin(min(max(h,0.)/1.1,1.)*3.1416))*pow(tp,.62)*smoothstep(-.07,.1,h)*(.55+.45*f)+.0001;
  fl=1.-abs(x)/w+(n-.56)*(.55+1.25*max(h,0.));fl-=(1.-f)*.9;}
 else{float g=h-.012-x*x*.9-x*.09,w=smoothstep(.25,.08,abs(x));fl=min((n*.46*w*f-.07-max(g,0.))/.17,.62)*smoothstep(-.03,.05,g);}
 float al=smoothstep(.0,.16,fl);vec3 c=mix(vec3(.78,.10,.02),vec3(1.,.36,.04),smoothstep(.04,.3,fl));c=mix(c,vec3(1.,.68,.14),smoothstep(.26,.58,fl));c=mix(c,vec3(1.,.93,.55),smoothstep(.55,1.,fl)*(1.-smoothstep(.2,.95,h)));
 c=mix(c,vec3(1.,.40,.06),smoothstep(.8,1.12,h)*.75);al*=1.-smoothstep(1.02,1.21,h)*.7;al*=smoothstep(-.045,.05,h);al*=front<.5?.96:.72;al*=smoothstep(0.,.06,v.x)*smoothstep(1.,.94,v.x)*smoothstep(1.,.95,v.y);gl_FragColor=vec4(c*al,al);}`;
const VERTEX_SHADER = "attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0,1);}";

/** The example's canvas sizes, the most any Ember draws at; smaller Embers draw at what their size needs. */
const FIRE_PX = 768;
const SPARK_PX = 1024;

export class EmberEngine {
  private readonly n: EmberNodes;
  private readonly variant: EmberVariant;
  private target: number;
  private heat: number;
  private flare = 0;
  /** Your voice while dictating, eased: it brightens the glow like a flare does. */
  private voice = 0;
  private hop = -9;
  private happy = -9;
  private poke = -9;
  private talk = false;
  private last = 0;
  private now = 0;
  private blinkAt = Number.NaN;
  private blink2 = false;
  private look: [number, number] = [0, 0];
  private lookTo: [number, number] = [0, 0];
  private lookAt = Number.NaN;
  /** Where a tutorial asked Ember to look, overriding its own glances; null lets it look around again. */
  private gaze: [number, number] | null = null;
  private parts: Spark[] = [];
  private flakes: Flake[] = [];
  private fireOn = 0;
  private fireShown = false;
  private stillDrawn: boolean | null = null;
  private sparksShown = false;
  private ashShown = false;
  private raf = 0;
  private active = false;
  private reduced = false;
  private pending: EmberReaction | null = null;
  private firePx = FIRE_PX;
  private sparkPx = SPARK_PX;
  private gl: WebGLRenderingContext | null | undefined;
  private glCanvas: HTMLCanvasElement | null = null;
  private uniforms: { t: WebGLUniformLocation | null; f: WebGLUniformLocation | null; front: WebGLUniformLocation | null } | null = null;

  constructor(nodes: EmberNodes, variant: EmberVariant, target: number) {
    this.n = nodes;
    this.variant = variant;
    this.target = this.heat = target;
  }

  /** The heat to show (100 while on fire, which brings the blazing body, the excited face and the fire). */
  setTarget(target: number): void {
    if (target === this.target) return;
    this.target = target;
    if (!this.looping) this.render();
  }

  /**
   * Looks towards a direction, x and y from -1 to 1 (right and down are positive), as when Ember looks at the task it
   * is talking about. null hands its eyes back to its own glances.
   */
  gazeAt(dir: [number, number] | null): void {
    this.gaze = dir ? [Math.max(-1, Math.min(1, dir[0])) * 30, Math.max(-1, Math.min(1, dir[1])) * 30] : null;
    if (!dir) this.lookAt = this.now;
    if (!this.looping) this.render();
  }

  setTalking(talk: boolean): void {
    if (talk === this.talk) return;
    this.talk = talk;
    if (!this.looping) this.render();
  }

  /** Runs only when on screen, visible and not paused; otherwise holds its last frame. */
  setActive(active: boolean): void {
    this.active = active;
    this.sync();
  }

  /** Reduce Motion: still, but the state and the fire still change. */
  setReduced(reduced: boolean): void {
    this.reduced = reduced;
    this.stillDrawn = null;
    this.sync();
  }

  react(kind: EmberReaction): void {
    if (this.still) return;
    this.n.root.dataset.reaction = kind;
    // Off screen or paused: keep it for when Ember is seen again. All done outranks a single habit.
    if (!this.looping) {
      if (this.pending !== "done") this.pending = kind;
      return;
    }
    this.play(kind);
  }

  /** Match the canvases to the drawn size, at most the example's resolution. */
  resize(boxPx: number): void {
    const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
    this.firePx = Math.max(64, Math.min(FIRE_PX, Math.ceil(boxPx * 1.5 * dpr)));
    this.sparkPx = Math.max(64, Math.min(SPARK_PX, Math.ceil(boxPx * dpr)));
    for (const c of [this.n.fireBack, this.n.fireFront, this.n.ash]) if (c && c.width !== this.firePx) c.width = c.height = this.firePx;
    if (this.n.sparks && this.n.sparks.width !== this.sparkPx) this.n.sparks.width = this.n.sparks.height = this.sparkPx;
    if (this.glCanvas) this.glCanvas.width = this.glCanvas.height = this.firePx;
    this.stillDrawn = null;
    this.fireShown = true;
    if (!this.looping) this.render();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null;
  }

  private get still(): boolean {
    return this.reduced || this.variant === "still";
  }

  private get looping(): boolean {
    return this.raf !== 0;
  }

  private sync(): void {
    const run = this.active && !this.still;
    this.n.root.dataset.running = String(run);
    if (run && !this.raf) {
      this.last = performance.now() / 1000;
      const loop = (ms: number) => {
        this.raf = requestAnimationFrame(loop);
        this.step(ms);
        if (this.pending) {
          this.play(this.pending);
          this.pending = null;
        }
      };
      this.raf = requestAnimationFrame(loop);
    } else if (!run && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    if (!run) this.render();
  }

  /** One frame without the loop: for the still variant, Reduce Motion, and before the loop starts. */
  render(): void {
    this.step(performance.now());
  }

  private play(kind: EmberReaction): void {
    const now = this.now;
    if (kind === "tap") {
      this.hop = this.poke = now;
      this.happy = now + 0.1;
      this.flare = 1;
      for (let i = 0; i < 14; i++) this.spark(true);
      for (let i = 0; i < 9; i++) this.flake(true);
    } else if (kind === "hop") {
      this.hop = now;
    } else if (kind === "habit") {
      this.parts.push({ fly: true, life: 0, max: 0.55, x: 900, y: 140, r: 13, vx: 0, vy: 0, s: 0 });
    } else {
      this.hop = now;
      this.happy = now + 0.5;
      this.flare = 1.6;
      for (let i = 0; i < 46; i++) this.spark(true);
      for (let i = 0; i < 20; i++) this.flake(true);
    }
  }

  private spark(burst: boolean): void {
    if (!this.n.sparks) return;
    const a = Math.random();
    this.parts.push({
      x: 512 + (Math.random() - 0.5) * (burst ? 380 : 300),
      y: burst ? 700 : 880 - Math.random() * 300,
      vx: (Math.random() - 0.5) * (burst ? 420 : 60),
      vy: -(burst ? 300 + a * 520 : 90 + a * 130),
      r: 3 + Math.random() * (burst ? 7 : 4),
      life: 0,
      max: burst ? 0.8 + a * 0.6 : 1.6 + a * 1.4,
      s: Math.random() * 9,
    });
  }

  private flake(burst: boolean): void {
    if (!this.n.ash) return;
    const a = Math.random();
    const u = Math.random() * 2 - 1;
    this.flakes.push({
      x: 512 + u * (burst ? 300 : 540),
      y: burst ? 880 : 1010 - Math.random() * 90,
      vx: u * 18,
      vy: -(70 + a * 120) * (burst ? 1.9 : 1),
      r: 5 + Math.random() * Math.random() * 13,
      life: 0,
      max: 3.2 + a * 2.6,
      s: Math.random() * 9,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 3.5,
      g: (120 + Math.random() * 80) | 0,
      hot: Math.random() < 0.55,
      k: [0, 1, 2, 3, 4].map(() => 0.55 + Math.random() * 0.6),
    });
  }

  private ensureGl(): WebGLRenderingContext | null {
    if (this.gl !== undefined) return this.gl;
    const gc = document.createElement("canvas");
    gc.width = gc.height = this.firePx;
    const gl = gc.getContext("webgl", { premultipliedAlpha: true, preserveDrawingBuffer: true });
    this.gl = gl;
    if (!gl) return null;
    const P = gl.createProgram()!;
    const sh = (k: number, c: string) => {
      const o = gl.createShader(k)!;
      gl.shaderSource(o, c);
      gl.compileShader(o);
      gl.attachShader(P, o);
    };
    sh(gl.VERTEX_SHADER, VERTEX_SHADER);
    sh(gl.FRAGMENT_SHADER, FIRE_SHADER);
    gl.linkProgram(P);
    gl.useProgram(P);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const A = gl.getAttribLocation(P, "a");
    gl.enableVertexAttribArray(A);
    gl.vertexAttribPointer(A, 2, gl.FLOAT, false, 0, 0);
    this.uniforms = { t: gl.getUniformLocation(P, "t"), f: gl.getUniformLocation(P, "f"), front: gl.getUniformLocation(P, "front") };
    this.glCanvas = gc;
    return gl;
  }

  /** The flames behind Ember, and again as small licks in front of its base. */
  private drawFire(t: number, f: number): void {
    const px = this.firePx;
    const gl = f > 0 ? this.ensureGl() : this.gl;
    for (const [i, c] of [this.n.fireBack, this.n.fireFront].entries()) {
      const g = c?.getContext("2d");
      if (!g) continue;
      g.clearRect(0, 0, px, px);
      if (!gl || f <= 0 || !this.uniforms || !this.glCanvas) continue;
      gl.viewport(0, 0, px, px);
      gl.uniform1f(this.uniforms.t, t % 600);
      gl.uniform1f(this.uniforms.f, f);
      gl.uniform1f(this.uniforms.front, i);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      g.drawImage(this.glCanvas, 0, 0);
    }
  }

  /** Grey flakes that peel off the logs and drift up. The canvas covers −256 to 1280 Ember units. */
  private drawAsh(t: number, dt: number): void {
    const c = this.n.ash;
    const AC = c?.getContext("2d");
    if (!AC) return;
    if (!this.flakes.length && !this.ashShown) return;
    const px = this.firePx;
    const s = px / 1536;
    AC.setTransform(1, 0, 0, 1, 0, 0);
    AC.clearRect(0, 0, px, px);
    this.flakes = this.flakes.filter((p) => (p.life += dt) < p.max);
    for (const p of this.flakes) {
      const k = p.life / p.max;
      p.x += (p.vx + Math.sin(t * 1.3 + p.s) * 34 + Math.sin(t * 2.9 + p.s * 2) * 16) * dt;
      p.y += p.vy * (1 - k * 0.45) * dt;
      p.rot += p.vr * dt;
      const fl = 0.35 + 0.65 * Math.abs(Math.cos(t * 1.9 + p.s));
      AC.setTransform(s, 0, 0, s, (256 + p.x) * s, (256 + p.y) * s);
      AC.rotate(p.rot);
      AC.scale(1, fl);
      AC.globalAlpha = Math.min(k * 7, 1) * Math.min((1 - k) * 2.2, 1) * 0.85 * ashFaceMask(p.x, p.y);
      AC.beginPath();
      p.k.forEach((m, i) => {
        const a = (i / 5) * 6.283;
        if (i) AC.lineTo(Math.cos(a) * p.r * m, Math.sin(a) * p.r * m);
        else AC.moveTo(Math.cos(a) * p.r * m, Math.sin(a) * p.r * m);
      });
      AC.closePath();
      AC.fillStyle = `rgb(${p.g},${p.g - 3},${p.g - 6})`;
      AC.fill();
      if (p.hot && k < 0.45) {
        AC.globalAlpha *= 1 - k / 0.45;
        AC.strokeStyle = "#FF7A25";
        AC.lineWidth = 3;
        AC.stroke();
      }
    }
    this.ashShown = this.flakes.length > 0;
  }

  private step(ms: number): void {
    const n = this.n;
    const t = ms / 1000;
    const dt = cl(t - this.last, 0, 0.05);
    this.last = this.now = t;
    const still = this.still;
    if (Number.isNaN(this.blinkAt)) {
      this.blinkAt = t + 2;
      this.lookAt = t + 3;
    }
    if (still) {
      this.heat = this.target;
      this.flare = 0;
      this.voice = 0;
    } else {
      this.heat += (this.target - this.heat) * (1 - Math.exp(-dt * 3));
      this.flare *= Math.exp(-dt * 2.4);
      this.voice += (getVoiceLevel() - this.voice) * (1 - Math.exp(-dt * 10));
    }
    const heat = this.heat;
    const noise = still ? 0 : lavaNoise(t);
    const hh = shownHeat(heat, noise, this.flare);
    const op = bodyOpacities(hh);
    for (let i = 1; i < 4; i++) if (n.imgs[i]) n.imgs[i]!.style.opacity = String(op[i]);
    const glow = glowLook(heat, noise, this.flare + this.voice);
    n.glow.style.opacity = String(glow.opacity);
    n.glow.style.transform = `scale(${glow.scale})`;

    this.fireOn = fireAmount(this.target, heat, this.fireOn, dt);
    if (n.fireBack || n.fireFront) {
      if (still) {
        const on = this.target >= 100;
        if (on !== this.stillDrawn) {
          this.drawFire(3, on ? 1 : 0);
          this.stillDrawn = on;
        }
      } else {
        this.stillDrawn = null;
        if (this.fireOn > 0 || this.fireShown) this.drawFire(t, this.fireOn);
        this.fireShown = this.fireOn > 0;
      }
    }
    n.root.dataset.burning = String(this.fireOn > 0);

    const hot = String(hotWoodOpacity(heat, noise, this.flare));
    for (const o of n.hots) o.style.opacity = hot;

    if (still) this.flakes = [];
    else if (Math.random() < dt * ashRate(heat, this.fireOn)) this.flake(false);
    this.drawAsh(t, still ? 0 : dt);

    const b0 = breath(t, heat, still);
    let { sx, sy } = b0;
    let y = 0;
    if (!still) {
      const hop = hopShape(t - this.hop);
      sx *= hop.sx;
      sy *= hop.sy;
      y = hop.y;
    }
    n.body.style.transform = `translateY(${y}%) rotate(${b0.rot}deg) scale(${sx},${sy})`;

    if (this.gaze) this.lookTo = this.gaze;
    else if (t > this.lookAt) {
      this.lookTo = Math.random() < 0.45 ? [0, 0] : [(Math.random() - 0.5) * 26, (Math.random() - 0.5) * 12];
      this.lookAt = t + 1.2 + Math.random() * 2.6;
    }
    if (still) this.look = [0, 0];
    else this.look = this.look.map((v, i) => v + (this.lookTo[i]! - v) * (1 - Math.exp(-dt * 9))) as [number, number];

    let open = 1;
    const bk = t - this.blinkAt;
    if (bk > 0 && !still) {
      open = blinkOpen(bk);
      if (bk > 0.2) {
        this.blink2 = !this.blink2 && Math.random() < 0.22;
        this.blinkAt = t + (this.blink2 ? 0.08 : 2 + Math.random() * 3);
      }
    }
    const joy = !still && t - this.happy > 0 && t - this.happy < 1.3;
    const asleep = heat < 30 && !(!still && t - this.poke < 1.8);
    const col = faceColour(heat);
    const fx = this.look[0] * 0.35;
    const fy = this.look[1] * 0.35 + (asleep ? 10 : 0) + (still ? 0 : -b0.br * 3);
    n.face.setAttribute("transform", `translate(${fx} ${fy})`);
    const curve = joy || asleep;
    n.eyes.forEach((g, i) => {
      g.style.display = curve ? "none" : "";
      g.setAttribute("transform", `translate(${(i ? 612 : 431) + this.look[0] * 0.5} ${512 + this.look[1] * 0.5}) scale(${1 + (1 - open) * 0.12} ${Math.max(open, 0.17)})`);
      g.firstElementChild?.setAttribute("fill", col);
      g.lastElementChild?.setAttribute("fill", eyeShine(heat));
    });
    n.lids.style.display = curve ? "" : "none";
    n.lids.setAttribute("stroke", col);
    n.lids.setAttribute("d", joy ? LIDS_JOY : LIDS_ASLEEP);
    const mouth = mouthShape({ t, heat, joy, asleep, talk: this.talk, still, br: b0.br });
    n.mouth.setAttribute("stroke", col);
    n.mouth.setAttribute("fill", mouth.filled ? col : "none");
    n.mouth.setAttribute("d", mouth.d);

    this.stepSparks(t, dt, still, heat);
  }

  private stepSparks(t: number, dt: number, still: boolean, heat: number): void {
    if (!still && Math.random() < dt * sparkRate(heat)) this.spark(false);
    if (still) this.parts = this.parts.filter((p) => p.fly);
    const c = this.n.sparks;
    const ctx = c?.getContext("2d") ?? null;
    if (ctx && (this.parts.length || this.sparksShown)) {
      const s = this.sparkPx / 1024;
      ctx.setTransform(s, 0, 0, s, 0, 0);
      ctx.clearRect(0, 0, 1024, 1024);
      ctx.globalCompositeOperation = "lighter";
    }
    // The habit's spark flies in and lands even where sparks are not drawn (the round button), so the hop still comes.
    this.parts = this.parts.filter((p) => {
      p.life += dt;
      const k = p.life / p.max;
      if (k >= 1) {
        if (p.fly) {
          this.flare = 1;
          this.hop = this.happy = this.now;
          for (let i = 0; i < 12; i++) this.spark(true);
        }
        return false;
      }
      if (!ctx) return true;
      let x: number;
      let y2: number;
      let a: number;
      let r = p.r;
      if (p.fly) {
        const o = k * k;
        x = mix(p.x, 512, o);
        y2 = mix(p.y, 560, o) - Math.sin(k * Math.PI) * 120;
        a = 1;
      } else {
        p.vy += (p.max < 1.5 ? 620 : -18) * dt;
        p.x += (p.vx + Math.sin(t * 3 + p.s) * 30) * dt;
        p.y += p.vy * dt;
        x = p.x;
        y2 = p.y;
        a = Math.sin(Math.min(k * 4, 1) * 1.57) * (1 - k);
        r *= 1 - k * 0.6;
      }
      ctx.globalAlpha = a * 0.35;
      ctx.fillStyle = "#FF5A14";
      ctx.beginPath();
      ctx.arc(x, y2, r * 2.6, 0, 7);
      ctx.fill();
      ctx.globalAlpha = a;
      ctx.fillStyle = "#FFC861";
      ctx.beginPath();
      ctx.arc(x, y2, r, 0, 7);
      ctx.fill();
      return true;
    });
    this.sparksShown = this.parts.length > 0;
  }
}
