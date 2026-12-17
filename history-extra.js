/* Additional Nigerian History stories (same structure as learn-content.js) with full study notes.
   DRAFT: written for GradePath from the cited sources; awaiting review by a historian.
   Loaded after learn-content.js and history-study.js; appends to GradePathLearn.history.stories. */
(function (root) {
  "use strict";

  const draft = { status: "draft", reviewer: null, lastReviewed: null, note: "Written for GradePath from the cited sources. Awaiting review by a historian." };
  const ownText = "Original GradePath text. No third-party images, recordings or quotations beyond short titles.";
  const falola = { title: "A History of Nigeria", author: "Toyin Falola and Matthew M. Heaton", year: 2008, publisher: "Cambridge University Press" };
  const isichei = { title: "A History of Nigeria", author: "Elizabeth Isichei", year: 1983, publisher: "Longman" };
  const ikime = { title: "Groundwork of Nigerian History", author: "Obaro Ikime (ed.)", year: 1980, publisher: "Heinemann (for the Historical Society of Nigeria)" };

  const stories = [
    {
      id: "hausa-states", era: "states", region: "north-west", period: "c. 1000 – 1804",
      title: "The Hausa city-states",
      people: "Hausa-speaking communities of Kano, Katsina, Zazzau (Zaria), Gobir, Daura, Rano and Biram",
      summary: "Walled Hausa cities grew into states built on farming, crafts and long-distance trade. Kano and Katsina became great commercial centres on trans-Saharan routes, famous for cloth, leather and dyeing. Islam spread among rulers and traders from the 14th and 15th centuries.",
      evidence: [
        { type: "documentary", note: "The Kano Chronicle, an Arabic history of Kano's rulers written down in the 19th century from older records and traditions." },
        { type: "oral", note: "The Bayajidda legend of the origin of the Hausa states." },
        { type: "interpretation", note: "How literally to read the Bayajidda legend and the early king lists is debated." }
      ],
      viewpoints: ["Some historians read the Bayajidda legend as a memory of newcomers marrying into local ruling families; others treat it as a political charter explaining relations between the states, not as events."],
      artifact: { name: "Kano city walls and Kofar Mata dye pits", note: "Sites still visible in Kano today." },
      sources: [falola, isichei, { title: "The Kano Chronicle (translation)", author: "H. R. Palmer (trans.)", year: 1908, publisher: "Journal of the Royal Anthropological Institute" }],
      activity: "The Kano Chronicle was written down long after many of the events it describes. List two ways a historian could test whether one of its claims is reliable.",
      review: draft, rights: ownText,
      study: {
        background: [
          "Hausa tradition names seven 'true' Hausa states (Hausa Bakwai): Daura, Kano, Katsina, Zazzau, Gobir, Rano and Biram, descended in the Bayajidda legend from a hero who killed a snake at a well in Daura and married its queen.",
          "Each state centred on a walled city (birni) ruled by a Sarki with officials and a council. Kano, under rulers such as Muhammad Rumfa in the late 15th century, built mosques, markets and palace institutions; Islamic scholars such as al-Maghili advised Rumfa on government.",
          "Zazzau is linked in tradition to Queen Amina, remembered as a 16th-century warrior ruler who built walls (ganuwar Amina); historians debate the details of her life. The states often fought each other and paid tribute at times to Bornu or Songhai, until the Sokoto jihad of 1804 replaced their rulers with emirs."
        ],
        timeline: [["c. 1000s", "Early walled settlements develop"], ["1300s–1400s", "Islam spreads among rulers and traders"], ["c. 1463–1499", "Reign of Muhammad Rumfa in Kano"], ["1500s", "Queen Amina of Zazzau (traditional dating)"], ["1804–1808", "Sokoto jihad overthrows the Hausa rulers"]],
        figures: [["Bayajidda", "Legendary founder figure"], ["Muhammad Rumfa", "Reforming ruler of Kano"], ["Amina of Zazzau", "Warrior queen in tradition"], ["Muhammad al-Maghili", "North African scholar who advised Rumfa"]],
        causes: ["Fertile savanna farming", "Craft industries: weaving, dyeing, leatherwork", "Position on trans-Saharan trade routes"],
        consequences: ["Created lasting urban and commercial traditions in northern Nigeria", "Rivalries left the states open to the Sokoto jihad", "Hausa became a major language of trade across West Africa"],
        terms: [["Birni", "Walled city"], ["Sarki", "King or ruler"], ["Hausa Bakwai", "The seven 'true' Hausa states of tradition"], ["Banza Bakwai", "Seven 'illegitimate' states of tradition, such as Zamfara and Kebbi"]],
        questions: ["Account for the rise of the Hausa city-states.", "Describe the political organisation of a Hausa state before 1804.", "Assess the contribution of Muhammad Rumfa to the development of Kano."]
      }
    },
    {
      id: "aro", era: "states", region: "south-east", period: "c. 1690s – 1902",
      title: "The Aro Confederacy and the long oracle",
      people: "The Aro of Arochukwu and their trading settlements across Igboland and beyond",
      summary: "The Aro built a trading network across south-eastern Nigeria, linked by their famous oracle, Ibini Ukpabi (called the 'Long Juju' by the British). People travelled to consult it on disputes; some were judged guilty and sold into slavery. The Aro became major suppliers to the Atlantic slave trade.",
      evidence: [
        { type: "oral", note: "Aro and neighbouring communities' traditions about the founding of Arochukwu and the oracle." },
        { type: "documentary", note: "British reports from the Anglo-Aro War of 1901–1902." },
        { type: "interpretation", note: "Historians weigh the oracle's religious, judicial and commercial roles." }
      ],
      viewpoints: ["The Aro network is described both as a successful system of trade and justice without a single king, and as an engine of the slave trade that caused great suffering. Both are true of different people's experiences."],
      artifact: null,
      sources: [{ title: "The Aro of South-eastern Nigeria, 1650–1980", author: "K. Onwuka Dike and Felicia Ekejiuba", year: 1990, publisher: "University Press (Ibadan)" }, { title: "A History of the Igbo People", author: "Elizabeth Isichei", year: 1976, publisher: "Macmillan" }],
      activity: "The Aro had no central king, yet their network reached far. What held it together? Give two answers from the story.",
      review: draft, rights: ownText,
      study: {
        background: [
          "Arochukwu formed from the meeting of Igbo, Ibibio and other groups in the late 17th century. The Aro set up colonies along trade routes and used alliances with warrior groups such as the Abam, Ohafia and Edda to protect their trade.",
          "The oracle Ibini Ukpabi was presented as the voice of God (Chukwu). Disputes brought to it were judged; those 'eaten' by the oracle were often sold into the Atlantic slave trade through Bonny, Calabar and other ports.",
          "After the abolition of the slave trade, the Aro shifted towards palm produce. Britain saw the Aro and the oracle as an obstacle to its control of the hinterland and launched the Anglo-Aro War (1901–1902); the oracle was destroyed."
        ],
        timeline: [["late 1600s", "Formation of Arochukwu"], ["1700s", "Aro trade network and oracle at their height"], ["1807 onwards", "British abolition of the slave trade changes coastal trade"], ["1901–1902", "Anglo-Aro War; oracle destroyed"]],
        figures: [["Ibini Ukpabi", "The Aro oracle"]],
        causes: ["Religious authority of the oracle", "Skilled traders and a network of settlements", "Alliances with warrior groups", "Demand from the Atlantic slave trade"],
        consequences: ["Linked much of Igboland to coastal trade", "Many people were enslaved and transported", "British conquest opened the hinterland to colonial rule"],
        terms: [["Oracle", "A shrine believed to answer questions on behalf of a deity"], ["Hinterland", "Land inland from the coast"], ["Confederacy", "A loose union of communities"]],
        questions: ["Explain the role of the Aro in the economy of south-eastern Nigeria before 1900.", "Why did the British go to war against the Aro in 1901?", "Assess the importance of the Ibini Ukpabi oracle."]
      }
    },
    {
      id: "delta-states", era: "nineteenth", region: "south-south", period: "c. 1500 – 1890s",
      title: "City-states of the Niger Delta and Jaja of Opobo",
      people: "Ijaw, Itsekiri, Efik and Igbo communities of Bonny, Nembe (Brass), Kalabari, Okrika, Warri and Old Calabar",
      summary: "Delta city-states grew rich as middlemen between the interior and European ships, first in the slave trade and then in palm oil. Trade was organised through 'houses'. Jaja, born in Igboland and once enslaved, rose to head a house in Bonny, founded Opobo in 1869 and controlled the palm oil trade until the British deported him in 1887.",
      evidence: [
        { type: "documentary", note: "Consular reports, traders' letters and treaties." },
        { type: "oral", note: "House and family traditions in Bonny, Opobo, Nembe and Kalabari." },
        { type: "interpretation", note: "K. O. Dike's 1956 study placed African traders, not Europeans, at the centre of this history." }
      ],
      viewpoints: ["British officials described Jaja as an obstacle to free trade; many Nigerian historians see him as an early defender of African economic independence."],
      artifact: null,
      sources: [{ title: "Trade and Politics in the Niger Delta, 1830–1885", author: "K. Onwuka Dike", year: 1956, publisher: "Clarendon Press" }, { title: "The Small Brave City-State: A History of Nembe-Brass in the Niger Delta", author: "E. J. Alagoa", year: 1964, publisher: "Ibadan University Press" }, falola],
      activity: "Jaja rose from enslavement to king. What does his career tell us about how the house system worked?",
      review: draft, rights: ownText,
      study: {
        background: [
          "The house system (wari) organised Delta trade: a house was a trading firm and a family that included free members and enslaved people, who could rise by ability. Houses owned canoes and traded with the interior markets.",
          "After Britain abolished the slave trade (1807) and enforced it with naval patrols, the Delta states switched to palm oil, needed in Europe for soap, candles and machine lubricants. A British consul for the Bights of Benin and Biafra was appointed in 1849 and increasingly interfered in Delta politics.",
          "In 1869, after a conflict within Bonny, Jaja led his followers to found Opobo, cutting Bonny off from its palm oil markets. He traded directly with Britain and blocked European traders from the interior. In 1887 consul Harry Johnston lured him aboard a ship and deported him; he died in 1891 on his way home. The Oil Rivers Protectorate (1885) became the Niger Coast Protectorate (1893)."
        ],
        timeline: [["1807", "Britain abolishes the slave trade"], ["1849", "British consul appointed for the Bights"], ["1869", "Jaja founds Opobo"], ["1884–1885", "Berlin Conference; Oil Rivers Protectorate"], ["1887", "Jaja deported by consul Johnston"], ["1893", "Niger Coast Protectorate"]],
        figures: [["Jaja of Opobo", "Founder of Opobo, palm oil king"], ["Harry Johnston", "British consul who deported Jaja"], ["Nana Olomu", "Itsekiri governor of the river, defeated by the British in 1894"], ["King William Dappa Pepple", "Ruler of Bonny"]],
        causes: ["Position between the interior and the sea", "The house system and canoe fleets", "European demand for enslaved people and then palm oil"],
        consequences: ["Great wealth for Delta traders", "Conflict with British traders who wanted direct access", "British takeover of the Delta in the 1880s–1890s"],
        terms: [["House system", "Trading and family organisation in the Delta states"], ["Middleman", "A trader who stands between producers and buyers"], ["Legitimate trade", "19th-century term for trade in goods other than enslaved people"]],
        questions: ["Explain how the house system worked in the Niger Delta city-states.", "Assess the career of Jaja of Opobo.", "Why did the British intervene in the politics of the Niger Delta in the nineteenth century?"]
      }
    },
    {
      id: "missions", era: "nineteenth", region: "south-west", period: "1842 – 1891",
      title: "Samuel Ajayi Crowther and the Christian missions",
      people: "Missionaries, returnees from Sierra Leone and Brazil, and the communities of Badagry, Abeokuta and Lagos",
      summary: "Christian missions arrived at Badagry in 1842 and spread inland, often led by Africans. Samuel Ajayi Crowther, enslaved as a boy in 1821 and freed by a British naval patrol, became a scholar, translator and in 1864 the first African Anglican bishop. Missions brought Western schooling, printing and new divisions.",
      evidence: [
        { type: "documentary", note: "Mission journals and letters, Crowther's own writings, early newspapers such as Iwe Irohin (1859)." },
        { type: "interpretation", note: "Historians debate whether missions mainly served colonial expansion or African initiative." }
      ],
      viewpoints: ["Missions spread literacy and produced Nigeria's first educated elite; they also attacked local religions and customs, and later European missionaries pushed African leaders such as Crowther aside."],
      artifact: null,
      sources: [{ title: "Christian Missions in Nigeria, 1841–1891: The Making of a New Elite", author: "J. F. Ade Ajayi", year: 1965, publisher: "Longmans" }, falola],
      activity: "Crowther worked on the first Yoruba Bible translation. Why might writing a language down change how people use it?",
      review: draft, rights: ownText,
      study: {
        background: [
          "Freed Africans settled in Sierra Leone ('Saro') and some returned to Badagry, Abeokuta and Lagos in the 1830s–1840s, asking for missionaries. Thomas Birch Freeman (Methodist) reached Badagry in 1842; the Church Missionary Society (Anglican) followed. Abeokuta, the Egba town, welcomed missions partly for protection against Dahomey.",
          "Crowther, born in Osogun around 1809, was captured in 1821, freed in 1822 and educated in Freetown. He joined Niger expeditions, wrote a Yoruba grammar and dictionary, helped translate the Bible into Yoruba, and was consecrated Bishop of the Niger in 1864.",
          "In the 1880s younger European missionaries criticised Crowther's African staff, and he resigned under pressure shortly before his death in 1891. The treatment of Crowther helped inspire African-led churches and early nationalism."
        ],
        timeline: [["1821", "Crowther captured and enslaved"], ["1842", "Missionaries reach Badagry"], ["1846", "Missions established at Abeokuta"], ["1859", "Iwe Irohin newspaper begins at Abeokuta"], ["1864", "Crowther consecrated bishop"], ["1891", "Death of Crowther"]],
        figures: [["Samuel Ajayi Crowther", "First African Anglican bishop, linguist"], ["Thomas Birch Freeman", "Methodist missionary at Badagry"], ["Henry Townsend", "CMS missionary at Abeokuta"]],
        causes: ["Return of freed Africans from Sierra Leone and Brazil", "Anti-slavery movement in Britain", "Local rulers seeking allies, trade and education"],
        consequences: ["Western education and a new educated elite", "Written forms of Nigerian languages", "Growth of African churches; seeds of nationalism"],
        terms: [["Saro", "Freed Africans from Sierra Leone who settled in Nigeria"], ["CMS", "Church Missionary Society"], ["African churches", "Churches founded and led by Africans"]],
        questions: ["Account for the success of Christian missions in Yorubaland between 1842 and 1891.", "Assess the contribution of Samuel Ajayi Crowther to Nigerian history.", "What were the effects of missionary activity on Nigerian society?"]
      }
    },
    {
      id: "nationalism", era: "colonial", region: "national", period: "1920 – 1959",
      title: "Nationalism and the road to independence",
      people: "Educated elites, journalists, workers, students, women's groups and political parties across Nigeria",
      summary: "Nationalists used newspapers, parties, unions and protests to demand a say in government and then independence. From Herbert Macaulay's NNDP (1923) to the regional parties of the 1950s, the movement grew in strength but also split along regional lines.",
      evidence: [
        { type: "documentary", note: "Newspapers such as the West African Pilot, party manifestos, constitutions and conference records." },
        { type: "interpretation", note: "Historians debate how far nationalism was national or regional." }
      ],
      viewpoints: ["Some stress the unity of the anti-colonial struggle; others stress that parties built regional and ethnic bases that weakened national unity after 1960."],
      artifact: null,
      sources: [{ title: "Nigeria: Background to Nationalism", author: "James S. Coleman", year: 1958, publisher: "University of California Press" }, falola, ikime],
      activity: "Compare the constitutions of 1922 and 1951. In one sentence each, say what changed for ordinary Nigerians.",
      review: draft, rights: ownText,
      study: {
        background: [
          "The Clifford Constitution of 1922 introduced the elective principle: four elected members in the Legislative Council (three for Lagos, one for Calabar). Herbert Macaulay's Nigerian National Democratic Party (1923) won those seats. The Nigerian Youth Movement (1934–) and Nnamdi Azikiwe's West African Pilot (1937) spread nationalist ideas.",
          "The NCNC was founded in 1944 with Macaulay as president and Azikiwe as secretary. The 1945 general strike showed the power of organised labour. The Richards Constitution (1946) created regional houses; the Macpherson Constitution (1951) brought elected regional governments; the Action Group (Awolowo) and the Northern People's Congress (Ahmadu Bello) became the main regional parties.",
          "In 1953 Anthony Enahoro moved a motion for self-government in 1956; Northern opposition led to crisis and the Kano riots. The Lyttelton Constitution (1954) created a true federation. The regions became self-governing in 1957 and 1959, leading to independence in 1960."
        ],
        timeline: [["1922", "Clifford Constitution introduces elections"], ["1923", "NNDP founded by Herbert Macaulay"], ["1937", "West African Pilot founded by Azikiwe"], ["1944", "NCNC founded"], ["1945", "General strike"], ["1946", "Richards Constitution"], ["1951", "Macpherson Constitution; Action Group and NPC become parties"], ["1953", "Self-government motion and crisis"], ["1954", "Lyttelton Constitution: federal system"]],
        figures: [["Herbert Macaulay", "Founder of the NNDP, 'father of Nigerian nationalism'"], ["Nnamdi Azikiwe", "Journalist and NCNC leader"], ["Obafemi Awolowo", "Action Group leader"], ["Ahmadu Bello", "NPC leader"], ["Anthony Enahoro", "Moved the 1953 self-government motion"], ["Michael Imoudu", "Labour leader of the 1945 strike"]],
        causes: ["Western education and a growing press", "Racial discrimination and exclusion from government", "Effects of the Second World War and the Atlantic Charter", "Economic grievances of workers and farmers"],
        consequences: ["Step-by-step constitutional reform", "A federal system built around three regions", "Political parties organised largely on regional bases"],
        terms: [["Elective principle", "Choosing representatives by election"], ["Legislative Council", "Colonial law-making body"], ["Nationalism", "A movement for self-rule and national identity"]],
        questions: ["Examine the factors that promoted the growth of nationalism in Nigeria after 1945.", "Compare the Richards and Macpherson Constitutions.", "Assess the role of the press in the Nigerian nationalist movement."]
      }
    },
    {
      id: "egba-women", era: "colonial", region: "south-west", period: "1946 – 1949",
      title: "The Abeokuta women's revolt",
      people: "Market women of Abeokuta and the Abeokuta Women's Union",
      summary: "Egba market women, led by Funmilayo Ransome-Kuti and the Abeokuta Women's Union, protested against unfair taxes on women and abuses by the Native Authority. After years of protests and sit-ins at the palace, the Alake, Ademola II, left the throne in 1949 and taxes on women were reformed.",
      evidence: [
        { type: "documentary", note: "Union records, petitions, newspaper reports and colonial files." },
        { type: "oral", note: "Interviews and memories of participants." }
      ],
      viewpoints: ["The revolt is seen both as a local tax protest and as part of a wider nationalist and women's rights movement in Nigeria."],
      artifact: null,
      sources: [{ title: "For Women and the Nation: Funmilayo Ransome-Kuti of Nigeria", author: "Cheryl Johnson-Odim and Nina Emma Mba", year: 1997, publisher: "University of Illinois Press" }, { title: "The Great Upheaval: Women and Nation in Postwar Nigeria", author: "Judith A. Byfield", year: 2021, publisher: "Ohio University Press" }],
      activity: "The women held all-night vigils outside the palace, singing protest songs. Why were these methods effective against a ruler backed by the colonial government?",
      review: draft, rights: ownText,
      study: {
        background: [
          "In Abeokuta, women paid a flat-rate tax and faced price controls and seizures of goods during and after the Second World War. Many blamed the Alake, Ademola II, and the colonial-backed Native Authority.",
          "Funmilayo Ransome-Kuti, a teacher, turned a ladies' club into the Abeokuta Women's Union (1946), open to market women. The Union petitioned, refused to pay taxes, and organised mass demonstrations and vigils at the palace in 1947 and 1948.",
          "In January 1949 Ademola II left the throne (he returned in 1950), and women's taxes were changed and women were later included in local government. Ransome-Kuti went on to work in national and international women's movements."
        ],
        timeline: [["1946", "Abeokuta Women's Union formed"], ["1947", "Mass protests and vigils at the palace"], ["1948", "Continued protests; tax refusal"], ["January 1949", "Alake Ademola II leaves the throne"], ["1950", "Ademola II returns"]],
        figures: [["Funmilayo Ransome-Kuti", "Leader of the Abeokuta Women's Union"], ["Alake Ademola II", "Ruler of Abeokuta"]],
        causes: ["Unfair taxation of women", "Wartime price controls and seizures", "Abuses by the Native Authority"],
        consequences: ["Tax reform and women's representation in local government", "A model for women's political action in Nigeria"],
        terms: [["Native Authority", "Local government under indirect rule"], ["Flat-rate tax", "The same tax regardless of income"]],
        questions: ["Explain the causes of the Abeokuta women's protests of 1946–1949.", "Assess the role of Funmilayo Ransome-Kuti in Nigerian history.", "Compare the Abeokuta revolt with the Women's War of 1929."]
      }
    },
    {
      id: "first-republic", era: "nation", region: "national", period: "1960 – 1966",
      title: "The First Republic and the 1966 coups",
      people: "Politicians, soldiers and voters of the regions",
      summary: "Nigeria's First Republic was shaken by a series of crises: the Action Group split and Western emergency of 1962, the disputed census of 1962–1963, the 1964 federal election and the violent 1965 Western election. In January 1966 young officers staged a coup; in July a counter-coup brought Yakubu Gowon to power.",
      evidence: [
        { type: "documentary", note: "Government records, election results, newspapers and later memoirs of participants." },
        { type: "interpretation", note: "Historians and participants disagree on the motives of the January 1966 plotters." }
      ],
      viewpoints: ["The January 1966 coup was seen by some as a reformist move against corruption, and by others as an ethnically one-sided attack because most leaders killed were from the North and West. These perceptions shaped the July counter-coup."],
      artifact: null,
      sources: [{ title: "Oil, Politics and Violence: Nigeria's Military Coup Culture (1966–1976)", author: "Max Siollun", year: 2009, publisher: "Algora Publishing" }, falola],
      activity: "List the crises of 1962–1965 in order. Which one do you think did most to weaken trust in the system, and why?",
      review: draft, rights: ownText,
      study: {
        background: [
          "In 1962 the Action Group split between Obafemi Awolowo and Samuel Akintola; violence in the Western House of Assembly led the federal government to declare a state of emergency. Awolowo was later tried and jailed for treasonable felony.",
          "The 1962 census was cancelled amid accusations of inflated figures; the 1963 recount was also disputed. The 1964 federal election was boycotted in parts of the country, and the 1965 Western Region election was marked by rigging and violence ('Operation Wetie').",
          "On 15 January 1966 a group of majors, including Chukwuma Kaduna Nzeogwu, killed Prime Minister Balewa, Premier Ahmadu Bello, Premier Akintola and others. Major-General Johnson Aguiyi-Ironsi took control. His Unification Decree (No. 34) abolishing the regions raised fears in the North. On 29 July 1966 northern officers staged a counter-coup; Ironsi was killed and Lieutenant Colonel Yakubu Gowon became head of state."
        ],
        timeline: [["1962", "Action Group crisis; Western emergency"], ["1962–1963", "Census controversy"], ["1964", "Disputed federal election"], ["1965", "Violent Western Region election"], ["15 January 1966", "First military coup"], ["May 1966", "Unification Decree"], ["29 July 1966", "Counter-coup; Gowon in power"]],
        figures: [["Abubakar Tafawa Balewa", "Prime Minister, killed in January 1966"], ["Ahmadu Bello", "Premier of the North, killed in January 1966"], ["Chukwuma Kaduna Nzeogwu", "A leader of the January coup"], ["Johnson Aguiyi-Ironsi", "Military head of state, January–July 1966"], ["Yakubu Gowon", "Head of state from July 1966"]],
        causes: ["Regional rivalry and an unbalanced federation", "Disputed census and elections", "Corruption and violence in politics", "Divisions within the army"],
        consequences: ["Thirteen years of military rule began", "Ethnic killings and the flight of Easterners", "Led towards the civil war of 1967–1970"],
        terms: [["Coup d'état", "Sudden, illegal seizure of power, often by the army"], ["State of emergency", "Suspension of normal government in a crisis"], ["Census", "Official count of the population"]],
        questions: ["Examine the factors that led to the collapse of the First Republic.", "Why did the army intervene in Nigerian politics in January 1966?", "Assess the importance of the census crises of 1962–1963."]
      }
    },
    {
      id: "oil-ogoni", era: "nation", region: "south-south", period: "1956 – 1995",
      title: "Oil, the Delta and the Ogoni struggle",
      people: "Communities of the Niger Delta, including the Ogoni, oil companies and federal governments",
      summary: "Oil was found at Oloibiri in 1956. By the 1970s it supplied most of Nigeria's export earnings, but the Delta communities where it was produced suffered pollution and poverty. The Ogoni, through MOSOP and the writer Ken Saro-Wiwa, campaigned for rights and compensation. In 1995 Saro-Wiwa and eight others were executed after a trial widely condemned as unfair.",
      evidence: [
        { type: "documentary", note: "Oil production figures, the Ogoni Bill of Rights (1990), trial records, international reports." },
        { type: "interpretation", note: "Debates over 'resource control' and how oil wealth should be shared continue." }
      ],
      viewpoints: ["The federal government saw oil revenue as national wealth to be shared across all states; Delta activists argued that producing communities bore the costs and deserved control or a fair share."],
      artifact: null,
      sources: [falola, { title: "A Month and a Day: A Detention Diary", author: "Ken Saro-Wiwa", year: 1995, publisher: "Penguin (memoir)" }, { title: "Oil, Politics and Violence", author: "Max Siollun", year: 2009, publisher: "Algora Publishing" }],
      activity: "Write two sentences on oil wealth: one from the view of a farmer in Ogoni, one from the view of a federal finance minister.",
      review: draft, rights: ownText,
      study: {
        background: [
          "Shell-BP struck commercial oil at Oloibiri (in today's Bayelsa State) in 1956, and exports began in 1958. Nigeria joined OPEC in 1971. The oil boom of the 1970s brought huge revenue but also dependence on oil and neglect of agriculture.",
          "Gas flaring, spills and the loss of farmland and fishing waters harmed Delta communities, many of which lacked roads, power and clean water. The Movement for the Survival of the Ogoni People (MOSOP) issued the Ogoni Bill of Rights in 1990 and organised mass non-violent protests from 1993.",
          "In 1994 four Ogoni chiefs were murdered. Saro-Wiwa and others were tried by a special military tribunal and hanged on 10 November 1995 despite international appeals. Nigeria was suspended from the Commonwealth. Later Delta agitation included armed militancy in the 2000s and an amnesty programme in 2009."
        ],
        timeline: [["1956", "Oil found at Oloibiri"], ["1958", "First oil exports"], ["1971", "Nigeria joins OPEC"], ["1990", "Ogoni Bill of Rights"], ["1993", "Mass Ogoni protests"], ["10 November 1995", "Execution of Ken Saro-Wiwa and eight others"], ["2009", "Amnesty for Delta militants"]],
        figures: [["Ken Saro-Wiwa", "Writer and MOSOP leader"], ["Sani Abacha", "Military head of state in 1995"]],
        causes: ["Environmental damage from oil production", "Poverty and neglect in producing areas", "Disputes over revenue sharing"],
        consequences: ["International condemnation and Commonwealth suspension", "Lasting debates on resource control and the environment", "Creation later of bodies such as the Niger Delta Development Commission (2000)"],
        terms: [["Resource control", "Producing areas controlling or sharing more of their resources' revenue"], ["Gas flaring", "Burning off natural gas released during oil production"], ["OPEC", "Organization of the Petroleum Exporting Countries"]],
        questions: ["Assess the impact of oil on the Nigerian economy since 1956.", "Explain the causes of the Ogoni struggle.", "Why did the execution of Ken Saro-Wiwa attract international attention?"]
      }
    }
  ];

  const L = root.GradePathLearn;
  if (L?.history) L.history.stories.push(...stories);
  root.GradePathHistoryExtra = stories;
  if (typeof module !== "undefined" && module.exports) module.exports = stories;
})(globalThis);
