// Jedyne miejsce ze ścieżkami, skalą i nazwami animacji modeli (podmiana np. na Tripo).
// Konwencja: GLB, metry, oś Y w górę, przód w stronę +Z, linia wody na y = 0.
export const ANIMATIONS = ['swim', 'eat', 'dive', 'preen', 'shake', 'quack'] as const;
export type AnimationName = (typeof ANIMATIONS)[number];

export interface ModelConfig {
  url: string;
  scale: number;
  animations: Record<AnimationName, string>;
  /** Jakie pióra mają skrzydła przy strzepywaniu. */
  plumage: 'drake' | 'hen';
  /** Model z ruchomymi skrzydłami (projekt Duck Rig): ma własne animacje `flap` i `stretch`. */
  rigged?: boolean;
  /** Linia zamknięcia dzioba z boku, od kącika do czubka: [z, y] w jednostkach modelu w pozie spoczynkowej. */
  mouth: [number, number][];
}

const sameNames = Object.fromEntries(ANIMATIONS.map((n) => [n, n])) as Record<AnimationName, string>;

export const DUCKS: Record<'male' | 'female' | 'rigged' | 'anatomy', ModelConfig> = {
  male: {
    url: 'assets/duck_male.glb', scale: 1.65, animations: sameNames, plumage: 'drake',
    mouth: [[0.222, 0.199], [0.244, 0.187], [0.267, 0.1785], [0.298, 0.1732], [0.315, 0.1732]],
  },
  female: {
    url: 'assets/duck_female.glb', scale: 1.65, animations: sameNames, plumage: 'hen',
    mouth: [[0.191, 0.239], [0.22, 0.2313], [0.252, 0.226], [0.28, 0.2232], [0.295, 0.2232]],
  },
  rigged: {
    url: 'assets/duck_rigged.glb', scale: 1.65, animations: sameNames, plumage: 'hen', rigged: true,
    mouth: [[0.191, 0.239], [0.22, 0.2313], [0.252, 0.226], [0.28, 0.2232], [0.295, 0.2232]],
  },
  // Ta sama samica z dodatkowymi stawami (projekt Duck Anatomy): kolano, skok, palce, szyja z 8 kości.
  anatomy: {
    url: 'assets/duck_anatomy.glb', scale: 1.65, animations: sameNames, plumage: 'hen', rigged: true,
    mouth: [[0.191, 0.239], [0.22, 0.2313], [0.252, 0.226], [0.28, 0.2232], [0.295, 0.2232]],
  },
};
