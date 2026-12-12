import assert from "node:assert/strict";
import test from "node:test";

import { atelierFicheEntitlements } from "../../lib/fiches/access";
import { generateLectureSheet } from "../../lib/lecture/generate";
import { buildLecturePdf } from "../../lib/lecture/pdf";
import {
  isGridWord,
  markGridCell,
  markSentence,
  markSilentLetters,
  SILENT_LETTER_COLOR,
  SILENT_LETTER_STYLE,
  silentMask,
} from "../../lib/lecture/silent-letters";
import { LECTURE_SOUNDS } from "../../lib/lecture/sounds";

/** Montre les lettres muettes entre crochets : « pla[t] ». */
function show(text: string): string {
  return markSilentLetters(text)
    .map((chunk) => (chunk.silent ? "[" + chunk.text + "]" : chunk.text))
    .join("");
}

const VOWELS = "aeiouyàâäéèêëîïôöùûüœæ";

test("les consonnes muettes finales sont grisées", () => {
  const cases: Record<string, string> = {
    plat: "pla[t]",
    prêt: "prê[t]",
    écrit: "écri[t]",
    éclat: "écla[t]",
    chat: "cha[t]",
    lit: "li[t]",
    met: "me[t]",
    rit: "ri[t]",
    dit: "di[t]",
    petit: "peti[t]",
    chocolat: "chocola[t]",
    toit: "toi[t]",
    tout: "tou[t]",
    fort: "for[t]",
    vert: "ver[t]",
    court: "cour[t]",
    drap: "dra[p]",
    loup: "lou[p]",
    trop: "tro[p]",
    gris: "gri[s]",
    assis: "assi[s]",
    pas: "pa[s]",
    dans: "dan[s]",
    sans: "san[s]",
    mais: "mai[s]",
    très: "trè[s]",
    près: "prè[s]",
    les: "le[s]",
    des: "de[s]",
    ses: "se[s]",
    mes: "me[s]",
    tes: "te[s]",
    ces: "ce[s]",
    ils: "il[s]",
    elles: "elle[s]",
    deux: "deu[x]",
    voix: "voi[x]",
    nez: "ne[z]",
    chez: "che[z]",
    riz: "ri[z]",
    pied: "pie[d]",
    grand: "gran[d]",
    prend: "pren[d]",
    long: "lon[g]",
    sang: "san[g]",
    blanc: "blan[c]",
    porc: "por[c]",
    et: "e[t]",
    est: "e[st]",
    es: "e[s]",
    plats: "pla[ts]",
    pieds: "pie[ds]",
    joints: "join[ts]",
    temps: "tem[ps]",
    compte: "com[p]te",
    sept: "se[p]t",
    manger: "mange[r]",
    cahier: "ca[h]ie[r]",
    gentil: "genti[l]",
  };
  for (const [word, expected] of Object.entries(cases)) {
    assert.equal(show(word), expected, word);
  }
});

test("les consonnes finales prononcées restent noires", () => {
  for (const word of [
    "avril",
    "club",
    "sac",
    "lac",
    "bac",
    "bol",
    "sol",
    "fil",
    "mer",
    "sur",
    "par",
    "parc",
    "pour",
    "jour",
    "cour",
    "fleur",
    "chef",
    "bus",
    "ours",
    "plus",
    "gaz",
    "sud",
    "net",
    "stop",
    "clip",
    "six",
    "il",
    "elle",
    "avec",
    "neuf",
    "oeuf",
    "papa",
  ]) {
    assert.equal(show(word), word, word);
  }
});

