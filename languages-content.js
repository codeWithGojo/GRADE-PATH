/* Starter courses in Hausa, Igbo and Yorùbá: greetings, numbers 1–10, family and everyday phrases.
   DRAFT: written for GradePath and awaiting review by native-speaker teachers. Spelling follows common
   standard orthography; dialects differ, and many greetings have several correct forms.
   Each item: [word or phrase, English meaning, optional note]. */
(function (root) {
  "use strict";

  const review = { status: "draft", reviewer: null, lastReviewed: null, note: "Draft starter lessons. Awaiting review by a native-speaker teacher; local and dialect forms may differ." };

  const courses = {
    ha: {
      intro: "Hausa is spoken by tens of millions of people across northern Nigeria and West Africa, and is a major language of trade. It is written in Boko (Latin letters, including the hooked letters ɓ, ɗ, ƙ and ƴ) and in Ajami (Arabic script).",
      units: [
        { title: "Greetings", items: [
          ["Sannu", "Hello", "A general greeting; also used to sympathise ('sorry')"],
          ["Ina kwana?", "Good morning (literally: how did you sleep?)", "Reply: Lafiya lau (fine)"],
          ["Ina wuni?", "Good afternoon / how is your day?", "Reply: Lafiya lau"],
          ["Yaya dai?", "How are things?", "Reply: Lafiya"],
          ["Lafiya lau", "Very well / fine"],
          ["Sai anjima", "See you later"],
          ["Sai gobe", "See you tomorrow"]
        ] },
        { title: "Numbers 1–10", items: [
          ["ɗaya", "1"], ["biyu", "2"], ["uku", "3"], ["huɗu", "4"], ["biyar", "5"],
          ["shida", "6"], ["bakwai", "7"], ["takwas", "8"], ["tara", "9"], ["goma", "10"]
        ] },
        { title: "Family", items: [
          ["uba", "father"], ["uwa", "mother"], ["ɗa", "son"], ["ƴa", "daughter"],
          ["ɗan'uwa", "brother / male relative"], ["ƴar'uwa", "sister / female relative"], ["kaka", "grandparent"]
        ] },
        { title: "Everyday phrases", items: [
          ["Na gode", "Thank you"], ["Don Allah", "Please"], ["I / Ee", "Yes"], ["A'a", "No"],
          ["Yaya sunanka?", "What is your name? (to a man)", "To a woman: Yaya sunanki?"],
          ["Sunana …", "My name is …"],
          ["Ban gane ba", "I don't understand"]
        ] }
      ]
    },
    ig: {
      intro: "Igbo is spoken by tens of millions of people, mainly in south-eastern Nigeria. Standard Igbo uses the Ọnwụ alphabet with dotted vowels ị, ọ, ụ and the letter ṅ. Igbo is a tone language; tone marks are often left out in everyday writing.",
      units: [
        { title: "Greetings", items: [
          ["Ndewo", "Hello"],
          ["Ị bọọla chi?", "Good morning (literally: did you wake well?)", "A modern form is Ụtụtụ ọma"],
          ["Ehihie ọma", "Good afternoon"],
          ["Mgbede ọma", "Good evening"],
          ["Kedụ?", "How are you?", "Reply: Ọ dị mma (it is well)"],
          ["Ọ dị mma", "It is well / I am fine"],
          ["Ka ọ dị", "Goodbye (until later)"]
        ] },
        { title: "Numbers 1–10", items: [
          ["otu", "1"], ["abụọ", "2"], ["atọ", "3"], ["anọ", "4"], ["ise", "5"],
          ["isii", "6"], ["asaa", "7"], ["asatọ", "8"], ["itoolu", "9", "Also iteghete in some dialects"], ["iri", "10"]
        ] },
        { title: "Family", items: [
          ["nna", "father"], ["nne", "mother"], ["nwa", "child"], ["nwanne", "sibling / relative"],
          ["nna nna", "grandfather"], ["nne nne", "grandmother"], ["di", "husband"], ["nwunye", "wife"]
        ] },
        { title: "Everyday phrases", items: [
          ["Daalụ", "Thank you"], ["Biko", "Please"], ["Ee", "Yes"], ["Mba", "No"],
          ["Kedụ aha gị?", "What is your name?"], ["Aha m bụ …", "My name is …"],
          ["Aghọtaghị m", "I don't understand"]
        ] }
      ]
    },
    yo: {
      intro: "Yorùbá is spoken by tens of millions of people in south-western Nigeria, Benin and beyond. It is written with subdotted letters ẹ, ọ, ṣ and tone marks: acute (high tone, á), grave (low tone, à) and unmarked (mid tone). Tones change meaning, so learn them with the word.",
      units: [
        { title: "Greetings", items: [
          ["Ẹ káàárọ̀", "Good morning (polite / to elders)", "To a friend: Káàárọ̀"],
          ["Ẹ káàsán", "Good afternoon (polite)"],
          ["Ẹ kú ìrọ̀lẹ́", "Good evening (polite)"],
          ["Báwo ni?", "How are you? / How is it?", "Reply: Dáadáa ni (fine)"],
          ["Dáadáa ni", "I'm fine / It is well"],
          ["Ó dàbọ̀", "Goodbye"],
          ["Ó dàárọ̀", "Good night (until morning)"]
        ] },
        { title: "Numbers 1–10", items: [
          ["ọ̀kan", "1", "When counting: ení"], ["èjì", "2"], ["ẹ̀ta", "3"], ["ẹ̀rin", "4"], ["àrún", "5"],
          ["ẹ̀fà", "6"], ["èje", "7"], ["ẹ̀jọ", "8"], ["ẹ̀sán", "9"], ["ẹ̀wá", "10"]
        ] },
        { title: "Family", items: [
          ["bàbá", "father"], ["ìyá", "mother"], ["ọmọ", "child"],
          ["ẹ̀gbọ́n", "older sibling"], ["àbúrò", "younger sibling"], ["ọkọ", "husband"], ["ìyàwó", "wife"]
        ] },
        { title: "Everyday phrases", items: [
          ["Ẹ ṣé", "Thank you (polite)", "To a friend: O ṣé"], ["Ẹ jọ̀ọ́", "Please (polite)"],
          ["Bẹ́ẹ̀ ni", "Yes"], ["Rárá", "No"],
          ["Kí ni orúkọ rẹ?", "What is your name?"], ["Orúkọ mi ni …", "My name is …"],
          ["Kò yé mi", "I don't understand"]
        ] }
      ]
    }
  };

  const data = { review, courses };
  root.GradePathLanguages = data;
  if (typeof module !== "undefined" && module.exports) module.exports = data;
})(globalThis);
