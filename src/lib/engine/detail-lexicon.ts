// Complete, source-backed constructions for context and attributed statements.
// These describe the source's claims, never medical efficacy or product approval by a regulator.
export const DETAIL_LEXICON = {
  recognition_scope: {
    en: [
      "The report describes the seal as independent validation of product quality, purity and the accuracy of information on the label",
      "The scope described for the seal covers quality, purity and label accuracy through independent validation",
    ],
    es: [
      "La información describe el sello como una validación independiente de la calidad, la pureza y la exactitud de la información del etiquetado",
      "El alcance atribuido al sello comprende la calidad, la pureza y la exactitud del etiquetado mediante una validación independiente",
    ],
    pt: [
      "A informação descreve o selo como uma validação independente da qualidade, da pureza e da exatidão das informações do rótulo",
      "O alcance atribuído ao selo abrange qualidade, pureza e exatidão do rótulo por meio de validação independente",
    ],
  },
  independent_evaluation: {
    en: [
      "{institution}'s independent evaluations complement {subject}'s own quality program, according to the report",
      "The report places {institution}'s independent evaluations alongside the internal quality program maintained by {subject}",
    ],
    es: [
      "Las evaluaciones independientes de {institution} complementan el programa de calidad propio de {subject}, según la información publicada",
      "La información sitúa las evaluaciones independientes de {institution} junto al programa interno de calidad de {subject}",
    ],
    pt: [
      "As avaliações independentes de {institution} complementam o programa de qualidade da própria {subject}, segundo a informação publicada",
      "A informação situa as avaliações independentes de {institution} ao lado do programa interno de qualidade da {subject}",
    ],
  },
  manufacturing_standards: {
    en: [
      "The manufacturing arrangements described for {subject} include a facility in {city} that is registered with the FDA and holds GMP certification; those descriptions refer to the facility",
      "The report identifies a facility in {city}, registered with the FDA and GMP-certified, as part of {subject}'s supplement manufacturing arrangements",
    ],
    es: [
      "La fabricación descrita para {subject} incluye una instalación en {city} registrada ante la FDA y con certificación GMP; esas condiciones se refieren a la instalación",
      "La información identifica una instalación en {city}, registrada ante la FDA y con certificación GMP, como parte de la fabricación de suplementos de {subject}",
    ],
    pt: [
      "A fabricação descrita para a {subject} inclui uma instalação em {city} registrada na FDA e com certificação GMP; essas condições se referem à instalação",
      "A informação identifica uma instalação em {city}, registrada na FDA e com certificação GMP, como parte da fabricação de suplementos da {subject}",
    ],
  },
  internal_testing: {
    en: [
      "The report also describes internal testing within {subject}'s quality program, using protocols characterized in the source as “gold-standard testing protocols”",
      "Internal testing is another component of {subject}'s quality program; the source describes its methods as “gold-standard testing protocols”",
    ],
    es: [
      "La información también describe pruebas internas dentro del programa de calidad de {subject}, con protocolos que la fuente caracteriza como “gold-standard testing protocols”",
      "Las pruebas internas son otro componente del programa de calidad de {subject}; la fuente describe sus métodos como “gold-standard testing protocols”",
    ],
    pt: [
      "A informação também descreve testes internos no programa de qualidade da {subject}, com protocolos que a fonte caracteriza como “gold-standard testing protocols”",
      "Os testes internos são outro componente do programa de qualidade da {subject}; a fonte descreve seus métodos como “gold-standard testing protocols”",
    ],
  },
  testing_statement: {
    en: [
      "{person}, {role} at {subject}, said the company tests its products, ingredients and manufacturing processes rigorously. In the remarks reproduced by {publication}, the executive linked independent testing to validation of the company's own standards",
      "In remarks reproduced by {publication}, {person}, {role} at {subject}, described rigorous testing of products, ingredients and manufacturing processes, and said independent testing helps validate the standards the company sets for itself",
    ],
    es: [
      "{person}, {role} de {subject}, explicó que la empresa somete sus productos, ingredientes y procesos de fabricación a pruebas rigurosas. En las declaraciones recogidas por {publication}, vinculó los controles independientes con la validación de los estándares que la propia compañía se fija",
      "En declaraciones recogidas por {publication}, {person}, {role} de {subject}, describió pruebas rigurosas de productos, ingredientes y procesos de fabricación, y señaló que los controles independientes ayudan a validar los estándares fijados por la empresa",
    ],
    pt: [
      "{person}, {role} da {subject}, explicou que a empresa submete produtos, ingredientes e processos de fabricação a testes rigorosos. Nas declarações reproduzidas por {publication}, relacionou os testes independentes à validação dos padrões estabelecidos pela própria companhia",
      "Em declarações reproduzidas por {publication}, {person}, {role} da {subject}, descreveu testes rigorosos de produtos, ingredientes e processos de fabricação, e afirmou que os testes independentes ajudam a validar os padrões estabelecidos pela empresa",
    ],
  },
  quality_history_statement: {
    en: [
      "{person}, {role} at {subject}, said quality has been a company priority for more than {count} years, from formulation to manufacturing and testing. The remarks reproduced by {publication} present independent recognition as additional validation of the company's standards",
      "In remarks reproduced by {publication}, {person}, {role} at {subject}, described a quality focus spanning more than {count} years and covering formulation, manufacturing and testing, with independent recognition providing additional validation of the company's standards",
    ],
    es: [
      "{person}, {role} de {subject}, afirmó que la calidad ha sido una prioridad de la empresa durante más de {count} años, desde la formulación hasta la fabricación y las pruebas. Las declaraciones recogidas por {publication} presentan el reconocimiento independiente como una validación adicional de los estándares de la compañía",
      "En declaraciones recogidas por {publication}, {person}, {role} de {subject}, describió una atención a la calidad de más de {count} años que abarca formulación, fabricación y pruebas, y presentó el reconocimiento independiente como una validación adicional de los estándares de la empresa",
    ],
    pt: [
      "{person}, {role} da {subject}, afirmou que a qualidade tem sido uma prioridade da empresa há mais de {count} anos, da formulação à fabricação e aos testes. As declarações reproduzidas por {publication} apresentam o reconhecimento independente como uma validação adicional dos padrões da companhia",
      "Em declarações reproduzidas por {publication}, {person}, {role} da {subject}, descreveu um foco na qualidade de mais de {count} anos que abrange formulação, fabricação e testes, e apresentou o reconhecimento independente como uma validação adicional dos padrões da empresa",
    ],
  },
  founded: {
    en: ["{subject} was founded in {date}", "The founding year reported for {subject} is {date}"],
    es: [
      "{subject} fue fundada en {date}",
      "El año de fundación comunicado para {subject} es {date}",
    ],
    pt: ["{subject} foi fundada em {date}", "O ano de fundação informado para {subject} é {date}"],
  },
  headquarters: {
    en: [
      "{subject} is headquartered in {city}",
      "The headquarters reported for {subject} are in {city}",
    ],
    es: [
      "{subject} tiene su sede en {city}",
      "La sede comunicada para {subject} se encuentra en {city}",
    ],
    pt: ["{subject} tem sede em {city}", "A sede informada para {subject} fica em {city}"],
  },
  prior_role: {
    en: [
      "{person} previously served as {role} at {partner}",
      "The previous experience reported for {person} includes the role of {role} at {partner}",
    ],
    es: [
      "{person} ocupó anteriormente el cargo de {role} en {partner}",
      "La experiencia previa comunicada para {person} incluye el cargo de {role} en {partner}",
    ],
    pt: [
      "{person} ocupou anteriormente o cargo de {role} na {partner}",
      "A experiência anterior informada para {person} inclui o cargo de {role} na {partner}",
    ],
  },
  event_attendance: {
    en: [
      "The attendance reported for {event} was {count} people",
      "{event} brought together {count} people, according to the report",
    ],
    es: [
      "La asistencia comunicada para {event} fue de {count} personas",
      "{event} reunió a {count} personas, según la información publicada",
    ],
    pt: [
      "O público informado para {event} foi de {count} pessoas",
      "{event} reuniu {count} pessoas, segundo a informação publicada",
    ],
  },
  event_location: {
    en: ["{event} took place in {place}", "The location reported for {event} was {place}"],
    es: ["{event} se celebró en {place}", "El lugar comunicado para {event} fue {place}"],
    pt: ["{event} aconteceu em {place}", "O local informado para {event} foi {place}"],
  },
  event_duration: {
    en: ["{event} ran for {count} weeks", "The reported duration of {event} was {count} weeks"],
    es: [
      "{event} se desarrolló durante {count} semanas",
      "La duración comunicada para {event} fue de {count} semanas",
    ],
    pt: [
      "{event} ocorreu ao longo de {count} semanas",
      "A duração informada para {event} foi de {count} semanas",
    ],
  },
  product_count: {
    en: [
      "{subject} unveiled {count} new products during {event}",
      "The product announcements by {subject} during {event} covered {count} new products",
    ],
    es: [
      "{subject} presentó {count} nuevos productos durante {event}",
      "Los anuncios de productos de {subject} durante {event} abarcaron {count} nuevos productos",
    ],
    pt: [
      "{subject} apresentou {count} novos produtos durante {event}",
      "Os anúncios de produtos da {subject} durante {event} abrangeram {count} novos produtos",
    ],
  },
  appointment_scope: {
    en: [
      "{person} will oversee the company's operations in {place}",
      "The responsibilities announced for {person} include overseeing the company's operations in {place}",
    ],
    es: [
      "{person} supervisará las operaciones de la empresa en {place}",
      "Las responsabilidades anunciadas para {person} incluyen la supervisión de las operaciones de la empresa en {place}",
    ],
    pt: [
      "{person} supervisionará as operações da empresa em {place}",
      "As responsabilidades anunciadas para {person} incluem a supervisão das operações da empresa em {place}",
    ],
  },
} as const;