test("le h muet est grisé, jamais celui de ch ni de ph", () => {
  // Le h de « huit » est muet, mais son t se prononce.
  assert.equal(show("huit"), "[h]uit");
  assert.equal(show("Théo"), "T[h]éo");
  assert.equal(show("thé"), "t[h]é");
  assert.equal(show("hibou"), "[h]ibou");
  assert.equal(show("herbe"), "[h]erbe");
  assert.equal(show("homme"), "[h]omme");
  assert.equal(show("heure"), "[h]eure");
  assert.equal(show("hiver"), "[h]iver");
  assert.equal(show("cahier"), "ca[h]ie[r]");
  for (const word of [
    "chat",
    "chèvre",
    "cloche",
    "flèche",
    "marche",
    "cherche",
    "chocolat",
    "chien",
    "chemin",
    "chaise",
    "photo",
    "éléphant",
    "phrase",
    "pharmacie",
  ]) {
    assert.ok(!show(word).includes("[h]"), word + " : le h de ch ou ph reste noir");
    assert.ok(!/c\[h\]|p\[h\]/.test(show(word)), word);
  }
});

test("liaison et trait d'union : la lettre n'est pas grisée", () => {
  assert.equal(show("dit-il"), "dit-il");
  assert.equal(show("est-ce"), "est-ce");
});

test("« tous » est muet devant un déterminant, prononcé sinon", () => {
  assert.equal(show("tous les deux"), "tou[s] le[s] deu[x]");
  assert.equal(show("ils sont tous là"), "il[s] son[t] tous là");
});

test("les verbes en -ent grisent n et t, jamais le e", () => {
  assert.equal(show("dansent"), "danse[nt]");
  assert.equal(show("nagent"), "nage[nt]");
  assert.equal(show("gagnent"), "gagne[nt]");
  assert.equal(show("courent"), "coure[nt]");
});

test("le e final et les autres voyelles ne sont jamais grisés", () => {
  for (const word of ["table", "livre", "chèvre", "règle", "sable", "classe", "lettre", "tigre"]) {
    assert.equal(show(word), word, word);
  }
  const texts = [
    ...LECTURE_SOUNDS.flatMap((sound) => [
      ...sound.sentences,
      ...sound.simpleGrid.flat(),
      ...sound.complexGrid.flat(),
    ]),
    "Il a un hibou, de l'herbe et un cahier. Le temps est beau.",
  ];
  for (const text of texts) {
    const chars = Array.from(text);
    const mask = silentMask(text);
    assert.equal(mask.length, chars.length);
    chars.forEach((char, index) => {
      if (!mask[index]) return;
      const lower = char.toLocaleLowerCase("fr-FR");
      // Le h de « cahier » ou de « Théo » est une consonne : seules les voyelles sont interdites.
      assert.ok(!VOWELS.includes(lower), "voyelle grisée dans « " + text + " » : " + char);
    });
  }
});

test("les syllabes d'entrainement ne sont jamais grisées", () => {
  for (const sound of LECTURE_SOUNDS) {
    for (const grid of [sound.simpleGrid, sound.complexGrid]) {
      grid.forEach((row, rowIndex) => {
        for (const cell of row) {
          const chunks = markGridCell(cell);
          const isRealWordRow =
            sound.group !== "consonnes" && grid === sound.complexGrid && rowIndex === 3;
          if (!isRealWordRow) {
            assert.deepEqual(chunks, [{ text: cell, silent: false }], sound.id + " : " + cell);
          }
        }
      });
    }
  }
  for (const syllable of [
    "vra",
    "vralé",
    "blê",
    "vrav",
    "plama",
    "et",
    "it",
    "as",
    "us",
    "ét",
    "lou",
    "pon",
    "ront",
    "moula",
    "eaux",
    "ont",
    "gnalé",
    "phê",
  ]) {
    assert.equal(isGridWord(syllable), false, syllable);
  }
});

