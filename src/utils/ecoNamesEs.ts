const OPENING_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bSicilian Defense\b/i, 'Defensa Siciliana'],
  [/\bFrench Defense\b/i, 'Defensa Francesa'],
  [/\bCaro-Kann Defense\b/i, 'Defensa Caro-Kann'],
  [/\bCaro Kann Defense\b/i, 'Defensa Caro-Kann'],
  [/\bScandinavian Defense\b/i, 'Defensa Escandinava'],
  [/\bPirc Defense\b/i, 'Defensa Pirc'],
  [/\bAlekhine(?:'?s)? Defense\b/i, 'Defensa Alekhine'],
  [/\bModern Defense\b/i, 'Defensa Moderna'],
  [/\bPhilidor Defense\b/i, 'Defensa Philidor'],
  [/\bPetrov(?:'?s)? Defense\b/i, 'Defensa Petrov'],
  [/\bRussian Game\b/i, 'Apertura Rusa (Petrov)'],
  [/\bItalian Game\b/i, 'Apertura Italiana'],
  [/\bRuy Lopez\b/i, 'Apertura Española (Ruy López)'],
  [/\bSpanish Game\b/i, 'Apertura Española'],
  [/\bScotch Game\b/i, 'Apertura Escocesa'],
  [/\bVienna Game\b/i, 'Apertura Vienesa'],
  [/\bKing(?:'?s)? Gambit\b/i, 'Gambito de Rey'],
  [/\bQueen(?:'?s)? Gambit Declined\b/i, 'Gambito de Dama Rehusado'],
  [/\bQueen(?:'?s)? Gambit Accepted\b/i, 'Gambito de Dama Aceptado'],
  [/\bQueen(?:'?s)? Gambit\b/i, 'Gambito de Dama'],
  // Antes que "Slav Defense", que también coincide dentro de "Semi-Slav Defense".
  [/\bSemi[- ]Slav Defense\b/i, 'Defensa Semieslava'],
  [/\bSlav Defense\b/i, 'Defensa Eslava'],
  [/\bQueen(?:'?s)? Pawn (?:Game|Opening)\b/i, 'Apertura de Peón de Dama'],
  [/\bKing(?:'?s)? Pawn (?:Game|Opening)\b/i, 'Apertura de Peón de Rey'],
  [/\bKing(?:'?s)? Indian Defense\b/i, 'Defensa India de Rey'],
  [/\bKing(?:'?s)? Indian Attack\b/i, 'Ataque Indio de Rey'],
  [/\bQueen(?:'?s)? Indian Defense\b/i, 'Defensa India de Dama'],
  [/\bNimzo-Indian Defense\b/i, 'Defensa Nimzoindia'],
  [/\bNimzo Indian Defense\b/i, 'Defensa Nimzoindia'],
  [/\bGrünfeld Defense\b/i, 'Defensa Grünfeld'],
  [/\bGrunfeld Defense\b/i, 'Defensa Grünfeld'],
  [/\bBenoni Defense\b/i, 'Defensa Benoni'],
  [/\bDutch Defense\b/i, 'Defensa Holandesa'],
  [/\bLondon System\b/i, 'Sistema Londres'],
  [/\bCatalan Opening\b/i, 'Apertura Catalana'],
  [/\bEnglish Opening\b/i, 'Apertura Inglesa'],
  [/\bRéti Opening\b/i, 'Apertura Réti'],
  [/\bReti Opening\b/i, 'Apertura Réti'],
  [/\bBird(?:'?s)? Opening\b/i, 'Apertura Bird'],
  [/\bFour Knights Game\b/i, 'Apertura de los Cuatro Caballos'],
  [/\bThree Knights Opening\b/i, 'Apertura de los Tres Caballos'],
  [/\bGiuoco Piano\b/i, 'Giuoco Piano'],
  [/\bTwo Knights Defense\b/i, 'Defensa de los Dos Caballos'],
  [/\bCenter Game\b/i, 'Apertura del Centro'],
  [/\bBishop(?:'?s)? Opening\b/i, 'Apertura del Alfil'],
  [/\bTrompowsky Attack\b/i, 'Ataque Trompowsky'],
  [/\bTorre Attack\b/i, 'Ataque Torre'],
  [/\bColle System\b/i, 'Sistema Colle'],
  [/\bNimzowitsch[- ]Larsen Attack\b/i, 'Ataque Nimzo-Larsen'],
  [/\bEnglund Gambit\b/i, 'Gambito Englund'],
  [/\bBudapest Gambit\b/i, 'Gambito Budapest'],
  [/\bAlbin Countergambit\b/i, 'Contragambito Albin'],
  [/\bStafford Gambit\b/i, 'Gambito Stafford'],
  [/\bClosed Sicilian\b/i, 'Siciliana Cerrada'],
  [/\bIndian Game\b/i, 'Defensa India'],
];

const GENERIC_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bMain Line\b/gi, 'Línea principal'],
  [/\bwith (\d) ([a-h])(\d)\b/gi, 'con $1.$2$3'],
  [/\bReversed Sicilian\b/gi, 'Siciliana Invertida'],
  [/\bSymmetrical\b/gi, 'Simétrica'],
  [/\bClassical\b/gi, 'Clásica'],
  [/\bModern\b/gi, 'Moderna'],
  [/\bAccepted\b/gi, 'Aceptado'],
  [/\bDeclined\b/gi, 'Rehusado'],
  // Nombres sin traducción propia: en español el sustantivo va delante ("Defensa Tarrasch").
  // Solo al inicio de cada tramo, donde el nombre propio está bien delimitado.
  [/(^|[:,] )((?:[\p{L}'’-]+ ){0,2}[\p{L}'’-]+) Defense\b/giu, '$1Defensa $2'],
  [/(^|[:,] )((?:[\p{L}'’-]+ ){0,2}[\p{L}'’-]+) Opening\b/giu, '$1Apertura $2'],
  [/(^|[:,] )((?:[\p{L}'’-]+ ){0,2}[\p{L}'’-]+) Gambit\b/giu, '$1Gambito $2'],
  [/(^|[:,] )((?:[\p{L}'’-]+ ){0,2}[\p{L}'’-]+) Attack\b/giu, '$1Ataque $2'],
  [/(^|[:,] )((?:[\p{L}'’-]+ ){0,2}[\p{L}'’-]+) System\b/giu, '$1Sistema $2'],
  [/\bClosed\b/gi, 'Cerrada'],
  [/\bOpen\b/gi, 'Abierta'],
  [/\bExchange Variation\b/i, 'Variante del Cambio'],
  [/\bAdvance Variation\b/i, 'Variante del Avance'],
  [/\bClassical Variation\b/i, 'Variante Clásica'],
  [/\bAccelerated Dragon\b/i, 'Dragón Acelerado'],
  [/\bDragon Variation\b/i, 'Variante del Dragón'],
  [/\bNajdorf Variation\b/i, 'Variante Najdorf'],
  [/\bAlapin Variation\b/i, 'Variante Alapin'],
  [/\bTarrasch Variation\b/i, 'Variante Tarrasch'],
  [/\bWinawer Variation\b/i, 'Variante Winawer'],
  [/([:,] )((?:[\p{L}'’-]+ ){0,2}[\p{L}'’-]+) Variation\b/giu, '$1Variante $2'],
  [/\bVariation\b/gi, 'Variante'],
  [/\bDefense\b/gi, 'Defensa'],
  [/\bOpening\b/gi, 'Apertura'],
  [/\bGambit\b/gi, 'Gambito'],
  [/\bSystem\b/gi, 'Sistema'],
  [/\bAttack\b/gi, 'Ataque'],
];

// De más largo a más corto para que "Gambito de Dama Rehusado" gane a "Gambito de Dama".
const SPANISH_HEADS = OPENING_REPLACEMENTS.map(([, name]) => name).sort(
  (a, b) => b.length - a.length
);
const translationCache = new Map<string, string>();

export function translateOpeningName(rawName: string): string {
  if (!rawName || rawName === 'Apertura desconocida') return 'Apertura estándar';
  // Chess.com llama literalmente "Undefined" a las aperturas irregulares sin nombre.
  if (/^undefined$/i.test(rawName.trim())) return 'Apertura irregular';
  const cached = translationCache.get(rawName);
  if (cached) return cached;
  // Chess.com no separa la variante ("Trompowsky Attack Classical Defense"): se añade ":"
  // tras el nombre principal para traducir cada tramo por separado, como en Lichess.
  let result = rawName.trim();
  for (const [pattern, replacement] of OPENING_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  const head = SPANISH_HEADS.find((h) => result.startsWith(`${h} `));
  if (head && !SPANISH_HEADS.includes(result)) result = `${head}: ${result.slice(head.length + 1)}`;
  for (const [pattern, replacement] of GENERIC_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  translationCache.set(rawName, result);
  return result;
}
