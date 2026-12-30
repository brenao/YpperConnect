import { useEffect, useRef } from "react";
import folhaUrl from "@/assets/beagle-folha.webp";

/**
 * O beagle do atalho do Assistente, desenhado a partir da folha de
 * sprites (6 colunas × 4 linhas de 192×141, quadros numerados de 1 a 24).
 *
 * Parado: em pé, respirando, e de vez em quando acena com a pata (22).
 * Com o mouse em cima (`brincando`): a volta completa com a bola, nos
 * tempos da animação original. Com "reduzir movimento" ligado no
 * sistema, fica só o quadro parado.
 */
const COLS = 6;
const W = 192;
const H = 141;
const PARADO = 23;
const ACENO = 22;
/** Início de cada quadro da volta com a bola; o último valor é o fim da volta. */
const T = [
  0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2, 2.2, 2.5, 2.8, 3.1, 3.4, 3.7, 4, 4.2, 4.5, 4.8, 5.1, 5.4, 5.8,
  6.2, 6.8, 7.5, 8.3,
];
const FADE = 0.12;
const CICLO_ACENO = 7;
const DURA_ACENO = 1.4;

const suave = (u: number) => u * u * (3 - 2 * u);
const limita = (u: number) => Math.min(Math.max(u, 0), 1);

export function BeagleAnimado({
  brincando,
  largura = 112,
}: {
  brincando: boolean;
  largura?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const brincandoRef = useRef(brincando);
  brincandoRef.current = brincando;
  const altura = Math.round((largura * H) / W);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(largura * dpr);
    canvas.height = Math.round(altura * dpr);

    const img = new Image();
    const movimento = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let inicioBrincadeira = 0;
    let estavaBrincando = false;

    const desenha = (n: number, alfa: number, respira = 1) => {
      ctx.globalAlpha = alfa;
      const h = canvas.height * respira;
      ctx.drawImage(
        img,
        ((n - 1) % COLS) * W,
        Math.floor((n - 1) / COLS) * H,
        W,
        H,
        0,
        canvas.height - h,
        canvas.width,
        h,
      );
    };

    const quadro = (ms: number) => {
      const t = ms / 1000;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (movimento.matches) {
        desenha(PARADO, 1);
        return;
      }

      if (brincandoRef.current) {
        if (!estavaBrincando) inicioBrincadeira = t;
        estavaBrincando = true;
        const fim = T[T.length - 1]!;
        const tl = (t - inicioBrincadeira) % fim;
        const i = Math.max(T.findIndex((x) => x > tl) - 1, 0);
        const k = suave(limita((tl - T[i]!) / FADE));
        const n = T.length - 1;
        if (k < 1) desenha(((i + n - 1) % n) + 1, 1 - k);
        desenha(i + 1, k);
      } else {
        estavaBrincando = false;
        // Respiração leve e, a cada ciclo, um aceno com a pata.
        const respira = 1 + 0.012 * Math.sin(2 * Math.PI * 1.1 * t);
        const fase = t % CICLO_ACENO;
        const entra = suave(limita((fase - (CICLO_ACENO - DURA_ACENO)) / 0.15));
        const sai = suave(limita(fase / 0.15));
        const aceno = fase > CICLO_ACENO - DURA_ACENO ? entra : 1 - sai;
        if (aceno < 1) desenha(PARADO, 1 - aceno, respira);
        if (aceno > 0) desenha(ACENO, aceno, respira);
      }
      raf = requestAnimationFrame(quadro);
    };

    const iniciar = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(quadro);
    };
    img.onload = iniciar;
    img.src = folhaUrl;
    movimento.addEventListener("change", iniciar);
    return () => {
      cancelAnimationFrame(raf);
      movimento.removeEventListener("change", iniciar);
    };
  }, [largura, altura]);

  return (
    <canvas
      ref={ref}
      style={{ width: largura, height: altura }}
      aria-hidden="true"
      className="block select-none"
    />
  );
}