test("les mots de la ligne 4 Premium des groupes sont grisés comme attendu", () => {
  const expected: Record<string, string[]> = {
    bl: ["table", "sable", "fable", "cartable"],
    cl: ["cloche", "classe", "écla[t]", "club"],
    fl: ["flèche", "trèfle", "flûte", "flamme"],
    gl: ["globe", "règle", "glace", "église"],
    pl: ["plume", "pla[t]", "plage", "place"],
    br: ["arbre", "abri", "brosse", "brave"],
    cr: ["crabe", "crème", "sucre", "écri[t]"],
    dr: ["dra[p]", "drôle", "cadre", "drame"],
    fr: ["frère", "frite", "coffre", "chiffre"],
    gr: ["tigre", "grotte", "griffe", "gri[s]"],
    pr: ["prune", "prê[t]", "prè[s]", "propre"],
    tr: ["métro", "litre", "vitre", "lettre"],
    vr: ["livre", "lèvre", "chèvre", "avril"],
  };
  for (const [id, words] of Object.entries(expected)) {
    const sound = LECTURE_SOUNDS.find((item) => item.id === id);
    assert.ok(sound, id);
    const shown = (sound.complexGrid[3] ?? []).map((cell) =>
      markGridCell(cell)
        .map((chunk) => (chunk.silent ? "[" + chunk.text + "]" : chunk.text))
        .join(""),
    );
    assert.deepEqual(shown, words, id);
  }
});

