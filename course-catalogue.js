/* University course structures and what they mean for one student's progress. Data and pure functions; roadmap-ui.js draws it.
   ONLY structures read from an official document are here, each with its source and page. Nothing is filled in from memory:
   a field the source doesn't state is null and the page says so. To add a university, copy its published table the same way.
   Row: code | title | units | status | lecture hours/practical hours | semester
   Status as printed: C compulsory, R required, E elective. Semester: 1, 2, B both, L long vacation. No semester: the source doesn't state one. */
(function (root) {
  "use strict";

  const universities = [
    { id: "nuc", name: "National minimum (NUC)", national: true },
    { id: "ui", name: "University of Ibadan" }
  ];
  const sources = {
    nuc: { name: "NUC Core Curriculum and Minimum Academic Standards (CCMAS), Computing, 2023", url: "https://www.nuc.edu.ng/wp-content/uploads/2026/03/Computing-CCMAS-2023-FINAL.pdf", checked: "2026-12-29" },
    ui: { name: "University of Ibadan, Computer Science courses (CCMAS)", url: "https://computing.ui.edu.ng/computer-science-and-artificial-intelligence-courses", checked: "2026-12-29" }
  };
  /* From the NUC document, the same for all seven computing programmes. */
  const NUC_RULES = ["At least 120 units for students who entered through UTME, or 90 for direct entry to 200 level.", "Pass every core, required and elective course registered.", "A CGPA of at least 1.00.", "At least 4 academic sessions (3 for direct entry)."];
  const NUC_PRACTICAL = "SIWES (industrial training) in the long vacations after 200 and 300 level, 3 units each, and a final year project in two parts.";
  const NUC_NOTES = ["The NUC sets about 70% of the programme. Your university adds the rest, so expect more courses than these.", "The document doesn't say which semester a course is in, or list prerequisites."];

  const programmes = [
    { slug: "computer-science", university: "nuc", faculty: "Computing", department: "Computer Science", name: "Computer Science", page: 29, levels: {
      100: { printed: 22, rows: `GST 111|Communication in English|2|C|15/45
GST 112|Nigerian Peoples and Culture|2|C|30/0
MTH 101|Elementary Mathematics I|2|C|30/0
MTH 102|Elementary Mathematics II|2|C|30/0
PHY 101|General Physics I|2|C|30/0
PHY 102|General Physics II|2|C|30/0
PHY 107|General Practical Physics I|1|C|0/45
PHY 108|General Practical Physics II|1|C|0/45
STA 111|Descriptive Statistics|3|C|45/0
COS 101|Introduction to Computing Sciences|3|C|30/45
COS 102|Problem Solving|2|C|30/0` },
      200: { printed: 25, rows: `GST 212|Philosophy, Logic and Human Existence|2|C|30/0
ENT 211|Entrepreneurship and Innovation|2|C|30/0
MTH 201|Mathematical Methods I|2|C|30/0
MTH 202|Elementary Differential Equations|2|C|30/0
COS 201|Computer Programming I|3|C|30/45
COS 202|Computer Programming II|3|C|30/45
CSC 203|Discrete Structures|2|C|30/0
CSC 299|SIWES I|3|C|0/135
IFT 211|Digital Logic Design|2|C|15/45
IFT 212|Computer Architecture and Organisation|2|C|15/45
SEN 201|Introduction to Software Engineering|2|C|30/0` },
      300: { printed: 25, rows: `GST 312|Peace and Conflict Resolution|2|C|30/0
ENT 312|Venture Creation|2|C|15/45
CSC 301|Data Structures|3|C|30/45
CSC 308|Operating Systems|3|C|30/45
CSC 309|Artificial Intelligence|2|C|15/45
CSC 399|SIWES II|3|C|0/135
DTS 304|Data Management I|3|C|30/45
ICT 305|Data Communication System & Network|3|C|30/45
CSC 322|Computer Science Innovation and New Technologies|2|C|15/45
CYB 201|Introduction to Cybersecurity and Strategy|2|C|30/0` },
      400: { printed: 14, rows: `CSC 401|Algorithms and Complexity Analysis|2|C|30/0
INS 401|Project Management|2|C|30/0
COS 409|Research Methodology and Technical Report Writing|2|C|30/0
CSC 402|Ethics and Legal Issues in Computer Science|2|C|30/0
CSC 497|Final Year Project I|3|C|0/135
CSC 498|Final Year Project II|3|C|0/135` }
    } },
    { slug: "cybersecurity", university: "nuc", faculty: "Computing", department: "Cybersecurity", name: "Cybersecurity", page: 58, levels: {
      100: { printed: 22, rows: `GST 111|Communication in English|2|C|15/45
GST 112|Nigerian Peoples and Culture|2|C|30/0
MTH 101|Elementary Mathematics I|2|C|30/0
MTH 102|Elementary Mathematics II|2|C|30/0
PHY 101|General Physics I|2|C|30/0
PHY 102|General Physics II|2|C|30/0
PHY 107|General Practical Physics I|1|C|0/45
PHY 108|General Practical Physics II|1|C|0/45
STA 111|Descriptive Statistics|3|C|45/0
COS 101|Introduction to Computing Sciences|3|C|30/45
COS 102|Problem Solving|2|C|30/0` },
      200: { printed: 22, rows: `GST 212|Philosophy, Logic and Human Existence|2|C|30/0
ENT 211|Entrepreneurship and Innovation|2|C|15/45
COS 201|Computer Programming I|3|C|30/45
COS 202|Computer Programming II|3|C|30/45
CYB 201|Introduction to Cybersecurity and Strategy|2|C|30/0
CYB 203|Cybercrime, Law and Countermeasures|2|C|30/0
CYB 299|SIWES I|3|C|0/135
INS 204|Systems Analysis and Design|3|C|30/45
SEN 201|Introduction to Software Engineering|2|C|30/0` },
      300: { printed: 21, rows: `GST 312|Peace and Conflict Resolution|2|C|30/0
ENT 312|Venture Creation|2|C|15/45
CYB 301|Cryptography Techniques, Algorithms and Applications|2|C|15/45
CYB 302|Biometrics Security|2|C|15/45
CYB 303|Cybersecurity Risks Analysis, Challenges and Mitigation|2|C|30/0
CYB 304|Information and Big Data Security|2|C|15/45
CYB 305|Digital Forensics and Investigation Methods|2|C|15/45
CYB 322|Cybersecurity Innovation and New Technologies|2|C|15/45
CYB 399|SIWES II|3|C|0/135
CSC 309|Artificial Intelligence|2|C|15/45` },
      400: { printed: 20, rows: `COS 409|Research Methodology and Technical Report Writing|2|C|30/0
CYB 401|Systems Vulnerability Assessment and Testing|2|C|15/45
CYB 402|Steganography-Access Methods and Data Hiding|2|C|15/45
CYB 403|Cyber Threat Intelligence and Cyber Conflict|2|C|30/0
CYB 404|Cloud Computing Security|2|C|30/0
CYB 405|Ethical Hacking and Reverse Engineering|2|C|15/45
CYB 406|Deep and Dark Web Security|2|C|15/45
CYB 497|Final Year Project I|3|C|0/135
CYB 498|Final Year Project II|3|C|0/135` }
    } },
    { slug: "data-science", university: "nuc", faculty: "Computing", department: "Data Science", name: "Data Science", page: 95, levels: {
      100: { printed: 22, rows: `GST 111|Communication in English|2|C|15/45
GST 112|Nigerian Peoples and Culture|2|C|30/0
MTH 101|Elementary Mathematics I|2|C|30/0
MTH 102|Elementary Mathematics II|2|C|30/0
PHY 101|General Physics I|2|C|30/0
PHY 102|General Physics II|2|C|30/0
PHY 107|General Practical Physics I|1|C|0/45
PHY 108|General Practical Physics II|1|C|0/45
STA 111|Descriptive Statistics|3|C|45/0
COS 101|Introduction to Computing Sciences|3|C|30/45
COS 102|Problem Solving|2|C|30/0` },
      200: { printed: 28, rows: `GST 212|Philosophy, Logic and Human Existence|2|C|30/0
ENT 211|Entrepreneurship and Innovation|2|C|30/0
MTH 201|Mathematical Methods I|2|C|30/0
MTH 203|Sets, Logic and Algebra I|2|C|30/0
MTH 209|Introduction to Numerical Analysis|2|C|30/0
COS 201|Computer Programming I|3|C|30/45
COS 202|Computer Programming II|3|C|30/45
DTS 201|Introduction to Data Science|2|C|15/45
DTS 204|Statistical Computing Inference and Modelling|3|C|45/0
DTS 211|Introduction to R Programming|2|C|15/45
DTS 299|SIWES I|3|C|0/135
CSC 203|Discrete Structures|2|C|30/0` },
      300: { printed: 21, rows: `GST 312|Peace and Conflict Resolution|2|C|30/0
ENT 312|Venture Creation|2|C|15/45
DTS 302|Big Data Computing|2|C|15/45
DTS 304|Data Management I|3|C|15/45
DTS 308|Ethics and Legal Issues in Data Science|2|C|30/0
DTS 316|Probability for Data Science|3|C|45/0
DTS 322|Data Science Innovation and Entrepreneurship|2|C|15/45
DTS 399|SIWES II|3|C|0/135
CYB 201|Introduction to Cybersecurity and Strategy|2|C|30/0` },
      400: { printed: 12, rows: `COS 409|Research Methodology & Technical Report Writing|2|C|30/0
DTS 403|Data Visualisation for Data-driven Decision Making|2|C|15/45
DTS 497|Final Year Project I|3|C|0/135
DTS 498|Final Year Project II|3|C|0/135
INS 401|Project Management|2|C|30/0` }
    } },
    { slug: "ict", university: "nuc", faculty: "Computing", department: "Information and Communication Technology", name: "Information and Communication Technology", page: 122, levels: {
      100: { printed: 22, rows: `GST 111|Communication in English|2|C|15/45
GST 112|Nigerian Peoples and Culture|2|C|30/0
MTH 101|Elementary Mathematics I|2|C|30/0
MTH 102|Elementary Mathematics II|2|C|30/0
PHY 101|General Physics I|2|C|30/0
PHY 102|General Physics II|2|C|30/0
PHY 107|General Practical Physics I|1|C|0/45
PHY 108|General Practical Physics II|1|C|0/45
STA 111|Descriptive Statistics|3|C|45/0
COS 101|Introduction to Computing Sciences|3|C|30/45
COS 102|Problem Solving|2|C|30/0` },
      200: { printed: 25, rows: `ENT 211|Entrepreneurship and Innovation|2|C|30/0
MTH 201|Mathematical Methods|2|C|30/0
MTH 202|Elementary Differential Equations|2|C|30/0
COS 201|Computer Programming I|3|C|30/45
COS 202|Computer Programming II|3|C|30/45
ICT 298|SIWES I|3|C|0/135
CSC 203|Discrete Structures|2|C|30/0
INS 202|Human-Computer Interface|2|C|30/0
IFT 203|Introduction to Web Technologies|2|C|30/45
GST 212|Philosophy, Logic and Human Existence|2|C|30/0
ICT 201|Introduction to Information and Communication Technology|2|C|30/0` },
      300: { printed: 21, rows: `GST 312|Peace and Conflict Resolution|2|C|30/0
ENT 312|Venture Creation|2|C|15/45
ICT 301|Satellite Communication|2|C|15/45
ICT 305|Data Communication System & Network|2|C|15/45
ICT 398|SIWES II|3|C|0/135
CYB 301|Cryptography Techniques, Algorithms and Applications|2|C|15/45
CSC 308|Operating Systems|3|C|30/45
ICT 309|Mobile Communication and Network|3|C|30/45
ICT 322|ICT Innovation and Entrepreneurship|2|C|15/45` },
      400: { printed: 19, rows: `COS 409|Research Methodology and Technical Report Writing|2|C|30/0
CSC 432|Distributed Computing Systems|3|C|45/0
ICT 497|Final Project I|3|C|0/135
ICT 498|Final Project II|3|C|0/135
ICT 418|Design & Installation of Electrical & ICT Services|3|C|30/45
INS 401|Project Management|2|C|30/0
IFT 442|Wireless Communications and Networking|3|C|30/45` }
    } },
    { slug: "information-systems", university: "nuc", faculty: "Computing", department: "Information Systems", name: "Information Systems", page: 150, levels: {
      100: { printed: 22, rows: `GST 111|Communication in English|2|C|15/45
GST 112|Nigerian Peoples and Culture|2|C|30/0
MTH 101|Elementary Mathematics I|2|C|30/0
MTH 102|Elementary Mathematics II|2|C|30/0
PHY 101|General Physics I|2|C|30/0
PHY 102|General Physics II|2|C|30/0
PHY 107|General Practical Physics I|1|C|0/45
PHY 108|General Practical Physics II|1|C|0/45
STA 111|Descriptive Statistics|3|C|45/0
COS 102|Problem Solving|2|C|30/0
COS 101|Introduction to Computing Sciences|3|C|30/45` },
      200: { printed: 25, rows: `ENT 211|Entrepreneurship and Innovation|2|C|30/0
STA 121|Statistical Inference I|3|C|45/0
BUA 102|Introduction to Business II|2|C|30/0
COS 201|Computer Programming I|3|C|30/45
COS 202|Computer Programming II|3|C|30/45
INS 202|Human-Computer Interaction|2|C|15/45
INS 204|Systems Analysis and Design|3|C|30/45
INS 299|SIWES I|3|C|0/135
GST 212|Philosophy, Logic and Human Existence|2|C|30/0
INS 207|Introduction to Information Systems|2|C|30/0` },
      300: { printed: 25, rows: `GST 312|Peace and Conflict Resolution|2|C|30/0
ENT 312|Venture Creation|2|C|15/45
DTS 304|Data Management I|2|C|15/45
INS 301|Business Process Management|2|C|30/0
INS 305|Management Theory|2|C|30/0
INS 311|E-Business Systems Development|2|C|15/45
INS 399|SIWES II|3|C|0/135
CSC 308|Operating Systems|3|C|30/45
CYB 305|Digital Forensics and Investigation Methods|2|C|15/45
ICT 305|Data Communications System and Networking|3|C|30/45
INS 322|Information Systems Innovation and New Technologies|2|C|30/0` },
      400: { printed: 14, rows: `DTS 404|Data Management II|2|C|15/45
INS 401|Project Management|2|C|30/0
INS 403|Business Process Re-engineering|2|C|30/0
INS 497|Final Year Project I|3|C|0/45
INS 498|Final Year Project II|3|C|0/45
COS 409|Research Methodology and Technical Report Writing|2|C|30/0` }
    } },
    { slug: "information-technology", university: "nuc", faculty: "Computing", department: "Information Technology", name: "Information Technology", page: 176, levels: {
      100: { printed: 22, rows: `GST 111|Communication in English|2|C|15/45
GST 112|Nigerian Peoples and Culture|2|C|30/0
MTH 101|Elementary Mathematics I|2|C|30/0
MTH 102|Elementary Mathematics II|2|C|30/0
PHY 101|General Physics I|2|C|30/0
PHY 102|General Physics II|2|C|30/0
PHY 107|General Practical Physics I|1|C|0/45
PHY 108|General Practical Physics II|1|C|0/45
STA 111|Descriptive Statistics|3|C|45/0
COS 101|Introduction to Computing Sciences|3|C|30/45
COS 102|Problem Solving|2|C|30/0` },
      200: { printed: 23, rows: `GST 212|Philosophy, Logic, and Human Existence|2|C|30/0
ENT 211|Entrepreneurship and Innovation|2|C|30/0
COS 201|Computer Programming I|3|C|30/45
COS 202|Computer Programming II|3|C|30/45
IFT 203|Introduction to Web Technologies|2|C|15/45
IFT 205|Introduction to Information Technology|2|C|30/0
IFT 211|Digital Logic Design|2|C|15/45
IFT 299|SIWES I|3|C|0/135
INS 202|Human-Computer Interface|2|C|30/0
IFT 212|Computer Architecture and Organisation|2|C|15/45` },
      300: { printed: 25, rows: `GST 312|Peace and Conflict Resolution|2|C|30/0
ENT 312|Venture Creation|2|C|15/45
IFT 302|Web Application Development|2|C|15/45
IFT 308|Ethics and Legal Issues in IT|2|C|30/0
IFT 310|Mobile Application Development|2|C|15/45
IFT 322|IT Innovation and Entrepreneurship|2|C|15/45
IFT 342|Network Servers and Infrastructures|2|C|15/45
IFT 399|SIWES II|3|C|0/135
CSC 308|Operating Systems|3|C|30/45
ICT 305|Data Communications Systems and Network|3|C|30/45
IFT 304|Web Development using Content Management Systems|2|C|15/45` },
      400: { printed: 16, rows: `IFT 403|Mobile and Pervasive Computing|2|C|15/45
IFT 410|System Integration and Architecture|2|C|30/0
IFT 497|Final Year Student’s Project I|3|C|0/135
IFT 498|Final Year Student’s Project II|3|C|0/135
INS 401|Project Management|2|C|30/0
COS 409|Research Methodology and Technical Report Writing|2|C|30/0
IFT 442|Wireless Communications and Networking|2|C|15/45` }
    } },
    { slug: "software-engineering", university: "nuc", faculty: "Computing", department: "Software Engineering", name: "Software Engineering", page: 204, levels: {
      100: { printed: 23, rows: `GST 111|Communication in English|2|C|15/45
GST 112|Nigerian Peoples & Culture|2|C|30/0
MTH 101|Elementary Mathematics I|2|C|30/0
MTH 102|Elementary Mathematics II|2|C|30/0
PHY 101|General Physics I|2|C|30/0
PHY 102|General Physics II|2|C|30/0
PHY 107|General Practical Physics I|1|C|0/45
PHY 108|General Practical Physics II|1|C|0/45
STA 111|Descriptive Statistics|3|C|45/0
COS 101|Introduction to Computing Sciences|3|C|30/45
COS 102|Introduction to Problem Solving|3|C|30/45` },
      200: { printed: 28, rows: `GST 212|Philosophy, Logic And Human Existence|2|C|30/0
ENT 212|Entrepreneurship and Innovation|2|C|30/0
MTH 201|Mathematical Methods I|2|C|30/0
MTH 202|Mathematical Methods II|2|C|30/0
COS 201|Computer Programming I|3|C|30/45
COS 202|Computer Programming II|3|C|30/45
SEN 201|Introduction to Software Engineering|2|C|30/0
SEN 299|SIWES I|3|C|0/135
CSC 203|Discrete Structures|2|C|30/0
INS 204|System Analysis and Design|3|C|30/45
IFT 211|Digital Logic Design|2|C|15/45
IFT 212|Computer Architecture and Organisation|2|C|15/45` },
      300: { printed: 21, rows: `GST 312|Peace and Conflict Resolution|2|C|30/0
ENT 312|Venture Creation|2|C|15/45
SEN 301|Object-Oriented Analysis and Design|2|C|15/45
SEN 304|Software Testing and Quality Assurance|2|C|15/45
SEN 306|Software Construction|2|C|15/45
SEN 322|Software Engineering Innovation and New Technology|2|C|15/45
SEN 399|SIWES II|3|C|0/135
CSC 301|Data Structures|3|C|15/45
CSC 308|Operating Systems|3|C|30/45` },
      400: { printed: 15, rows: `COS 409|Research Methodology and Technical Report Writing|3|C|30/0
SEN 401|Software Configuration Management and Maintenance|2|C|15/45
SEN 410|Software Architecture and Design|2|C|15/45
SEN 497|Final Year Student’s Project I|3|C|0/135
SEN 498|Final Year Student’s Project II|3|C|0/135
INS 401|Project Management|2|C|30/0` }
    } },
    { slug: "ui-computer-science", university: "ui", faculty: "Computing", department: "Computer Science", name: "Computer Science (B.Sc., 5 levels)", levels: {
      100: { printed: "C 25, R 5", rows: `GST 111|Communication in English|2|C|30/0|1
COS 101|Introduction to Computing Sciences|3|C|30/45|1
MTH 101|Elementary Mathematics I (Algebra and Trigonometry)|2|C||1
STA 111|Descriptive Statistics|3|C|45/0|1
PHY 101|General Physics I|2|C||1
PHY 107|General Practical Physics I|1|C|0/45|1
MTH 103|Elementary Mathematics III (Vectors, Geometry and Dynamics)|2|R||1
UI-GES 107|Reproductive Health, STIs and HIV|1|R||1
UI-GES 108|Introduction to French|1|R||1
UI-COS 103|Practical Lab I|2|C|0/90|B
GST 112|Nigerian Peoples and Culture|2|C|30/0|2
COS 102|Problem Solving|3|C|30/45|2
MTH 102|Elementary Mathematics II (Calculus)|2|C||2
PHY 102|General Physics II|2|C||2
PHY 108|General Practical Physics II|1|C|0/45|2
STA 122|Statistical Computing I|3|R|15/90|2` },
      200: { printed: "C 25, R 22", rows: `GST 212|Philosophy, Logic and Human Existence|2|C||1
IFT 211|Digital Logic Design|2|C|15/45|1
COS 201|Computer Programming I|3|C||1
MTH 201|Mathematical Methods I|2|C||1
CSC 203|Discrete Structures|2|C||1
SEN 201|Introduction to Software Engineering|2|C||1
CYB 201|Introduction to Cybersecurity and Strategy|2|R||1
UI-CSC 234|Assembly Language Programming|2|R||1
UI-CSC 236|Introduction to Algorithms|2|R||1
UI-COS 203|Practical Lab II|2|C|0/90|B
ENT 211|Entrepreneurship and Innovation|2|C|30/0|2
COS 202|Computer Programming II|3|C||2
MTH 202|Elementary Differential Equations|2|C||2
INS 202|Human-Computer Interface|2|R||2
INS 204|Systems Analysis and Design|3|R|30/45|2
IFT 302|Web Application Development|2|R|15/45|2
STA 202|Statistics for Physical Sciences and Engineering|3|R|45/0|2
UI-CSC 272|Information Management Systems|2|R|15/45|2
CSC 299|SIWES I|3|C|0/135|L` },
      300: { printed: "C 27, R 8, E 4", rows: `GST 312|Peace and Conflict Resolution|2|C||1
ICT 305|Data Communication System and Network|3|C||1
CSC 301|Data Structures|3|C||1
CSC 308|Operating Systems|3|C||1
CSC 309|Artificial Intelligence|2|C|15/45|1
UI-CSC 331|Programming Principles and Paradigms|2|R||1
UI-CSC 351|Formal Languages and Automata Theory|2|R||1
MTH 209|Introduction to Numerical Analysis|2|E||1
UI-COS 301|Practical Lab III|2|C||B
ENT 312|Venture Creation|2|C|15/45|2
DTS 304|Data Management I|3|C||2
IFT 212|Computer Architecture and Organisation|2|C|15/45|2
UI-CSC 334|Systems Programming|2|R||2
UI-CSC 572|Machine Learning|2|R||2
UI-CYB 204|Cybersecurity in Business and Industry|2|E||2
CSC 399|SIWES II|3|C||L` },
      400: { printed: "C 10, R 6, E 9", rows: `CSC 322|Computer Science and Entrepreneurship|2|C|15/45|1
CSC 401|Algorithms and Complexity Analysis|2|C||1
DTS 404|Data Management II|2|R|15/45|1
UI-CSC 412|Microprocessor Interfacing|2|R||1
UI-CSC 431|Compiler Construction|2|R||1
UI-CSC 477|Computer Graphics|2|E||1
ICT 309|Mobile Communication and Networking|3|E|15/45|1
INS 304|Web Development using Content Management System|2|E|15/45|1
CSC 432|Distributed Computer Systems|2|E||1
UI-CSC 499|Industrial Training III|6|C|0/270|L` },
      500: { printed: "C 13, E 8", rows: `COS 409|Research Methodology and Technical Report Writing|3|C|45/0|1
INS 401|Project Management|2|C||1
CSC 597|Final Year Project I|3|C|0/134|1
CSC 598|Final Year Project II|3|C|0/135|1
CSC 402|Ethics and Legal Issues in Computer Science|2|C||2
UI-CSC 552|Theory of Computation|2|R||2
UI-CSC 582|Bioinformatics|2|E||2
UI-CSC 583|AI for Social Good|2|E||2
UI-CSC 584|Internet of Things|2|E||2
UI-CSC 585|Precision Agriculture|2|E||2` }
    } }
  ];
  const UI_NOTES = ["At 100, 200 and 300 level the unit totals printed on the page don't match its own list of courses. The list is shown here; ask your department which is right.", "The page also prints an older structure that some upper levels may still follow. Check your handbook.", "The page doesn't list prerequisites or graduation rules. For the national minimum, see the NUC programme.", "CSC 598 is printed in the first semester, together with CSC 597. Industrial Training III runs from the second semester into the long vacation."];

  /* What each course is about, in GradePath's own words. A course with no entry shows none. */
  const about = {
    "GST 111": "Reading, writing, listening and study skills for university work.", "GST 112": "The peoples, cultures and history of Nigeria, and national values.", "GST 212": "Clear reasoning, valid and invalid arguments, and questions about human life.", "GST 312": "Why conflicts happen and how they are settled peacefully.",
    "ENT 211": "How entrepreneurs find opportunities and turn ideas into value.", "ENT 312": "Planning, funding and starting a small business.",
    "MTH 101": "Sets, algebra, sequences, complex numbers and trigonometry.", "MTH 102": "Limits, differentiation, integration, areas and volumes.", "MTH 201": "Functions of several variables, partial derivatives, series and vectors.", "MTH 202": "Solving first and second order ordinary differential equations.", "MTH 203": "Set theory, logic and the start of abstract algebra.", "MTH 209": "Solving equations and integrals approximately by computer.",
    "PHY 101": "Units, motion, forces, energy, momentum and gravitation.", "PHY 102": "Electricity, magnetism and basic circuits.", "PHY 107": "Laboratory experiments on mechanics and heat.", "PHY 108": "Laboratory experiments on electricity, magnetism and light.",
    "STA 111": "Collecting data and describing it with tables, charts, averages and spread; basic probability.", "STA 121": "Estimation, hypothesis tests, regression and comparison of samples.",
    "COS 101": "What computers are, how they work and where they are used.", "COS 102": "Turning a problem into an algorithm, flowchart, pseudocode and program.", "COS 201": "Programming from the start: variables, decisions, loops, functions and arrays.", "COS 202": "Object-oriented programming, files, exceptions and larger programs.", "COS 409": "Choosing a research method, handling evidence and writing a technical report.",
    "CSC 203": "Logic, sets, relations, counting, graphs and proof for computing.", "CSC 301": "Arrays, linked lists, stacks, queues and trees, and what each costs.", "CSC 308": "Processes, scheduling, memory, files and protection.", "CSC 309": "Search, knowledge representation, reasoning and an introduction to learning machines.", "CSC 401": "Designing algorithms and proving how much time and space they need.", "CSC 402": "Privacy, intellectual property, computer law and professional conduct.", "CSC 432": "Systems spread over many computers: communication, copies of data and failure.",
    "IFT 211": "Binary numbers, logic gates, Boolean algebra and simple circuits.", "IFT 212": "How the processor, memory and buses carry out instructions.", "IFT 203": "HTML, CSS and how the web works.", "IFT 205": "The hardware, software, networks and people in information technology.", "IFT 302": "Building websites with a server, a database and user accounts.", "IFT 304": "Building and managing sites with a content management system.", "IFT 308": "Law and ethics for people who work in IT.", "IFT 310": "Designing and building apps for phones.", "IFT 342": "Installing and looking after servers and network services.", "IFT 403": "Applications for phones, sensors and connected objects.", "IFT 410": "Making separate systems work together.", "IFT 442": "How wireless networks carry data, and how to plan one.",
    "SEN 201": "The stages of building software and how teams organise the work.", "SEN 301": "Modelling a system as objects, with UML.", "SEN 304": "Planning tests, finding defects and measuring quality.", "SEN 306": "Writing readable, reliable code and reusing it.", "SEN 401": "Controlling versions and changing software safely after release.", "SEN 410": "Choosing the overall structure of a system and its design patterns.",
    "CYB 201": "Threats, defences and the basic aims of security.", "CYB 203": "Cybercrime, Nigerian and international law, and responses to it.", "CYB 301": "Encryption, digital signatures, hashing and key exchange.", "CYB 302": "Identifying people by fingerprint, face, iris or voice.", "CYB 303": "Finding, rating and reducing security risks.", "CYB 304": "Protecting large collections of data.", "CYB 305": "Collecting and examining digital evidence.", "CYB 401": "Finding and testing weaknesses in systems, with permission.", "CYB 402": "Hiding data inside other data, and detecting it.", "CYB 403": "Gathering and using information about attackers.", "CYB 404": "Risks and controls when systems run in the cloud.", "CYB 405": "Testing systems as an attacker would, with permission, and studying compiled programs.", "CYB 406": "How hidden networks work and the threats that come from them.",
    "DTS 201": "What data scientists do, from question to finding.", "DTS 204": "Statistical inference and models, worked on a computer.", "DTS 211": "Programming in R for data analysis.", "DTS 302": "Storing and processing data too large for one computer.", "DTS 304": "Data modelling, relational databases and SQL.", "DTS 308": "Privacy, bias and law in the use of data.", "DTS 316": "Random variables, distributions and expected values.", "DTS 403": "Choosing and making charts that help people decide.", "DTS 404": "Transactions, indexing, tuning and other advanced database topics.",
    "ICT 201": "The parts of information and communication technology and how they fit together.", "ICT 301": "Orbits, links and services of communication satellites.", "ICT 305": "How data travels: signals, protocols, addressing and network layers.", "ICT 309": "Cellular systems and the networks behind mobile phones.", "ICT 418": "Planning and installing electrical and network wiring.",
    "INS 202": "Designing screens people can understand and use.", "INS 204": "Finding out what users need and designing a system to meet it.", "INS 207": "How organisations use information systems.", "INS 301": "Describing, measuring and improving how work is done.", "INS 305": "Theories of managing people and organisations.", "INS 311": "Building systems for buying, selling and serving customers online.", "INS 401": "Planning scope, time, cost and risk for a project.", "INS 403": "Redesigning a business process from the start.", "BUA 102": "How businesses are organised and run."
  };

  /* An order GradePath suggests, from what the outlines cover. These are NOT official prerequisites and the page says so. */
  const suggested = {
    "MTH 102": ["MTH 101"], "MTH 201": ["MTH 102"], "MTH 202": ["MTH 102"], "MTH 209": ["MTH 102"], "PHY 102": ["PHY 101"], "PHY 108": ["PHY 107"], "STA 121": ["STA 111"], "STA 122": ["STA 111"], "STA 202": ["STA 111"], "DTS 204": ["STA 111"], "DTS 316": ["STA 111", "MTH 102"],
    "COS 102": ["COS 101"], "COS 201": ["COS 102"], "COS 202": ["COS 201"], "CSC 203": ["MTH 101"], "CSC 301": ["COS 202"], "CSC 308": ["COS 202", "IFT 212"], "CSC 309": ["CSC 203", "COS 201"], "CSC 401": ["CSC 301", "CSC 203"], "CSC 432": ["CSC 308"],
    "IFT 212": ["IFT 211"], "IFT 302": ["IFT 203"], "IFT 304": ["IFT 203"], "IFT 310": ["COS 202"], "IFT 342": ["ICT 305"], "IFT 442": ["ICT 305"], "SEN 301": ["SEN 201", "COS 202"], "SEN 304": ["SEN 201"], "SEN 306": ["COS 202"], "SEN 401": ["SEN 306"], "SEN 410": ["SEN 301"],
    "DTS 211": ["COS 201"], "DTS 302": ["DTS 201"], "DTS 403": ["DTS 201"], "DTS 404": ["DTS 304"], "CYB 301": ["CYB 201"], "CYB 303": ["CYB 201"], "CYB 401": ["CYB 301"], "CYB 405": ["CYB 301"], "INS 403": ["INS 301"],
    "GST 112": [], "UI-CSC 334": ["UI-CSC 234"], "UI-CSC 431": ["UI-CSC 351"], "UI-CSC 572": ["STA 111", "COS 201"], "UI-CSC 552": ["UI-CSC 351"], "UI-CSC 412": ["UI-CSC 234"]
  };

  const SEMESTERS = { 1: "First semester", 2: "Second semester", B: "Both semesters", L: "Long vacation" };
  const compact = code => String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const cache = new Map();
  function programme(slug) {
    if (cache.has(slug)) return cache.get(slug);
    const p = programmes.find(x => x.slug === slug);
    if (!p) return null;
    const national = p.university === "nuc", codes = new Set();
    const levels = Object.entries(p.levels).map(([level, data]) => ({ level: Number(level), printed: data.printed, courses: data.rows.split("\n").map(row => {
      const [code, title, units, status, hours, semester] = row.split("|"), [lecture, practical] = hours ? hours.split("/").map(Number) : [null, null];
      codes.add(code);
      return { code, title, units: Number(units), status, lecture, practical, semester: semester || null, about: about[code] || (/SIWES|Industrial Training/.test(title) ? "Supervised work in industry, with a logbook and report." : /Project I$/.test(title) ? "Choosing, planning and starting your own project." : /Project II$/.test(title) ? "Finishing, writing up and defending your project." : /Practical Lab/.test(title) ? "Supervised laboratory work for this level's courses." : ""), level: Number(level) };
    }) }));
    for (const l of levels) for (const c of l.courses) c.after = (suggested[c.code] || (/ (399|499)$|II$/.test(c.code + c.title) && /SIWES|Project/.test(c.title) ? [l.courses, ...levels.map(x => x.courses)].flat().filter(o => o.title === c.title.slice(0, -1)).map(o => o.code).slice(0, 1) : [])).filter(code => codes.has(code) && code !== c.code);
    const built = { ...p, levels, source: { ...sources[p.university], page: p.page || null }, rules: national ? NUC_RULES : null, practicalRule: national ? NUC_PRACTICAL : "SIWES in the long vacations after 200 and 300 level, a longer industrial training after 400 level, and practical labs at the lower levels.", notes: national ? NUC_NOTES : UI_NOTES };
    cache.set(slug, built);
    return built;
  }
  const allCourses = p => p.levels.flatMap(l => l.courses);

  /* Where a student stands. terms: university.terms; semesters: saved results; points: grade → points. A course counts as passed on its best result. */
  function progress(p, { terms = [], semesters = [], points = {} } = {}) {
    const best = new Map(), now = new Set();
    for (const s of semesters) for (const c of s.courses || []) { const k = compact(c.code), v = points[c.grade] ?? 0; if (k) best.set(k, Math.max(best.get(k) ?? 0, v)); }
    for (const t of terms) if (!t.semester) for (const c of t.courses || []) now.add(compact(c.code));
    const status = new Map(), done = code => { const k = compact(code); return (best.get(k) || 0) > 0; };
    for (const c of allCourses(p)) {
      const k = compact(c.code);
      status.set(c.code, done(c.code) ? "passed" : now.has(k) ? "now" : best.has(k) ? "failed" : c.after.every(done) ? "open" : "later");
    }
    const known = new Set(allCourses(p).map(c => compact(c.code))), listed = allCourses(p), sum = list => list.reduce((n, c) => n + c.units, 0);
    let extra = 0;
    const counted = new Set();
    for (const s of [...semesters].reverse()) for (const c of s.courses || []) { const k = compact(c.code); if (known.has(k) || counted.has(k) || !done(c.code)) continue; counted.add(k); extra += Number(c.units) || 0; }
    const passed = listed.filter(c => status.get(c.code) === "passed"), needed = listed.filter(c => c.status !== "E"), missing = needed.filter(c => status.get(c.code) !== "passed");
    return { status, passed: passed.length, passedUnits: sum(passed), listedUnits: sum(listed), otherUnits: extra, outstanding: missing, outstandingUnits: sum(missing), percent: needed.length ? Math.round(100 * (needed.length - missing.length) / needed.length) : 0,
      byLevel: p.levels.map(l => ({ level: l.level, total: l.courses.length, passed: l.courses.filter(c => status.get(c.code) === "passed").length })) };
  }

  /* What to register next: outstanding courses, failed ones first, then the lowest level whose suggested earlier courses are done. */
  function nextCourses(p, state, { limit = 24, part = null } = {}) {
    const rank = { failed: 0, open: 1 }, out = [];
    let units = 0;
    /* Work through one level before the next: a level opens once half the courses of the one before are passed or being taken. */
    let top = 0; for (const l of p.levels) { top = l.level; if (2 * l.courses.filter(c => ["passed", "now"].includes(state.status.get(c.code))).length < l.courses.length) break; }
    for (const c of state.outstanding.filter(c => (c.level <= top || state.status.get(c.code) === "failed") && rank[state.status.get(c.code)] !== undefined && (!part || !c.semester || c.semester === String(part) || c.semester === "B")).sort((a, b) => rank[state.status.get(a.code)] - rank[state.status.get(b.code)] || a.level - b.level)) {
      if (units + c.units > limit) continue;
      units += c.units; out.push(c);
    }
    return { courses: out, units };
  }
  const list = () => programmes.map(({ slug, university, faculty, department, name }) => ({ slug, university, faculty, department, name }));
  const search = () => { const seen = new Map(); for (const p of programmes) for (const c of allCourses(programme(p.slug))) if (!seen.has(c.code)) seen.set(c.code, { code: c.code, title: c.title, about: c.about, programme: p.slug, university: p.university, level: c.level }); return [...seen.values()]; };

  const catalogue = { universities, sources, SEMESTERS, list, programme, allCourses, progress, nextCourses, compact, search };
  if (typeof module !== "undefined" && module.exports) module.exports = catalogue;
  else root.GradePathCourses = catalogue;
})(globalThis);
