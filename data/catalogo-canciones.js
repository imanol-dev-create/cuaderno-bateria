// Catálogo semilla de 127 canciones del estudio.
// Al iniciar, la app agrega a IndexedDB las que falten (comparando por título normalizado)
// y nunca borra ni pisa las canciones que ya existen en tu base local.

export const CATALOGO_SEMILLA = [
  {
    "titulo": "A las nueve",
    "artista": "No Te Va Gustar",
    "alias": []
  },
  {
    "titulo": "A rodar mi vida",
    "artista": "Fito Páez",
    "alias": []
  },
  {
    "titulo": "About a Girl",
    "artista": "Nirvana",
    "alias": [
      "Abaut a girl"
    ]
  },
  {
    "titulo": "Adiós",
    "artista": "Gustavo Cerati",
    "alias": []
  },
  {
    "titulo": "Al vacío",
    "artista": "No Te Va Gustar",
    "alias": []
  },
  {
    "titulo": "Ala delta",
    "artista": "Divididos",
    "alias": []
  },
  {
    "titulo": "All Apologies",
    "artista": "Nirvana",
    "alias": []
  },
  {
    "titulo": "Alta suciedad",
    "artista": "Andrés Calamaro",
    "alias": []
  },
  {
    "titulo": "Amigo",
    "artista": "Attaque 77",
    "alias": []
  },
  {
    "titulo": "Arde la ciudad",
    "artista": "La Mancha de Rolando",
    "alias": []
  },
  {
    "titulo": "Arrancacorazones",
    "artista": "Attaque 77",
    "alias": [
      "Arranca corazones"
    ]
  },
  {
    "titulo": "Bajan",
    "artista": "Luis Alberto Spinetta",
    "alias": []
  },
  {
    "titulo": "Beautiful",
    "artista": "Tan Biónica",
    "alias": [
      "Beutiful"
    ]
  },
  {
    "titulo": "Burbujas de amor",
    "artista": "Juan Luis Guerra",
    "alias": []
  },
  {
    "titulo": "Campanas en la noche",
    "artista": "Los Tipitos",
    "alias": []
  },
  {
    "titulo": "Cantaloupe Island",
    "artista": "Herbie Hancock",
    "alias": []
  },
  {
    "titulo": "Caribe sur",
    "artista": "Man Ray",
    "alias": []
  },
  {
    "titulo": "Carnaval toda la vida",
    "artista": "Los Fabulosos Cadillacs",
    "alias": []
  },
  {
    "titulo": "Cartas sin marcar",
    "artista": "Andrés Calamaro",
    "alias": []
  },
  {
    "titulo": "Cerca de la revolución",
    "artista": "Charly García",
    "alias": []
  },
  {
    "titulo": "Cero a la izquierda",
    "artista": "No Te Va Gustar",
    "alias": []
  },
  {
    "titulo": "Chacarera del rancho",
    "artista": "",
    "alias": []
  },
  {
    "titulo": "Chau",
    "artista": "No Te Va Gustar",
    "alias": []
  },
  {
    "titulo": "Cheques",
    "artista": "Luis Alberto Spinetta",
    "alias": []
  },
  {
    "titulo": "Como Alí",
    "artista": "Los Piojos",
    "alias": []
  },
  {
    "titulo": "Costumbres argentinas",
    "artista": "Los Abuelos de la Nada",
    "alias": []
  },
  {
    "titulo": "Creo",
    "artista": "Callejeros",
    "alias": []
  },
  {
    "titulo": "Crímenes perfectos",
    "artista": "Andrés Calamaro",
    "alias": []
  },
  {
    "titulo": "De música ligera",
    "artista": "Soda Stereo",
    "alias": []
  },
  {
    "titulo": "Demoliendo hoteles",
    "artista": "Charly García",
    "alias": []
  },
  {
    "titulo": "Desconfío de la vida",
    "artista": "Pappo",
    "alias": [
      "Desconfío"
    ]
  },
  {
    "titulo": "Despiértate nena",
    "artista": "Pescado Rabioso",
    "alias": []
  },
  {
    "titulo": "Don't Let Me Down",
    "artista": "The Beatles",
    "alias": [
      "Dont let me down"
    ]
  },
  {
    "titulo": "¿Dónde están los ladrones?",
    "artista": "Shakira",
    "alias": [
      "Donde estan los ladrones"
    ]
  },
  {
    "titulo": "El 38",
    "artista": "Divididos",
    "alias": [
      "El treinta y ocho"
    ]
  },
  {
    "titulo": "El ángel de los perdedores",
    "artista": "El Soldado",
    "alias": []
  },
  {
    "titulo": "El Che y los Rolling Stones",
    "artista": "Los Rancheros",
    "alias": []
  },
  {
    "titulo": "El equilibrista",
    "artista": "No Te Va Gustar",
    "alias": []
  },
  {
    "titulo": "El fantasma",
    "artista": "Árbol",
    "alias": []
  },
  {
    "titulo": "El final es en donde partí",
    "artista": "La Renga",
    "alias": []
  },
  {
    "titulo": "El oso",
    "artista": "Moris",
    "alias": []
  },
  {
    "titulo": "El rebelde",
    "artista": "La Renga",
    "alias": []
  },
  {
    "titulo": "Ella dijo",
    "artista": "Estelares",
    "alias": []
  },
  {
    "titulo": "Ella usó mi cabeza como un revólver",
    "artista": "Soda Stereo",
    "alias": []
  },
  {
    "titulo": "En el muelle de San Blas",
    "artista": "Maná",
    "alias": [
      "El muelle de San Blas"
    ]
  },
  {
    "titulo": "Eres",
    "artista": "Café Tacvba",
    "alias": [
      "Café Tacuba"
    ]
  },
  {
    "titulo": "Ese maldito momento",
    "artista": "No Te Va Gustar",
    "alias": []
  },
  {
    "titulo": "Espadas y serpientes",
    "artista": "Attaque 77",
    "alias": []
  },
  {
    "titulo": "Flaca",
    "artista": "Andrés Calamaro",
    "alias": []
  },
  {
    "titulo": "Fotografía",
    "artista": "Juanes",
    "alias": []
  },
  {
    "titulo": "Fuego",
    "artista": "Intoxicados",
    "alias": []
  },
  {
    "titulo": "Génesis",
    "artista": "Vox Dei",
    "alias": []
  },
  {
    "titulo": "Hacelo por mí",
    "artista": "Attaque 77",
    "alias": []
  },
  {
    "titulo": "Heathens",
    "artista": "Twenty One Pilots",
    "alias": []
  },
  {
    "titulo": "If I Ain't Got You",
    "artista": "Alicia Keys",
    "alias": [
      "If I aint got you"
    ]
  },
  {
    "titulo": "Imágenes paganas",
    "artista": "Virus",
    "alias": []
  },
  {
    "titulo": "Ji ji ji",
    "artista": "Patricio Rey y sus Redonditos de Ricota",
    "alias": [
      "Jijiji"
    ]
  },
  {
    "titulo": "Juntos a la par",
    "artista": "Pappo",
    "alias": []
  },
  {
    "titulo": "La balada del diablo y la muerte",
    "artista": "La Renga",
    "alias": [
      "Balada del diablo"
    ]
  },
  {
    "titulo": "La bestia pop",
    "artista": "Patricio Rey y sus Redonditos de Ricota",
    "alias": []
  },
  {
    "titulo": "La muralla verde",
    "artista": "Los Enanitos Verdes",
    "alias": []
  },
  {
    "titulo": "La polca",
    "artista": "Catupecu Machu",
    "alias": [
      "La polka"
    ]
  },
  {
    "titulo": "La rata Laly",
    "artista": "León Gieco",
    "alias": [
      "Rata Lali",
      "Rata"
    ]
  },
  {
    "titulo": "Lamento boliviano",
    "artista": "Los Enanitos Verdes",
    "alias": []
  },
  {
    "titulo": "Let It Be",
    "artista": "The Beatles",
    "alias": []
  },
  {
    "titulo": "Llenos de magia",
    "artista": "La Vela Puerca",
    "alias": []
  },
  {
    "titulo": "Loco (tu forma de ser)",
    "artista": "Los Auténticos Decadentes",
    "alias": [
      "Loco",
      "Tu forma de ser"
    ]
  },
  {
    "titulo": "Manuel Santillán, el León",
    "artista": "Los Fabulosos Cadillacs",
    "alias": [
      "El León",
      "Manuel Santillán"
    ]
  },
  {
    "titulo": "Me gusta ese tajo",
    "artista": "Pescado Rabioso",
    "alias": []
  },
  {
    "titulo": "Mil horas",
    "artista": "Los Abuelos de la Nada",
    "alias": []
  },
  {
    "titulo": "Mojada",
    "artista": "Vilma Palma e Vampiros",
    "alias": []
  },
  {
    "titulo": "Mr. Jones",
    "artista": "Sui Generis",
    "alias": [
      "Mister Jones"
    ]
  },
  {
    "titulo": "Mundo agradable",
    "artista": "Serú Girán / David Lebón",
    "alias": []
  },
  {
    "titulo": "Nada es para siempre",
    "artista": "Fabiana Cantilo",
    "alias": []
  },
  {
    "titulo": "No me arrepiento de este amor",
    "artista": "",
    "alias": []
  },
  {
    "titulo": "No me olvides",
    "artista": "Abel Pintos",
    "alias": []
  },
  {
    "titulo": "No podrás",
    "artista": "Cristian Castro",
    "alias": []
  },
  {
    "titulo": "Nos siguen pegando abajo",
    "artista": "Charly García",
    "alias": []
  },
  {
    "titulo": "Nunca quise",
    "artista": "Intoxicados",
    "alias": []
  },
  {
    "titulo": "Paisaje",
    "artista": "Vicentico",
    "alias": []
  },
  {
    "titulo": "Para vestirte hoy",
    "artista": "Lisandro Aristimuño",
    "alias": []
  },
  {
    "titulo": "Pasos al costado",
    "artista": "Turf",
    "alias": []
  },
  {
    "titulo": "Pensamientos",
    "artista": "Airbag",
    "alias": []
  },
  {
    "titulo": "Pensar",
    "artista": "No Te Va Gustar",
    "alias": []
  },
  {
    "titulo": "Pensar en nada",
    "artista": "León Gieco",
    "alias": []
  },
  {
    "titulo": "Perfidia",
    "artista": "",
    "alias": []
  },
  {
    "titulo": "Pies descalzos",
    "artista": "Shakira",
    "alias": []
  },
  {
    "titulo": "Prohibido",
    "artista": "Callejeros",
    "alias": []
  },
  {
    "titulo": "Pronta entrega",
    "artista": "Virus",
    "alias": []
  },
  {
    "titulo": "Pupilas lejanas",
    "artista": "Los Pericos",
    "alias": []
  },
  {
    "titulo": "Qué ves",
    "artista": "Divididos",
    "alias": []
  },
  {
    "titulo": "Resistiré",
    "artista": "",
    "alias": []
  },
  {
    "titulo": "Rezo por vos",
    "artista": "Charly García y Luis Alberto Spinetta",
    "alias": []
  },
  {
    "titulo": "Rock and roll y fiebre",
    "artista": "Pappo",
    "alias": []
  },
  {
    "titulo": "Rock del pedazo",
    "artista": "Ratones Paranoicos",
    "alias": []
  },
  {
    "titulo": "Ruta 66",
    "artista": "Pappo",
    "alias": [
      "Ruta sesenta y seis"
    ]
  },
  {
    "titulo": "Salando las heridas",
    "artista": "Los Rodríguez",
    "alias": []
  },
  {
    "titulo": "Seguir viviendo sin tu amor",
    "artista": "Luis Alberto Spinetta",
    "alias": []
  },
  {
    "titulo": "Será que no me amas",
    "artista": "Luis Miguel",
    "alias": []
  },
  {
    "titulo": "Solo aquí",
    "artista": "Airbag",
    "alias": []
  },
  {
    "titulo": "Spaghetti del rock",
    "artista": "Divididos",
    "alias": [
      "Spaguetti del rock"
    ]
  },
  {
    "titulo": "Sunday Bloody Sunday",
    "artista": "U2",
    "alias": []
  },
  {
    "titulo": "Tan lejos",
    "artista": "No Te Va Gustar",
    "alias": []
  },
  {
    "titulo": "Tan solo",
    "artista": "Los Piojos",
    "alias": []
  },
  {
    "titulo": "Tarea fina",
    "artista": "Patricio Rey y sus Redonditos de Ricota",
    "alias": []
  },
  {
    "titulo": "Te diría",
    "artista": "La Vela Puerca",
    "alias": []
  },
  {
    "titulo": "Té para tres",
    "artista": "Soda Stereo",
    "alias": []
  },
  {
    "titulo": "The Chicken",
    "artista": "Jaco Pastorius / Pee Wee Ellis",
    "alias": []
  },
  {
    "titulo": "The Man Who Sold the World",
    "artista": "Nirvana",
    "alias": []
  },
  {
    "titulo": "Three Little Birds",
    "artista": "Bob Marley",
    "alias": []
  },
  {
    "titulo": "Tu amor",
    "artista": "Charly García y Pedro Aznar",
    "alias": []
  },
  {
    "titulo": "Tu cárcel",
    "artista": "Los Enanitos Verdes",
    "alias": []
  },
  {
    "titulo": "Tu defecto es el mío",
    "artista": "No Te Va Gustar",
    "alias": []
  },
  {
    "titulo": "Tu falta de querer",
    "artista": "Mon Laferte",
    "alias": []
  },
  {
    "titulo": "Tu nombre y el mío",
    "artista": "Lisandro Aristimuño",
    "alias": []
  },
  {
    "titulo": "Tú sin mí",
    "artista": "Dread Mar-I",
    "alias": []
  },
  {
    "titulo": "Tuyo siempre",
    "artista": "Andrés Calamaro",
    "alias": []
  },
  {
    "titulo": "Un ángel para tu soledad",
    "artista": "Patricio Rey y sus Redonditos de Ricota",
    "alias": []
  },
  {
    "titulo": "Un misil en mi placard",
    "artista": "Soda Stereo",
    "alias": []
  },
  {
    "titulo": "Un osito de peluche de Taiwán",
    "artista": "Los Auténticos Decadentes",
    "alias": [
      "Osito de peluche de Taiwán"
    ]
  },
  {
    "titulo": "Un poco de amor francés",
    "artista": "Patricio Rey y sus Redonditos de Ricota",
    "alias": [
      "Amor francés"
    ]
  },
  {
    "titulo": "Una nueva noche fría",
    "artista": "Callejeros",
    "alias": []
  },
  {
    "titulo": "Vasos vacíos",
    "artista": "Los Fabulosos Cadillacs",
    "alias": []
  },
  {
    "titulo": "Vida de topos",
    "artista": "Divididos",
    "alias": []
  },
  {
    "titulo": "Yendo de la cama al living",
    "artista": "Charly García",
    "alias": []
  },
  {
    "titulo": "Yo caníbal",
    "artista": "Patricio Rey y sus Redonditos de Ricota",
    "alias": []
  },
  {
    "titulo": "Yo no me quiero casar",
    "artista": "Turf",
    "alias": []
  }
];