// Chaque phrase de chaque son du programme, relue à la main : zéro faux positif, zéro oubli.
const GOLDEN_SENTENCES: readonly string[] = [
  "Lola li[t] le livre de Léo. Le lou[p] de Lola lèche le lai[t] sur le li[t].",
  "Léo allume la lampe. Lola lave la peluche du lou[p] e[t] la pose là, sur le li[t].",
  "Le lou[p] de Léa a faim. Lola lui donne du lai[t] e[t] le lou[p] le lèche.",
  "Maman me[t] la main sur Mila. Mila mange une mûre e[t] di[t] merci à maman.",
  "Mila aime le miel. Maman me[t] le miel dan[s] le bol de Mila e[t] elle le mange.",
  "Mila me[t] se[s] mitaine[s]. Emma l'aide e[t] maman le[s] emmène toute[s] le[s] deu[x] à la mer.",
  "Rémi tire la corde. Rita ri[t] e[t] cour[t] ver[s] la rive avec la roue rouge.",
  "La roue de Rémi roule. Rita la rattrape e[t] ri[t] trè[s] for[t] avec Rémi.",
  "Rita arrive à la rive. Elle ramasse la rose rouge e[t] ri[t] avec Rémi.",
  "Sami verse la sauce. Lola saute sur le sol e[t] laisse la tasse au soleil.",
  "Sami pose sa tasse. Lola verse la sauce e[t] tou[s] le[s] deu[x] son[t] sage[s].",
  "Lola dessine un soleil. Sami le sui[t] e[t] s'assoi[t] sou[s] le saule, san[s] un son.",
  "Tom touche le gâteau. Léa le coupe e[t] Tom goûte toute la tarte.",
  "T[h]éo tape dan[s] se[s] main[s]. Tom l'arrête e[t] tou[s] le[s] deu[x] son[t] tou[t] sage[s].",
  "Léa a une tasse. Tom me[t] le t[h]é dedan[s] e[t] T[h]éo goûte tou[t] de suite.",
  "Papa pose le pain. Papi le coupe e[t] Léo pren[d] une par[t], pui[s] di[t] merci à papa.",
  "Léo saute à pie[ds] join[ts]. Papa l'attrape par la cape e[t] le porte au parc.",
  "La poule de Papi pon[d]. Léo pren[d] l'œuf e[t] le pose prè[s] du pain.",
  "Léa donne de[s] dé[s] à Noé. Noé di[t] merci à Léa e[t] le[s] deu[x] ami[s] danse[nt].",
  "Noé va dan[s] le pré. Il donne du foin au cheval de Léa e[t] le cheval dor[t].",
  "Léa a de[s] dé[s]. Noé le[s] demande, Léa le[s] donne e[t] Noé ri[t].",
  "Nina a une nappe. Noé la ten[d] e[t] Léa me[t] le pain au milieu de la nappe.",
  "Noé nage dan[s] le lac. Nina l'appelle e[t] tou[s] le[s] deu[x] nage[nt] ver[s] la rive.",
  "Nina nomme le[s] âne[s]. Noé en com[p]te neuf e[t] Léa le[s] mène au pré.",
  "Emma pren[d] le fil. Léo le fixe à la fenêtre e[t] le fil e[st] bien fixé.",
  "La fée de Léa offre une fleur. Emma la me[t] dan[s] sa poche e[t] fai[t] une fête.",
  "Léo souffle trè[s] for[t] sur le feu. Emma ferme la fenêtre tou[t] de suite.",
  "Léa va ver[s] la rive. Tom la voi[t] e[t] il[s] von[t] vite ver[s] le bateau ver[t].",
  "Le vélo de Léa va vite. Tom la sui[t] à vélo ver[s] la villa.",
  "Tom lave le verre ver[t]. Léa y verse de l'eau e[t] le verre e[st] propre.",
  "Léa pose le bol. Jule[s] boi[t] son lai[t] e[t] le bébé babille à côté.",
  "La balle de Jule[s] rebondi[t]. Léa la brosse e[t] la me[t] dan[s] le bac.",
  "Le bébé a un bavoir blan[c]. Léa l'attache e[t] Jule[s] lui donne le biberon.",
  "Léo com[p]te se[s] cube[s]. Nina en cache un e[t] Léo le cherche sou[s] le canapé.",
  "La cane marche prè[s] du canal. Léo la calme e[t] Nina lui donne du grain.",
  "Léo a un cartable. Nina le porte e[t] le[s] deu[x] copain[s] coure[nt] ver[s] la cour.",
  "Jule[s] goûte le gâteau. Léo le garde e[t] le goû[t] e[st] vraimen[t] trè[s] bon.",
  "Le cheval galope dan[s] le pré. Jule[s] le guide e[t] le[s] deu[x] gagne[nt] la course.",
  "La bague de Nina brille. Jule[s] la garde bien e[t] Nina e[st] trè[s] gaie.",
  "Jule[s] a un joue[t] jaune. Nina le jette e[t] Jule[s] le rattrape déjà avec joie.",
  "Jule[s] range se[s] joue[ts]. Nina l'aide e[t] le joue[t] jaune e[st] déjà dan[s] le bac.",
  "Nina joue à la balle. Jule[s] saute e[t] Nina la jette ver[s] Jule[s].",
  "Nina cherche son cha[t]. Le cha[t] se cache sou[s] la chaise e[t] Nina le touche.",
  "Léo chauffe le chocola[t]. Nina le mélange e[t] chacun a une tasse chaude.",
  "Le chien de Nina marche. Il cherche sa laisse e[t] Nina le sui[t] sur le chemin.",
  "Léo pose le cartable de Mila sur la table.",
  "Sami li[t] une fable à Nina assi[s] sur le sable.",
  "Lola ramasse du sable e[t] le pose sur la table de T[h]éo.",
  "La cloche de la classe sonne e[t] Sami arrive vite.",
  "Nina a perdu sa clé, Léo la cherche sur la table.",
  "Rémi tape sur la cloche avec une règle e[t] Lola ri[t].",
  "Sami tire une flèche sur la cible de Léo.",
  "Nina ramasse le trèfle prè[s] du pré avec Lola.",
  "Mila a une flûte rose e[t] Léo a une flèche dorée.",
  "Mila pose le globe sur la table de Rémi.",
  "Sami glisse sur la glace prè[s] de Nina.",
  "Léo dessine la règle e[t] le globe de T[h]éo sur la table.",
  "La plume de Mila e[st] posée sur le pla[t] de Léo.",
  "Sami plie la nappe e[t] la pose sur la table.",
  "Nina va à la plage avec Lola e[t] Rémi.",
  "L'arbre de Léo e[st] prè[s] de l'abri de Mila.",
  "Mila brosse le cha[t] de Sami prè[s] de la table.",
  "Rémi di[t] bravo à Lola, elle a la robe rose.",
  "Le crabe de Léo marche sur le sable de la plage.",
  "Mila écri[t] sur la table avec une plume rose.",
  "Sami me[t] la crème e[t] le sucre sur la table de Lola.",
  "Le dra[p] de Mila e[st] posé sur le li[t] de Léo.",
  "Rémi pose le cadre sur la table de la classe.",
  "Sami e[st] drôle e[t] Lola ri[t] avec T[h]éo à la récré.",
  "Nina a une frite e[t] Léo a une pomme.",
  "Le frère de Sami ramasse le coffre de Léo.",
  "Lola a vu le frère de Rémi prè[s] de la gare.",
  "La grotte du tigre e[st] prè[s] de l'arbre de Léo.",
  "Le tigre de Mila a une griffe sur la patte.",
  "Léo a le cha[t] gri[s] de Nina prè[s] de la table.",
  "Mila e[st] prête e[t] Léo e[st] prê[t], prè[s] du pré.",
  "Nina lave la prune e[t] la pose sur la table de Sami.",
  "Le pré e[st] prè[s] de l'arbre e[t] T[h]éo y va avec Lola.",
  "Le métro de Mila passe prè[s] de la gare de Léo.",
  "Nina a une vitre rose e[t] Sami a une lettre.",
  "T[h]éo écri[t] la lettre de Mila sur la table.",
  "Mila li[t] le livre de Sami sur la table.",
  "La chèvre de Nina e[st] prè[s] de l'arbre avec Léo.",
  "T[h]éo a la lèvre rose e[t] Mila la regarde.",
  "Lola joue avec la boule rouge de Léo sur la route.",
  "La poule de Mila cour[t] ver[s] la roue de Rémi.",
  "Nina trouve une poule rousse sou[s] la table de Léa.",
  "Mon ballon ron[d] roule sur le pon[t] e[t] Léo cour[t] ver[s] Tom.",
  "Mila donne un bonbon à Léo, Léo di[t] merci e[t] il e[st] bon.",
  "T[h]éo pose un melon ron[d] sur le balcon de Mila.",
  "Maman range la lampe de Léo dan[s] la chambre de Léa.",
  "Ma tante lance un gran[d] ballon rouge à Tom.",
  "Sami plante un arbre dan[s] le sable e[t] Nina danse sur le ban[c].",
  "Le ven[t] pousse la tente de Léo ver[s] la rive.",
  "Mila pren[d] la tente e[t] Tom pren[d] la corde.",
  "Emma entre dan[s] la tente avec Léo e[t] Sami.",
  "Le lapin de Mila cour[t] dan[s] le jardin de Léo.",
  "Nina ramasse un peti[t] moulin rose sur le chemin de Tom.",
  "Le matin, Léo donne un câlin à Mila e[t] à son lapin.",
  "Le roi de Léo a une étoile rose sur son toi[t].",
  "Moi, je voi[s] la poire de Lola sur la table.",
  "Nina voi[t] la voiture de Tom e[t] Tom voi[t] la moto de Léa.",
  "Mila a une auto jaune e[t] Léo a une moto verte.",
  "Nina saute sur le sable chau[d] avec Sami e[t] Lola.",
  "Rémi pose la salade sur la table, à gauche de T[h]éo.",
  "Léo lave le bateau de Mila avec de l'eau.",
  "Nina a un beau chapeau e[t] Lola a un beau gâteau.",
  "Sami verse de l'eau dan[s] le seau de Léa.",
  "Mila a deu[x] fleur[s] bleue[s] dan[s] le jardin de Léo.",
  "Léo a peur du feu e[t] Nina reste prè[s] de Léo.",
  "Jule[s] a neuf jeu[x] bleu[s] sur la table de T[h]éo.",
  "Léo boi[t] du lai[t] dan[s] la maison de Mila.",
  "Lola aime la glace à la fraise e[t] T[h]éo aime le chocola[t].",
  "Nina pren[d] le balai e[t] balaie la maison de Mila.",
  "Il neige sur la maison de Léo e[t] sur le toi[t] de Mila.",
  "La reine porte une robe beige e[t] Léo porte un manteau.",
  "Léa a vu une baleine bleue prè[s] de la plage.",
  "Léo grimpe sur la montagne avec Mila e[t] Noé.",
  "L'agneau de Nina mange l'[h]erbe prè[s] de la vigne.",
  "Tom trace une ligne droite e[t] Léo signe son nom.",
  "Léo pren[d] une photo de l'éléphan[t] de Mila.",
  "Nina a un dauphin rose e[t] un éléphan[t] bleu sur sa photo.",
  "Le phare e[st] prè[s] de la plage e[t] Tom regarde la mer.",
];

