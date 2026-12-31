import { addProtocol, type CustomLayerInterface } from 'maplibre-gl';

/** Wolkenfreies Sentinel-2-Mosaik von EOX, für alle drei Länder aus einem Guss. Ohne Schlüssel, nur für nicht kommerzielle Nutzung. */
const DIENST = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g';
export const SAT_MAXZOOM = 13;
/** Die Kacheln haben 256 Bildpunkte. Etwas kleiner gezeigt bleiben sie auf Handys scharf. */
export const SAT_PIXEL = 192;
export const SAT_KACHELN = 'sat://{z}/{x}/{y}';

/** Geladene Kacheln bleiben im Arbeitsspeicher, damit die Kamerafahrt nichts nachladen muss. */
const vorrat = new Map<string, Promise<ArrayBuffer>>();

export function holeKachel(z: number, x: number, y: number): Promise<ArrayBuffer> {
  const id = `${z}/${x}/${y}`;
  const da = vorrat.get(id);
  if (da) {
    vorrat.delete(id);
    vorrat.set(id, da);
    return da;
  }
  const lade = async (versuch = 0): Promise<ArrayBuffer> => {
    const r = await fetch(`${DIENST}/${z}/${y}/${x}.jpg`).catch(() => null);
    // Der Dienst meldet Fehler als Text, deshalb zählt nur ein echtes Bild.
    if (r?.ok && r.headers.get('content-type')?.startsWith('image/')) return r.arrayBuffer();
    if (versuch >= 2) throw new Error(`Satellitenbild ${id} nicht erreichbar`);
    await new Promise((ok) => setTimeout(ok, 400 * 3 ** versuch));
    return lade(versuch + 1);
  };
  const p = lade();
  vorrat.set(id, p);
  p.catch(() => vorrat.delete(id));
  if (vorrat.size > 600) vorrat.delete(vorrat.keys().next().value!);
  return p;
}

addProtocol('sat', async ({ url }) => {
  const [z, x, y] = url.slice(6).split('/').map(Number);
  // Kopie, weil die Karte den Speicher übernimmt
  return { data: (await holeKachel(z, x, y)).slice(0) };
});

/**
 * Macht aus dem Satellitenbild die farbenfrohe, entdeckte Fassung. Auch die Animation nutzt genau diese Formel.
 * Das Original ist sehr dunkel, deshalb wird es zuerst aufgehellt. Dunkle Flächen bekommen ein sattes Waldgrün,
 * Seen und Flüsse ein klares Blau. Felder, Städte, Fels und Schnee behalten ihren eigenen Ton.
 * Wo Wasser ist, weiß die Hintergrundkarte. Am Bild allein sehen Bergschatten blauer aus als manche Seen.
 */
export const SATT_GLSL = `
/** Maske entschlüsseln: Wasser liegt halb durchsichtig blau über Rot (entdeckt) und Grün (eines der drei Länder). */
vec3 maske(vec4 m){ return vec3(min(m.rg/max(1.-m.b,.5),1.),min(m.b*2.,1.)); }
vec3 satt(vec3 roh, float wasser){
  const vec3 G=vec3(.299,.587,.114); vec3 c=pow(roh,vec3(.66)); float l=dot(c,G), m=max(c.r,max(c.g,c.b))+.02;
  float gruen=smoothstep(0.,.2,(c.g-max(c.r,c.b))/m), dunkel=1.-smoothstep(.2,.42,l);
  float wald=(1.-wasser)*max(dunkel*mix(.6,1.,gruen),gruen*.35*(1.-smoothstep(.5,.75,l)));
  vec3 o=pow(clamp(mix(vec3(l),c,1.8),0.,1.),vec3(.9))*1.06;
  o=mix(o,vec3(.52,1.23,.34)*(dot(o,G)+.03),wald*.52);
  o=clamp(mix(o,vec3(.12,.85,1.75)*(.1+l*.85),wasser*.85),0.,1.);
  return mix(o,o*o*(3.-2.*o),.3);
}`;

const VS = `#version 300 es
void main(){ gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.); }`;
const FS = `#version 300 es
precision highp float; uniform sampler2D u_foto, u_maske; out vec4 farbe;
${SATT_GLSL}
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy); vec3 c=texelFetch(u_foto,p,0).rgb; vec3 m=maske(texelFetch(u_maske,p,0));
  float l=dot(c,vec3(.299,.587,.114));
  vec3 grau=vec3(.95,.99,1.06)*(.05+pow(l,.72)*.62);
  vec3 innen=mix(grau,satt(c,m.b),m.r);
  farbe=vec4(mix(vec3(.063,.075,.106),innen,m.g),1.);
}`;

/**
 * Das Satellitenbild wird nur einmal gezeichnet. Vorher liegen die entdeckten Flächen als Maske auf der Leinwand:
 * Ebene 1 merkt sich die Maske, dann malt die Karte das farbige Bild, Ebene 2 mischt daraus Schwarz-Weiß und Farbe.
 */
export class Satellitenbild {
  an = true;
  foto: WebGLTexture | null = null;
  maske: WebGLTexture | null = null;
  private groesse = [0, 0];
  private prog!: WebGLProgram;

  readonly merke: CustomLayerInterface = {
    id: 'sat-maske', type: 'custom', renderingMode: '2d',
    render: (gl) => {
      if (!this.an) return;
      this.passeAn(gl as WebGL2RenderingContext);
      this.kopiere(gl as WebGL2RenderingContext, this.maske!);
    },
  };

  readonly mische: CustomLayerInterface = {
    id: 'sat-foto', type: 'custom', renderingMode: '2d',
    onAdd: (_, gl0) => {
      const gl = gl0 as WebGL2RenderingContext;
      this.prog = gl.createProgram()!;
      for (const [art, text] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
        const s = gl.createShader(art)!;
        gl.shaderSource(s, text);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader');
        gl.attachShader(this.prog, s);
      }
      gl.linkProgram(this.prog);
      this.foto = this.maske = null;
      this.groesse = [0, 0];
    },
    render: (gl0) => {
      const gl = gl0 as WebGL2RenderingContext;
      if (!this.an || !this.maske) return;
      this.kopiere(gl, this.foto!);
      gl.useProgram(this.prog);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.maske);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.foto);
      gl.uniform1i(gl.getUniformLocation(this.prog, 'u_foto'), 0);
      gl.uniform1i(gl.getUniformLocation(this.prog, 'u_maske'), 1);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };

  private passeAn(gl: WebGL2RenderingContext) {
    const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    if (this.maske && this.groesse[0] === w && this.groesse[1] === h) return;
    this.groesse = [w, h];
    const neu = (alt: WebGLTexture | null) => {
      gl.deleteTexture(alt);
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return t;
    };
    gl.activeTexture(gl.TEXTURE0);
    this.maske = neu(this.maske);
    this.foto = neu(this.foto);
  }

  private kopiere(gl: WebGL2RenderingContext, ziel: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, ziel);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, this.groesse[0], this.groesse[1]);
  }
}
