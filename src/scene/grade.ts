/** Wspólny kontrast terenu i modeli, dobrany do zdjęcia terenu (te same średnie, głębsze cienie). */
export const GRADE_GLSL = /* glsl */ `
vec3 grade(vec3 c, float z) {
  // Głąb kadru jest na zdjęciu jaśniejsza, bo kamienie odbijają tam niebo.
  c *= 1.0 + 0.5 * clamp((-z - 1.0) / 8.0, 0.0, 1.0);
  float l = max(dot(c, vec3(0.3, 0.59, 0.11)), 0.001);
  return c * clamp(pow(l / 0.115, 0.36), 0.12, 1.8);
}
`;
