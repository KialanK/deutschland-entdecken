import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from 'maplibre-gl';
import type { Formen } from './formen';
import { SATT_GLSL, type Satellitenbild } from '../karte/satellit';
import { AKZENT_STANDARD } from '../akzent';
import { rgb, type Rgb } from '../farben';
import type { Bild } from './zeitplan';

const FLAECHE_VS = `#version 300 es
layout(location=0) in vec2 a_ort; layout(location=1) in vec2 a_eintritt; layout(location=2) in vec3 a_zeit; layout(location=3) in vec3 a_farbe;
uniform mat4 u_m; out vec2 v_ort; flat out vec2 v_eintritt; flat out vec3 v_zeit; flat out vec3 v_farbe;
void main(){ v_ort=a_ort; v_eintritt=a_eintritt; v_zeit=a_zeit; v_farbe=a_farbe; gl_Position=u_m*vec4(a_ort,0.,1.); }`;

const FLAECHE_FS = `#version 300 es
precision highp float;
in vec2 v_ort; flat in vec2 v_eintritt; flat in vec3 v_zeit; flat in vec3 v_farbe;
uniform float u_lauf, u_blitz, u_sicht, u_ruhig, u_sat; uniform sampler2D u_foto, u_maske; out vec4 farbe;
${SATT_GLSL}
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec3 grund=u_sat>.5?satt(texelFetch(u_foto,ivec2(gl_FragCoord.xy),0).rgb,maske(texelFetch(u_maske,ivec2(gl_FragCoord.xy),0)).b):v_farbe;
  float deckt=u_sat>.5?1.:.92;
  if(u_ruhig>.5){ float a=deckt*u_lauf*u_sicht; farbe=vec4(mix(grund,vec3(1.,.93,.75),u_blitz*.4)*a,a); return; }
  float p=clamp((u_lauf-v_zeit.y)/v_zeit.z,0.,1.);
  if(p<=0.) discard;
  float d=length(v_ort-v_eintritt)/v_zeit.x;
  vec2 q=(v_ort-v_eintritt)/v_zeit.x;
  float kraus=(n(q*4.+7.)*.65+n(q*11.)*.35-.5)*.3;
  float vorne=p*1.24-d-kraus*smoothstep(0.,.25,d);
  float da=smoothstep(0.,.018,vorne);
  float glut=exp(-vorne*13.)*(1.-smoothstep(.82,1.,p));
  float warm=exp(-vorne*3.2)*(1.-p)*.5;
  vec3 c=mix(grund,vec3(1.,.9,.66),clamp(warm,0.,.6));
  c=mix(c,vec3(1.,.98,.92),clamp(glut,0.,1.));
  c=mix(c,vec3(1.,.95,.82),u_blitz*(u_sat>.5?.3:.42));
  float a=da*mix(deckt,1.,max(glut,u_blitz))*u_sicht;
  farbe=vec4(c*a,a);
}`;

const LINIE_VS = `#version 300 es
layout(location=0) in vec2 a_ort; layout(location=1) in vec2 a_normal; layout(location=2) in float a_seite; layout(location=3) in vec2 a_wert;
uniform mat4 u_m; uniform vec2 u_px; uniform float u_breite; out float v_seite; out vec2 v_wert;
void main(){ v_seite=a_seite; v_wert=a_wert; vec4 p=u_m*vec4(a_ort,0.,1.);
  p.xy+=vec2(a_normal.x,-a_normal.y)*a_seite*u_breite*u_px*p.w; gl_Position=p; }`;

const BLEI_FS = `#version 300 es
precision highp float; in float v_seite; in vec2 v_wert; uniform float u_lauf, u_sicht, u_sat; out vec4 farbe;
void main(){ float a=smoothstep(.45,.95,(u_lauf-v_wert.x)/v_wert.y)*(u_sat>.5?.3:.5)*(1.-v_seite*v_seite)*u_sicht; farbe=vec4((u_sat>.5?vec3(1.):vec3(.063,.075,.106))*a,a); }`;

