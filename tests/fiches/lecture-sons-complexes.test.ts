import assert from "node:assert/strict";
import test from "node:test";

import { atelierFicheEntitlements } from "../../lib/fiches/access";
import { splitWords } from "../../lib/lecture/decodable";
import { generateLectureSheet } from "../../lib/lecture/generate";
import { markSound } from "../../lib/lecture/mark-sound";
import { buildLecturePdf } from "../../lib/lecture/pdf";
import { markGridCell, markSentence, silentMask } from "../../lib/lecture/silent-letters";
import { LECTURE_SOUND_GROUPS, LECTURE_SOUNDS } from "../../lib/lecture/sounds";

const COMPLEX_IDS = ["ou", "on", "an", "en", "in", "oi", "au", "eau", "eu", "ai", "ei", "gn", "ph"];
const COMPLEX = LECTURE_SOUNDS.filter((sound) => sound.group === "complexes");

const NAMES = [
  "Léo",
  "Mila",
  "Sami",
  "Nina",
  "Lola",
  "Rémi",
  "Théo",
  "Léa",
  "Tom",
  "Noé",
  "Emma",
  "Jules",
];

/** Montre le son souligné entre chevrons : « l<ou>p ». */
function marked(text: string, soundId: string): string {
  return markSound(text, soundId)
    .map((chunk) => (chunk.hit ? "<" + chunk.text + ">" : chunk.text))
    .join("");
}

/** Montre les lettres muettes entre crochets : « lou[p] ». */
function silent(text: string): string {
  const chars = Array.from(text);
  const mask = silentMask(text);
  return chars.map((char, index) => (mask[index] ? "[" + char + "]" : char)).join("");
}

function hasSound(text: string, soundId: string): boolean {
  return markSound(text, soundId).some((chunk) => chunk.hit);
}

test("le sélecteur affiche un groupe « Sons complexes » après les groupes de consonnes", () => {
  assert.deepEqual(
    LECTURE_SOUND_GROUPS.map((group) => group.id),
    ["consonnes", "groupes", "complexes"],
  );
  assert.equal(LECTURE_SOUND_GROUPS[2]?.label, "Sons complexes");
  assert.deepEqual(
    COMPLEX.map((sound) => sound.id),
    COMPLEX_IDS,
  );
  for (const sound of COMPLEX) assert.equal(sound.label, sound.id);
});

test("chaque son complexe a deux grilles 4 x 4 propres et 3 phrases", () => {
  for (const sound of COMPLEX) {
    for (const templateId of ["syllabes-simples", "syllabes-complexes"]) {
      const sheet = generateLectureSheet({
        templateId,
        soundId: sound.id,
        seed: 1,
        entitlements: atelierFicheEntitlements(true),
      });
      assert.equal(sheet.grid.length, 4, sound.id);
      for (const row of sheet.grid) {
        assert.equal(row.length, 4, sound.id);
        for (const cell of row) assert.ok(cell.trim().length > 0, sound.id + ": case vide");
      }
      assert.equal(sheet.soundLabel, sound.id);
    }
    // Les 16 cases de la grille simple sont toutes différentes.
    assert.equal(new Set(sound.simpleGrid.flat()).size, 16, sound.id + ": doublon");
    assert.equal(sound.sentences.length, 3, sound.id);
    assert.equal(new Set(sound.sentences).size, 3, sound.id);
  }
});

test("la grille simple de chaque son complexe est faite de syllabes avec le son", () => {
  for (const sound of COMPLEX) {
    const withSound = sound.simpleGrid.flat().filter((cell) => hasSound(cell, sound.id));
    // gn et ph sont écrits avec des voyelles avant ou après, les autres sons ont au moins 13 cases.
    assert.ok(withSound.length >= 12, sound.id + ": " + withSound.length + " cases avec le son");
    // Aucune syllabe absurde en « y » ni en « k », « w », « z ».
    for (const cell of sound.simpleGrid.flat()) {
      assert.ok(
        !/[ykwzx]/.test(cell) || cell === "eux" || cell === "beaux" || cell === "eaux",
        cell,
      );
    }
  }
});

test("la ligne 4 Premium est faite de 4 vrais mots avec le son", () => {
  for (const sound of COMPLEX) {
    const words = sound.complexGrid[3] ?? [];
    assert.equal(new Set(words).size, 4, sound.id + ": mots en double");
    for (const word of words) {
      assert.ok(hasSound(word, sound.id), sound.id + ": « " + word + " » n'a pas le son");
      assert.ok(word.length >= sound.id.length, sound.id + ": « " + word + " » est trop court");
      assert.ok(word.length <= 8, sound.id + ": « " + word + " » est trop long pour la case");
    }
  }
});

