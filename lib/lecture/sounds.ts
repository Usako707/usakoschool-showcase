import { FicheError } from "@/lib/fiches/access";

import type { LectureSound, LectureSoundGroup } from "@/lib/lecture/types";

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
    group: "consonnes",
    simpleGrid: [
      ["le", "lè", "lê", "lé"],
      ["lo", "lu", "la", "li"],
      ["il", "al", "ul", "ol"],
      ["el", "él", "èl", "êl"],
    ],
    complexGrid: [
      ["le", "lè", "lê", "lé"],
      ["lo", "lu", "la", "li"],
      ["il", "al", "ul", "ol"],
      ["lar", "lor", "lir", "lur"],
    ],
    sentences: [
      "Lola lit le livre de Léo. Le loup de Lola lèche le lait sur le lit.",
      "Léo allume la lampe. Lola lave la peluche du loup et la pose là, sur le lit.",
      "Le loup de Léa a faim. Lola lui donne du lait et le loup le lèche.",
    ],
  }),
  sound({
    id: "m",
    label: "m",
    group: "consonnes",
    simpleGrid: [
      ["me", "mè", "mê", "mé"],
      ["mo", "mu", "ma", "mi"],
      ["im", "am", "um", "om"],
      ["em", "ém", "èm", "êm"],
    ],
    complexGrid: [
      ["me", "mè", "mê", "mé"],
      ["mo", "mu", "ma", "mi"],
      ["im", "am", "um", "om"],
      ["mar", "mor", "mir", "mur"],
    ],
    sentences: [
      "Maman met la main sur Mila. Mila mange une mûre et dit merci à maman.",
      "Mila aime le miel. Maman met le miel dans le bol de Mila et elle le mange.",
      "Mila met ses mitaines. Emma l'aide et maman les emmène toutes les deux à la mer.",
    ],
  }),
  sound({
    id: "r",
    label: "r",
    group: "consonnes",
    simpleGrid: [
      ["re", "rè", "rê", "ré"],
      ["ro", "ru", "ra", "ri"],
      ["ir", "ar", "ur", "or"],
      ["er", "ér", "èr", "êr"],
    ],
    complexGrid: [
      ["re", "rè", "rê", "ré"],
      ["ro", "ru", "ra", "ri"],
      ["ir", "ar", "ur", "or"],
      ["rar", "ror", "rir", "rur"],
    ],
    sentences: [
      "Rémi tire la corde. Rita rit et court vers la rive avec la roue rouge.",
      "La roue de Rémi roule. Rita la rattrape et rit très fort avec Rémi.",
      "Rita arrive à la rive. Elle ramasse la rose rouge et rit avec Rémi.",
    ],
  }),
  sound({
    id: "s",
    label: "s",
    group: "consonnes",
    simpleGrid: [
      ["se", "sè", "sê", "sé"],
      ["so", "su", "sa", "si"],
      ["is", "as", "us", "os"],
      ["es", "és", "ès", "ês"],
    ],
    complexGrid: [
      ["se", "sè", "sê", "sé"],
      ["so", "su", "sa", "si"],
      ["is", "as", "us", "os"],
      ["sur", "sar", "sor", "sir"],
    ],
    sentences: [
      "Sami verse la sauce. Lola saute sur le sol et laisse la tasse au soleil.",
      "Sami pose sa tasse. Lola verse la sauce et tous les deux sont sages.",
      "Lola dessine un soleil. Sami le suit et s'assoit sous le saule, sans un son.",
    ],
  }),
  sound({
    id: "t",
    label: "t",
    group: "consonnes",
    simpleGrid: [
      ["te", "tè", "tê", "té"],
      ["to", "tu", "ta", "ti"],
      ["it", "at", "ut", "ot"],
      ["et", "ét", "èt", "êt"],
    ],
    complexGrid: [
      ["te", "tè", "tê", "té"],
      ["to", "tu", "ta", "ti"],
      ["it", "at", "ut", "ot"],
      ["tru", "tar", "tor", "tir"],
    ],
    sentences: [
      "Tom touche le gâteau. Léa le coupe et Tom goûte toute la tarte.",
      "Théo tape dans ses mains. Tom l'arrête et tous les deux sont tout sages.",
      "Léa a une tasse. Tom met le thé dedans et Théo goûte tout de suite.",
    ],
  }),
  sound({
    id: "p",
    label: "p",
    group: "consonnes",
    simpleGrid: [
      ["pe", "pè", "pê", "pé"],
      ["po", "pu", "pa", "pi"],
      ["ip", "ap", "up", "op"],
      ["ep", "ép", "èp", "êp"],
    ],
    complexGrid: [
      ["pe", "pè", "pê", "pé"],
      ["po", "pu", "pa", "pi"],
      ["ip", "ap", "up", "op"],
      ["pru", "par", "por", "pir"],
    ],
    sentences: [
      "Papa pose le pain. Papi le coupe et Léo prend une part, puis dit merci à papa.",
      "Léo saute à pieds joints. Papa l'attrape par la cape et le porte au parc.",
      "La poule de Papi pond. Léo prend l'œuf et le pose près du pain.",
    ],
  }),
  sound({
    id: "d",
    label: "d",
    group: "consonnes",
    simpleGrid: [
      ["de", "dè", "dê", "dé"],
      ["do", "du", "da", "di"],
      ["id", "ad", "ud", "od"],
      ["ed", "éd", "èd", "êd"],
    ],
    complexGrid: [
      ["de", "dè", "dê", "dé"],
      ["do", "du", "da", "di"],
      ["id", "ad", "ud", "od"],
      ["dru", "dar", "dor", "dir"],
    ],
    sentences: [
      "Léa donne des dés à Noé. Noé dit merci à Léa et les deux amis dansent.",
      "Noé va dans le pré. Il donne du foin au cheval de Léa et le cheval dort.",
      "Léa a des dés. Noé les demande, Léa les donne et Noé rit.",
    ],
  }),
  sound({
    id: "n",
    label: "n",
    group: "consonnes",
    simpleGrid: [
      ["ne", "nè", "nê", "né"],
      ["no", "nu", "na", "ni"],
      ["in", "an", "un", "on"],
      ["en", "én", "èn", "ên"],
    ],
    complexGrid: [
      ["ne", "nè", "nê", "né"],
      ["no", "nu", "na", "ni"],
      ["in", "an", "un", "on"],
      ["nar", "nor", "nir", "nur"],
    ],
    sentences: [
      "Nina a une nappe. Noé la tend et Léa met le pain au milieu de la nappe.",
      "Noé nage dans le lac. Nina l'appelle et tous les deux nagent vers la rive.",
      "Nina nomme les ânes. Noé en compte neuf et Léa les mène au pré.",
    ],
  }),
  sound({
    id: "f",
    label: "f",
    group: "consonnes",
    simpleGrid: [
      ["fe", "fè", "fê", "fé"],
      ["fo", "fu", "fa", "fi"],
      ["if", "af", "uf", "of"],
      ["ef", "éf", "èf", "êf"],
    ],
    complexGrid: [
      ["fe", "fè", "fê", "fé"],
      ["fo", "fu", "fa", "fi"],
      ["if", "af", "uf", "of"],
      ["fru", "far", "for", "fir"],
    ],
    sentences: [
      "Emma prend le fil. Léo le fixe à la fenêtre et le fil est bien fixé.",
      "La fée de Léa offre une fleur. Emma la met dans sa poche et fait une fête.",
      "Léo souffle très fort sur le feu. Emma ferme la fenêtre tout de suite.",
    ],
  }),
  sound({
    id: "v",
    label: "v",
    group: "consonnes",
    simpleGrid: [
      ["ve", "vè", "vê", "vé"],
      ["vo", "vu", "va", "vi"],
      ["iv", "av", "uv", "ov"],
      ["ev", "év", "èv", "êv"],
    ],
    complexGrid: [
      ["ve", "vè", "vê", "vé"],
      ["vo", "vu", "va", "vi"],
      ["iv", "av", "uv", "ov"],
      ["vru", "var", "vor", "vir"],
    ],
    sentences: [
      "Léa va vers la rive. Tom la voit et ils vont vite vers le bateau vert.",
      "Le vélo de Léa va vite. Tom la suit à vélo vers la villa.",
      "Tom lave le verre vert. Léa y verse de l'eau et le verre est propre.",
    ],
  }),
  sound({
    id: "b",
    label: "b",
    group: "consonnes",
    simpleGrid: [
      ["be", "bè", "bê", "bé"],
      ["bo", "bu", "ba", "bi"],
      ["ib", "ab", "ub", "ob"],
      ["eb", "éb", "èb", "êb"],
    ],
    complexGrid: [
      ["be", "bè", "bê", "bé"],
      ["bo", "bu", "ba", "bi"],
      ["ib", "ab", "ub", "ob"],
      ["bru", "bar", "bor", "bir"],
    ],
    sentences: [
      "Léa pose le bol. Jules boit son lait et le bébé babille à côté.",
      "La balle de Jules rebondit. Léa la brosse et la met dans le bac.",
      "Le bébé a un bavoir blanc. Léa l'attache et Jules lui donne le biberon.",
    ],
  }),
  sound({
    id: "c",
    label: "c",
    group: "consonnes",
    simpleGrid: [
      ["ce", "cè", "cê", "cé"],
      ["co", "cu", "ca", "ci"],
      ["ic", "ac", "uc", "oc"],
      ["ec", "éc", "èc", "êc"],
    ],
    complexGrid: [
      ["ce", "cè", "cê", "cé"],
      ["co", "cu", "ca", "ci"],
      ["ic", "ac", "uc", "oc"],
      ["cru", "car", "cor", "cir"],
    ],
    sentences: [
      "Léo compte ses cubes. Nina en cache un et Léo le cherche sous le canapé.",
      "La cane marche près du canal. Léo la calme et Nina lui donne du grain.",
      "Léo a un cartable. Nina le porte et les deux copains courent vers la cour.",
    ],
  }),
  sound({
    id: "g",
    label: "g",
    group: "consonnes",
    simpleGrid: [
      ["ge", "gè", "gê", "gé"],
      ["go", "gu", "ga", "gi"],
      ["ig", "ag", "ug", "og"],
      ["eg", "ég", "èg", "êg"],
    ],
    complexGrid: [
      ["ge", "gè", "gê", "gé"],
      ["go", "gu", "ga", "gi"],
      ["ig", "ag", "ug", "og"],
      ["gru", "gar", "gor", "gir"],
    ],
    sentences: [
      "Jules goûte le gâteau. Léo le garde et le goût est vraiment très bon.",
      "Le cheval galope dans le pré. Jules le guide et les deux gagnent la course.",
      "La bague de Nina brille. Jules la garde bien et Nina est très gaie.",
    ],
  }),
  sound({
    id: "j",
    label: "j",
    group: "consonnes",
    simpleGrid: [
      ["je", "jè", "jê", "jé"],
      ["jo", "ju", "ja", "ji"],
      ["ij", "aj", "uj", "oj"],
      ["ej", "éj", "èj", "êj"],
    ],
    complexGrid: [
      ["je", "jè", "jê", "jé"],
      ["jo", "ju", "ja", "ji"],
      ["ij", "aj", "uj", "oj"],
      ["jar", "jor", "jir", "jur"],
    ],
    sentences: [
      "Jules a un jouet jaune. Nina le jette et Jules le rattrape déjà avec joie.",
      "Jules range ses jouets. Nina l'aide et le jouet jaune est déjà dans le bac.",
      "Nina joue à la balle. Jules saute et Nina la jette vers Jules.",
    ],
  }),
  sound({
    id: "ch",
    label: "ch",
    group: "consonnes",
    simpleGrid: [
      ["che", "chè", "chê", "ché"],
      ["cho", "chu", "cha", "chi"],
      ["ich", "ach", "uch", "och"],
      ["ech", "éch", "èch", "êch"],
    ],
    complexGrid: [
      ["che", "chè", "chê", "ché"],
      ["cho", "chu", "cha", "chi"],
      ["ich", "ach", "uch", "och"],
      ["char", "chor", "chir", "chur"],
    ],
    sentences: [
      "Nina cherche son chat. Le chat se cache sous la chaise et Nina le touche.",
      "Léo chauffe le chocolat. Nina le mélange et chacun a une tasse chaude.",
      "Le chien de Nina marche. Il cherche sa laisse et Nina le suit sur le chemin.",
    ],
  }),
  sound({
    id: "bl",
    label: "bl",
    group: "groupes",
    simpleGrid: [
      ["bla", "ble", "bli", "blo"],
      ["blu", "blê", "blé", "blè"],
      ["blama", "blimi", "blomo", "blumu"],
      ["blata", "bliti", "bloto", "blutu"],
    ],
    complexGrid: [
      ["bla", "ble", "bli", "blo"],
      ["blu", "blê", "blé", "blè"],
      ["blalé", "bliné", "blomé", "bluré"],
      ["table", "sable", "fable", "cartable"],
    ],
    sentences: [
      "Léo pose le cartable de Mila sur la table.",
      "Sami lit une fable à Nina assis sur le sable.",
      "Lola ramasse du sable et le pose sur la table de Théo.",
    ],
  }),
  sound({
    id: "cl",
    label: "cl",
    group: "groupes",
    simpleGrid: [
      ["cla", "cle", "cli", "clo"],
      ["clu", "clê", "clé", "clè"],
      ["clama", "climi", "clomo", "clumu"],
      ["clata", "cliti", "cloto", "clutu"],
    ],
    complexGrid: [
      ["cla", "cle", "cli", "clo"],
      ["clu", "clê", "clé", "clè"],
      ["clalé", "cliné", "clomé", "cluré"],
      ["cloche", "classe", "éclat", "club"],
    ],
    sentences: [
      "La cloche de la classe sonne et Sami arrive vite.",
      "Nina a perdu sa clé, Léo la cherche sur la table.",
      "Rémi tape sur la cloche avec une règle et Lola rit.",
    ],
  }),
  sound({
    id: "fl",
    label: "fl",
    group: "groupes",
    simpleGrid: [
      ["fla", "fle", "fli", "flo"],
      ["flu", "flê", "flé", "flè"],
      ["flama", "flimi", "flomo", "flumu"],
      ["flata", "fliti", "floto", "flutu"],
    ],
    complexGrid: [
      ["fla", "fle", "fli", "flo"],
      ["flu", "flê", "flé", "flè"],
      ["flalé", "fliné", "flomé", "fluré"],
      ["flèche", "trèfle", "flûte", "flamme"],
    ],
    sentences: [
      "Sami tire une flèche sur la cible de Léo.",
      "Nina ramasse le trèfle près du pré avec Lola.",
      "Mila a une flûte rose et Léo a une flèche dorée.",
    ],
  }),
  sound({
    id: "gl",
    label: "gl",
    group: "groupes",
    simpleGrid: [
      ["gla", "gle", "gli", "glo"],
      ["glu", "glê", "glé", "glè"],
      ["glama", "glimi", "glomo", "glumu"],
      ["glata", "gliti", "gloto", "glutu"],
    ],
    complexGrid: [
      ["gla", "gle", "gli", "glo"],
      ["glu", "glê", "glé", "glè"],
      ["glalé", "gliné", "glomé", "gluré"],
      ["globe", "règle", "glace", "église"],
    ],
    sentences: [
      "Mila pose le globe sur la table de Rémi.",
      "Sami glisse sur la glace près de Nina.",
      "Léo dessine la règle et le globe de Théo sur la table.",
    ],
  }),
  sound({
    id: "pl",
    label: "pl",
    group: "groupes",
    simpleGrid: [
      ["pla", "ple", "pli", "plo"],
      ["plu", "plê", "plé", "plè"],
      ["plama", "plimi", "plomo", "plumu"],
      ["plata", "pliti", "ploto", "plutu"],
    ],
    complexGrid: [
      ["pla", "ple", "pli", "plo"],
      ["plu", "plê", "plé", "plè"],
      ["plalé", "pliné", "plomé", "pluré"],
      ["plume", "plat", "plage", "place"],
    ],
    sentences: [
      "La plume de Mila est posée sur le plat de Léo.",
      "Sami plie la nappe et la pose sur la table.",
      "Nina va à la plage avec Lola et Rémi.",
    ],
  }),
  sound({
    id: "br",
    label: "br",
    group: "groupes",
    simpleGrid: [
      ["bra", "bre", "bri", "bro"],
      ["bru", "brê", "bré", "brè"],
      ["brama", "brimi", "bromo", "brumu"],
      ["brata", "briti", "broto", "brutu"],
    ],
    complexGrid: [
      ["bra", "bre", "bri", "bro"],
      ["bru", "brê", "bré", "brè"],
      ["bralé", "briné", "bromé", "bruré"],
      ["arbre", "abri", "brosse", "brave"],
    ],
    sentences: [
      "L'arbre de Léo est près de l'abri de Mila.",
      "Mila brosse le chat de Sami près de la table.",
      "Rémi dit bravo à Lola, elle a la robe rose.",
    ],
  }),
  sound({
    id: "cr",
    label: "cr",
    group: "groupes",
    simpleGrid: [
      ["cra", "cre", "cri", "cro"],
      ["cru", "crê", "cré", "crè"],
      ["crama", "crimi", "cromo", "crumu"],
      ["crata", "criti", "croto", "crutu"],
    ],
    complexGrid: [
      ["cra", "cre", "cri", "cro"],
      ["cru", "crê", "cré", "crè"],
      ["cralé", "criné", "cromé", "cruré"],
      ["crabe", "crème", "sucre", "écrit"],
    ],
    sentences: [
      "Le crabe de Léo marche sur le sable de la plage.",
      "Mila écrit sur la table avec une plume rose.",
      "Sami met la crème et le sucre sur la table de Lola.",
    ],
  }),
  sound({
    id: "dr",
    label: "dr",
    group: "groupes",
    simpleGrid: [
      ["dra", "dre", "dri", "dro"],
      ["dru", "drê", "dré", "drè"],
      ["drama", "drimi", "dromo", "drumu"],
      ["drata", "driti", "droto", "drutu"],
    ],
    complexGrid: [
      ["dra", "dre", "dri", "dro"],
      ["dru", "drê", "dré", "drè"],
      ["dralé", "driné", "dromé", "druré"],
      ["drap", "drôle", "cadre", "drame"],
    ],
    sentences: [
      "Le drap de Mila est posé sur le lit de Léo.",
      "Rémi pose le cadre sur la table de la classe.",
      "Sami est drôle et Lola rit avec Théo à la récré.",
    ],
  }),
  sound({
    id: "fr",
    label: "fr",
    group: "groupes",
    simpleGrid: [
      ["fra", "fre", "fri", "fro"],
      ["fru", "frê", "fré", "frè"],
      ["frama", "frimi", "fromo", "frumu"],
      ["frata", "friti", "froto", "frutu"],
    ],
    complexGrid: [
      ["fra", "fre", "fri", "fro"],
      ["fru", "frê", "fré", "frè"],
      ["fralé", "friné", "fromé", "fruré"],
      ["frère", "frite", "coffre", "chiffre"],
    ],
    sentences: [
      "Nina a une frite et Léo a une pomme.",
      "Le frère de Sami ramasse le coffre de Léo.",
      "Lola a vu le frère de Rémi près de la gare.",
    ],
  }),
  sound({
    id: "gr",
    label: "gr",
    group: "groupes",
    simpleGrid: [
      ["gra", "gre", "gri", "gro"],
      ["gru", "grê", "gré", "grè"],
      ["grama", "grimi", "gromo", "grumu"],
      ["grata", "griti", "groto", "grutu"],
    ],
    complexGrid: [
      ["gra", "gre", "gri", "gro"],
      ["gru", "grê", "gré", "grè"],
      ["gralé", "griné", "gromé", "gruré"],
      ["tigre", "grotte", "griffe", "gris"],
    ],
    sentences: [
      "La grotte du tigre est près de l'arbre de Léo.",
      "Le tigre de Mila a une griffe sur la patte.",
      "Léo a le chat gris de Nina près de la table.",
    ],
  }),
  sound({
    id: "pr",
    label: "pr",
    group: "groupes",
    simpleGrid: [
      ["pra", "pre", "pri", "pro"],
      ["pru", "prê", "pré", "prè"],
      ["prama", "primi", "promo", "prumu"],
      ["prata", "priti", "proto", "prutu"],
    ],
    complexGrid: [
      ["pra", "pre", "pri", "pro"],
      ["pru", "prê", "pré", "prè"],
      ["pralé", "priné", "promé", "pruré"],
      ["prune", "prêt", "près", "propre"],
    ],
    sentences: [
      "Mila est prête et Léo est prêt, près du pré.",
      "Nina lave la prune et la pose sur la table de Sami.",
      "Le pré est près de l'arbre et Théo y va avec Lola.",
    ],
  }),
  sound({
    id: "tr",
    label: "tr",
    group: "groupes",
    simpleGrid: [
      ["tra", "tre", "tri", "tro"],
      ["tru", "trê", "tré", "trè"],
      ["trama", "trimi", "tromo", "trumu"],
      ["trata", "triti", "troto", "trutu"],
    ],
    complexGrid: [
      ["tra", "tre", "tri", "tro"],
      ["tru", "trê", "tré", "trè"],
      ["tralé", "triné", "tromé", "truré"],
      ["métro", "litre", "vitre", "lettre"],
    ],
    sentences: [
      "Le métro de Mila passe près de la gare de Léo.",
      "Nina a une vitre rose et Sami a une lettre.",
      "Théo écrit la lettre de Mila sur la table.",
    ],
  }),
  sound({
    id: "vr",
    label: "vr",
    group: "groupes",
    simpleGrid: [
      ["vra", "vre", "vri", "vro"],
      ["vru", "vrê", "vré", "vrè"],
      ["vrama", "vrimi", "vromo", "vrumu"],
      ["vrata", "vriti", "vroto", "vrutu"],
    ],
    complexGrid: [
      ["vra", "vre", "vri", "vro"],
      ["vru", "vrê", "vré", "vrè"],
      ["vralé", "vriné", "vromé", "vruré"],
      ["livre", "lèvre", "chèvre", "avril"],
    ],
    sentences: [
      "Mila lit le livre de Sami sur la table.",
      "La chèvre de Nina est près de l'arbre avec Léo.",
      "Théo a la lèvre rose et Mila la regarde.",
    ],
  }),
  sound({
    id: "ou",
    label: "ou",
    group: "complexes",
    simpleGrid: [
      ["lou", "mou", "rou", "sou"],
      ["tou", "pou", "dou", "nou"],
      ["fou", "vou", "bou", "cou"],
      ["gou", "jou", "chou", "ou"],
    ],
    complexGrid: [
      ["lou", "mou", "rou", "sou"],
      ["tou", "pou", "dou", "nou"],
      ["moula", "pouri", "routa", "soulé"],
      ["loup", "roue", "poule", "boule"],
    ],
    sentences: [
      "Lola joue avec la boule rouge de Léo sur la route.",
      "La poule de Mila court vers la roue de Rémi.",
      "Nina trouve une poule rousse sous la table de Léa.",
    ],
  }),
  sound({
    id: "on",
    label: "on",
    group: "complexes",
    simpleGrid: [
      ["lon", "mon", "ron", "son"],
      ["ton", "pon", "don", "non"],
      ["fon", "von", "bon", "gon"],
      ["jon", "chon", "on", "ont"],
    ],
    complexGrid: [
      ["lon", "mon", "ron", "son"],
      ["ton", "pon", "don", "non"],
      ["monla", "ponri", "ronto", "sonté"],
      ["pont", "rond", "ballon", "mouton"],
    ],
    sentences: [
      "Mon ballon rond roule sur le pont et Léo court vers Tom.",
      "Mila donne un bonbon à Léo, Léo dit merci et il est bon.",
      "Théo pose un melon rond sur le balcon de Mila.",
    ],
  }),
  sound({
    id: "an",
    label: "an",
    group: "complexes",
    simpleGrid: [
      ["lan", "man", "ran", "san"],
      ["tan", "pan", "dan", "nan"],
      ["fan", "van", "ban", "can"],
      ["gan", "jan", "chan", "an"],
    ],
    complexGrid: [
      ["lan", "man", "ran", "san"],
      ["tan", "pan", "dan", "nan"],
      ["manla", "panri", "ranto", "santé"],
      ["maman", "lampe", "ruban", "grand"],
    ],
    sentences: [
      "Maman range la lampe de Léo dans la chambre de Léa.",
      "Ma tante lance un grand ballon rouge à Tom.",
      "Sami plante un arbre dans le sable et Nina danse sur le banc.",
    ],
  }),
  sound({
    id: "en",
    label: "en",
    group: "complexes",
    simpleGrid: [
      ["len", "men", "ren", "sen"],
      ["ten", "pen", "den", "nen"],
      ["fen", "ven", "ben", "jen"],
      ["chen", "en", "em", "ent"],
    ],
    complexGrid: [
      ["len", "men", "ren", "sen"],
      ["ten", "pen", "den", "nen"],
      ["menla", "penri", "rento", "senta"],
      ["dent", "vent", "tente", "enfant"],
    ],
    sentences: [
      "Le vent pousse la tente de Léo vers la rive.",
      "Mila prend la tente et Tom prend la corde.",
      "Emma entre dans la tente avec Léo et Sami.",
    ],
  }),
  sound({
    id: "in",
    label: "in",
    group: "complexes",
    simpleGrid: [
      ["lin", "min", "rin", "sin"],
      ["tin", "pin", "din", "nin"],
      ["fin", "vin", "bin", "jin"],
      ["chin", "in", "brin", "crin"],
    ],
    complexGrid: [
      ["lin", "min", "rin", "sin"],
      ["tin", "pin", "din", "nin"],
      ["minla", "pinri", "rinto", "sinta"],
      ["lapin", "moulin", "jardin", "câlin"],
    ],
    sentences: [
      "Le lapin de Mila court dans le jardin de Léo.",
      "Nina ramasse un petit moulin rose sur le chemin de Tom.",
      "Le matin, Léo donne un câlin à Mila et à son lapin.",
    ],
  }),
  sound({
    id: "oi",
    label: "oi",
    group: "complexes",
    simpleGrid: [
      ["loi", "moi", "roi", "soi"],
      ["toi", "poi", "doi", "noi"],
      ["foi", "voi", "boi", "coi"],
      ["goi", "joi", "choi", "oi"],
    ],
    complexGrid: [
      ["loi", "moi", "roi", "soi"],
      ["toi", "poi", "doi", "noi"],
      ["moila", "poiri", "roita", "soité"],
      ["roi", "poire", "toit", "étoile"],
    ],
    sentences: [
      "Le roi de Léo a une étoile rose sur son toit.",
      "Moi, je vois la poire de Lola sur la table.",
      "Nina voit la voiture de Tom et Tom voit la moto de Léa.",
    ],
  }),
  sound({
    id: "au",
    label: "au",
    group: "complexes",
    simpleGrid: [
      ["lau", "mau", "rau", "sau"],
      ["tau", "pau", "dau", "nau"],
      ["fau", "vau", "bau", "cau"],
      ["gau", "jau", "chau", "au"],
    ],
    complexGrid: [
      ["lau", "mau", "rau", "sau"],
      ["tau", "pau", "dau", "nau"],
      ["maula", "pauri", "rauta", "sauvé"],
      ["jaune", "auto", "chaud", "gauche"],
    ],
    sentences: [
      "Mila a une auto jaune et Léo a une moto verte.",
      "Nina saute sur le sable chaud avec Sami et Lola.",
      "Rémi pose la salade sur la table, à gauche de Théo.",
    ],
  }),
  sound({
    id: "eau",
    label: "eau",
    group: "complexes",
    simpleGrid: [
      ["leau", "meau", "reau", "seau"],
      ["teau", "peau", "deau", "neau"],
      ["feau", "veau", "beau", "jeau"],
      ["cheau", "eau", "eaux", "beaux"],
    ],
    complexGrid: [
      ["leau", "meau", "reau", "seau"],
      ["teau", "peau", "deau", "neau"],
      ["beaula", "peauri", "reauta", "seauvé"],
      ["eau", "gâteau", "bateau", "chapeau"],
    ],
    sentences: [
      "Léo lave le bateau de Mila avec de l'eau.",
      "Nina a un beau chapeau et Lola a un beau gâteau.",
      "Sami verse de l'eau dans le seau de Léa.",
    ],
  }),
  sound({
    id: "eu",
    label: "eu",
    group: "complexes",
    simpleGrid: [
      ["leu", "meu", "reu", "seu"],
      ["teu", "peu", "deu", "neu"],
      ["feu", "veu", "beu", "jeu"],
      ["cheu", "eu", "eux", "bleu"],
    ],
    complexGrid: [
      ["leu", "meu", "reu", "seu"],
      ["teu", "peu", "deu", "neu"],
      ["meula", "peuri", "reuta", "seuvé"],
      ["bleu", "fleur", "deux", "heure"],
    ],
    sentences: [
      "Mila a deux fleurs bleues dans le jardin de Léo.",
      "Léo a peur du feu et Nina reste près de Léo.",
      "Jules a neuf jeux bleus sur la table de Théo.",
    ],
  }),
  sound({
    id: "ai",
    label: "ai",
    group: "complexes",
    simpleGrid: [
      ["lai", "mai", "rai", "sai"],
      ["tai", "pai", "dai", "nai"],
      ["fai", "vai", "bai", "cai"],
      ["gai", "jai", "chai", "ai"],
    ],
    complexGrid: [
      ["lai", "mai", "rai", "sai"],
      ["tai", "pai", "dai", "nai"],
      ["maila", "pairi", "raita", "saivé"],
      ["lait", "balai", "maison", "jamais"],
    ],
    sentences: [
      "Léo boit du lait dans la maison de Mila.",
      "Lola aime la glace à la fraise et Théo aime le chocolat.",
      "Nina prend le balai et balaie la maison de Mila.",
    ],
  }),
  sound({
    id: "ei",
    label: "ei",
    group: "complexes",
    simpleGrid: [
      ["lei", "mei", "rei", "sei"],
      ["tei", "pei", "dei", "nei"],
      ["fei", "vei", "bei", "jei"],
      ["chei", "ei", "eil", "veil"],
    ],
    complexGrid: [
      ["lei", "mei", "rei", "sei"],
      ["tei", "pei", "dei", "nei"],
      ["meila", "peiri", "reita", "seivé"],
      ["neige", "reine", "baleine", "pleine"],
    ],
    sentences: [
      "Il neige sur la maison de Léo et sur le toit de Mila.",
      "La reine porte une robe beige et Léo porte un manteau.",
      "Léa a vu une baleine bleue près de la plage.",
    ],
  }),
  sound({
    id: "gn",
    label: "gn",
    group: "complexes",
    simpleGrid: [
      ["gna", "gne", "gni", "gno"],
      ["gnu", "gné", "gnè", "gnê"],
      ["agn", "egn", "ign", "ogn"],
      ["ugn", "égn", "ègn", "êgn"],
    ],
    complexGrid: [
      ["gna", "gne", "gni", "gno"],
      ["gnu", "gné", "gnè", "gnê"],
      ["gnalé", "gniné", "gnomé", "gnuré"],
      ["montagne", "ligne", "signe", "agneau"],
    ],
    sentences: [
      "Léo grimpe sur la montagne avec Mila et Noé.",
      "L'agneau de Nina mange l'herbe près de la vigne.",
      "Tom trace une ligne droite et Léo signe son nom.",
    ],
  }),
  sound({
    id: "ph",
    label: "ph",
    group: "complexes",
    simpleGrid: [
      ["pha", "phe", "phi", "pho"],
      ["phu", "phé", "phè", "phê"],
      ["aph", "eph", "iph", "oph"],
      ["uph", "éph", "èph", "êph"],
    ],
    complexGrid: [
      ["pha", "phe", "phi", "pho"],
      ["phu", "phé", "phè", "phê"],
      ["phalé", "phiné", "phomé", "phuré"],
      ["photo", "phare", "éléphant", "dauphin"],
    ],
    sentences: [
      "Léo prend une photo de l'éléphant de Mila.",
      "Nina a un dauphin rose et un éléphant bleu sur sa photo.",
      "Le phare est près de la plage et Tom regarde la mer.",
    ],
  }),
];

/** Ordre et libellés des familles de sons affichées dans « 1. Le son ». */
export const LECTURE_SOUND_GROUPS: readonly { id: LectureSoundGroup; label: string }[] = [
  { id: "consonnes", label: "Consonnes" },
  { id: "groupes", label: "Groupes de consonnes" },
  { id: "complexes", label: "Sons complexes" },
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
  const expected = [
    "d",
    "l",
    "m",
    "r",
    "s",
    "t",
    "p",
    "n",
    "f",
    "v",
    "b",
    "c",
    "bl",
    "cl",
    "fl",
    "gl",
    "pl",
    "br",
    "cr",
    "dr",
    "fr",
    "gr",
    "pr",
    "tr",
    "vr",
    "ou",
    "on",
    "an",
    "en",
    "in",
    "oi",
    "au",
    "eau",
    "eu",
    "ai",
    "ei",
    "gn",
    "ph",
  ];
  for (const id of expected) {
    if (!ids.has(id)) {
      throw new FicheError(`Lecture: le son ${id} manque.`);
    }
  }
}

assertLectureSounds();
