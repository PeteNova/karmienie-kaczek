// Jedyne miejsce ze ścieżkami, skalą i nazwami animacji modeli (podmiana np. na Tripo).
// Konwencja: GLB, metry, oś Y w górę, przód w stronę +Z.
export const ANIMATIONS = ['swim', 'eat', 'dive', 'preen', 'shake', 'quack'] as const;
export type AnimationName = (typeof ANIMATIONS)[number];

export interface ModelConfig {
  url: string;
  scale: number;
  animations: Record<AnimationName, string>;
}

const sameNames = Object.fromEntries(ANIMATIONS.map((n) => [n, n])) as Record<AnimationName, string>;

export const DUCK: ModelConfig = {
  url: '/assets/duck.glb',
  scale: 1,
  animations: sameNames,
};