test("les mots de la ligne 4 des sons complexes sont ceux annoncés", () => {
  const expected: Record<string, string[]> = {
    ou: ["loup", "roue", "poule", "boule"],
    on: ["pont", "rond", "ballon", "mouton"],
    an: ["maman", "lampe", "ruban", "grand"],
    en: ["dent", "vent", "tente", "enfant"],
    in: ["lapin", "moulin", "jardin", "câlin"],
    oi: ["roi", "poire", "toit", "étoile"],
    au: ["jaune", "auto", "chaud", "gauche"],
    eau: ["eau", "gâteau", "bateau", "chapeau"],
    eu: ["bleu", "fleur", "deux", "heure"],
    ai: ["lait", "balai", "maison", "jamais"],
    ei: ["neige", "reine", "baleine", "pleine"],
    gn: ["montagne", "ligne", "signe", "agneau"],
    ph: ["photo", "phare", "éléphant", "dauphin"],
  };
  for (const sound of COMPLEX) {
    assert.deepEqual(sound.complexGrid[3], expected[sound.id], sound.id);
  }
});

test("chaque phrase d'un son complexe a le son, des prénoms de la classe et finit par un point", () => {
  for (const sound of COMPLEX) {
    for (const sentence of sound.sentences) {
      assert.ok(hasSound(sentence, sound.id), sound.id + ": pas de son dans « " + sentence + " »");
      assert.ok(
        NAMES.some((name) => sentence.includes(name)),
        sound.id + ": pas de prénom dans « " + sentence + " »",
      );
      assert.match(sentence, /[.!?]$/);
      assert.equal(sentence.includes("  "), false);
    }
  }
});

test("aucun tiret long ni demi-cadratin dans les sons complexes", () => {
  for (const sound of COMPLEX) {
    const all = [...sound.simpleGrid.flat(), ...sound.complexGrid.flat(), ...sound.sentences];
    for (const text of all) assert.ok(!/[\u2013\u2014]/.test(text), sound.id + ": " + text);
  }
});

test("un son complexe ne demande jamais un son qui vient plus tard dans le programme", () => {
  const generic = ["ui", "ez", "ill", "oin", "qu", "z", "k", "w", "œ", "æ"];
  COMPLEX.forEach((sound, position) => {
    const later = COMPLEX_IDS.slice(position + 1);
    const texts = [...sound.simpleGrid.flat(), ...(sound.complexGrid[3] ?? []), ...sound.sentences];
    for (const text of texts) {
      for (const laterId of later) {
        assert.ok(
          !hasSound(text, laterId),
          sound.id + " : « " + text + " » demande le son " + laterId,
        );
      }
    }
    for (const text of [...(sound.complexGrid[3] ?? []), ...sound.sentences]) {
      for (const word of splitWords(text)) {
        const lower = word.toLocaleLowerCase("fr-FR");
        for (const grapheme of generic) {
          // « maison » se lit avec un s doux, mais on s'interdit la lettre z.
          assert.ok(
            !lower.includes(grapheme),
            sound.id + " : « " + word + " » contient " + grapheme,
          );
        }
        // Le x muet du pluriel est accepté dans « deux » et « jeux » seulement.
        if (lower.includes("x")) assert.ok(["deux", "jeux"].includes(lower), word);
      }
    }
  });
});

test("le corrigé souligne les sons nasals en entier, jamais n ou m d'une autre lettre", () => {
  assert.equal(marked("Un pont rond et un ballon.", "on"), "Un p<on>t r<on>d et un ball<on>.");
  assert.equal(
    marked("La bombe de Tom donne un bonbon.", "on"),
    "La b<om>be de Tom donne un b<on>b<on>.",
  );
  assert.equal(marked("Maman range sa lampe.", "an"), "Mam<an> r<an>ge sa l<am>pe.");
  assert.equal(marked("Anne a une ânesse.", "an"), "Anne a une ânesse.");
  assert.equal(marked("Un enfant dans la tente.", "en"), "Un <en>fant dans la t<en>te.");
  assert.equal(marked("Un chien et un bien.", "en"), "Un chien et un bien.");
  assert.equal(marked("Un lapin et une image.", "in"), "Un lap<in> et une image.");
  assert.equal(marked("Un pain, du vin et un timbre.", "in"), "Un pain, du v<in> et un t<im>bre.");
  assert.equal(marked("Tom aime la lune.", "an"), "Tom aime la lune.");
});

