/* Optional accounts, AI tutoring, peer benchmarks, and Paystack. */
(function () {
  "use strict";
  const { C, byId, value, el, status, state, commit, onChange, replaceOptions, go } = GP;
  let session = { online: false, aiConfigured: false, billingMode: "", account: null };
  let benchmark = null;
  let quizDraft = null;
  let examContext = null;
  let tutorMemory = null;
  let verifying = false;

  const tutorMode = byId("tutor-mode");
  const signIn = byId("auth-form");
  const checkPayment = el("button", "Check payment status");
  checkPayment.type = "button";
  checkPayment.hidden = true;
  byId("manage-sub").after(checkPayment);

  const params = new URLSearchParams(location.search);
  let callbackReference = params.get("reference") || params.get("trxref") || "";
  if (callbackReference.startsWith("gpi-")) callbackReference = ""; // a school, organisation or centre payment: plans-ui.js checks it
  if (!/^[A-Za-z0-9.-]{4,120}$/.test(callbackReference)) callbackReference = "";

  async function api(path, method = "GET", data) {
    if (location.protocol === "file:") throw new Error("Online services are unavailable in this workspace.");
    const response = await fetch("/api" + path, {
      method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(45_000),
      headers: data ? { "Content-Type": "application/json" } : undefined,
      body: data ? JSON.stringify(data) : undefined
    });
    let result;
    try { result = await response.json(); } catch { throw new Error("The GradePath server could not be reached."); }
    if (!response.ok) throw Object.assign(new Error(result.error || "The request could not be completed."), { status: response.status });
    return result;
  }

  async function askTutor(input, owner) {
    if (!["explain","revision","review","code"].includes(input.mode) || !window.TextDecoderStream) return api("/tutor", "POST", input);
    const response = await fetch("/api/tutor", { method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify(input), signal: AbortSignal.timeout(45000) });
    if (!response.headers.get("content-type")?.includes("ndjson")) {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to reach the tutor.");
      return body;
    }
    let buffer = "", answer = "", result;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          const message = JSON.parse(line);
          if (message.error) throw new Error(message.error);
          if (message.result) result = message.result;
          if (message.delta && session.account?.id === owner) {
            answer += message.delta;
            byId("tutor-text").textContent = answer;
            byId("tutor-answer").hidden = false;
          }
        }
      }
    } finally { reader.releaseLock(); }
    if (!result) throw new Error("The response was interrupted. Try your question again.");
    return result;
  }

  function renderBenchmark() {
    const output = byId("cohort-result");
    output.replaceChildren();
    const milestones = [];
    if (state.semesters.length) milestones.push(state.semesters.length + " saved semester(s)");
    if (state.labPassed.length) milestones.push(state.labPassed.length + " coding lesson(s) completed");
    const goal = state.graduationGoal;
    const current = C.overall(state);
    if (goal && current.units) milestones.push(current.gpa >= goal.target ? "CGPA target reached" : (goal.target - current.gpa).toFixed(2) + " below your target CGPA");
    byId("personal-milestones").textContent = milestones.join(" · ");
    byId("cohort-leave").hidden = !benchmark;
    if (!benchmark) return;
    const caption = benchmark.school + " · " + benchmark.programme + " · Level " + benchmark.level;
    output.append(el("p", caption, "secondary"));
    const text = benchmark.rank === null
      ? benchmark.count + " participant(s). A rank appears when " + benchmark.minimum + " students share comparable results."
      : "Rank " + benchmark.rank + " of " + benchmark.count + " participants · Top " + benchmark.top + "% including ties.";
    output.append(el("p", text), el("p", "Shared CGPA " + benchmark.cgpa.toFixed(2) + " / " + benchmark.scale.toFixed(1), "secondary"));
  }

  let historyOwner = null;
  let chat = [];
  function showChat() {
    byId("chat-log").replaceChildren(...chat.flatMap(turn => [el("strong", turn.question), el("p", turn.answer)]));
    byId("clear-chat").disabled = !chat.length;
  }
  function openChat(owner) {
    if (owner === historyOwner) return;
    historyOwner = owner;
    chat = [];
    tutorMemory = null;
    byId("tutor-answer").hidden = true;
    byId("remember-chat").checked = false;
    if (owner) {
      try {
        const saved = JSON.parse(localStorage.getItem("gradepath-chat-" + owner) || "null");
        if (Array.isArray(saved)) { chat = saved.slice(-20); byId("remember-chat").checked = true; }
      } catch {}
    }
    showChat();
  }
  function saveChat() {
    if (!historyOwner) return;
    try {
      if (byId("remember-chat").checked) localStorage.setItem("gradepath-chat-" + historyOwner, JSON.stringify(chat));
      else localStorage.removeItem("gradepath-chat-" + historyOwner);
    } catch { status("tutor-status", "Browser storage could not save this conversation."); }
    showChat();
  }
  byId("remember-chat").addEventListener("change", () => { if (!byId("remember-chat").checked) chat = []; saveChat(); });
  byId("clear-chat").addEventListener("click", () => { chat = []; tutorMemory = null; saveChat(); });
  GP.online = { api, refresh, session: () => session };
  function renderSession() {
    const { account } = session;
    openChat(account?.id || null);
    window.dispatchEvent(new CustomEvent("gradepath-session", { detail: session }));
    const bill = account?.billing;
    byId("sidebar-mode").textContent = window.GradePathBox ? "Your work is saved on your school's exam server." : window.GradePathApp ? "Your work is saved on this computer only. Download a backup before you change computers." : account ? "Your work is saved on this device. Account settings show whether a copy is kept online." : "Saved on this device only. Download a backup before you clear this browser or change phones.";
    byId("top-account").textContent = account ? "Your account" : "Sign in";
    byId("account-mode").textContent = session.online ? "Connected" : "Browser workspace";
    byId("account-description").textContent = account
      ? "Signed in as " + account.email + ". Your study data stays in this browser."
      : session.online ? "Create a free account or sign in to use the tutor and benchmarks."
        : "Accounts can't be reached right now. Your study tools still work, and your work is saved in this browser.";
    signIn.hidden = !session.online || Boolean(account);
    byId("sign-out").hidden = !account;
    byId("cloud-backup").hidden = !account || !session.workspaceBackup;
    byId("allowance-form").hidden = !(session.siteAdmin && account?.role === "admin");
    if (document.activeElement !== byId("account-display-name")) byId("account-display-name").value = account?.name || "";
    byId("week-ahead-toggle").checked = account?.studyProfile?.weekAhead === true;
    byId("week-ahead-toggle").disabled = !account?.emailVerified;
    if (account && !account.emailVerified) status("week-ahead-status", "Verify your email to turn this on.");
    else if (byId("week-ahead-status").textContent.startsWith("Verify")) status("week-ahead-status", "");
    if (account) {
      const label = account.name || account.email.split("@")[0];
      byId("profile-avatar").textContent = label.trim().split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "G";
      byId("account-hero-name").textContent = label;
      byId("account-hero-email").textContent = account.email;
      const chips = [[bill?.active ? "GradePath Plus" : "Free plan", bill?.active ? "plus" : ""], [account.emailVerified ? "Email verified" : "Email not verified", account.emailVerified ? "ok" : "warn"]];
      if (account.studyProfile?.mode) chips.push([account.studyProfile.mode === "secondary" ? "Secondary" : "University", ""]);
      byId("profile-chips").replaceChildren(...chips.map(([text, tone]) => { const li = el("li", text); if (tone) li.dataset.tone = tone; return li; }));
    }
    byId("profile-path-detail").textContent = [account?.studyProfile?.school, account?.studyProfile?.course].filter(Boolean).join(" · ") || "Choose your school and course to personalise your workspace.";
    if (binding && binding.owner !== account?.id && session.online) detachSync();
    byId("invite-label").hidden = !session.inviteRequired;
    byId("cohort-join").disabled = !account;
    if (!account) {
      status("cohort-status", session.online ? "Sign in to share a benchmark." : "Peer comparisons will be available when accounts are connected.");
      benchmark = null;
    }
    renderBenchmark();

    byId("ai-mode-status").textContent = !session.online ? "Unavailable" : !session.aiConfigured
      ? "Unavailable" : !account ? "Sign in to continue" : bill?.active ? "Plus" : "Free";
    byId("tutor-access").textContent = !session.online ? "The AI tutor is unavailable here. You can still use practice questions and Coding Lab hints."
      : !session.aiConfigured ? "The AI tutor is not connected yet. You can keep using the study tools."
        : !account ? "Sign in to use your daily tutoring allowance."
          : account.tutorRemaining ? account.tutorRemaining + " of " + account.tutorLimit + " requests left "
            + (bill?.active ? "this paid period." : "today.")
            : bill?.active ? "You’ve used your allowance for this paid period." : "You’ve used today’s tutoring allowance. Come back tomorrow.";
    byId("tutor-closed").hidden = Boolean(session.online && session.aiConfigured);
    /* A question box that can't answer isn't shown. A conversation saved earlier can still be read. */
    byId("tutor-form").closest(".split").hidden = !byId("tutor-closed").hidden && !byId("chat-log").childElementCount;
    const entry = document.querySelector("#workspace-navigation a[href='#tutor']"), soon = entry.querySelector(".nav-soon");
    if (byId("tutor-closed").hidden) soon?.remove(); else if (!soon) entry.append(" ", el("span", "Coming soon", "nav-soon"));
    byId("ask-exam-tutor").hidden = !byId("tutor-closed").hidden;
    byId("tutor-access").closest(".card").hidden = !byId("tutor-closed").hidden; // the notice at the top says it once
    byId("tutor-account").textContent = account ? "Open your account" : "Sign in";
    byId("ask-ai").disabled = !session.aiConfigured || !account?.tutorRemaining;

    byId("plus-status").textContent = !session.billingMode ? "Subscriptions are currently closed."
      : (session.billingMode === "test" ? "Paystack test mode. " : "Billed monthly through Paystack. ")
        + (bill?.access === "grace" ? "Your renewal payment didn't go through. Plus stays on until " + new Date(bill.graceUntil).toLocaleDateString("en-NG", { dateStyle: "medium" }) + " while Paystack retries, or update your card under Manage subscription."
          : bill?.active ? "Access through " + new Date(bill.paidUntil).toLocaleDateString("en-NG", { dateStyle: "medium" }) + "."
          : bill?.pending ? "You have a payment waiting for confirmation."
            : bill?.hasSubscription ? "Manage your existing subscription to check its renewal."
              : account ? "Your plan renews " + (selectedPlan()?.interval === "weekly" ? "weekly" : "monthly") + " until cancelled. Cancel any time under Manage subscription." : "Sign in to subscribe.");
    if (bill?.status === "attention" && bill?.access !== "grace") byId("plus-status").textContent += " Renewal payment needs attention.";
    byId("billing-history").replaceChildren(...(bill?.history || []).map(p => el("p",
      new Date(p.paid_at).toLocaleDateString("en-NG", { dateStyle: "medium" }) + " · " + naira(p.amount ?? 100000) + (p.plan === "weekly" ? " (weekly)" : "") + " · " + (p.revoked ? "Refunded" : "Verified") + " · " + p.reference, "help")));
    renderPlans(bill);
    byId("plus-plan").hidden = false;
    const checkout = byId("checkout");
    checkout.hidden = !session.billingMode;
    checkout.disabled = !session.billingMode || !account || Boolean(bill?.active || bill?.hasSubscription || (bill?.pending && !bill?.canContinue));
    checkout.textContent = !session.billingMode ? "Plus is coming soon" : bill?.canContinue ? "Continue checkout" : session.billingMode === "test" ? "Open test checkout" : "Subscribe with Paystack";
    byId("manage-sub").hidden = !bill?.canManage;
    checkPayment.hidden = !account || !session.billingMode || !(bill?.pending || callbackReference);
  }

  async function loadBenchmark() {
    if (!session.account) return;
    try {
      benchmark = (await api("/benchmark")).result;
      if (benchmark) {
        byId("cohort-school").value = benchmark.school;
        byId("cohort-programme").value = benchmark.programme;
        byId("cohort-level").value = benchmark.level;
        byId("cohort-consent").checked = true;
      }
      renderBenchmark();
    } catch (error) {
      status("cohort-status", error.message, "error");
    }
  }

  async function refresh() {
    if (location.protocol === "file:") { renderSession(); return; }
    try { session = await api("/status"); }
    catch { session = { online: false, aiConfigured: false, billingMode: "", account: null }; }
    renderSession();
  }

  signIn.addEventListener("submit", async event => {
    event.preventDefault();
    const intent = (event.submitter || signIn.querySelector("button[type=submit]"))?.value === "register" ? "register" : "login";
    const controls = [...signIn.querySelectorAll("button")];
    controls.forEach(button => { button.disabled = true; });
    status("account-status", intent === "register" ? "Creating account…" : "Signing in…");
    try {
      session = await api("/" + intent, "POST", {
        email: value("auth-email"), password: value("auth-password"), invite: value("auth-invite")
      });
      signIn.reset();
      status("account-status", "Signed in.", "success");
      status("cohort-status", "");
      renderSession();
      window.dispatchEvent(new CustomEvent("gradepath-login", { detail: intent }));
      await loadBenchmark();
      if (callbackReference) await verifyPayment(callbackReference);
    } catch (error) {
      status("account-status", error.message, "error");
    } finally {
      controls.forEach(button => { button.disabled = false; });
    }
  });

  let binding = null;
  try { binding = JSON.parse(sessionStorage.getItem("gradepath-sync") || "null"); } catch {}
  let timer, writing = false, dirty = false;
  function remember(owner, base, device = localStorage.getItem("gradepath-device-revision")) {
    binding = { owner, base, device };
    try { sessionStorage.setItem("gradepath-sync", JSON.stringify(binding)); } catch {}
  }
  function detachSync() {
    clearTimeout(timer);
    binding = null;
    dirty = false;
    try { sessionStorage.removeItem("gradepath-sync"); } catch {}
    status("sync-status", "Saved on this device.");
  }
  function scheduleSync() {
    if (!binding || (session.online && binding.owner !== session.account?.id)) return;
    dirty = true;
    binding.pending = localStorage.getItem("gradepath-device-revision");
    try { sessionStorage.setItem("gradepath-sync", JSON.stringify(binding)); } catch {}
    clearTimeout(timer);
    status("sync-status", navigator.onLine ? "Changes waiting to sync…" : "Offline · changes saved on this device.");
    timer = setTimeout(upload, 3200);
  }
  async function upload() {
    if (writing || !dirty || !binding || binding.owner !== session.account?.id || !navigator.onLine) return;
    const current = binding;
    writing = true;
    dirty = false;
    const sentDevice = localStorage.getItem("gradepath-device-revision");
    try {
      const result = await api("/workspace", "PUT", { ...current, backup: state });
      if (binding !== current) return;
      remember(current.owner, result.updated, sentDevice);
      status("sync-status", "Synced to your account.");
    } catch (error) {
      if (binding !== current) return;
      if (error.status === 409) detachSync();
      dirty = false;
      status("sync-status", error.message + " Your local copy is available. Use Save to account to retry.", "error");
    } finally {
      writing = false;
      if (dirty) scheduleSync();
    }
  }
  window.addEventListener("gradepath-saved", scheduleSync);
  async function reconcile() {
    const current = binding;
    if (!current || current.owner !== session.account?.id || writing || !navigator.onLine) return;
    const device = localStorage.getItem("gradepath-device-revision");
    if (!dirty && current.device !== device && current.pending !== device) {
      detachSync();
      status("sync-status", "Device data changed outside this sync session. Choose which copy to keep.");
      return;
    }
    if (dirty || current.device !== device) {
      scheduleSync();
      return;
    }
    try {
      const cloud = await api("/workspace");
      if (binding !== current || dirty || writing || current.owner !== cloud.owner || cloud.updated === current.base) return;
      if (!cloud.backup) { status("sync-status", "No cloud copy. Your local workspace is available."); return; }
      // Empty academic records require the same explicit restore choice as first login.
      const normalized = C.normalizeState(cloud.backup);
      const here = C.holdings(state), there = C.holdings(normalized); // both modes: the one that isn't open counts too
      if ((state.labPassed.length && !normalized.labPassed.length) || C.modes.some(mode => Object.keys(here[mode]).some(key => here[mode][key] && !there[mode][key]))) {
        detachSync();
        status("sync-status", "The account copy removes saved work. Export your local copy, then choose Save or Restore.");
        return;
      }
      C.enterMode(normalized, state.mode); // another device changing its mode doesn't change this one
      Object.assign(state, normalized);
      window.dispatchEvent(new Event("gradepath-import"));
      binding = null;
      const stored = commit();
      window.dispatchEvent(new Event("gradepath-mode"));
      if (stored) remember(cloud.owner, cloud.updated);
      status("sync-status", stored ? "Updated from your account." : "Export this workspace. Device storage is full.");
    } catch (error) { status("sync-status", error.message); }
  }
  window.addEventListener("online", async () => { await refresh(); await reconcile(); });
  window.addEventListener("focus", reconcile);
  window.addEventListener("storage", event => {
    if (event.key === C.storageKey && binding) {
      detachSync();
      status("sync-status", "Another tab edited the device workspace. Reload and choose a copy to sync.");
    }
  });
  byId("allowance-form").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      await api("/admin/allowance", "PUT", { tier: value("allowance-tier"), allowance: byId("allowance-count").valueAsNumber });
      await refresh();
      status("account-status", "Allowance updated.", "success");
    } catch (error) { status("account-status", error.message, "error"); }
  });
  byId("week-ahead-form").addEventListener("submit", event => event.preventDefault());
  byId("week-ahead-toggle").addEventListener("change", async event => {
    const enabled = event.target.checked;
    event.target.disabled = true;
    try {
      session = await api("/account/week-ahead", "PUT", { enabled });
      renderSession();
      status("week-ahead-status", enabled ? "On. Your first email arrives on Sunday." : "Off. You won't get Sunday emails.", "success");
    } catch (error) {
      event.target.checked = !enabled;
      status("week-ahead-status", error.message, "error");
    } finally { event.target.disabled = !session.account?.emailVerified; }
  });
  byId("account-profile-form").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      session = await api("/account/profile", "PUT", { name: value("account-display-name") });
      renderSession();
      status("account-status", "Profile updated.", "success");
    } catch (error) { status("account-status", error.message, "error"); }
  });
  for (const id of ["cloud-save", "cloud-restore"]) {
    byId(id).addEventListener("click", async () => {
      const buttons = ["cloud-save", "cloud-restore", "sign-out"].map(byId);
      buttons.forEach(button => { button.disabled = true; });
      try {
        if (id === "cloud-save") {
          const existing = await api("/workspace");
          if (existing.backup && !window.confirm("Replace the backup saved to your account with this device’s data?")) return;
          if (existing.owner !== session.account.id) throw new Error("Account changed. Reload this page.");
          const result = await api("/workspace", "PUT", { backup: state, base: existing.updated, owner: existing.owner });
          remember(existing.owner, result.updated);
          status("sync-status", "Sync enabled for this tab.");
          status("account-status", "Backup saved to your account.", "success");
        } else {
          const result = await api("/workspace");
          if (!result.backup) {
            status("account-status", "No backup saved to this account yet.");
            return;
          }
          if (result.owner !== session.account.id) throw new Error("Account changed. Reload this page.");
          const restored = C.normalizeState(result.backup);
          if (!window.confirm("Replace this device’s study data with your account backup?")) return;
          Object.assign(state, restored);
          window.dispatchEvent(new Event("gradepath-import"));
          commit();
          remember(result.owner, result.updated);
          status("sync-status", "Sync enabled for this tab.");
          go("account");
          window.dispatchEvent(new Event("gradepath-mode"));
          status("account-status", "Account backup restored.", "success");
        }
      } catch (error) {
        status("account-status", error.message, "error");
      } finally {
        buttons.forEach(button => { button.disabled = false; });
      }
    });
  }

  byId("sign-out").addEventListener("click", async () => {
    const button = byId("sign-out");
    button.disabled = true;
    try {
      session = await api("/logout", "POST", {});
      detachSync();
      quizDraft = null;
      tutorMemory = null;
      byId("tutor-answer").hidden = true;
      byId("cohort-form").reset();
      status("account-status", "Signed out.");
      renderSession();
    } catch (error) {
      status("account-status", error.message, "error");
    } finally {
      button.disabled = false;
    }
  });

  byId("cohort-form").addEventListener("submit", async event => {
    event.preventDefault();
    const overall = C.overall(state);
    if (!overall.units) {
      status("cohort-status", "Save a semester before sharing your CGPA.", "error");
      return;
    }
    byId("cohort-join").disabled = true;
    try {
      const result = await api("/benchmark", "PUT", {
        school: value("cohort-school"), programme: value("cohort-programme"), level: value("cohort-level"),
        cgpa: overall.gpa, scale: state.scale, points: C.letters.map(grade => state.points[grade]), replace: state.replace,
        consent: byId("cohort-consent").checked
      });
      benchmark = result.result;
      status("cohort-status", "Your benchmark was updated.", "success");
      renderBenchmark();
    } catch (error) {
      status("cohort-status", error.message, "error");
    } finally {
      byId("cohort-join").disabled = !session.account;
    }
  });

  byId("cohort-leave").addEventListener("click", async () => {
    try {
      await api("/benchmark", "DELETE");
      benchmark = null;
      byId("cohort-consent").checked = false;
      status("cohort-status", "Your entry was removed from the benchmark.");
      renderBenchmark();
    } catch (error) {
      status("cohort-status", error.message, "error");
    }
  });

  function syncTutorFields() {
    byId("tutor-code-label").hidden = tutorMode.value !== "code";
    byId("tutor-note-label").hidden = !["notes", "quiz", "flashcards"].includes(tutorMode.value);
    byId("tutor-note").required = ["notes", "flashcards"].includes(tutorMode.value);
    const line = tutorMode.value === "admissions"
      ? "This mode searches the web for current JAMB IBASS and university information. Your question is sent to the AI provider; use the official source links to verify admission details."
      : "Sending shares your question and any selected notes or code with the AI provider.";
    byId("tutor-context").textContent = examContext ? "Focus: " + examContext.exam + " · " + examContext.subject + ". " + line : line;
  }

  function openTutor(mode) {
    byId("pal-options").open = ["code","notes","quiz","flashcards","revision","review"].includes(mode);
    tutorMode.value = mode;
    syncTutorFields();
    go("tutor");
  }

  GP.askAboutNote = note => {
    examContext = null;
    byId("tutor-course").value = note.course;
    byId("tutor-note").value = note.id;
    byId("tutor-question").value = "";
    openTutor("notes");
  };
  GP.askAboutCode = (lesson, code) => {
    examContext = null;
    byId("tutor-course").value = "";
    byId("tutor-code").value = code.slice(0, 10_000);
    byId("tutor-question").value = "Help me with this lesson: " + lesson + ". Give me a hint and a small test to try.";
    openTutor("code");
  };
  GP.reviewMistake = (q, selection) => {
    examContext = null;
    byId("tutor-question").value = (q.prompt + "\nMy answer: " + (selection === null ? "Skipped" : q.options[Number(selection)]) + "\nCorrect answer: " + q.options[q.answer] + "\nExplain how to solve it.").slice(0, 1500);
    byId("tutor-course").value = q.course || "";
    openTutor("review");
  };
  GP.askAboutExam = (exam, subject, topic) => {
    examContext = { exam, subject };
    byId("tutor-course").value = "";
    byId("tutor-question").value = "Help me revise " + (topic || subject) + " for " + exam + " " + subject + ".";
    openTutor("explain");
  };
  tutorMode.addEventListener("change", syncTutorFields);

  function noteExtracts(note, question) {
    if (!note) return [];
    const terms = new Set((question.toLowerCase().match(/[a-z0-9]{4,}/g) || [])
      .filter(word => !["about", "explain", "please", "what", "from", "these", "notes", "which", "using"].includes(word)));
    const chunks = note.pages.flatMap(page => {
      const sections = [];
      for (let start = 0; start < page.text.length; start += 1500) {
        const text = page.text.slice(start, start + 1700);
        const lower = text.toLowerCase();
        const score = [...terms].filter(word => lower.includes(word)).length;
        sections.push({ title: note.title, kind: note.kind, number: page.number, text, score });
      }
      return sections;
    });
    return chunks.sort((a, b) => b.score - a.score).slice(0, 5);
  }

  byId("tutor-form").addEventListener("submit", async event => {
    event.preventDefault();
    const mode = tutorMode.value;
    const question = C.clean(value("tutor-question"), 1500);
    if (!question) return;
    const course = C.courseCode(value("tutor-course"));
    const note = state.notes.find(item => item.id === value("tutor-note"));
    const code = mode === "code" ? value("tutor-code") : "";
    const contextKey = JSON.stringify([mode, course, note?.id, examContext, code]);
    const previous = tutorMemory?.key === contextKey ? tutorMemory.previous : [];
    const questionOwner = session.account?.id;
    const askButton = byId("ask-ai");
    askButton.disabled = true;
    byId("tutor-answer").hidden = true;
    quizDraft = null;
    byId("tutor-sources").replaceChildren();
    byId("save-ai-quiz").hidden = true;
    status("tutor-status", "Preparing your response…");
    try {
      const result = await askTutor({
        mode, question, course, code, previous,
        level: state.mode === "secondary" ? state.schoolClass : "University",
        confidence: mode === "revision" ? state.profiles.slice(0, 5).map(p => p.topic + " " + p.confidence + "/5").join(", ") : "",
        exam: examContext?.exam || "", subject: examContext?.subject || "",
        extracts: ["notes", "quiz", "flashcards"].includes(mode) ? noteExtracts(note, question) : []
      }, questionOwner);
      if (!session.account || session.account.id !== questionOwner) return;
      session.account.tutorRemaining = result.remaining;
      if (byId("remember-chat").checked) {
        chat = [...chat, { question, answer: result.answer }].slice(-20);
        saveChat();
      }
      tutorMemory = { key: contextKey, previous: [...previous, { question, answer: result.answer.slice(0, 1800) }].slice(-2) };
      byId("tutor-text").textContent = result.answer || "Your practice quiz is ready.";
      const sourceList = byId("tutor-sources");
      sourceList.replaceChildren();
      for (const source of result.sources) {
        const item = el("div", undefined, "row");
        if (source.url) {
          const link = el("a", source.title || "Official source");
          link.href = source.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          item.append(link);
        } else item.append(el("strong", source.title + " · " + source.location));
        if (source.excerpt) item.append(el("p", source.excerpt, "secondary"));
        sourceList.append(item);
      }
      if (sourceList.children.length) sourceList.prepend(el("h3", mode === "admissions" ? "Official pages found" : "Referenced notes"));
      const quizTopic = examContext ? examContext.exam + " · " + examContext.subject : (course || C.clean(question, 40)) + " · AI practice";
      quizDraft = result.questions.map(question => C.questionRecord({
        ...question, course, topic: quizTopic, subject: examContext?.subject || "",
        exams: examContext ? [examContext.exam] : []
      })).filter(Boolean);
      byId("save-ai-quiz").hidden = !quizDraft.length;
      byId("tutor-answer").hidden = false;
      status("tutor-status", quizDraft.length ? quizDraft.length + " practice questions ready." : "Response ready.", "success");
    } catch (error) {
      status("tutor-status", error.message, "error");
    } finally {
      renderSession();
    }
  });

  byId("save-ai-quiz").addEventListener("click", () => {
    if (!quizDraft?.length) return;
    const room = Math.max(0, 180 - state.questions.length);
    if (room < quizDraft.length) {
      status("tutor-status", "Your question bank is full. Export your data and remove older questions to make room.", "error");
      return;
    }
    state.questions.unshift(...quizDraft);
    quizDraft = null;
    const stored = commit();
    byId("save-ai-quiz").hidden = true;
    status("tutor-status", stored ? "Quiz saved. Open Practice and choose its topic." : "Quiz added for this session.", "success");
  });

  function cleanPaymentUrl() {
    if (!callbackReference) return;
    const url = new URL(location.href);
    url.searchParams.delete("reference");
    url.searchParams.delete("trxref");
    url.hash = "account";
    history.replaceState(null, "", url);
    callbackReference = "";
  }

  async function verifyPayment(reference) {
    if (!reference || verifying) return;
    verifying = true;
    checkPayment.disabled = true;
    status("billing-status", "Checking payment with Paystack…");
    try {
      const result = await api("/billing/verify", "POST", { reference });
      if (result.status === "paid") {
        cleanPaymentUrl();
        status("billing-status", "Payment verified. Your subscription details are below.", "success");
      } else if (result.status === "failed") {
        cleanPaymentUrl();
        status("billing-status", "Paystack marked this checkout as unsuccessful. You can start a new checkout.", "error");
      } else status("billing-status", "Payment is still pending. Check again after completing checkout.");
      await refresh();
    } catch (error) {
      status("billing-status", error.message, "error");
    } finally {
      verifying = false;
      checkPayment.disabled = false;
    }
  }

  checkPayment.addEventListener("click", () => verifyPayment(callbackReference || session.account?.billing.pending));
  /* Plan choice (weekly Exam Sprint or monthly). Prices come from the server's configured plans. */
  const naira = kobo => "₦" + (kobo / 100).toLocaleString("en-NG");
  const planLabel = plan => (plan.interval === "weekly" ? "Exam Sprint · " : "Monthly · ") + naira(plan.amount) + (plan.interval === "weekly" ? " / week" : " / month");
  function selectedPlan() {
    const plans = session?.billingPlans || [];
    const picked = document.querySelector('input[name="plus-plan"]:checked')?.value;
    return plans.find(plan => plan.key === picked) || plans.find(plan => plan.key === "monthly") || plans[0] || null;
  }
  function renderPlans(bill) {
    const plans = session?.billingPlans || [];
    const holder = byId("plan-options");
    byId("plan-choice").hidden = plans.length < 2 || Boolean(bill?.active || bill?.hasSubscription);
    if (holder.childElementCount !== plans.length) {
      holder.replaceChildren(...plans.map(plan => {
        const label = el("label", undefined, "check-row");
        const input = el("input");
        Object.assign(input, { type: "radio", name: "plus-plan", value: plan.key, checked: plan.key === "monthly" });
        input.addEventListener("change", () => renderSession());
        label.append(input, document.createTextNode(" " + planLabel(plan)));
        return label;
      }));
    }
    const current = (bill?.plan && plans.find(plan => plan.key === bill.plan)) || selectedPlan();
    if (current) byId("plus-price").replaceChildren(naira(current.amount) + " ", el("small", current.interval === "weekly" ? "/ week" : "/ month"));
  }

  byId("checkout").addEventListener("click", async () => {
    const button = byId("checkout");
    button.disabled = true;
    status("billing-status", "Opening Paystack checkout…");
    try {
      const plan = selectedPlan();
      const result = await api("/billing/start", "POST", plan ? { plan: plan.key } : {});
      location.assign(result.url);
    } catch (error) {
      status("billing-status", error.message, "error");
      await refresh();
    }
  });
  byId("manage-sub").addEventListener("click", async () => {
    const button = byId("manage-sub");
    button.disabled = true;
    status("billing-status", "Opening your Paystack subscription…");
    try {
      const result = await api("/billing/manage", "POST", {});
      location.assign(result.url);
    } catch (error) {
      status("billing-status", error.message, "error");
      button.disabled = false;
    }
  });

  onChange(() => {
    renderBenchmark();
    replaceOptions(byId("tutor-note"), state.notes.map(note => [note.id, note.title + (note.course ? " · " + note.course : "")]), "Choose your notes");
  });
  syncTutorFields();
  refresh().then(async () => {
    await reconcile();
    if (callbackReference) {
      go("account");
      if (session.account) await verifyPayment(callbackReference);
      else status("billing-status", "Sign in to the account that opened this checkout to confirm the payment.");
    }
    await loadBenchmark();
  });
})();