test("toutes les phrases du programme sont grisées exactement comme prévu", () => {
  const sentences = LECTURE_SOUNDS.flatMap((sound) => sound.sentences);
  assert.equal(sentences.length, GOLDEN_SENTENCES.length);
  sentences.forEach((sentence, index) => {
    assert.equal(show(sentence), GOLDEN_SENTENCES[index], sentence);
  });
});

test("l'aperçu et le PDF partagent le même gris clair", () => {
  assert.equal(SILENT_LETTER_COLOR, "#94a3b8");
  assert.equal(SILENT_LETTER_STYLE.color, "#94a3b8");
  assert.equal(SILENT_LETTER_STYLE.WebkitPrintColorAdjust, "exact");
  assert.equal(SILENT_LETTER_STYLE.printColorAdjust, "exact");
});

test("markSentence garde le soulignement du corrigé et le gris ensemble", () => {
  const chunks = markSentence("Le plat de Théo.", "pl", { underline: true, silent: true });
  assert.equal(chunks.map((chunk) => chunk.text).join(""), "Le plat de Théo.");
  const plat = chunks.filter((chunk) => chunk.hit).map((chunk) => chunk.text);
  assert.deepEqual(plat, ["pl"]);
  assert.deepEqual(
    chunks.filter((chunk) => chunk.silent).map((chunk) => chunk.text),
    ["t", "h"],
  );
  const plain = markSentence("Le plat de Théo.", "pl", { underline: false, silent: false });
  assert.deepEqual(plain, [{ text: "Le plat de Théo.", hit: false, silent: false }]);
});