test("le corrigé garde oi, au, eau, ai et ei séparés de leurs nasales et de eau", () => {
  assert.equal(marked("Le roi voit la voiture.", "oi"), "Le r<oi> v<oi>t la v<oi>ture.");
  assert.equal(marked("Il est loin du coin.", "oi"), "Il est loin du coin.");
  assert.equal(marked("Un auto jaune et un gâteau.", "au"), "Un <au>to j<au>ne et un gâteau.");
  assert.equal(marked("Un auto jaune et un gâteau.", "eau"), "Un auto jaune et un gât<eau>.");
  assert.equal(marked("Le lait de la maison.", "ai"), "Le l<ai>t de la m<ai>son.");
  assert.equal(
    marked("Du pain, de la faim et il aime.", "ai"),
    "Du pain, de la faim et il <ai>me.",
  );
  assert.equal(marked("La reine a plein de neige.", "ei"), "La r<ei>ne a plein de n<ei>ge.");
  assert.equal(marked("Un bleu, deux feux.", "eu"), "Un bl<eu>, d<eu>x f<eu>x.");
  assert.equal(marked("La montagne et la ligne.", "gn"), "La monta<gn>e et la li<gn>e.");
  assert.equal(marked("Une photo d'éléphant.", "ph"), "Une <ph>oto d'élé<ph>ant.");
  assert.equal(marked("LOUP et Loup", "ou"), "L<OU>P et L<ou>p");
});

test("le corrigé et le gris des lettres muettes se superposent sur un son complexe", () => {
  const chunks = markSentence("Le lapin court sur le pont.", "on", {
    underline: true,
    silent: true,
  });
  assert.equal(chunks.map((chunk) => chunk.text).join(""), "Le lapin court sur le pont.");
  assert.deepEqual(
    chunks.filter((chunk) => chunk.hit).map((chunk) => chunk.text),
    ["on"],
  );
  assert.deepEqual(
    chunks.filter((chunk) => chunk.silent).map((chunk) => chunk.text),
    ["t", "t"],
  );
});

test("les mots de la ligne 4 des sons complexes ont leurs lettres muettes grisées", () => {
  const expected: Record<string, string[]> = {
    ou: ["lou[p]", "roue", "poule", "boule"],
    on: ["pon[t]", "ron[d]", "ballon", "mouton"],
    an: ["maman", "lampe", "ruban", "gran[d]"],
    en: ["den[t]", "ven[t]", "tente", "enfan[t]"],
    in: ["lapin", "moulin", "jardin", "câlin"],
    oi: ["roi", "poire", "toi[t]", "étoile"],
    au: ["jaune", "auto", "chau[d]", "gauche"],
    eau: ["eau", "gâteau", "bateau", "chapeau"],
    eu: ["bleu", "fleur", "deu[x]", "[h]eure"],
    ai: ["lai[t]", "balai", "maison", "jamai[s]"],
    ei: ["neige", "reine", "baleine", "pleine"],
    gn: ["montagne", "ligne", "signe", "agneau"],
    ph: ["photo", "phare", "éléphan[t]", "dauphin"],
  };
  for (const sound of COMPLEX) {
    const shown = (sound.complexGrid[3] ?? []).map((cell) =>
      markGridCell(cell)
        .map((chunk) => (chunk.silent ? "[" + chunk.text + "]" : chunk.text))
        .join(""),
    );
    assert.deepEqual(shown, expected[sound.id], sound.id);
  }
});

test("zéro lettre muette oubliée ou en trop : les n, m et le h de ph restent noirs", () => {
  const texts = COMPLEX.flatMap((sound) => [...(sound.complexGrid[3] ?? []), ...sound.sentences]);
  for (const text of texts) {
    const chars = Array.from(text);
    const mask = silentMask(text);
    chars.forEach((char, index) => {
      if (!mask[index]) return;
      const lower = char.toLocaleLowerCase("fr-FR");
      const shown = silent(text);
      // Les n et m des nasales ne sont jamais grisés (aucun verbe en -ent dans ces textes).
      assert.ok(lower !== "n" && lower !== "m", "n ou m grisé dans « " + shown + " »");
      if (lower === "h") {
        const before = (chars[index - 1] ?? "").toLocaleLowerCase("fr-FR");
        assert.ok(!"cps".includes(before) || before === "", "h de ch, ph ou sh grisé : " + shown);
      }
    });
  }
  assert.equal(silent("un dauphin et un éléphant"), "un dauphin e[t] un éléphan[t]");
  assert.equal(silent("la photo et le phare"), "la photo e[t] le phare");
});

test("les 13 sons complexes se téléchargent en PDF élève et corrigé", () => {
  for (const sound of COMPLEX) {
    const sheet = generateLectureSheet({
      templateId: "syllabes-complexes",
      soundId: sound.id,
      seed: 3,
      showSentence: true,
      entitlements: atelierFicheEntitlements(true),
    });
    for (const variant of ["eleve", "corrige"] as const) {
      const raw = Buffer.from(buildLecturePdf(sheet, variant)).toString("latin1");
      assert.equal(raw.slice(0, 5), "%PDF-");
      assert.equal(raw.includes("\u2014"), false);
      assert.equal(raw.includes("\u2013"), false);
    }
  }
});