const RAND_FS = `#version 300 es
precision highp float; in float v_seite; in vec2 v_wert; uniform float u_rand, u_blitz, u_sicht, u_kern; uniform vec3 u_akzent; out vec4 farbe;
void main(){
  float da=smoothstep(v_wert.x-.02,v_wert.x,u_rand*1.03);
  float kopf=exp(-abs(u_rand*1.03-v_wert.x)*26.)*step(u_rand,.999);
  float s=abs(v_seite);
  if(u_kern>.5){ float a=da*(1.-smoothstep(.55,1.,s))*.92*u_sicht; farbe=vec4(mix(u_akzent,vec3(1.),max(kopf,u_blitz*.75))*a,a); return; }
  float schein=exp(-s*s*5.)-.0067;
  farbe=vec4(mix(u_akzent,vec3(1.),.12)*schein*da*(kopf*.9+u_blitz)*u_sicht,0.);
}`;

const DUNKEL_VS = `#version 300 es
void main(){ gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.); }`;
const DUNKEL_FS = `#version 300 es
precision mediump float; uniform float u_dunkel; out vec4 farbe; void main(){ farbe=vec4(vec3(.035,.043,.065)*u_dunkel,u_dunkel); }`;

interface Prog { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }
interface Netz { vao: WebGLVertexArrayObject; puffer: WebGLBuffer[]; anzahl: number }

/** Eigene Ebene in der Karte: liegt über den Farbflächen, aber unter Flüssen, Straßen und Ortsnamen. */
export class Lichtebene implements CustomLayerInterface {
  readonly id = 'licht';
  readonly type = 'custom' as const;
  readonly renderingMode = '2d' as const;
  private map!: MapLibre;
  private gl!: WebGL2RenderingContext;
  private progs!: Record<'flaeche' | 'blei' | 'rand' | 'dunkel', Prog>;
  private netze: Netz[] = [];
  private formen: Formen | null = null;
  private jetzt: (() => { bild: Bild; sicht: number }) | null = null;
  ruhig = false;
  akzent: Rgb = rgb(AKZENT_STANDARD);

