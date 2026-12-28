// El dibujo de cada ejercicio de Técnica. Sale del Método (TECH_STICKS, TECH_ACCENTS, TECH_KICKS y los demás, en su index.html):
// si allá cambia un ejercicio o se suma uno, se copia acá. Una prueba avisa si a alguno le falta el suyo.
// golpes: D derecha, I izquierda, B bombo, d derecha con bombo, i izquierda con bombo. Un espacio entre pulsos y una barra entre compases.
//   "D > DI > DIDI": los pasos de una escalera. En Acentos, un paso por cada lugar donde cae el acento.
//   "[DB][DIBB]": grupos, que se repiten sin parar y no arrancan siempre en el 1. Por eso van sin la cuenta.
// acentos: ^ arriba del golpe fuerte; los demás van suaves. frases: de a cuántos golpes se agrupa el compás.
// Los dos últimos de Paradiddle van con tambores y platillos, como en figuras-estilos.js.

export const FIGURAS_TECNICA = {
  r1301: { golpes: "DDDD DDDD DDDD DDDD" },
  r1302: { golpes: "IIII IIII IIII IIII" },
  r1303: { golpes: "DDDD IIII DDDD IIII" },
  r1304: { golpes: "DDII DDII DDII DDII" },
  r1305: { golpes: "IIDD IIDD IIDD IIDD" },
  r1306: { golpes: "DIDI DIDI DIDI DIDI" },
  r1307: { golpes: "IDID IDID IDID IDID" },
  r1308: { golpes: "DDDI DDDI DDDI DDDI" },
  r1309: { golpes: "IIID IIID IIID IIID" },
  r1310: { golpes: "D > DI" },
  r1311: { golpes: "DI > DIDI" },
  r1312: { golpes: "D > DI > DID > DIDI" },

  r1341: { golpes: "DIDI > DIDI > DIDI", acentos: "^... > ..^. > ^.^." },
  r1342: { golpes: "DIDI > DIDI > DIDI", acentos: ".^.. > ...^ > .^.^" },
  r1343: { golpes: "DIDI > DIDI > DIDI > DIDI", acentos: "^... > .^.. > ..^. > ...^" },
  r1344: { golpes: "DIDI > DIDI > DIDI > DIDI", acentos: "^^.. > .^^. > ..^^ > ^..^" },
  r1345: { golpes: "DIDI DIDI DIDI DIDI | DIDI DIDI DIDI DIDI", acentos: "^... ^... ^... ^... | ^.^. ^.^. .... ^..." },
  r1346: { golpes: "DIDI DIDI DIDI DIDI", acentos: "^..^ ..^. ^..^ ..^.", frases: "3 3 2 3 3 2" },
  r1347: { golpes: "DIDI DIDI DIDI DIDI", acentos: "^..^ ..^. ..^. ^...", frases: "3 3 4 2 4" },
  r1348: { golpes: "DIDI DIDI DIDI DIDI", acentos: "^..^ ..^. .^.. ^...", frases: "3 3 3 3 4" },
  r1349: { golpes: "DIDI DIDI DIDI DIDI | DIDI DIDI DIDI DIDI", acentos: "..^. ..^. ..^. ..^. | ..^. ..^^ ..^. ..^^" },
  r1350: { golpes: "DIDI DIDI DIDI DIDI", acentos: "^..^ ..^. ..^. .^..", frases: "3 3 4 3 3" },
  r1394: { golpes: "DIDI DIDI DIDI DIDI", acentos: "^..^ ...^ ..^. ^...", frases: "3 4 3 2 4" },
  r1395: { golpes: "DIDI DIDI DIDI DIDI", acentos: "^..^ .^.. ^... ^...", frases: "3 2 3 4 4" },
  r1396: { golpes: "DIDI DIDI DIDI DIDI", acentos: "..^. .^.. ^..^ ..^.", frases: "2 3 3 3 3 2" },
  r1397: { golpes: "DIDI DIDI DIDI DIDI", acentos: "^.^. ^^.^ .^.^ .^^." },
  r1398: { golpes: "DID IDI > DID IDI", acentos: "^.. ^.. > ..^ ..^" },

  r1321: { golpes: "B B B B" },
  r1322: { golpes: "B. B. B. BB" },
  r1323: { golpes: "B. B. BB BB" },
  r1324: { golpes: "B. BB BB BB" },
  r1325: { golpes: "BB BB BB BB" },
  r1326: { golpes: "B > BB" },
  r1327: { golpes: ".B .B .B .B" },
  r1328: { golpes: "BB.. .... BB.. ...." },
  r1329: { golpes: "BB.. BB.. BB.. BB.." },
  r1330: { golpes: "..BB ..BB ..BB ..BB" },
  r1331: { golpes: "B.B. B.B. B.B. BBBB" },
  r1332: { golpes: "B.B. B.B. BBBB BBBB" },
  r1333: { golpes: "B.B. BBBB BBBB BBBB" },
  r1334: { golpes: "BBBB BBBB BBBB BBBB" },
  r1335: { golpes: "B > BB > B > BBBB" },

  r1351: { golpes: "d i d i" },
  r1352: { golpes: "dI dI dI dI" },
  r1353: { golpes: "dIDI dIDI dIDI dIDI" },
  r1354: { golpes: "BI BI BI BI" },
  r1355: { golpes: "BDI BDI BDI BDI" },
  r1356: { golpes: "DIDB DIDB DIDB DIDB" },
  r1357: { golpes: "BBDI BBDI BBDI BBDI" },
  r1358: { golpes: "DBBI DBBI DBBI DBBI" },

  r1361: { golpes: "[DI]", acentos: "[^.]" },
  r1362: { golpes: "[DIDD]", acentos: "[^...]" },
  r1363: { golpes: "[DII]", acentos: "[^..]" },
  r1364: { golpes: "[DIIDD]", acentos: "[^....]" },
  r1365: { golpes: "[DIDII]", acentos: "[^.^..]" },
  r1366: { golpes: "[DIDIDD]", acentos: "[^.^...]" },
  r1367: { golpes: "[DIIDDII]", acentos: "[^......]" },
  r1368: { golpes: "[DIDIIDD]", acentos: "[^.^....]" },

  r1391: { golpes: "DI DD ID II", acentos: "^. .. ^. ..", frases: "4 4" },
  r1392: { tambor: "cs ss 1s ss", manos: "DI DD ID II" },
  r1393: { platillo: "r. .. !. ..", tambor: ".t cc .t 11", bombo: "b. .. b. ..", pie: "p. p. p. p.", manos: "DI DD ID II" },

  r1371: { golpes: "[DB]" },
  r1372: { golpes: "[DIBB]" },
  r1373: { golpes: "[DIB]" },
  r1374: { golpes: "[DIDBB]" },
  r1375: { golpes: "[DB][DIBB]" },
  r1376: { golpes: "[DB][DIB]" },
  r1377: { golpes: "[DIB][DIBB]" },
  r1378: { golpes: "[DIDB][DIDBB]" },
  r1379: { golpes: "DIBD IBDI BDIB DIDI", frases: "3 3 3 3 4" },
  r1380: { golpes: "DIDI BDIB DIDI BDIB", frases: "5 3 5 3" },
  r1381: { golpes: "DIBB DIBB DIDI BBDI", frases: "4 4 6 2" },
  r1382: { golpes: "BDID IDBD IDID BBDI", frases: "6 6 4" }
};
