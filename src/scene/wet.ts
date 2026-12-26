// Mokre powierzchnie przy lustrze wody: kamienie, głazy, drewno i podłoże liczą to same w materiale.

/** Poziom wody; bez tafli (podgląd ?sucho=1) daleko pod dnem, więc wszystko jest suche. */
export const waterUniforms = {
  uWater: { value: 0 },
  /** Która część przedmiotów się rysuje: 0 cała, 1 tylko nad wodą, -1 tylko pod wodą (src/scene/still.ts). */
  uPart: { value: 0 },
};

/** Wymaga SUN_GLSL przed sobą. */
export const WET_GLSL = /* glsl */ `
  uniform float uWater, uPart;
  void keepPart(vec3 w) { if ((w.y - uWater) * uPart < 0.0) discard; }
  /** Wysokość nad wodą z nierówną granicą. */
  float aboveWater(vec3 w) {
    return w.y - uWater + 0.011 * sin(w.x * 23.0 + sin(w.z * 17.0) * 1.7) * sin(w.z * 29.0 + w.x * 7.0);
  }
  /** Kolor podłoża: pod wodą ciemny i nasycony, nad linią wilgotny pas, przy samej linii zielonkawy nalot. */
  vec3 wetColor(vec3 c, float h) {
    float wet = 1.0 - smoothstep(0.012, 0.055, h);
    float under = 1.0 - smoothstep(-0.015, 0.004, h);
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(c, max(mix(vec3(l), c, 1.3), 0.0) * mix(0.5, 0.72, under), wet);
    float algae = smoothstep(-0.04, -0.008, h) * (1.0 - smoothstep(0.004, 0.02, h));
    return mix(c, c * vec3(0.72, 1.0, 0.45), algae * 0.65);
  }
  /** Połysk mokrego pasa nad wodą. */
  float wetGloss(vec3 w, vec3 n, float h, float sun) {
    float band = smoothstep(-0.002, 0.006, h) * (1.0 - smoothstep(0.015, 0.05, h));
    vec3 view = normalize(cameraPosition - w);
    return band * sun * (0.008 + 0.16 * pow(max(dot(reflect(-uSun, n), view), 0.0), 14.0));
  }`;
