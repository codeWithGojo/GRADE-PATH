/* Final-year project ideas. Each: [title, area, difficulty, budget, duration, description].
   Descriptions say what to build and how to test or evaluate it, which examiners care about most.
   Use synthetic or consented, anonymised data; get ethics approval where people are involved. */
(function (root) {
  "use strict";
  root.GradePathProjectIdeas = [
    // Web
    ["Campus equipment booking", "Web", "Beginner", "Low", "3–5 weeks", "Build a booking calendar, availability checks and an approval queue. Use HTML, JavaScript and SQLite. Test conflicting bookings."],
    ["Campus complaints and repairs tracker", "Web", "Intermediate", "Low", "4–7 weeks", "Track reports and repairs across departments. Build student and staff roles and test who can see each report."],
    ["Hostel allocation system", "Web", "Intermediate", "Low", "5–8 weeks", "Allocate rooms by level, gender and preference with a waiting list. Compare your allocation rules with a random baseline and measure fairness."],
    ["Departmental timetable clash checker", "Web", "Intermediate", "Low", "4–7 weeks", "Import course registrations and flag lecture and exam clashes. Test with real-sized synthetic data (thousands of students)."],
    ["Lost and found for campus", "Web", "Beginner", "Low", "3–5 weeks", "Post found items with photos and match them to reports. Measure how often matches are correct on test cases."],
    ["Offline-first church or mosque records app", "Web", "Intermediate", "Low", "5–8 weeks", "A PWA that works without internet and syncs later. Test conflicts when two devices edit the same record offline."],
    // Mobile
    ["Bus fare and route helper for a Nigerian city", "Mobile", "Intermediate", "Low", "5–8 weeks", "Map danfo/keke routes and estimated fares with community updates. Evaluate accuracy against fares you collect on real trips."],
    ["Medication reminder for older people", "Mobile", "Beginner", "Low", "3–6 weeks", "Large-text reminders with family check-ins. Run a small usability test with 5–8 users and report task success rates."],
    ["Market price tracker", "Mobile", "Intermediate", "Low", "5–8 weeks", "Traders and buyers log prices of staples (rice, garri, tomatoes) by market. Detect outliers and show weekly trends."],
    // Data
    ["Lecture attendance dashboard", "Data", "Beginner", "Low", "3–5 weeks", "Use synthetic attendance CSVs to chart patterns and flag missing records. Build with Python or JavaScript."],
    ["Campus shuttle demand analysis", "Data", "Intermediate", "Low", "4–7 weeks", "Compare simple demand forecasts with a baseline using anonymous counts by stop and hour. Document error on held-out weeks."],
    ["Student performance early-warning study", "Data", "Advanced", "Low", "8–12 weeks", "Predict at-risk students from anonymised continuous assessment data. Report precision and recall, and check the model treats groups fairly."],
    ["Power outage pattern analysis", "Data", "Intermediate", "Low", "5–8 weeks", "Log NEPA/DisCo outages in your area for a month and model daily patterns. Compare forecasts with what actually happened."],
    ["Fuel price and transport cost analysis", "Data", "Beginner", "Low", "3–6 weeks", "Collect public price data and visualise how fuel prices affect fares and food prices over time."],
    // AI and machine learning
    ["Nigerian-language text classifier", "AI & ML", "Advanced", "Low", "8–12 weeks", "Classify short texts in Hausa, Igbo or Yorùbá (e.g. topic or sentiment) using an open dataset. Compare a simple baseline with a fine-tuned model."],
    ["Crop disease detection from leaf photos", "AI & ML", "Advanced", "Low", "8–12 weeks", "Train an image model on an open plant-disease dataset, then test it on photos you take of local cassava or maize. Report where it fails."],
    ["Exam question difficulty estimator", "AI & ML", "Intermediate", "Low", "6–9 weeks", "Predict how hard a question is from students' practice results. Validate against teachers' difficulty ratings."],
    ["Document scanner for handwritten forms", "AI & ML", "Advanced", "Low", "8–12 weeks", "Use OCR to read handwritten school forms into a table. Measure character and field accuracy on 100 test forms."],
    ["Course FAQ chatbot with citations", "AI & ML", "Intermediate", "Low", "6–9 weeks", "Answer questions from the department handbook and always cite the paragraph used. Measure how often answers are correct and properly cited."],
    // AI testing and evaluation
    ["Testing an AI chatbot for Nigerian users", "AI testing", "Intermediate", "Low", "5–8 weeks", "Write 200 test questions in Nigerian English and Pidgin, run them through an AI assistant and score correctness, safety and clarity. Report failure patterns."],
    ["Bias audit of an AI CV screener", "AI testing", "Advanced", "Low", "6–10 weeks", "Build matched pairs of synthetic CVs that differ only in name, school or region. Measure whether an AI screening tool ranks them differently."],
    ["Hallucination checker for AI study answers", "AI testing", "Intermediate", "Low", "5–8 weeks", "Compare AI-generated answers with a trusted textbook. Build a tool that flags unsupported claims and measure how many it catches."],
    ["Prompt-injection test suite for a school chatbot", "AI testing", "Advanced", "Low", "6–10 weeks", "Collect and write attacks that try to make a chatbot ignore its rules or leak data. Measure how often defences hold, before and after fixes."],
    ["Accessibility audit of AI-built websites", "AI testing", "Beginner", "Low", "3–6 weeks", "Generate websites with AI tools, then test them with screen readers and automated checkers (WCAG). Report the most common problems."],
    ["Regression tests for an AI feature", "AI testing", "Intermediate", "Low", "5–8 weeks", "Create a golden set of inputs and expected outputs for an AI feature and run it on every change. Show how it catches a quality drop."],
    // Security
    ["Phishing awareness simulator", "Security", "Intermediate", "Low", "5–8 weeks", "Build safe, consented training emails and a dashboard of who reported them. Measure improvement after training. Get ethics approval first."],
    ["Password strength and breach checker", "Security", "Beginner", "Low", "3–5 weeks", "Check passwords against rules and a breached-password list using k-anonymity hashing, without sending passwords. Test with known weak passwords."],
    ["Website security scan of student portals (with permission)", "Security", "Advanced", "Low", "6–10 weeks", "With written permission, scan a test copy of a portal for common vulnerabilities (OWASP Top 10) and report fixes. Never scan live systems without consent."],
    // Fintech
    ["Ajo/esusu savings group app", "Fintech", "Intermediate", "Low", "6–9 weeks", "Track contributions and payout order for rotating savings groups. Test edge cases: late payments, members leaving, disputes."],
    ["Small-business bookkeeping for traders", "Fintech", "Beginner", "Low", "4–7 weeks", "Record sales, expenses and stock by voice-friendly forms. Test with 3–5 real traders and report what confused them."],
    ["Payment reconciliation tool", "Fintech", "Advanced", "Low", "8–12 weeks", "Match bank transfer records with invoices despite messy narrations. Measure match accuracy on a labelled test set."],
    // Health
    ["Clinic queue and appointment system", "Health", "Intermediate", "Low", "5–8 weeks", "Reduce waiting times with booking and SMS-style reminders. Simulate a clinic day and compare average waiting times."],
    ["Malaria symptom triage helper (education only)", "Health", "Intermediate", "Low", "5–8 weeks", "Guide users through symptoms and advise when to see a clinic, clearly not a diagnosis. Review the flow with a health professional."],
    ["Blood donor matching", "Health", "Beginner", "Low", "3–6 weeks", "Match donors to requests by blood group and location with privacy controls. Test matching rules and privacy settings."],
    // Agriculture
    ["Farm produce marketplace", "Agriculture", "Intermediate", "Low", "6–9 weeks", "Connect farmers with buyers and show transport cost estimates. Test with sample listings and measure search relevance."],
    ["Soil moisture alert system", "Agriculture", "Intermediate", "Hardware required", "5–8 weeks", "ESP32 with a soil moisture sensor sends alerts when irrigation is needed. Calibrate against manual measurements."],
    ["Poultry farm records and feed planner", "Agriculture", "Beginner", "Low", "3–6 weeks", "Track birds, feed, mortality and egg production. Compare planned with actual feed use over a month."],
    // Education
    ["JAMB/WAEC practice question bank", "Education", "Intermediate", "Low", "6–9 weeks", "Build tagged questions, timed tests and topic analytics. Evaluate with a small group of students before and after practice."],
    ["Lecture recording summariser", "Education", "Advanced", "Low", "8–12 weeks", "Transcribe lecture audio and produce summaries with timestamps. Measure transcription accuracy on Nigerian-accented English."],
    ["Library seat and book availability tracker", "Education", "Beginner", "Low", "3–5 weeks", "Show free seats and book availability in real time. Test with simulated busy periods."],
    // IoT and hardware
    ["Classroom comfort monitor", "IoT", "Intermediate", "Hardware required", "4–7 weeks", "Use an ESP32 and a temperature and humidity sensor to log readings. Test sensor accuracy and what happens when Wi-Fi drops."],
    ["Water tank level dashboard", "IoT", "Intermediate", "Hardware required", "4–7 weeks", "Measure water levels on a small test rig with an ESP32 and a distance sensor. Compare readings with manual measurements."],
    ["Smart prepaid meter monitor", "IoT", "Advanced", "Hardware required", "8–12 weeks", "Log household energy use from a current sensor and predict when units will run out. Compare with the meter's own readings."],
    ["Generator runtime and fuel logger", "IoT", "Intermediate", "Hardware required", "5–8 weeks", "Detect when a generator runs and estimate fuel use. Validate against a logbook kept by hand."],
    // Engineering
    ["Solar power sizing tool", "Engineering", "Intermediate", "Low", "4–7 weeks", "Size panels, batteries and inverters for a home from its appliance list. Check results against a manual calculation and a supplier quote."],
    ["Low-cost water filter testing", "Engineering", "Intermediate", "Hardware required", "6–9 weeks", "Build sand/charcoal filters and measure turbidity before and after. Compare designs fairly with repeated trials."],
    ["Traffic light timing simulation", "Engineering", "Advanced", "Low", "8–12 weeks", "Simulate a busy junction and compare fixed timings with adaptive timings. Report average delay and queue lengths."],
    ["Road pothole reporting and mapping", "Engineering", "Intermediate", "Low", "5–8 weeks", "Phone-based reports with GPS and photos, shown on a map. Validate a sample by visiting the sites."],
    // Social sciences and management
    ["Survey of student data usage and costs", "Social sciences", "Beginner", "Low", "4–6 weeks", "Survey how students buy and use mobile data and what it costs them. Analyse with clear charts; follow consent and anonymity rules."],
    ["Impact of power cuts on small businesses", "Social sciences", "Intermediate", "Low", "6–9 weeks", "Interview and survey small business owners about outages, costs and coping strategies. Report themes and numbers together."]
  ];
})(globalThis);
