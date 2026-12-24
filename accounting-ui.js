/* The Accounting page of School Box online: opening the books, statements to print or download, accounts, every entry, journals that a
   second person approves, and closing a period. Entries for fees, expenses, income and payroll are written by the database. */
(function () {
  "use strict";
  const K = window.GradePathKit;
  if (!K) return;
  const { h, money, when, date, today, tag, button, status, act, form, table, stats, more, heading } = K;
  const TYPES = [["asset", "Something the school owns"], ["liability", "Something the school owes"], ["equity", "Owner's money"], ["income", "Income"], ["expense", "Expense"]];
  const GROUP = { asset: "Assets", liability: "Liabilities", equity: "Equity", income: "Income", expense: "Expenses" };
  const REPORTS = [["income", "Income statement"], ["balance", "Balance sheet"], ["cash", "Cash flow"], ["trial", "Trial balance"]];
  const STATE = { pending: "waiting", approved: "posted", rejected: "rejected", cancelled: "cancelled" };
  const small = text => h("span", { className: "help ws-block" }, text), bold = text => h("strong", {}, text), side = amount => amount ? money(amount) : "";
  let chosen = {};

  function tabs({ school, info }) {
    chosen = { kind: "income" };
    if (info.modulesOff.includes("accounting") || !["ledger.view", "ledger.post", "ledger.approve"].some(k => info.wide.includes(k))) return [];
    const api = (path, method, data) => K.api("/schools/" + school.id + "/" + path, method, data);
    const campuses = info.campuses.filter(c => c.status === "active").map(c => [c.id, c.name]);
    return [{ id: "accounting", label: "Accounting", render: (panel, reload) => render(panel, reload, api, campuses) }];
  }

  async function render(panel, reload, api, campuses) {
    const d = await api("ledger");
    if (!d.open) return start(panel, reload, api, d);
    const by = system => d.accounts.find(a => a.system === system)?.balance ?? 0, cash = d.accounts.filter(a => a.isMoney).reduce((t, a) => t + a.balance, 0), wrong = d.checks.filter(c => !c.ok);
    const line = status(), again = ok => { if (ok) reload(); }, mine = d.journals.filter(j => j.can.approve), others = d.journals.filter(j => !j.can.approve), detail = h("div", {});
    panel.append(stats([["Cash and bank", money(cash)], ["Fees owed by families", money(by("receivable"))], ["Bills to pay", money(by("payable"))], ["Books", d.closedThrough ? "Closed to " + date(d.closedThrough) : "Open", "Since " + date(d.startsOn)]]),
      wrong.length ? h("div", { className: "notice", role: "alert" }, h("p", {}, bold("The books and the records don't agree. Please tell GradePath.")), h("ul", {}, wrong.map(c => h("li", {}, ({ receivable: "Fees owed", payable: "Bills to pay", balanced: "Debits and credits" })[c.name] + ": " + money(c.books) + " and " + money(c.records)))))
        : h("p", { className: "help" }, "Checked just now: debits equal credits, and the books agree with your invoices, payments and expenses."), line.el);
    if (mine.length) panel.append(...heading("Waiting for you", "You are the second person. Check it before you approve."), journalTable(mine, "Waiting for you"));
    panel.append(statements(api, campuses, d), detail, accountsPart(), entriesPart(), billsPart(), journalsPart());
    if (d.can.approve) panel.append(closePart());

    function journalTable(list, caption) {
      const decide = j => e => { const note = window.prompt("Why are you rejecting this?"); if (note) act(line, () => api("journals/" + j.id + "/decision", "POST", { decision: "reject", note }), "Rejected.", e.currentTarget).then(again); };
      const undo = j => e => { const memo = window.prompt("Why should this be reversed?"); if (memo) act(line, () => api("journals", "POST", { reverses: j.id, memo }), "Sent. Someone else approves it.", e.currentTarget).then(again); };
      return table([["Journal", j => [bold(j.memo), small([j.number, date(j.day), j.reverses && "reverses " + j.reverses].filter(Boolean).join(" · ")), j.note ? small(j.note) : "", j.can.why ? small(j.can.why) : ""]],
        ["Lines", j => h("ul", { className: "ws-list sb-lines" }, j.lines.map(l => h("li", {}, (l.debit ? "Debit " : "Credit ") + l.code + " " + l.name + ", " + money(l.debit || l.credit))))],
        ["Asked by", j => [j.askedBy, small(when(j.askedAt))]], ["State", j => [tag(j.reversed && j.status === "approved" ? "reversed" : STATE[j.status], j.status === "pending" ? "accent" : ""), j.decidedBy ? small("by " + j.decidedBy) : ""]],
        ["", j => [j.can.approve && button("Approve", e => act(line, () => api("journals/" + j.id + "/decision", "POST", { decision: "approve" }), "Approved.", e.currentTarget).then(again), "primary"), j.can.approve && button("Reject", decide(j)),
          j.can.cancel && button("Cancel", e => act(line, () => api("journals/" + j.id + "/cancel", "POST", {}), "Cancelled.", e.currentTarget).then(again), "quiet"), j.can.reverse && button("Reverse", undo(j), "quiet")].filter(Boolean)]], list, { caption, empty: "No journals yet." });
    }

    function accountsPart() {
      const show = a => showAccount(api, a.id, detail, line);
      const change = a => e => { const name = window.prompt("Name of the account", a.name); if (name) act(line, () => api("ledger-accounts/" + a.id, "POST", { name, archived: a.archived }), "Saved.", e.currentTarget).then(again); };
      const list = d.accounts.filter(a => !a.archived || a.balance);
      return more("Accounts (" + list.length + ")", h("p", { className: "help" }, "Each income and expense category under Money has its own account here, added by itself."),
        table([["Account", a => [a.code + " " + a.name, a.archived ? small("closed") : ""]], ["Kind", a => GROUP[a.type]], ["Balance", a => money(a.balance), { num: 1 }], ["", a => [button("Open", show(a), "quiet"), !a.fixed && d.can.post && button("Rename", change(a), "quiet")].filter(Boolean)]], list, { caption: "Accounts" }),
        d.can.post && form({ submit: "Add account", done: "Added.", fields: [{ name: "name", label: "New account", required: true, max: 60, placeholder: "School bus" }, { name: "type", label: "What is it?", type: "select", options: TYPES }, { name: "code", label: "Number", max: 4, inputMode: "numeric", hint: "Leave empty and one is chosen." }, { name: "isMoney", label: "It holds cash, or is a bank account", type: "checkbox" }],
          onsubmit: v => api("ledger-accounts", "POST", v).then(x => { setTimeout(reload, 700); return x; }) }));
    }

    function entriesPart() {
      const list = h("div", {}), say = status(); let search = "", offset = 0;
      const load = () => act(say, async () => {
        const r = await api("ledger-entries?limit=25&offset=" + offset + "&q=" + encodeURIComponent(search)), turn = (text, by) => button(text, () => { offset += by; load(); }, "quiet");
        list.replaceChildren(table([["Date", e => [date(e.day), e.happenedOn !== e.day ? small("happened " + date(e.happenedOn)) : ""]], ["Entry", e => [e.memo, small(e.kind)]], ["Lines", e => h("ul", { className: "ws-list sb-lines" }, e.lines.map(l => h("li", {}, (l.debit ? "Debit " : "Credit ") + l.name + ", " + money(l.debit || l.credit))))], ["Amount", e => money(e.total), { num: 1 }]], r.entries, { caption: "Every entry", empty: "Nothing found." }),
          h("div", { className: "actions" }, [offset > 0 && turn("Newer", -25), offset + 25 < r.total && turn("Older", 25)].filter(Boolean)));
      }, "");
      const part = more("Every entry", h("p", { className: "help" }, "Each invoice, payment, refund, discount, expense, other income and paid payroll writes its own. An entry never changes; a mistake is put right by another entry."),
        form({ submit: "Search", filter: true, keep: true, done: "", fields: [{ name: "q", label: "Receipt, invoice or description", max: 60 }], onsubmit: v => { search = v.q; offset = 0; return load(); } }), say.el, list);
      part.addEventListener("toggle", () => { if (part.open && !list.firstChild) load(); });
      return part;
    }

    function billsPart() {
      return more("Bills to pay (" + d.bills.length + ")", table([["Bill", b => b.memo], ["Since", b => date(b.since)], ["Owed", b => money(b.owed), { num: 1 }]], d.bills, { caption: "Bills to pay", empty: "Every approved expense since the books opened is paid." }), h("p", { className: "help" }, "Mark one as paid under Money. Bills approved before the books opened are inside the opening balances."));
    }

    function journalsPart() {
      const part = more("Journals (" + others.length + ")", h("p", { className: "help" }, "For what no other page records, like a loan, a bus, or cash taken to the bank. Someone else approves each one."), journalTable(others, "Journals"));
      if (!d.can.post) return part;
      const options = d.accounts.filter(a => !a.archived && !["receivable", "payable"].includes(a.system)), lines = h("div", { className: "ws-stack" }), total = h("p", { className: "help", role: "status" });
      const naira = i => Math.round(Number(i.value.replace(/[,\s₦]/g, "") || 0) * 100), read = () => [...lines.children].map(r => { const [account, debit, credit] = r.querySelectorAll("select, input"); return { accountId: account.value, debit: debit.value, credit: credit.value, d: naira(debit), c: naira(credit) }; });
      const count = () => { const all = read(), a = all.reduce((t, l) => t + l.d, 0), b = all.reduce((t, l) => t + l.c, 0); total.textContent = Number.isNaN(a + b) ? "Enter amounts in naira, like 25000." : "Debits " + money(a) + ", credits " + money(b) + (a === b ? "." : ". They must be equal."); };
      const add = () => { const n = lines.children.length + 1, input = name => h("label", { className: "field" }, name, h("input", { "aria-label": name + ", line " + n, inputMode: "decimal", autocomplete: "off", oninput: count })); lines.append(h("div", { className: "ws-row", role: "group", "aria-label": "Line " + n }, h("label", { className: "field" }, "Account", h("select", { "aria-label": "Account, line " + n }, options.map(a => h("option", { value: a.id }, a.code + " " + a.name)))), input("Debit"), input("Credit"))); count(); };
      add(); add();
      const ask = form({ submit: "Ask for approval", keep: true, done: "", fields: [{ name: "memo", label: "What is it for?", required: true, max: 200 }, { name: "day", label: "Date", type: "date", value: d.today, min: d.startsOn, max: d.today }],
        onsubmit: v => api("journals", "POST", { ...v, lines: read().filter(l => l.debit || l.credit).map(({ accountId, debit, credit }) => ({ accountId, debit, credit })) }).then(x => { reload(); return x; }) });
      ask.querySelector(".fields").after(h("p", { className: "help" }, "Debit what the money went to, credit where it came from."), lines, h("div", { className: "actions" }, button("Add a line", add, "quiet")), total);
      part.append(h("h4", {}, "New journal"), ask);
      return part;
    }

    function closePart() {
      const save = body => api("ledger-close", "POST", body).then(x => { setTimeout(reload, 900); return x; });
      return more("Close or reopen a period", h("p", { className: "help" }, "After a period is closed, nothing is added to it. Late records still save, and count on the first open day. " + (d.closedThrough ? "Closed up to " + date(d.closedThrough) + "." : "Nothing is closed yet.")),
        form({ submit: "Close up to this day", done: "Closed.", fields: [{ name: "closeThrough", label: "Last day of the period", type: "date", required: true, min: d.closedThrough || d.startsOn, max: d.today }], onsubmit: save }),
        d.closedThrough && h("h4", {}, "Reopen"), d.closedThrough && form({ submit: "Reopen", done: "Reopened.", fields: [{ name: "closeThrough", label: "Keep closed up to", type: "date", min: d.startsOn, max: d.closedThrough, hint: "Leave empty to reopen everything." }, { name: "reason", label: "Why?", required: true, max: 200 }], onsubmit: save }));
    }
  }

  function start(panel, reload, api, d) {
    panel.append(...heading("Your school's books", "Accounting keeps complete books: what the school owns, what it owes, what came in and what was spent."),
      h("ul", {}, ["Fees, payments, expenses, other income and paid payroll go into the books by themselves.", "What families owe and bills to pay on the first day come from your records. You enter only the cash and bank balances.", "The books show the total paid in salaries, never one person's pay. Only the owner sees them, and anyone the owner makes a Bookkeeper."].map(t => h("li", {}, t))));
    if (!d.can.approve) { panel.append(h("p", { className: "notice" }, "The books aren't open yet. The school owner opens them.")); return; }
    panel.append(form({ submit: "Open the books", keep: true, done: "Open.", fields: [{ name: "startsOn", label: "First day", type: "date", required: true, max: d.today, hint: "Often the first day of a school year or month. It can't be changed later." }, { name: "cash", label: "Cash in hand at the start of that day (₦)", required: true, inputMode: "decimal" }, { name: "bank", label: "Money in the bank at the start of that day (₦)", required: true, inputMode: "decimal" }],
      onsubmit: async v => { if (!window.confirm("Open the books from " + date(v.startsOn) + "? The first day can't be changed later.")) throw new Error("Not opened."); const r = await api("ledger-open", "POST", v); reload(); return r; } }));
  }

  /* ---------- one account ---------- */
  const showAccount = (api, id, detail, line) => event => {
    let offset = 0;
    const load = trigger => act(line, async () => {
      const r = await api("ledger-accounts/" + id + "?limit=100&offset=" + offset), turn = (text, by) => button(text, e => { offset += by; load(e.currentTarget); }, "quiet"), name = r.account.code + " " + r.account.name;
      const box = h("section", { className: "ws-box", "aria-label": name }, h("h3", {}, name), h("p", { className: "help" }, date(r.from) + " to " + date(r.to)),
        table([["Date", l => date(l.day)], ["Entry", l => [l.memo, small(l.kind)]], ["Debit", l => side(l.debit), { num: 1 }], ["Credit", l => side(l.credit), { num: 1 }], ["Balance", l => money(l.balance), { num: 1 }]], r.lines, { caption: name, empty: "Nothing in this account yet." }),
        h("div", { className: "actions ac-no-print" }, [offset > 0 && turn("Earlier", -100), offset + 100 < r.total && turn("Later", 100), button("Print", () => K.printOnly(box)), button("Close", () => box.remove(), "quiet")].filter(Boolean)));
      detail.replaceChildren(box); box.scrollIntoView({ block: "nearest" });
    }, "", trigger);
    return load(event.currentTarget);
  };

  /* ---------- statements ---------- */
  /* Rows of [name, amount, kind], where kind is "head", "total" or nothing. */
  function rowsOf(r) {
    const block = (title, list, total, sum) => [[title, null, "head"], ...list.map(a => [a.code ? a.code + " " + a.name : a.name, a.amount]), [total, sum, "total"]], add = list => list.reduce((t, a) => t + a.amount, 0);
    if (r.kind === "income") return [...block("Income", r.income, "Total income", r.totalIncome), ...block("Expenses", r.expenses, "Total expenses", r.totalExpenses), [r.surplus < 0 ? "Deficit" : "Surplus", r.surplus, "total"]];
    if (r.kind === "balance") return [...block("What the school owns", r.assets, "Total assets", r.totalAssets), ...block("What the school owes", r.liabilities, "Total liabilities", r.totalLiabilities), ...block("Equity", r.equity, "Total equity", r.totalEquity), ["Liabilities and equity", r.totalLiabilities + r.totalEquity, "total"]];
    const part = (title, list) => list.length ? block(title, list, "Net", add(list)) : [];
    return [["Cash and bank at the start", r.start, "total"], ...part("Running the school", r.running), ...part("Buying and selling things the school keeps", r.assets), ...part("Loans and owner's money", r.funding), ["Change in cash and bank", r.change, "total"], ["Cash and bank at the end", r.end, "total"]];
  }
  const WHY = { income: "What the school earned and spent, whether or not the money has moved yet. Salaries count when they are paid.", balance: "What the school owns and owes on one day.", cash: "Why cash and bank changed.", trial: "Every account on one day. The two columns must be equal." };
  function statements(api, campuses, d) {
    const view = h("div", {}), name = r => REPORTS.find(([k]) => k === r.kind)[1], span = r => r.from ? date(r.from) + " to " + date(r.to) : "At the end of " + date(r.to);
    const draw = (r, v) => {
      const campus = r.kind === "income" && campuses.find(([id]) => id === v.campusId)?.[1], trial = r.kind === "trial", rows = trial ? [...r.accounts.map(a => [a.code + " " + a.name, a.debit, a.credit]), ["Total", r.debit, r.credit]] : rowsOf(r);
      const cell = i => row => row[i] === null ? "" : (trial ? row[0] === "Total" : row[2]) ? bold(trial ? side(row[i]) : money(row[i])) : trial ? side(row[i]) : money(row[i]);
      const box = h("section", { className: "ws-box", "aria-label": name(r) }, h("h3", {}, name(r)), h("p", {}, r.school + (campus ? ", " + campus : "") + " · " + span(r)), h("p", { className: "help" }, WHY[r.kind] + (campus ? " Salaries and journals aren't tied to a campus, so they aren't here." : "")),
        table([["", row => (trial ? row[0] === "Total" : row[2]) ? bold(row[0]) : row[0]], ...(trial ? [["Debit", cell(1), { num: 1 }], ["Credit", cell(2), { num: 1 }]] : [["Amount", cell(1), { num: 1 }]])], rows, { caption: name(r) }),
        h("p", { className: "help" }, "Made by GradePath from this school's records. Not audited."),
        h("div", { className: "actions ac-no-print" }, button("Print", () => K.printOnly(box)), button("Download", () => K.saveCsv(name(r) + " " + r.to, [[name(r), r.school], [span(r)], trial ? ["Account", "Debit", "Credit"] : ["", "Amount"], ...rows.map(row => trial ? [row[0], row[1] / 100, row[2] / 100] : [row[0], row[1] === null ? "" : row[1] / 100])]), "quiet")));
      view.replaceChildren(box);
    };
    const ask = form({ submit: "Show", filter: true, keep: true, done: "", fields: [{ name: "kind", label: "Statement", type: "select", options: REPORTS, value: chosen.kind }, { name: "from", label: "From", type: "date", value: chosen.from || d.startsOn, min: d.startsOn, max: d.today, hint: "Not used for the balance sheet and trial balance." }, { name: "to", label: "To", type: "date", value: chosen.to || d.today, min: d.startsOn, max: d.today }, ...(campuses.length > 1 ? [{ name: "campusId", label: "Campus, income statement only", type: "select", options: [["", "Every campus"], ...campuses] }] : [])],
      onsubmit: async v => { chosen = v; draw(await api("ledger-reports/" + v.kind + "?from=" + v.from + "&to=" + v.to + "&campusId=" + (v.campusId || "")), v); return true; } });
    return h("section", { className: "ws-stack", "aria-label": "Statements" }, ...heading("Statements"), ask, view);
  }

  window.GradePathAccounting = { tabs };
})();
