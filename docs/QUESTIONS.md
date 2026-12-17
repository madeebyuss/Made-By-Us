# Decisions needed from you
1. **Payments source of truth.** Clients still have Advance/Demo/Final fields (old admin); new payment records exist too. Should payment records replace those fields? Until decided, Dashboard/Reports use payment records and the client table keeps its own columns.
2. **Taxes, discounts, quantities.** Do you charge GST or discounts? What invoice format (GSTIN, HSN/SAC) is required? Nothing was added without your rules.
3. **Roles.** What can "staff" do versus "admin"? Proposed in the SQL: staff view/add, admin edit/delete, owner manages users.
4. **Credentials vault.** Recommend NOT storing passwords or API secrets; keep only non-secret notes. OK?
5. **Hosting and publish flow.** Where is the website hosted (Vercel?), and should publishing trigger an automatic rebuild (Git or deploy hook) or stay manual?
6. **Contact form delivery.** Which service and which receiving email?
7. **Real contact details** for footer, PDFs and website (none were invented).
8. **Project cards / services.** Should these become editable from the admin? That is a bigger change.
9. **Windows signing and auto-update.**
10. **Legal terms.** Have a lawyer review the 8 agreement clauses.
