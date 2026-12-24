// Przejście z ekranu startowego (index.html) do gry: staw pojawia się w dużych pikselach, które maleją,
// aż pikselowe kaczki stają się trójwymiarowe.

const TIME = 1800; // ms
/** Bok piksela na początku, w pikselach ekranu. */
const BLOCK = 28;

/** Wołać zaraz po narysowaniu klatki (tylko wtedy da się ją skopiować z płótna WebGL). */
export function createIntro(): (source: HTMLCanvasElement) => void {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;image-rendering:pixelated';
  const context = canvas.getContext('2d');
  let start = 0;
  let done = !context;
  return (source) => {
    if (done) return;
    if (!start) {
      start = performance.now();
      document.body.append(canvas);
    }
    const t = (performance.now() - start) / TIME;
    if (t >= 1) {
      done = true;
      canvas.remove();
      return;
    }
    // Skokami, żeby było widać kolejne "rozdzielczości".
    const block = Math.max(1, Math.round(BLOCK * (1 - Math.floor(t * 7) / 7) ** 2));
    canvas.width = Math.max(1, Math.round(innerWidth / block));
    canvas.height = Math.max(1, Math.round(innerHeight / block));
    context!.drawImage(source, 0, 0, canvas.width, canvas.height);
  };
}