test("la fiche grise les lettres muettes par défaut et on peut le couper", () => {
  const base = { templateId: "syllabes-simples", soundId: "pl", seed: 1 };
  assert.equal(generateLectureSheet(base).showSilentLetters, true);
  assert.equal(
    generateLectureSheet({ ...base, showSilentLetters: false }).showSilentLetters,
    false,
  );
});

test("le PDF dessine les lettres muettes en gris seulement quand l'option est active", () => {
  const sheet = generateLectureSheet({
    templateId: "syllabes-complexes",
    soundId: "pl",
    seed: 1,
    entitlements: atelierFicheEntitlements(true),
  });
  const decode = (bytes: ArrayBuffer) =>
    new TextDecoder("latin1" as "utf-8").decode(new Uint8Array(bytes));
  // #94a3b8 = 148 163 184 sur 255.
  const grey = /0\.58\d* 0\.639\d* 0\.72\d* rg/;
  for (const variant of ["eleve", "corrige"] as const) {
    assert.ok(grey.test(decode(buildLecturePdf(sheet, variant))), variant + " : gris attendu");
    assert.ok(
      !grey.test(decode(buildLecturePdf({ ...sheet, showSilentLetters: false }, variant))),
      variant + " : pas de gris quand l'option est coupée",
    );
  }
});
