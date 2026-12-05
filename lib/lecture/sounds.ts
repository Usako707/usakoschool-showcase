import { FicheError } from "@/lib/fiches/access";

import type { LectureSound } from "@/lib/lecture/types";

function sound(input: LectureSound): LectureSound {
  if (input.simpleGrid.length !== 4 || input.complexGrid.length !== 4) {
    throw new FicheError(`${input.id}: la grille doit avoir 4 lignes.`);
  }
  for (const row of [...input.simpleGrid, ...input.complexGrid]) {
    if (row.length !== 4 || row.some((cell) => cell.trim().length === 0)) {
      throw new FicheError(`${input.id}: chaque ligne doit avoir 4 syllabes.`);
    }
  }
  if (input.sentences.length < 2) {
    throw new FicheError(`${input.id}: il faut au moins deux phrases.`);
  }
  return input;
}

export const LECTURE_SOUNDS: readonly LectureSound[] = [
  sound({
    id: "l",
    label: "l",
    simpleGrid: [
      ["le", "lè", "lê", "lé"],
      ["lo", "lu", "la", "li"],
      ["ly", "al", "ul", "ol"],
      ["il", "el", "él", "èl"],
    ],
    complexGrid: [
      ["le", "lè", "lê", "lé"],
      ["lo", "lu", "la", "li"],
      ["ly", "al", "ul", "ol"],
      ["lar", "lor", "lir", "lur"],
    ],
    sentences: [
      "Lila lit le mot lolo. Lolo est un loup, il lèche le lait de Lila.",
      "Lolo allume la lampe. Lila lave le lolo et le pose là, sur le lit.",
      "Le loup de Léa a un lolo. Lila le lui donne et le loup le lèche.",
    ],
  }),
  sound({
    id: "m",
    label: "m",
    simpleGrid: [
      ["me", "mè", "mê", "mé"],
      ["mo", "mu", "ma", "mi"],
      ["my", "am", "um", "om"],
      ["im", "em", "ém", "èm"],
    ],
    complexGrid: [
      ["me", "mè", "mê", "mé"],
      ["mo", "mu", "ma", "mi"],
      ["my", "am", "um", "om"],
      ["mar", "mor", "mir", "mur"],
    ],
    sentences: [
      "Maman met la main sur Mimi. Mimi mange une mûre et dit merci à maman.",
      "Momo aime le miel. Maman met le miel dans le bol de Momo et Momo mange.",
      "Mimi met ses mitaines. Momo l'aide et maman les emmène tous les deux à la mer.",
    ],
  }),
  sound({
    id: "r",
    label: "r",
    simpleGrid: [
      ["re", "rè", "rê", "ré"],
      ["ro", "ru", "ra", "ri"],
      ["ry", "ar", "ur", "or"],
      ["ir", "er", "ér", "èr"],
    ],
    complexGrid: [
      ["re", "rè", "rê", "ré"],
      ["ro", "ru", "ra", "ri"],
      ["ry", "ar", "ur", "or"],
      ["rar", "ror", "rir", "rur"],
    ],
    sentences: [
      "Riri tire la corde. Roro rit et court vers la rive avec la roue rouge.",
      "La roue de Riri roule. Roro la rattrape et rit très fort avec Riri.",
      "Rita arrive à la rive. Elle ramasse la rose rouge et rit avec Roro.",
    ],
  }),
  sound({
    id: "s",
    label: "s",
    simpleGrid: [
      ["se", "sè", "sê", "sé"],
      ["so", "su", "sa", "si"],
      ["sy", "as", "us", "os"],
      ["is", "es", "és", "ès"],
    ],
    complexGrid: [
      ["se", "sè", "sê", "sé"],
      ["so", "su", "sa", "si"],
      ["sy", "as", "us", "os"],
      ["sta", "sar", "sor", "sir"],
    ],
    sentences: [
      "Sasa sasse la sauce. Soso saute sur le sol et laisse la tasse au soleil.",
      "Soso pose sa tasse. Sasa verse la sauce et tous les deux sont sages.",
      "Susie dessine un soleil. Sasa le suit et s'assoit sous le saule, sans un son.",
    ],
  }),
  sound({
    id: "t",
    label: "t",
    simpleGrid: [
      ["te", "tè", "tê", "té"],
      ["to", "tu", "ta", "ti"],
      ["ty", "at", "ut", "ot"],
      ["it", "et", "ét", "èt"],
    ],
    complexGrid: [
      ["te", "tè", "tê", "té"],
      ["to", "tu", "ta", "ti"],
      ["ty", "at", "ut", "ot"],
      ["tru", "tar", "tor", "tir"],
    ],
    sentences: [
      "Toto tâte le gâteau. Tata le coupe et Toto goûte toute la tarte.",
      "Titi tape sur le toit. Toto l'arrête et tous les deux sont tout sages.",
      "Tata a une tasse. Toto met le thé dedans et Titi goûte tout de suite.",
    ],
  }),
  sound({
    id: "p",
    label: "p",
    simpleGrid: [
      ["pe", "pè", "pê", "pé"],
      ["po", "pu", "pa", "pi"],
      ["py", "ap", "up", "op"],
      ["ip", "ep", "ép", "èp"],
    ],
    complexGrid: [
      ["pe", "pè", "pê", "pé"],
      ["po", "pu", "pa", "pi"],
      ["py", "ap", "up", "op"],
      ["pru", "par", "por", "pir"],
    ],
    sentences: [
      "Papa pose le pain. Papi le coupe et Pipo prend une part, puis dit merci à papa.",
      "Pipo saute à pieds joints. Papa l'attrape par la cape et le porte au parc.",
      "La poule de Papi pond. Pipo prend l'œuf et le pose près du pain.",
    ],
  }),
  sound({
    id: "d",
    label: "d",
    simpleGrid: [
      ["de", "dè", "dê", "dé"],
      ["do", "du", "da", "di"],
      ["dy", "ad", "ud", "od"],
      ["id", "ed", "éd", "èd"],
    ],
    complexGrid: [
      ["de", "dè", "dê", "dé"],
      ["do", "du", "da", "di"],
      ["dy", "ad", "ud", "od"],
      ["dru", "dar", "dor", "dir"],
    ],
    sentences: [
      "Dada donne des dés à Dodo. Dodo dit merci à Dada et les deux dadas dansent.",
      "Dodo va dans le pré. Il donne du foin au dada de Dada et le dada dort.",
      "Dada a des dés. Dodo les demande, Dada les donne et Dodo rit.",
    ],
  }),
  sound({
    id: "n",
    label: "n",
    simpleGrid: [
      ["ne", "nè", "nê", "né"],
      ["no", "nu", "na", "ni"],
      ["ny", "an", "un", "on"],
      ["in", "en", "én", "èn"],
    ],
    complexGrid: [
      ["ne", "nè", "nê", "né"],
      ["no", "nu", "na", "ni"],
      ["ny", "an", "un", "on"],
      ["nar", "nor", "nir", "nur"],
    ],
    sentences: [
      "Nana a une nappe. Nono la tend et Nina met le pain au milieu de la nappe.",
      "Nono nage dans le lac. Nina l'appelle et tous les deux nagent vers la rive.",
      "Nina nomme les ânes. Nono en compte neuf et Nana les mène au pré.",
    ],
  }),
  sound({
    id: "f",
    label: "f",
    simpleGrid: [
      ["fe", "fè", "fê", "fé"],
      ["fo", "fu", "fa", "fi"],
      ["fy", "af", "uf", "of"],
      ["if", "ef", "éf", "èf"],
    ],
    complexGrid: [
      ["fe", "fè", "fê", "fé"],
      ["fo", "fu", "fa", "fi"],
      ["fy", "af", "uf", "of"],
      ["fru", "far", "for", "fir"],
    ],
    sentences: [
      "Fifi file le fil. Fafa le fixe à la fenêtre et le fil est bien fixé.",
      "La fée Fifi offre une fève. Fafa la met dans sa poche et fait une fête.",
      "Fafa souffle très fort. Le feu s'affole et Fifi ferme la fenêtre tout de suite.",
    ],
  }),
  sound({
    id: "v",
    label: "v",
    simpleGrid: [
      ["ve", "vè", "vê", "vé"],
      ["vo", "vu", "va", "vi"],
      ["vy", "av", "uv", "ov"],
      ["iv", "ev", "év", "èv"],
    ],
    complexGrid: [
      ["ve", "vè", "vê", "vé"],
      ["vo", "vu", "va", "vi"],
      ["vy", "av", "uv", "ov"],
      ["vru", "var", "vor", "vir"],
    ],
    sentences: [
      "Vivi va vers la rive. Vovo la voit et ils vont vite vers le bateau vert.",
      "Le vélo de Vivi va vite. Vovo le suit à vélo vers la villa du val.",
      "Vovo lave le verre vert. Vivi y verse de l'eau et le verre est propre.",
    ],
  }),
  sound({
    id: "b",
    label: "b",
    simpleGrid: [
      ["be", "bè", "bê", "bé"],
      ["bo", "bu", "ba", "bi"],
      ["by", "ab", "ub", "ob"],
      ["ib", "eb", "éb", "èb"],
    ],
    complexGrid: [
      ["be", "bè", "bê", "bé"],
      ["bo", "bu", "ba", "bi"],
      ["by", "ab", "ub", "ob"],
      ["bru", "bar", "bor", "bir"],
    ],
    sentences: [
      "Baba pose le bol. Bobo boit son lait et le bébé babille à côté.",
      "La balle de Bobo rebondit. Baba la brosse et la met dans le bac.",
      "Bébé a un bavoir blanc. Baba l'attache et Bobo lui donne le biberon.",
    ],
  }),
  sound({
    id: "c",
    label: "c",
    simpleGrid: [
      ["ce", "cè", "cê", "cé"],
      ["co", "cu", "ca", "ci"],
      ["cy", "ac", "uc", "oc"],
      ["ic", "ec", "éc", "èc"],
    ],
    complexGrid: [
      ["ce", "cè", "cê", "cé"],
      ["co", "cu", "ca", "ci"],
      ["cy", "ac", "uc", "oc"],
      ["cru", "car", "cor", "cir"],
    ],
    sentences: [
      "Coco compte ses cubes. Caro en cache un et Coco le cherche sous le canapé.",
      "La cane caquette près du canal. Coco la calme et Caro lui donne du grain.",
      "Coco a un cartable. Caro le porte et les deux copains courent vers la cour.",
    ],
  }),
  sound({
    id: "g",
    label: "g",
    simpleGrid: [
      ["ge", "gè", "gê", "gé"],
      ["go", "gu", "ga", "gi"],
      ["gy", "ag", "ug", "og"],
      ["ig", "eg", "ég", "èg"],
    ],
    complexGrid: [
      ["ge", "gè", "gê", "gé"],
      ["go", "gu", "ga", "gi"],
      ["gy", "ag", "ug", "og"],
      ["gru", "gar", "gor", "gir"],
    ],
    sentences: [
      "Gigi goûte le gâteau. Gogo le garde et le goût est vraiment très bon.",
      "Gogo galope dans le pré. Gigi le guide et les deux gagnent la ligne.",
      "La bague de Gigi brille. Gogo la garde bien et Gigi est très gaie.",
    ],
  }),
  sound({
    id: "j",
    label: "j",
    simpleGrid: [
      ["je", "jè", "jê", "jé"],
      ["jo", "ju", "ja", "ji"],
      ["jy", "aj", "uj", "oj"],
      ["ij", "ej", "éj", "èj"],
    ],
    complexGrid: [
      ["je", "jè", "jê", "jé"],
      ["jo", "ju", "ja", "ji"],
      ["jy", "aj", "uj", "oj"],
      ["jar", "jor", "jir", "jur"],
    ],
    sentences: [
      "Jojo a un jouet jaune. Juju le jette et Jojo le rattrape déjà avec joie.",
      "Jojo range ses jouets. Juju l'aide et le jouet jaune est déjà dans le bac.",
      "Juju joue à la balle. Jojo saute et Juju la jette vers Jojo.",
    ],
  }),
  sound({
    id: "ch",
    label: "ch",
    simpleGrid: [
      ["che", "chè", "chê", "ché"],
      ["cho", "chu", "cha", "chi"],
      ["chy", "ach", "uch", "och"],
      ["ich", "ech", "éch", "èch"],
    ],
    complexGrid: [
      ["che", "chè", "chê", "ché"],
      ["cho", "chu", "cha", "chi"],
      ["chy", "ach", "uch", "och"],
      ["char", "chor", "chir", "chur"],
    ],
    sentences: [
      "Chacha cherche son chat. Le chat se cache sous la chaise et Chacha le touche.",
      "Choco chauffe le chocolat. Chacha le mélange et chacun a une tasse chaude.",
      "Le chien de Chacha marche. Il cherche sa laisse et Chacha le suit sur le chemin.",
    ],
  }),
];

const BY_ID = new Map(LECTURE_SOUNDS.map((item) => [item.id, item]));

export function getLectureSound(id: string): LectureSound {
  const soundItem = BY_ID.get(id);
  if (!soundItem) {
    throw new FicheError("Ce son n'est pas encore dans le programme.");
  }
  return soundItem;
}

export function assertLectureSounds(sounds: readonly LectureSound[] = LECTURE_SOUNDS): void {
  const ids = new Set<string>();
  for (const item of sounds) {
    if (ids.has(item.id)) {
      throw new FicheError(`Lecture: son en double (${item.id}).`);
    }
    ids.add(item.id);
    sound(item);
  }
  const expected = ["d", "l", "m", "r", "s", "t", "p", "n", "f", "v", "b", "c"];
  for (const id of expected) {
    if (!ids.has(id)) {
      throw new FicheError(`Lecture: le son ${id} manque.`);
    }
  }
}

assertLectureSounds();