  constructor(private satellit: Satellitenbild) {}

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.gl = gl;
    this.progs = {
      flaeche: this.programm(FLAECHE_VS, FLAECHE_FS),
      blei: this.programm(LINIE_VS, BLEI_FS),
      rand: this.programm(LINIE_VS, RAND_FS),
      dunkel: this.programm(DUNKEL_VS, DUNKEL_FS),
    };
  }

  private programm(vs: string, fs: string): Prog {
    const { gl } = this;
    const p = gl.createProgram()!;
    for (const [art, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(art)!;
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader');
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    const orte = new Map<string, WebGLUniformLocation | null>();
    return { p, u: (n) => { if (!orte.has(n)) orte.set(n, gl.getUniformLocation(p, n)); return orte.get(n)!; } };
  }

  private netz(daten: Float32Array, index: Uint32Array, groessen: number[]): Netz {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const a = gl.createBuffer()!, b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, a);
    gl.bufferData(gl.ARRAY_BUFFER, daten, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    const schritt = groessen.reduce((x, y) => x + y) * 4;
    let ab = 0;
    groessen.forEach((g, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, g, gl.FLOAT, false, schritt, ab);
      ab += g * 4;
    });
    gl.bindVertexArray(null);
    return { vao, puffer: [a, b], anzahl: index.length };
  }

  /** Lädt die fertigen Formen auf die Grafikkarte. `jetzt` liefert danach für jedes Bild den Stand. */
  starte(f: Formen, jetzt: () => { bild: Bild; sicht: number }) {
    this.stoppe();
    this.netze = [
      this.netz(f.flaechen, f.dreiecke, [2, 2, 3, 3]),
      this.netz(f.blei, f.bleiIndex, [2, 2, 1, 2]),
      this.netz(f.rand, f.randIndex, [2, 2, 1, 2]),
    ];
    this.formen = f;
    this.jetzt = jetzt;
    this.map.triggerRepaint();
  }

  stoppe() {
    for (const n of this.netze) {
      n.puffer.forEach((b) => this.gl.deleteBuffer(b));
      this.gl.deleteVertexArray(n.vao);
    }
    this.netze = [];
    this.formen = this.jetzt = null;
    this.map.triggerRepaint();
  }

  render(gl: WebGL2RenderingContext, { defaultProjectionData }: CustomRenderMethodInput) {
    if (!this.formen || !this.jetzt) return;
    const { bild: b, sicht } = this.jetzt();
    const { mitte: [ox, oy], masstab: s } = this.formen;
    const m = Array.from(defaultProjectionData.mainMatrix as ArrayLike<number>);
    // Verschieben und Skalieren in voller Genauigkeit, damit beim Hineinzoomen nichts zittert.
    const u_m = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
      u_m[i] = m[i] * s;
      u_m[4 + i] = m[4 + i] * s;
      u_m[8 + i] = m[8 + i];
      u_m[12 + i] = m[i] * ox + m[4 + i] * oy + m[12 + i];
    }
    const dpr = this.map.getPixelRatio();
    const px = [(2 * dpr) / gl.drawingBufferWidth, (2 * dpr) / gl.drawingBufferHeight];
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const { flaeche, blei, rand, dunkel } = this.progs;
    if (b.dunkel > 0.004) {
      gl.useProgram(dunkel.p);
      gl.uniform1f(dunkel.u('u_dunkel'), b.dunkel);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const male = (p: Prog, netz: Netz, werte: Record<string, number>) => {
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u('u_m'), false, u_m);
      gl.uniform2f(p.u('u_px'), px[0], px[1]);
      for (const [n, w] of Object.entries(werte)) gl.uniform1f(p.u(n), w);
      gl.bindVertexArray(netz.vao);
      gl.drawElements(gl.TRIANGLES, netz.anzahl, gl.UNSIGNED_INT, 0);
    };
    const u_sat = +(this.satellit.an && !!this.satellit.foto);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.satellit.maske);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.satellit.foto);
    gl.useProgram(flaeche.p);
    gl.uniform1i(flaeche.u('u_foto'), 0);
    gl.uniform1i(flaeche.u('u_maske'), 1);
    male(flaeche, this.netze[0], { u_sat, u_lauf: b.lauf, u_blitz: b.blitz, u_sicht: sicht, u_ruhig: +this.ruhig });
    if (this.netze[1].anzahl) male(blei, this.netze[1], { u_sat, u_lauf: this.ruhig ? 2 * b.lauf : b.lauf, u_sicht: sicht, u_breite: 0.9 });
    if (b.rand > 0) {
      gl.useProgram(rand.p);
      gl.uniform3f(rand.u('u_akzent'), ...this.akzent);
      // In der ruhigen Variante läuft nichts um die Grenze, sie wird nur langsam heller.
      const u_rand = this.ruhig ? 1.1 : b.rand;
      const u_sicht = this.ruhig ? sicht * b.rand : sicht;
      male(rand, this.netze[2], { u_rand, u_blitz: b.blitz, u_sicht, u_kern: 1, u_breite: 1.4 + b.blitz * 1.4 });
      // MAX statt Addieren: Das Band leuchtet auch in engen Grenzwinkeln gleichmäßig.
      gl.blendEquation(gl.MAX);
      male(rand, this.netze[2], { u_rand, u_blitz: b.blitz, u_sicht, u_kern: 0, u_breite: 10 + b.blitz * 12 });
      gl.blendEquation(gl.FUNC_ADD);
    }
    gl.bindVertexArray(null);
  }
}
