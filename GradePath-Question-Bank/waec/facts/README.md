# WAEC study facts

Original wording by GradePath, one file per group of subjects. `waec-generate.js` turns these into questions. No WAEC question or text is copied here.
Every line is unreviewed until a teacher has checked it; see `docs/WAEC.md`.

```
== subject-slug
@ Topic title                       exactly as in scripts/waec/syllabus-*.txt
term = definition                   the definition must fit this term only and never contain it
* plural phrase | right; right; right | wrong; wrong; wrong        every wrong item must be plainly wrong
? question | answer | wrong; wrong; wrong | explanation
```

`theory.txt` holds longer tasks:

```
E style | prompt | marking point:marks; marking point:marks | model answer
P Topic title | passage text
- question | marking point:marks; ... | model answer        belongs to the passage above
```
A `;` or `|` cannot appear inside an item. Marks may be scaled when a paper is built.
