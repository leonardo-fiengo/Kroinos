// Bottle photographs are real, licensed category examples, not evidence that
// the producer or vintage pictured was tasted or rated in the linked article.
function photo(filename, label, alt, credit, source, license = "CC BY-SA 4.0", licensePath = "by-sa/4.0/") {
  return {
    image: `/images/bottles/${filename}.webp`,
    label,
    alt,
    credit,
    source: `https://commons.wikimedia.org/wiki/File:${source}`,
    license,
    licenseUrl: `https://creativecommons.org/${licensePath}`
  };
}

const bottles = {
  "grandi-langhe-sergio-germano": photo(
    "barolo", "Conterno Fantino · Barolo Vigna del Gris 1996",
    "Bottiglia di Barolo Vigna del Gris 1996 di Conterno Fantino",
    "Geographer", "Conterno_Fantino_Barolo_Vigna_del_Gris_1996.jpg"
  ),
  "indicazioni-geografiche-protette-giappone": photo(
    "sake-gi", "Kamotsuru Joutou · esempio di sake giapponese, senza attestazione IG",
    "Bottiglia di sake giapponese Kamotsuru Joutou",
    "KASEI", "Kamotsuru_Joutou.jpg"
  ),
  "mille-modi-per-dire-sake": photo(
    "nihonshu", "Gekkeikan · sake",
    "Bottiglia di sake Gekkeikan con servizio per il sake",
    "Fotonovela", "Gekkeikanbottle.JPG", "CC BY-SA 3.0", "by-sa/3.0/"
  ),
  "i-premium-sake": photo(
    "junmai-ginjo", "Mii no Kotobuki · Junmai Ginjo",
    "Bottiglia di sake Junmai Ginjo Mii no Kotobuki",
    "Kozakura154", "%E7%B4%94%E7%B1%B3%E5%90%9F%E9%86%B8_%E5%A4%A7%E8%BE%9B%E5%8F%A3_%E4%B8%89%E4%BA%95%E3%81%AE%E5%AF%BF.jpg",
    "CC BY 4.0", "by/4.0/"
  ),
  "max-d-addario-stilista-olio": photo(
    "olive-oil", "Olio di oliva · bottiglia senza marchio",
    "Bottiglia di vetro contenente olio di oliva con una ciotola",
    "margenauer / Pixabay", "Bottle_of_olive_oil.jpg", "CC0 1.0", "publicdomain/zero/1.0/"
  ),
  "la-questione-nolo": photo(
    "no-low", "Drink and Drive · vino analcolico",
    "Bottiglie di vino analcolico Drink and Drive",
    "Naturpuur", "Drink_and_Drive,_Alkoholfreier_Wein,_Flaschenabf%C3%BCllung_am_Versuchsgut_Agneshof_des_LFZ_Klosterneuburg.jpg"
  ),
  "sake-processo-produttivo": photo(
    "craft-sake", "Kamoshibito Kuheiji · Sauvage 2021 Omachi",
    "Bottiglia di sake Kamoshibito Kuheiji Sauvage 2021 Omachi",
    "Keeezawa", "Kamoshibitokuheiji_sauvage2021_omachi.jpg"
  )
};

export function getCellarBottle(analysis) {
  // Don't assign a particular brand or vintage to an unmatched new profile.
  return Object.hasOwn(bottles, analysis.slug) ? bottles[analysis.slug] : null;
}
