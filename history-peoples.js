/* Peoples of Nigeria: histories of individual peoples, with study notes.
   DRAFT: written for GradePath from the cited sources; awaiting review by a historian AND by members of each
   community. Traditions of origin often differ between families and towns; where they do, the text says so
   rather than choosing one. Loaded after learn-content.js; adds the "peoples" era and appends stories. */
(function (root) {
  "use strict";

  const review = { status: "draft", reviewer: null, lastReviewed: null, note: "Written for GradePath from the cited sources. Awaiting review by a historian and by members of the community." };
  const ownText = "Original GradePath text. No third-party images, recordings or quotations beyond short titles.";
  const falola = { title: "A History of Nigeria", author: "Toyin Falola and Matthew M. Heaton", year: 2008, publisher: "Cambridge University Press" };
  const alagoaRivers = { title: "The Land and People of Rivers State: Eastern Niger Delta", author: "E. J. Alagoa and A. A. Derefaka (eds.)", year: 2002, publisher: "Onyoma Research Publications" };
  const alagoaDelta = { title: "A History of the Niger Delta", author: "E. J. Alagoa", year: 1972, publisher: "Ibadan University Press" };
  const story = (fields) => ({ era: "peoples", artifact: null, review, rights: ownText, ...fields });

  const stories = [
    story({
      id: "urhobo", region: "south-south", period: "Origins to today",
      title: "The Urhobo",
      people: "Urhobo communities of Delta State, organised in more than twenty kingdoms or clans",
      summary: "The Urhobo are one of the largest peoples of the western Niger Delta. They speak an Edoid language and live in kingdoms such as Agbon, Okpe, Ughelli, Oghara and Olomu. Their history includes farming and fishing in the rainforest and creeks, the palm oil trade of the 19th century, and early 20th-century organisation through the Urhobo Progress Union.",
      evidence: [
        { type: "oral", note: "Kingdom and family traditions, which differ on origins: many link founders to the Benin area, others hold that the Urhobo have always lived in their present homeland." },
        { type: "documentary", note: "Colonial reports, missionary records and the papers of the Urhobo Progress Union." },
        { type: "interpretation", note: "Historians use language evidence to show the Urhobo, Isoko, Edo and others share an Edoid language family." }
      ],
      viewpoints: ["Traditions of migration from Benin and traditions of local origin both exist. Many historians read the Benin connection as links between ruling families or groups of migrants, not the origin of the whole people."],
      sources: [{ title: "The Urhobo People", author: "Onigu Otite (ed.)", year: 1982, publisher: "Heinemann Educational Books (Nigeria)" }, { title: "A History of the Urhobo People of Niger Delta", author: "Peter P. Ekeh (ed.)", year: 2007, publisher: "Urhobo Historical Society" }, alagoaDelta],
      activity: "Two Urhobo kingdoms tell different stories about where their founders came from. How could a historian use language, place names and neighbours' traditions to test them?",
      study: {
        background: [
          "Urhobo land lies between the Benin kingdom to the north, the Itsekiri and Ijaw to the south and west, and the Isoko to the east, a landscape of rainforest, rivers and creeks. Communities farmed yams and cassava, fished, and tapped palm trees for oil and wine.",
          "Society was organised in kingdoms (often called clans in colonial writing), each with its own ruler or council of elders and age grades that organised work, defence and community duties. Religion centred on a high god (Oghene) together with ancestors and spirits such as Edjo and Erivwin.",
          "In the 19th century Urhobo palm oil passed through Itsekiri and Ijaw middlemen to European ships. Under colonial rule the British grouped the Urhobo and Isoko together as 'Sobo', a name both rejected. The Urhobo Progress Union, founded in 1931, promoted education and identity; its leaders, such as Mukoro Mowoe, became important in regional politics."
        ],
        timeline: [["Before 1500", "Urhobo kingdoms develop in their present homeland (dates uncertain)"], ["1800s", "Palm oil trade through Itsekiri and Ijaw middlemen"], ["c. 1890s–1900s", "British control established"], ["1931", "Urhobo Progress Union founded"], ["1991", "Delta State created, with a large Urhobo population"]],
        figures: [["Mukoro Mowoe", "Leader of the Urhobo Progress Union and politician (died 1948)"], ["Onigu Otite", "Sociologist who edited 'The Urhobo People'"]],
        causes: ["Fertile land, rivers and palm trees supported farming, fishing and trade", "Kingdom and age-grade institutions organised community life", "Education and town unions shaped 20th-century identity"],
        consequences: ["A strong, distinct Urhobo identity within the Niger Delta", "Central role in the palm oil and later oil economy of Delta State", "Long tradition of educational and civic organisations"],
        terms: [["Edoid", "A language family that includes Edo, Urhobo, Isoko and others"], ["Age grade", "A group of people of similar age with shared duties"], ["Sobo", "A colonial-era name for Urhobo and Isoko that both peoples rejected"]],
        questions: ["Describe the political organisation of the Urhobo before colonial rule.", "How did the palm oil trade affect the Urhobo in the nineteenth century?", "Assess the role of the Urhobo Progress Union in the twentieth century."]
      }
    }),
    story({
      id: "isoko", region: "south-south", period: "Origins to today",
      title: "The Isoko",
      people: "Isoko communities of Delta State, such as Oleh, Ozoro, Emevor, Igbide, Uzere, Owhe and Aviara",
      summary: "The Isoko live east of the Urhobo in Delta State and speak an Edoid language closely related to Urhobo. They were organised in many small, independent communities rather than one kingdom. For decades colonial officials lumped them together with the Urhobo; Isoko people campaigned to have their own identity recognised.",
      evidence: [
        { type: "oral", note: "Community traditions of origin; several towns trace founders to the Benin area, others to Igbo or Ijaw neighbours." },
        { type: "documentary", note: "Colonial intelligence and assessment reports of the 1920s–1930s." },
        { type: "interpretation", note: "Obaro Ikime, himself Isoko, wrote the first full historical survey (1972)." }
      ],
      viewpoints: ["Isoko traditions point to more than one origin for different towns. Historians generally see the Isoko as a people formed in the area from several streams of settlers, not a single migration."],
      sources: [{ title: "The Isoko People: A Historical Survey", author: "Obaro Ikime", year: 1972, publisher: "Ibadan University Press" }, alagoaDelta],
      activity: "Why might a colonial government prefer to treat the Urhobo and Isoko as one group? Why did the Isoko object?",
      study: {
        background: [
          "Isoko country is low-lying, with rivers and swamps that flood seasonally. Communities farmed, fished and traded palm produce, and each town or clan (such as Oleh, Ozoro, Emevor, Igbide, Uzere, Owhe and Aviara) ran its own affairs.",
          "Government rested on elders and age grades; some communities had titled rulers. Religion recognised a high god (Oghene) together with ancestors and local deities.",
          "British rule came at the end of the 19th century. Colonial officials grouped the Isoko with the Urhobo as 'Sobo'. Isoko leaders and the Isoko Development Union pressed for separate recognition and development. Oil was later found in Isoko land, bringing revenue debates and environmental damage like elsewhere in the Delta."
        ],
        timeline: [["Before 1600", "Isoko communities settle the area (dates uncertain)"], ["1800s", "Palm produce trade"], ["c. 1900s", "British control established"], ["1930s–1950s", "Campaigns for separate Isoko recognition"], ["1972", "Ikime's 'The Isoko People' published"]],
        figures: [["Obaro Ikime", "Historian who wrote the first full history of the Isoko"]],
        causes: ["Many independent communities rather than one centralised state", "Shared Edoid language and culture with the Urhobo", "Colonial grouping as 'Sobo'"],
        consequences: ["A distinct Isoko identity recognised in the 20th century", "Local government and development unions organised by community", "Effects of oil production on land and rivers"],
        terms: [["Clan", "Here: a group of related communities with shared traditions"], ["Development union", "An association of people from one area raising funds and pressing for local development"]],
        questions: ["Explain why the Isoko sought recognition as a distinct people.", "Compare the political organisation of the Isoko and the Benin kingdom.", "What can oral traditions tell historians about Isoko origins?"]
      }
    }),
    story({
      id: "ogoni", region: "south-south", period: "Origins to today",
      title: "The Ogoni",
      people: "Ogoni communities of Rivers State: the Khana, Gokana, Tai and Eleme",
      summary: "The Ogoni live east of Port Harcourt on fertile land between rivers and creeks. They speak Ogoni languages (Khana, Gokana, Tai and Eleme) and were farmers and fishers organised in independent kingdoms. In the late 20th century their campaign against oil pollution and for political rights made them known worldwide.",
      evidence: [
        { type: "oral", note: "Traditions that place an early Ogoni settlement at Nama in Khana." },
        { type: "documentary", note: "Colonial records; the Ogoni Bill of Rights (1990); court and human rights reports of the 1990s." },
        { type: "interpretation", note: "Linguists group the Ogoni languages in the Cross River branch of Niger-Congo." }
      ],
      viewpoints: ["Federal governments treated oil revenue as national property; Ogoni leaders argued that the people who bore the pollution should control or share in it. See also the story 'Oil, the Delta and the Ogoni struggle'."],
      sources: [alagoaRivers, { title: "Genocide in Nigeria: The Ogoni Tragedy", author: "Ken Saro-Wiwa", year: 1992, publisher: "Saros International (campaign text)" }, falola],
      activity: "Ken Saro-Wiwa's book was written as a campaign text. How should a historian use a source written to persuade?",
      study: {
        background: [
          "Ogoni land (about 1,000 square kilometres) supported farming of yams and cassava and fishing in the creeks. Communities were grouped in kingdoms within the four language areas, ruled by chiefs and councils.",
          "Ogoni traditions of origin centre on Nama in Khana. The Ogoni kept their distinct languages despite trade with Ijaw, Igbo and Ibibio neighbours.",
          "Oil production began in Ogoni land in the late 1950s. Pollution and poverty led to the Movement for the Survival of the Ogoni People (MOSOP), founded in 1990, which issued the Ogoni Bill of Rights. After mass protests in 1993, Shell withdrew from Ogoni land; in 1995 Ken Saro-Wiwa and eight others were executed. A UNEP environmental assessment of Ogoniland was published in 2011."
        ],
        timeline: [["Before 1500", "Ogoni kingdoms develop (dates uncertain)"], ["Late 1950s", "Oil production begins in Ogoni land"], ["1990", "MOSOP founded; Ogoni Bill of Rights"], ["4 January 1993", "Mass Ogoni protest"], ["10 November 1995", "Ken Saro-Wiwa and eight others executed"], ["2011", "UNEP Environmental Assessment of Ogoniland"]],
        figures: [["Ken Saro-Wiwa", "Writer and MOSOP leader"], ["The Ogoni Nine", "Saro-Wiwa and eight others executed in 1995"]],
        causes: ["Fertile land and creeks supporting farming and fishing", "Distinct languages and kingdoms", "Oil production and its environmental effects"],
        consequences: ["International attention to oil pollution in the Delta", "Lasting demands for clean-up and political rights", "The Ogoni struggle became a model of non-violent environmental protest"],
        terms: [["MOSOP", "Movement for the Survival of the Ogoni People"], ["Environmental assessment", "A scientific study of damage to land, water and health"]],
        questions: ["Describe the traditional organisation of Ogoni society.", "Explain the aims of the Ogoni Bill of Rights.", "Assess the impact of oil production on the Ogoni people."]
      }
    }),
    story({
      id: "ikwerre", region: "south-south", period: "Origins to today",
      title: "The Ikwerre",
      people: "Ikwerre communities of Rivers State, including the land on which Port Harcourt was built",
      summary: "The Ikwerre live in the upland forest north of the Niger Delta swamps, around and beneath today's Port Harcourt. Their language belongs to the Igboid group, and the question of how Ikwerre identity relates to Igbo identity has been widely debated. When the British built Port Harcourt from 1912, much of the land came from Ikwerre communities such as Diobu.",
      evidence: [
        { type: "oral", note: "Community traditions of origin and of land ownership." },
        { type: "documentary", note: "Colonial land acquisition records for Port Harcourt (1912–1913 onwards)." },
        { type: "interpretation", note: "Linguists classify Ikwerre as an Igboid language; Ikwerre people generally see themselves as a distinct people." }
      ],
      viewpoints: ["Some writers have treated the Ikwerre as an Igbo subgroup because of language links; many Ikwerre leaders and scholars reject this and emphasise a separate identity and history. Students should note how language, politics and self-identification can differ."],
      sources: [alagoaRivers, falola],
      activity: "Language similarity does not always decide identity. Give one example from the Ikwerre story and one from elsewhere in the world.",
      study: {
        background: [
          "Ikwerre country is a forest belt of farming communities that traded food crops with the fishing peoples of the Delta and with neighbours to the north.",
          "Communities were run by elders, family heads and age grades; there was no single Ikwerre king. Land belonged to families and communities.",
          "In 1912–1913 the British chose a site on Ikwerre land as a port to export coal from Enugu by railway; it was named Port Harcourt after Lewis Harcourt, the Colonial Secretary. The city grew into the centre of Nigeria's oil industry. Land compensation and the rights of host communities remain political issues."
        ],
        timeline: [["Before 1800", "Ikwerre farming communities established (dates uncertain)"], ["1912–1913", "British acquire land for Port Harcourt"], ["1916", "Railway from Port Harcourt to the Enugu coalfields completed"], ["1967", "Rivers State created"], ["1970s", "Port Harcourt becomes the hub of the oil industry"]],
        figures: [["Lewis Harcourt", "Colonial Secretary after whom Port Harcourt was named"]],
        causes: ["Upland forest suited to farming", "Position near deep water attracted the colonial port", "Coal from Enugu and later oil drove the city's growth"],
        consequences: ["Ikwerre land became the site of a major city", "Debates over land, compensation and host-community rights", "Discussion of Ikwerre identity in Rivers State politics"],
        terms: [["Igboid", "A group of languages related to Igbo"], ["Host community", "A community on whose land a city, oil field or project is located"]],
        questions: ["Why did the British build Port Harcourt on Ikwerre land?", "Discuss the debate over Ikwerre identity.", "What problems have host communities faced in the Niger Delta?"]
      }
    }),
    story({
      id: "itsekiri", region: "south-south", period: "c. 1480s – today",
      title: "The Itsekiri and the kingdom of Warri",
      people: "Itsekiri people of the Warri area, Delta State",
      summary: "The Itsekiri kingdom of Warri, ruled by the Olu, was a small but influential trading state of the western Delta. It was in contact with the Portuguese from the late 15th century; some Olus became Christian and one studied in Portugal. In the 19th century Itsekiri traders such as Nana Olomu controlled the palm oil trade of the Benin River.",
      evidence: [
        { type: "documentary", note: "Portuguese missionary and trade records; British consular reports." },
        { type: "oral", note: "Traditions linking the first Olu, Ginuwa, to the royal family of Benin." }
      ],
      viewpoints: ["The Itsekiri, Urhobo and Ijaw of the Warri area have long disputed land and political control; historical claims are central to those disputes, so each side's sources need careful reading."],
      sources: [{ title: "Merchant Prince of the Niger Delta: The Rise and Fall of Nana Olomu, Last Governor of the Benin River", author: "Obaro Ikime", year: 1968, publisher: "Heinemann" }, alagoaDelta],
      activity: "Why would Portuguese priests and traders be interested in a small coastal kingdom like Warri?",
      study: {
        background: [
          "Itsekiri tradition holds that Ginuwa, a prince of Benin, founded the kingdom of Warri around the late 15th century. The Itsekiri language is related to Yoruba, reflecting links to the west.",
          "Portuguese missionaries were active in Warri from the 16th century, and some Olus accepted Christianity. Warri traded enslaved people, then palm oil, with Europeans.",
          "After an Olu died in 1848, there was a long interregnum; trade was managed by 'governors of the river', of whom Nana Olomu was the most powerful. The British defeated Nana at Ebrohimi in 1894. The Olu title was restored in 1936."
        ],
        timeline: [["c. late 1400s", "Kingdom of Warri founded (tradition)"], ["1500s–1600s", "Portuguese missions and trade"], ["1848", "Start of the interregnum"], ["1894", "Nana Olomu defeated at Ebrohimi"], ["1936", "Olu title restored"]],
        figures: [["Ginuwa", "Founder of the Warri kingdom in tradition"], ["Nana Olomu", "Itsekiri governor of the Benin River"], ["Olu of Warri", "Title of the Itsekiri king"]],
        causes: ["Coastal position for Atlantic trade", "Links to Benin and Yoruba-speaking peoples", "European missionary and commercial interest"],
        consequences: ["Early Christianity and literacy in the area", "Itsekiri traders dominated the Benin River trade", "Long-running Warri land and political disputes"],
        terms: [["Olu", "Title of the ruler of Warri"], ["Interregnum", "A period without a ruler"], ["Governor of the river", "Itsekiri official who managed trade with Europeans"]],
        questions: ["Account for the importance of the Warri kingdom in Atlantic trade.", "Assess the career of Nana Olomu.", "Why is history important in the Warri disputes?"]
      }
    }),
    story({
      id: "ijaw", region: "south-south", period: "Origins to today",
      title: "The Ijaw (Izon)",
      people: "Ijaw communities across the Niger Delta, from Ondo and Delta to Bayelsa and Rivers states",
      summary: "The Ijaw are among the oldest inhabitants of the Niger Delta, living in fishing settlements across its creeks and islands. Their languages form a separate branch of Niger-Congo. The eastern Ijaw founded the trading city-states of Bonny, Kalabari, Okrika and Nembe; in the 20th century Ijaw activists such as Isaac Adaka Boro demanded a fair share of the Delta's oil wealth.",
      evidence: [
        { type: "archaeology", note: "Excavated settlement mounds in the eastern Delta." },
        { type: "oral", note: "Community traditions, which vary; many trace founders to older settlements in the central Delta." },
        { type: "interpretation", note: "Linguistic evidence suggests a long presence in the Delta." }
      ],
      viewpoints: ["Historians use linguistics and archaeology alongside oral tradition because written records begin only with European contact."],
      sources: [alagoaDelta, { title: "Trade and Politics in the Niger Delta, 1830–1885", author: "K. Onwuka Dike", year: 1956, publisher: "Clarendon Press" }],
      activity: "How can the shape and location of a settlement tell an archaeologist how its people made a living?",
      study: {
        background: [
          "Living among mangroves and creeks, Ijaw communities fished, made salt and traded fish for food crops from the hinterland. Canoes were central to transport, trade and warfare.",
          "In the eastern Delta, Ijaw towns grew into city-states organised by the house system, wealthy from the Atlantic slave trade and then palm oil (see 'City-states of the Niger Delta').",
          "In February 1966 Isaac Adaka Boro declared a 'Niger Delta Republic'; the revolt was crushed in twelve days. The Kaiama Declaration of 1998 by Ijaw youth demanded resource control and environmental justice."
        ],
        timeline: [["Before 1000 CE", "Ijaw settlement of the Delta (evidence from language and archaeology)"], ["1500s–1800s", "Eastern Ijaw city-states trade with Europeans"], ["February 1966", "Isaac Adaka Boro's twelve-day revolution"], ["1996", "Bayelsa State created"], ["1998", "Kaiama Declaration"]],
        figures: [["Isaac Adaka Boro", "Leader of the 1966 Niger Delta Volunteer Service revolt"], ["E. J. Alagoa", "Leading historian of the Niger Delta"]],
        causes: ["Mastery of the creek environment", "Position between the sea and the hinterland", "Later: oil production and political marginalisation"],
        consequences: ["Founding of the Delta trading city-states", "A long tradition of Delta political activism", "Central place in debates on resource control"],
        terms: [["Izon", "Name the Ijaw use for themselves and their language"], ["Mangrove", "Salt-tolerant trees of tidal coasts"], ["Resource control", "Producing areas controlling more of their resources' revenue"]],
        questions: ["Describe the economy of the Ijaw before 1800.", "Explain the significance of Isaac Adaka Boro's revolt.", "Assess the contribution of the Ijaw to the history of the Niger Delta."]
      }
    }),
    story({
      id: "efik-ibibio", region: "south-south", period: "c. 1600 – today",
      title: "The Efik, Ibibio and Old Calabar",
      people: "Efik of Old Calabar and Ibibio communities of today's Akwa Ibom and Cross River states",
      summary: "The Ibibio are one of Nigeria's oldest and largest peoples, living in villages ruled by elders and societies. The Efik, closely related to the Ibibio, founded the trading towns of Old Calabar on the Cross River, which became a major Atlantic port. The Ekpe (leopard) society governed trade and law in Calabar.",
      evidence: [
        { type: "documentary", note: "The diary of Antera Duke, an Efik trader (1785–1788), written in trade English; missionary and ship records." },
        { type: "oral", note: "Efik traditions of migration from Ibibio country to the Calabar area." }
      ],
      viewpoints: ["Calabar's wealth came largely from the slave trade; Efik traders were active participants, and many Ibibio and others were among those sold. Historians examine both facts."],
      sources: [{ title: "Old Calabar 1600–1891: The Impact of the International Economy upon a Traditional Society", author: "A. J. H. Latham", year: 1973, publisher: "Clarendon Press" }, falola],
      activity: "Antera Duke wrote his diary in English for his own use. What does that tell us about Calabar's trade?",
      study: {
        background: [
          "Ibibio villages were governed by elders and powerful societies such as Ekpo, which enforced order through masked spirits. Farming, palm produce and crafts supported the economy.",
          "Efik settlements at Creek Town, Duke Town and Old Town grew rich trading with European ships from the 17th century. The Ekpe society, with graded titles bought by wealthy men, made laws, settled debts and enforced trade agreements.",
          "Presbyterian missionaries arrived in 1846; Mary Slessor worked among the Efik and Ibibio from 1876. Calabar was the headquarters of the British Oil Rivers / Niger Coast Protectorate in the 1890s. The Ibibio State Union (founded 1928 as the Ibibio Union) was an early ethnic-improvement association."
        ],
        timeline: [["c. 1600s", "Efik settlements at Old Calabar"], ["1785–1788", "Diary of Antera Duke"], ["1846", "Presbyterian mission arrives"], ["1876", "Mary Slessor arrives"], ["1928", "Ibibio Union founded"], ["1987", "Akwa Ibom State created"]],
        figures: [["Antera Duke", "Efik trader and diarist"], ["Mary Slessor", "Scottish missionary in Calabar and Ibibio country"]],
        causes: ["Calabar's estuary position for Atlantic trade", "Ekpe society enforced contracts and credit", "Dense Ibibio population and palm produce"],
        consequences: ["Calabar became a leading port and colonial headquarters", "Ekpe spread as a model of trade law", "Early mission education in the region"],
        terms: [["Ekpe", "Leopard society that governed Calabar"], ["Ekpo", "Ibibio ancestral society with masked spirits"], ["Trust system", "Goods advanced on credit by Europeans to African traders"]],
        questions: ["Explain the role of the Ekpe society in Old Calabar.", "What does Antera Duke's diary reveal about the Atlantic trade?", "Describe the traditional political organisation of the Ibibio."]
      }
    }),
    story({
      id: "tiv", region: "north-central", period: "Origins to today",
      title: "The Tiv",
      people: "Tiv communities of the Benue valley",
      summary: "The Tiv are one of the largest peoples of central Nigeria. Before colonial rule they had no kings: society was organised by lineages, with elders settling disputes. Their yam farming spread steadily across the Benue valley. In 1960 and 1964 Tiv protests against the Northern Regional government turned violent.",
      evidence: [
        { type: "oral", note: "Genealogies tracing all Tiv to an ancestor, Tiv, and traditions of migration from the Swem hills in the south-east." },
        { type: "documentary", note: "Colonial records and the ethnographies of Paul and Laura Bohannan (1950s)." }
      ],
      viewpoints: ["Tiv society was once called 'stateless'. Many historians now prefer to say it was organised without a centralised state, which is different from having no government."],
      sources: [{ title: "The Tiv of Central Nigeria", author: "Laura and Paul Bohannan", year: 1953, publisher: "International African Institute" }, falola],
      activity: "How could a society keep order without a king? List three ways from the Tiv story.",
      study: {
        background: [
          "Tiv genealogies place every family within a great family tree descending from the ancestor Tiv. Land was held by lineage segments, and neighbouring segments could join together when faced with a wider threat; anthropologists call this a segmentary lineage system.",
          "The Tiv were successful farmers of yams, millet and sorghum, expanding into new land as population grew. Markets and exchange networks linked them to neighbours.",
          "The British found it hard to rule without chiefs and created the office of Tor Tiv in 1946. In the First Republic many Tiv supported the United Middle Belt Congress (Joseph Tarka) against the NPC; riots in 1960 and 1964 led to army deployments."
        ],
        timeline: [["Before 1800", "Tiv settle the Benue valley (traditions of migration from the Swem hills)"], ["1900s", "British conquest and administration"], ["1946", "Office of Tor Tiv created"], ["1960", "Tiv riots"], ["1964", "Further Tiv riots; army deployed"]],
        figures: [["Joseph Tarka", "Tiv politician, leader of the United Middle Belt Congress"], ["Tor Tiv", "Paramount ruler created in 1946"], ["Paul and Laura Bohannan", "Anthropologists who studied Tiv society"]],
        causes: ["Lineage organisation and land pressure drove expansion", "Resistance to Northern Regional political control", "Middle Belt identity politics"],
        consequences: ["Tiv became a major people of the Middle Belt", "The 1960s riots shaped debates about minorities in the North", "Benue State created in 1976"],
        terms: [["Segmentary lineage", "Groups that join together or divide according to the level of conflict"], ["Middle Belt", "Peoples of central Nigeria distinct from the Hausa-Fulani North"]],
        questions: ["Explain how Tiv society was governed before colonial rule.", "Why did the Tiv riot in 1960 and 1964?", "Assess the role of the Tiv in Middle Belt politics."]
      }
    }),
    story({
      id: "nupe", region: "north-central", period: "c. 1500s – today",
      title: "The Nupe kingdom",
      people: "Nupe people of the Niger valley around Bida",
      summary: "The Nupe kingdom grew in the middle Niger valley under kings called the Etsu. Tradition credits its founding to Tsoede, a hero linked to the Igala royal house. Nupe craftsmen were famous for glass beads, brass and weaving. In the 19th century Nupe became an emirate of the Sokoto Caliphate with its capital at Bida.",
      evidence: [
        { type: "oral", note: "The Tsoede tradition and royal genealogies." },
        { type: "documentary", note: "Arabic and colonial records; S. F. Nadel's 1942 study of the Nupe state." }
      ],
      viewpoints: ["Nadel called Nupe a 'Black Byzantium' because of its complex court and bureaucracy; later scholars question European comparisons like this."],
      sources: [{ title: "A Black Byzantium: The Kingdom of Nupe in Nigeria", author: "S. F. Nadel", year: 1942, publisher: "Oxford University Press (for the IAI)" }, falola],
      activity: "Nadel compared Nupe to Byzantium. What does such a comparison help explain, and what might it hide?",
      study: {
        background: [
          "The Niger and Kaduna rivers gave the Nupe farmland, fishing and trade routes. Tsoede (Edegi), remembered as the founder in the early 16th century, united Nupe communities and is linked in tradition to the Attah of Igala.",
          "Bida's guilds of glassmakers, brass-smiths and weavers made Nupe famous across the region.",
          "In the 19th century Fulani leaders associated with the Sokoto jihad took control, creating the Bida emirate. The Royal Niger Company defeated Bida in 1897; Nupe became part of Northern Nigeria."
        ],
        timeline: [["Early 1500s", "Tsoede founds the Nupe kingdom (tradition)"], ["1830s–1850s", "Fulani rule established; Bida becomes the capital"], ["1897", "Royal Niger Company defeats Bida"], ["1942", "Nadel's 'A Black Byzantium'"]],
        figures: [["Tsoede (Edegi)", "Founder of the Nupe kingdom in tradition"], ["Etsu Nupe", "Title of the Nupe king"]],
        causes: ["River valley farming and trade", "Skilled craft guilds", "Links to Igala and later to Sokoto"],
        consequences: ["A strong craft tradition that continues in Bida", "Integration into the Sokoto Caliphate", "Nupe-Igala historical ties"],
        terms: [["Etsu", "Title of the Nupe ruler"], ["Guild", "An association of people in the same craft"]],
        questions: ["Describe the economy of the Nupe kingdom.", "How did the Sokoto jihad affect Nupe?", "What does the Tsoede tradition tell us about Nupe and Igala?"]
      }
    }),
    story({
      id: "igala", region: "north-central", period: "c. 1500s – today",
      title: "The Igala kingdom",
      people: "Igala people of the Niger–Benue confluence area, Kogi State",
      summary: "The Igala kingdom, centred at Idah on the Niger, was ruled by the Attah. It controlled river trade near the Niger–Benue confluence and had close, sometimes hostile, relations with Benin and Nupe. A famous Igala tradition tells of Inikpi, a princess remembered for sacrificing herself to save the kingdom in a war with Benin.",
      evidence: [
        { type: "oral", note: "Royal and clan traditions, including the Inikpi story." },
        { type: "documentary", note: "Benin and European records mentioning Igala wars and trade." }
      ],
      viewpoints: ["Benin and Igala traditions both describe their 16th-century war; each tells it from its own side."],
      sources: [{ title: "The Igala Kingdom", author: "J. S. Boston", year: 1968, publisher: "Oxford University Press (Ibadan)" }, falola],
      activity: "Compare what Benin and Igala traditions might each emphasise about a war between them.",
      study: {
        background: [
          "The Attah of Igala ruled from Idah with royal clans and kingmakers (the Igala Mela). The kingdom's position on the Niger made it a centre of river trade.",
          "In the early 16th century Igala fought Benin; Benin traditions remember Oba Esigie's victory. Igala tradition remembers Princess Inikpi, whose statue stands in Idah.",
          "Ayegba om'Idoko is remembered as a great Attah. The kingdom came under British control around 1900."
        ],
        timeline: [["c. 1500s", "Igala kingdom established at Idah"], ["Early 1500s", "War with Benin"], ["1800s", "River trade with Europeans grows"], ["c. 1900", "British control"]],
        figures: [["Attah Igala", "Title of the Igala king"], ["Inikpi", "Princess remembered for self-sacrifice"], ["Ayegba om'Idoko", "Celebrated Attah"]],
        causes: ["Control of river trade at the confluence", "Strong sacred kingship"],
        consequences: ["Influence over neighbouring peoples", "Ties with Nupe and Benin"],
        terms: [["Attah", "Title of the Igala ruler"], ["Kingmakers", "Chiefs who choose a new ruler"]],
        questions: ["Explain the importance of Idah's position on the Niger.", "Discuss relations between Igala and Benin.", "What role do kingmakers play in Igala government?"]
      }
    }),
    story({
      id: "jukun", region: "north-east", period: "c. 1300s – today",
      title: "The Jukun and Kwararafa",
      people: "Jukun people of the Benue valley around Wukari, Taraba State",
      summary: "Hausa and Bornu records speak of Kwararafa, a powerful state in the Benue valley that raided Kano and Bornu in the 17th century. Historians link it to the Jukun, whose sacred king, the Aku Uka, still reigns at Wukari. Kwararafa's exact extent and nature are still debated.",
      evidence: [
        { type: "documentary", note: "The Kano Chronicle and Bornu records mention Kwararafa attacks." },
        { type: "oral", note: "Jukun royal traditions at Wukari." },
        { type: "interpretation", note: "Whether Kwararafa was a single empire or a confederation is debated." }
      ],
      viewpoints: ["Older writers imagined Kwararafa as a vast empire; many historians now see it as a looser confederation of peoples in which the Jukun were leading members."],
      sources: [{ title: "A Sudanese Kingdom: An Ethnographical Study of the Jukun-Speaking Peoples of Nigeria", author: "C. K. Meek", year: 1931, publisher: "Kegan Paul" }, falola],
      activity: "Most written evidence about Kwararafa comes from its enemies. How might that shape the picture?",
      study: {
        background: [
          "The Benue valley offered farmland, fishing and salt. The Jukun developed a sacred kingship in which the Aku Uka was seen as a link between people and the divine.",
          "In the 17th century Kwararafa forces raided Kano and Bornu, as recorded in the Kano Chronicle. Its power later declined under pressure from Chamba, Fulani and others.",
          "Wukari became the Jukun capital. Under colonial rule the Aku Uka continued as a traditional ruler."
        ],
        timeline: [["c. 1300s–1400s", "Jukun state develops in the Benue valley"], ["1600s", "Kwararafa raids on Kano and Bornu"], ["1700s–1800s", "Decline; Wukari becomes the capital"]],
        figures: [["Aku Uka", "Title of the Jukun king at Wukari"]],
        causes: ["Benue valley resources including salt", "Sacred kingship"],
        consequences: ["Influence across the middle Benue", "Lasting Jukun identity and kingship at Wukari"],
        terms: [["Kwararafa", "Name in Hausa and Bornu records for a Benue valley power"], ["Sacred kingship", "Kingship believed to have religious power"]],
        questions: ["What is known about Kwararafa and how do we know it?", "Explain the nature of Jukun kingship.", "Account for the decline of Kwararafa."]
      }
    })
  ];

  const L = root.GradePathLearn;
  if (L?.history) {
    if (!L.history.eras.some(era => era.id === "peoples")) L.history.eras.unshift({ id: "peoples", label: "Peoples of Nigeria", span: "Origins to today" });
    L.history.stories.push(...stories);
  }
  root.GradePathHistoryPeoples = stories;
  if (typeof module !== "undefined" && module.exports) module.exports = stories;
})(globalThis);
