// Lance `next build` avec peu de threads.
// L'hébergement mutualisé Infomaniak limite le nombre de processus et de
// threads par compte. Avec Next 16.4, la collecte des pages lançait un worker
// par cœur, chacun avec ses propres threads (Node, libuv, Tokio, Rayon), et le
// build mourait avec "OS can't spawn worker thread" puis SIGABRT.
// Chaque valeur peut être changée en la posant avant la commande.
//
// Le build passe par webpack (`next build --webpack`) et non Turbopack.
// Sur l'hébergement, même bridé à 1 worker et 2 threads (PR #69), Turbopack
// restait plus de 20 minutes sur "Creating an optimized production build"
// et le bouton Build d'Infomaniak le coupait au bout de 5 minutes.
// Mesuré sur un seul cœur : Turbopack a besoin d'environ 1,4 Go et, sous une
// limite de 1 Go, il tourne sans fin. Webpack tient dans 1 Go (environ 75 s).
// Avec Next 15, le build webpack passait déjà sans souci.
// NEXT_BUILD_BUNDLER=turbopack npm run build pour revenir à Turbopack.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const defaults = {
  // Pas d'envoi de télémétrie (évite un processus détaché en fin de build).
  NEXT_TELEMETRY_DISABLED: "1",
  // Nombre de workers de collecte et de génération des pages (next.config.ts).
  NEXT_BUILD_CPUS: "1",
  // Pool de threads libuv de Node (4 par défaut).
  UV_THREADPOOL_SIZE: "2",
  // Threads du binaire natif Next (SWC, et Turbopack si choisi) : un par cœur par défaut.
  TOKIO_WORKER_THREADS: "2",
  RAYON_NUM_THREADS: "2",
};

const env = { ...process.env };
for (const [key, value] of Object.entries(defaults)) {
  if (!env[key]) env[key] = value;
}

// Threads V8 de chaque processus Node (4 par défaut).
const nodeOptions = env.NODE_OPTIONS ?? "";
if (!/--v8-pool-size\b/.test(nodeOptions)) {
  env.NODE_OPTIONS = `${nodeOptions} --v8-pool-size=2`.trim();
}

// Tas V8 fixé à la main. Sous une limite mémoire (cgroup), Node prend
// d'office un tas d'environ la moitié de la limite : avec 1 Go, la
// vérification TypeScript tombait en "JavaScript heap out of memory".
if (!/--max-old-space-size\b/.test(env.NODE_OPTIONS)) {
  const heapMb = env.NEXT_BUILD_HEAP_MB || "1024";
  env.NODE_OPTIONS = `${env.NODE_OPTIONS} --max-old-space-size=${heapMb}`;
}

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");

const args = ["build", ...process.argv.slice(2)];
const bundler = (env.NEXT_BUILD_BUNDLER ?? "webpack").toLowerCase();
if (bundler !== "turbopack" && !args.includes("--webpack") && !args.includes("--turbopack")) {
  args.push("--webpack");
}

const child = spawn(process.execPath, [nextBin, ...args], {
  env,
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal) {
    console.error(`next build arrêté par le signal ${signal}`);
    process.exit(1);
  }
  process.exit(code ?? 1);
});
